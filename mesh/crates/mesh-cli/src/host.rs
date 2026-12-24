//! MOODM MESH 0.7 Native Host Daemon (`mesh host`).
//!
//! Connects [`PipeMediaAdapter`] (Windows GSMTC via `Moodm.Agent` named pipe) into
//! [`EventFabric`] and [`MeshRuntime`] (running the compiled `windows_music_observer.meshb`
//! and `mini_player_widget.meshb` modules), streaming validated NDJSON events over `stdout`
//! and accepting a strict allowlist of NDJSON commands over `stdin`.
//!
//! Security & safety guarantees:
//! - Read-only by default (`read_only = true`): media control commands are rejected with
//!   `READ_ONLY_MODE` and never reach the Windows pipe.
//! - Zero database mutation: never touches `moodm.db` or records listening history.
//! - Strict command allowlist: only `ping`, `snapshot`, `setReadOnly`, `control`, `shutdown`.

use std::collections::BTreeMap;
use std::io::{self, BufRead, Write};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc};
use std::thread;
use std::time::{Duration, Instant};

use mesh_bytecode::{compile_source_to_bytecode, CompiledModule};
use mesh_core::{Capability, JsonValue, PlaybackSnapshot, PlaybackState};
use mesh_fabric::EventFabric;
use mesh_runtime::{CapabilityPolicy, MeshRuntime, ResourceLimits};
use mesh_windows::{default_moodm_pipe_name, ControlAction, MediaBridgeAdapter, PipeMediaAdapter};

use crate::router::MoodmHostRouter;
use crate::CliError;

const OBSERVER_EXAMPLE_SRC: &str = include_str!("../../../examples/windows_music_observer.mesh");
const MINI_PLAYER_EXAMPLE_SRC: &str = include_str!("../../../examples/mini_player_widget.mesh");

/// Configuration for [`run_host_daemon`].
#[derive(Debug, Clone)]
pub struct HostConfig {
    pub pipe_path: String,
    pub read_only: bool,
    pub poll_ms: u64,
    pub once: bool,
}

impl Default for HostConfig {
    fn default() -> Self {
        Self {
            pipe_path: default_moodm_pipe_name(),
            read_only: true,
            poll_ms: 500,
            once: false,
        }
    }
}

/// Strictly allowlisted commands accepted on `stdin` by `mesh host`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HostCommand {
    Ping {
        id: Option<String>,
    },
    Snapshot {
        id: Option<String>,
    },
    SetReadOnly {
        id: Option<String>,
        value: bool,
    },
    Control {
        id: Option<String>,
        action: ControlAction,
    },
    Shutdown {
        id: Option<String>,
    },
}

/// Parses a single NDJSON line from `stdin` against the strict command allowlist.
pub fn parse_host_command(
    line: &str,
) -> Result<HostCommand, (Option<String>, &'static str, String)> {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return Err((None, "EMPTY_COMMAND", "empty command line".to_string()));
    }
    if trimmed.len() > 2048 {
        return Err((
            None,
            "COMMAND_TOO_LARGE",
            "command line exceeds 2048 byte safety limit".to_string(),
        ));
    }

    let parsed = JsonValue::parse(trimmed).map_err(|e| {
        (
            None,
            "INVALID_JSON",
            format!("malformed NDJSON command: {e}"),
        )
    })?;

    let JsonValue::Object(obj) = parsed else {
        return Err((
            None,
            "INVALID_COMMAND",
            "command must be a JSON object".to_string(),
        ));
    };

    let id = match obj.get("id") {
        Some(JsonValue::String(s)) => Some(s.clone()),
        Some(JsonValue::Number(n)) => Some(n.to_string()),
        _ => None,
    };

    let cmd = match obj.get("cmd") {
        Some(JsonValue::String(s)) => s.as_str(),
        _ => {
            return Err((
                id,
                "MISSING_CMD",
                "command object must include string field `cmd`".to_string(),
            ));
        }
    };

    match cmd {
        "ping" => Ok(HostCommand::Ping { id }),
        "snapshot" => Ok(HostCommand::Snapshot { id }),
        "shutdown" => Ok(HostCommand::Shutdown { id }),
        "setReadOnly" => match obj.get("value") {
            Some(JsonValue::Bool(v)) => Ok(HostCommand::SetReadOnly { id, value: *v }),
            _ => Err((
                id,
                "INVALID_ARG",
                "`setReadOnly` requires boolean field `value`".to_string(),
            )),
        },
        "control" => {
            let Some(JsonValue::String(act)) = obj.get("action") else {
                return Err((
                    id,
                    "INVALID_ARG",
                    "`control` requires string field `action` (toggle|next|previous)".to_string(),
                ));
            };
            let Some(action) = ControlAction::from_str(act) else {
                return Err((
                    id,
                    "INVALID_ACTION",
                    format!("unsupported media control action `{act}`"),
                ));
            };
            Ok(HostCommand::Control { id, action })
        }
        other => Err((
            id,
            "COMMAND_NOT_ALLOWED",
            format!("command `{other}` is not in the MESH host allowlist"),
        )),
    }
}

fn compile_embedded_module(src: &str, name: &str) -> Result<CompiledModule, CliError> {
    let compiled = compile_source_to_bytecode(src, name).map_err(|diags| {
        let joined = diags
            .iter()
            .map(ToString::to_string)
            .collect::<Vec<_>>()
            .join("\n");
        CliError::new(format!("failed to compile `{name}`:\n{joined}"))
    })?;
    let bytes = compiled.to_bytes();
    CompiledModule::from_bytes(&bytes)
        .map_err(|e| CliError::new(format!("failed to verify `.meshb` for `{name}`: {e}")))
}

fn normalize_pipe_path(pipe_arg: &str) -> Result<String, CliError> {
    let trimmed = pipe_arg.trim();
    if trimmed.is_empty() {
        return Err(CliError::new("`--pipe` requires a non-empty pipe name"));
    }
    if trimmed.starts_with(r"\\.\pipe\") {
        Ok(trimmed.to_string())
    } else {
        Ok(format!(r"\\.\pipe\{trimmed}"))
    }
}

/// Parses CLI arguments for `mesh host`.
pub fn parse_host_args(args: &[String]) -> Result<HostConfig, CliError> {
    let mut cfg = HostConfig::default();
    let mut i = 0usize;

    while i < args.len() {
        match args[i].as_str() {
            "--pipe" => {
                i += 1;
                let Some(val) = args.get(i) else {
                    return Err(CliError::new("missing pipe name after `--pipe`"));
                };
                cfg.pipe_path = normalize_pipe_path(val)?;
            }
            "--read-only" => {
                cfg.read_only = true;
            }
            "--allow-control" => {
                cfg.read_only = false;
            }
            "--once" => {
                cfg.once = true;
            }
            "--poll-ms" => {
                i += 1;
                let Some(val) = args.get(i) else {
                    return Err(CliError::new("missing integer after `--poll-ms`"));
                };
                let parsed: u64 = val
                    .parse()
                    .map_err(|_| CliError::new(format!("invalid `--poll-ms` value `{val}`")))?;
                cfg.poll_ms = parsed.clamp(100, 5_000);
            }
            other => {
                return Err(CliError::new(format!(
                    "unknown argument `{other}` for `host`"
                )));
            }
        }
        i += 1;
    }

    Ok(cfg)
}

fn snapshot_to_json(snap: &PlaybackSnapshot) -> JsonValue {
    let mut m = BTreeMap::new();
    m.insert(
        "sourceId".to_string(),
        JsonValue::String(snap.source_id.clone()),
    );
    m.insert(
        "sessionId".to_string(),
        JsonValue::String(snap.session_id.clone()),
    );
    m.insert(
        "sessionEpoch".to_string(),
        JsonValue::Number(snap.session_epoch as f64),
    );
    m.insert(
        "trackId".to_string(),
        JsonValue::String(snap.track_id.clone()),
    );
    m.insert("title".to_string(), JsonValue::String(snap.title.clone()));
    m.insert("artist".to_string(), JsonValue::String(snap.artist.clone()));
    m.insert("album".to_string(), JsonValue::String(snap.album.clone()));
    m.insert(
        "artworkPath".to_string(),
        JsonValue::String(snap.artwork_path.clone()),
    );
    m.insert(
        "state".to_string(),
        JsonValue::String(snap.state.as_str().to_string()),
    );
    m.insert(
        "positionMs".to_string(),
        JsonValue::Number(snap.position_ms as f64),
    );
    m.insert(
        "durationMs".to_string(),
        JsonValue::Number(snap.duration_ms as f64),
    );
    m.insert("playbackRate".to_string(), JsonValue::Number(snap.rate));
    m.insert(
        "observedAtUnixMs".to_string(),
        JsonValue::Number(snap.updated_at_unix_ms as f64),
    );
    m.insert(
        "sequence".to_string(),
        JsonValue::Number(snap.sequence as f64),
    );
    JsonValue::Object(m)
}

fn snapshot_fingerprint(snap: &PlaybackSnapshot) -> String {
    format!(
        "{}|{}|{}|{}|{}|{}|{}|{}|{}",
        snap.source_id,
        snap.session_id,
        snap.session_epoch,
        snap.track_id,
        snap.title,
        snap.artist,
        snap.artwork_path,
        snap.state.as_str(),
        snap.duration_ms
    )
}

fn write_ndjson(out: &mut dyn Write, val: &JsonValue) -> io::Result<()> {
    writeln!(out, "{}", val.to_json_string())?;
    out.flush()
}

fn make_ready_event(cfg: &HostConfig) -> JsonValue {
    let mut m = BTreeMap::new();
    m.insert("type".to_string(), JsonValue::String("ready".to_string()));
    m.insert(
        "version".to_string(),
        JsonValue::String("0.7.0".to_string()),
    );
    m.insert("pipe".to_string(), JsonValue::String(cfg.pipe_path.clone()));
    m.insert("readOnly".to_string(), JsonValue::Bool(cfg.read_only));
    m.insert("pollMs".to_string(), JsonValue::Number(cfg.poll_ms as f64));
    JsonValue::Object(m)
}

fn make_command_reply(
    id: Option<String>,
    ok: bool,
    code: Option<&str>,
    detail: Option<String>,
    extra: Option<(&str, JsonValue)>,
) -> JsonValue {
    let mut m = BTreeMap::new();
    m.insert(
        "type".to_string(),
        JsonValue::String("command.reply".to_string()),
    );
    if let Some(id_val) = id {
        m.insert("id".to_string(), JsonValue::String(id_val));
    }
    m.insert("ok".to_string(), JsonValue::Bool(ok));
    if let Some(c) = code {
        m.insert("code".to_string(), JsonValue::String(c.to_string()));
    }
    if let Some(d) = detail {
        m.insert("detail".to_string(), JsonValue::String(d));
    }
    if let Some((k, v)) = extra {
        m.insert(k.to_string(), v);
    }
    JsonValue::Object(m)
}

fn make_pipe_error_event(seq: u64, message: String) -> JsonValue {
    let mut m = BTreeMap::new();
    m.insert(
        "type".to_string(),
        JsonValue::String("pipe.error".to_string()),
    );
    m.insert("seq".to_string(), JsonValue::Number(seq as f64));
    m.insert(
        "code".to_string(),
        JsonValue::String("PIPE_UNAVAILABLE".to_string()),
    );
    m.insert("message".to_string(), JsonValue::String(message));
    JsonValue::Object(m)
}

fn make_idle_event(seq: u64, read_only: bool, latency_us: u64) -> JsonValue {
    let mut m = BTreeMap::new();
    m.insert(
        "type".to_string(),
        JsonValue::String("playback.idle".to_string()),
    );
    m.insert("seq".to_string(), JsonValue::Number(seq as f64));
    m.insert("readOnly".to_string(), JsonValue::Bool(read_only));
    m.insert(
        "latencyUs".to_string(),
        JsonValue::Number(latency_us as f64),
    );
    JsonValue::Object(m)
}

fn make_snapshot_event(
    seq: u64,
    changed: bool,
    read_only: bool,
    latency_us: u64,
    snap: &PlaybackSnapshot,
    widget_title: Option<String>,
    widget_playing: Option<bool>,
) -> JsonValue {
    let mut widget = BTreeMap::new();
    if let Some(t) = widget_title {
        widget.insert("title".to_string(), JsonValue::String(t));
    }
    if let Some(p) = widget_playing {
        widget.insert("playing".to_string(), JsonValue::Bool(p));
    }

    let mut m = BTreeMap::new();
    m.insert(
        "type".to_string(),
        JsonValue::String("playback.snapshot".to_string()),
    );
    m.insert("seq".to_string(), JsonValue::Number(seq as f64));
    m.insert("changed".to_string(), JsonValue::Bool(changed));
    m.insert("readOnly".to_string(), JsonValue::Bool(read_only));
    m.insert(
        "latencyUs".to_string(),
        JsonValue::Number(latency_us as f64),
    );
    m.insert("snapshot".to_string(), snapshot_to_json(snap));
    m.insert("widget".to_string(), JsonValue::Object(widget));
    JsonValue::Object(m)
}

/// Runs the `mesh host` NDJSON daemon on `stdout` / `stdin`.
pub fn run_host_daemon(cfg: HostConfig) -> Result<(), CliError> {
    let observer_mod =
        compile_embedded_module(OBSERVER_EXAMPLE_SRC, "windows_music_observer.mesh")?;
    let mini_player_mod =
        compile_embedded_module(MINI_PLAYER_EXAMPLE_SRC, "mini_player_widget.mesh")?;

    let fabric = EventFabric::new();
    let host_caps = if cfg.read_only {
        CapabilityPolicy::from_caps([Capability::MediaObserve, Capability::UiOverlay])
    } else {
        CapabilityPolicy::from_caps([
            Capability::MediaObserve,
            Capability::MediaControl,
            Capability::UiOverlay,
        ])
    };

    let router = Arc::new(MoodmHostRouter::new_pipe(
        fabric.clone(),
        cfg.pipe_path.clone(),
        host_caps,
    ));

    let mut runtime = MeshRuntime::new(Arc::new(fabric.clone()), Arc::clone(&router) as Arc<_>);
    runtime
        .load_module(
            "observer",
            observer_mod,
            CapabilityPolicy::from_caps([Capability::MediaObserve]),
            ResourceLimits::default(),
        )
        .map_err(|e| CliError::new(format!("failed to load observer.meshb: {e}")))?;

    let widget_caps = if cfg.read_only {
        CapabilityPolicy::from_caps([Capability::UiOverlay])
    } else {
        CapabilityPolicy::from_caps([Capability::UiOverlay, Capability::MediaControl])
    };
    runtime
        .load_module(
            "mini_player",
            mini_player_mod,
            widget_caps,
            ResourceLimits::default(),
        )
        .map_err(|e| CliError::new(format!("failed to load mini_player.meshb: {e}")))?;

    let _ = runtime.step_all();

    let stdout = io::stdout();
    let mut out = stdout.lock();
    write_ndjson(&mut out, &make_ready_event(&cfg))
        .map_err(|e| CliError::new(format!("failed to write ready event: {e}")))?;

    let mut read_only = cfg.read_only;
    let mut seq: u64 = 0;
    let mut last_fingerprint: Option<String> = None;
    let mut last_position_ms: u64 = 0;
    let mut last_was_idle = false;
    let mut last_error_msg: Option<String> = None;
    let mut last_snapshot: Option<PlaybackSnapshot> = None;

    let pipe_adapter: &PipeMediaAdapter = router
        .pipe_adapter()
        .ok_or_else(|| CliError::new("internal error: pipe adapter not initialized"))?;

    let poll_once = |runtime: &mut MeshRuntime,
                     out: &mut dyn Write,
                     seq: &mut u64,
                     last_fp: &mut Option<String>,
                     last_pos: &mut u64,
                     last_idle: &mut bool,
                     last_err: &mut Option<String>,
                     last_snap: &mut Option<PlaybackSnapshot>,
                     read_only_flag: bool,
                     force_emit: bool|
     -> io::Result<()> {
        let t0 = Instant::now();
        let poll_result = match pipe_adapter.poll_snapshot() {
            Err(mesh_windows::BridgeError::Pipe(mesh_windows::PipeError::PipeNotFound(_))) => {
                // Moodm.Agent recycles its NamedPipeServerStream instance after each request;
                // a brief 25ms retry avoids transient false negatives when Electron polls concurrently.
                thread::sleep(Duration::from_millis(25));
                pipe_adapter.poll_snapshot()
            }
            other => other,
        };
        match poll_result {
            Ok(Some(snap)) => {
                *last_err = None;
                *last_idle = false;
                let _ = runtime.step_all();
                let latency_us = t0.elapsed().as_micros() as u64;

                let fp = snapshot_fingerprint(&snap);
                let pos_delta = snap.position_ms.abs_diff(*last_pos);
                let metadata_changed = last_fp.as_deref() != Some(fp.as_str());
                let pos_tick = snap.state == PlaybackState::Playing && pos_delta >= 900;

                if force_emit || metadata_changed || pos_tick {
                    *seq += 1;
                    *last_fp = Some(fp);
                    *last_pos = snap.position_ms;
                    *last_snap = Some(snap.clone());

                    let widget_proj = runtime.project_widget("mini_player", "MiniPlayer").ok();
                    let w_title = widget_proj
                        .as_ref()
                        .and_then(|w| w.state.get("title").map(|v| format!("{v}")));
                    let w_playing =
                        widget_proj
                            .as_ref()
                            .and_then(|w| match w.state.get("playing") {
                                Some(mesh_core::Value::Bool(b)) => Some(*b),
                                _ => None,
                            });

                    write_ndjson(
                        out,
                        &make_snapshot_event(
                            *seq,
                            metadata_changed,
                            read_only_flag,
                            latency_us,
                            &snap,
                            w_title,
                            w_playing,
                        ),
                    )?;
                }
            }
            Ok(None) => {
                *last_err = None;
                let latency_us = t0.elapsed().as_micros() as u64;
                if force_emit || !*last_idle {
                    *seq += 1;
                    *last_idle = true;
                    *last_fp = None;
                    *last_snap = None;
                    write_ndjson(out, &make_idle_event(*seq, read_only_flag, latency_us))?;
                }
            }
            Err(err) => {
                let msg = err.to_string();
                if force_emit || last_err.as_deref() != Some(msg.as_str()) {
                    *seq += 1;
                    *last_err = Some(msg.clone());
                    write_ndjson(out, &make_pipe_error_event(*seq, msg))?;
                }
            }
        }
        Ok(())
    };

    if cfg.once {
        poll_once(
            &mut runtime,
            &mut out,
            &mut seq,
            &mut last_fingerprint,
            &mut last_position_ms,
            &mut last_was_idle,
            &mut last_error_msg,
            &mut last_snapshot,
            read_only,
            true,
        )
        .map_err(|e| CliError::new(format!("stdout write failed: {e}")))?;
        return Ok(());
    }

    // Spawn bounded non-blocking stdin reader thread for strict allowlist commands.
    // Bounds both per-line memory (`MAX_STDIN_LINE_BYTES = 2048`) and queued commands (`64`).
    let (tx, rx) =
        mpsc::sync_channel::<Result<HostCommand, (Option<String>, &'static str, String)>>(64);
    let stdin_closed = Arc::new(AtomicBool::new(false));
    let stdin_closed_bg = Arc::clone(&stdin_closed);

    thread::spawn(move || {
        let stdin = io::stdin();
        let mut reader = stdin.lock();
        loop {
            match read_bounded_stdin_line(&mut reader, 2048) {
                Ok(None) => break,
                Ok(Some(Ok(line))) => {
                    if line.trim().is_empty() {
                        continue;
                    }
                    if tx.send(parse_host_command(&line)).is_err() {
                        break;
                    }
                }
                Ok(Some(Err(too_large_err))) => {
                    if tx.send(Err(too_large_err)).is_err() {
                        break;
                    }
                }
                Err(_) => break,
            }
        }
        stdin_closed_bg.store(true, Ordering::Relaxed);
    });

    // Initial poll immediately on startup.
    let _ = poll_once(
        &mut runtime,
        &mut out,
        &mut seq,
        &mut last_fingerprint,
        &mut last_position_ms,
        &mut last_was_idle,
        &mut last_error_msg,
        &mut last_snapshot,
        read_only,
        true,
    );

    let poll_interval = Duration::from_millis(cfg.poll_ms);
    let mut last_poll = Instant::now();

    loop {
        let wait = poll_interval.saturating_sub(last_poll.elapsed());
        match rx.recv_timeout(wait) {
            Ok(Ok(HostCommand::Ping { id })) => {
                let mut info = BTreeMap::new();
                info.insert("readOnly".to_string(), JsonValue::Bool(read_only));
                info.insert("seq".to_string(), JsonValue::Number(seq as f64));
                if write_ndjson(
                    &mut out,
                    &make_command_reply(
                        id,
                        true,
                        Some("PONG"),
                        None,
                        Some(("state", JsonValue::Object(info))),
                    ),
                )
                .is_err()
                {
                    break;
                }
            }
            Ok(Ok(HostCommand::Snapshot { id })) => {
                if poll_once(
                    &mut runtime,
                    &mut out,
                    &mut seq,
                    &mut last_fingerprint,
                    &mut last_position_ms,
                    &mut last_was_idle,
                    &mut last_error_msg,
                    &mut last_snapshot,
                    read_only,
                    true,
                )
                .is_err()
                {
                    break;
                }
                last_poll = Instant::now();
                let snap_val = last_snapshot
                    .as_ref()
                    .map(snapshot_to_json)
                    .unwrap_or(JsonValue::Null);
                if write_ndjson(
                    &mut out,
                    &make_command_reply(id, true, Some("OK"), None, Some(("snapshot", snap_val))),
                )
                .is_err()
                {
                    break;
                }
            }
            Ok(Ok(HostCommand::SetReadOnly { id, value })) => {
                if cfg.read_only && !value {
                    if write_ndjson(
                        &mut out,
                        &make_command_reply(
                            id,
                            false,
                            Some("READ_ONLY_MODE"),
                            Some(
                                "cannot disable read-only mode when MESH host was started with --read-only"
                                    .to_string(),
                            ),
                            Some(("readOnly", JsonValue::Bool(true))),
                        ),
                    )
                    .is_err()
                    {
                        break;
                    }
                    continue;
                }
                read_only = value;
                if write_ndjson(
                    &mut out,
                    &make_command_reply(
                        id,
                        true,
                        Some("OK"),
                        Some(format!("readOnly set to {read_only}")),
                        Some(("readOnly", JsonValue::Bool(read_only))),
                    ),
                )
                .is_err()
                {
                    break;
                }
            }
            Ok(Ok(HostCommand::Control { id, action })) => {
                if read_only {
                    if write_ndjson(
                        &mut out,
                        &make_command_reply(
                            id,
                            false,
                            Some("READ_ONLY_MODE"),
                            Some(
                                "media controls are disabled while MESH host is in read-only mode"
                                    .to_string(),
                            ),
                            None,
                        ),
                    )
                    .is_err()
                    {
                        break;
                    }
                    continue;
                }

                match pipe_adapter.dispatch_control(action) {
                    Ok(outcome) => {
                        let _ = runtime.step_all();
                        if write_ndjson(
                            &mut out,
                            &make_command_reply(
                                id,
                                outcome.accepted,
                                Some(if outcome.accepted { "OK" } else { "REJECTED" }),
                                Some(outcome.detail),
                                None,
                            ),
                        )
                        .is_err()
                        {
                            break;
                        }
                    }
                    Err(e) => {
                        if write_ndjson(
                            &mut out,
                            &make_command_reply(
                                id,
                                false,
                                Some("CONTROL_FAILED"),
                                Some(e.to_string()),
                                None,
                            ),
                        )
                        .is_err()
                        {
                            break;
                        }
                    }
                }
            }
            Ok(Ok(HostCommand::Shutdown { id })) => {
                let _ = write_ndjson(
                    &mut out,
                    &make_command_reply(id, true, Some("SHUTTING_DOWN"), None, None),
                );
                break;
            }
            Ok(Err((id, code, msg))) => {
                if write_ndjson(
                    &mut out,
                    &make_command_reply(id, false, Some(code), Some(msg), None),
                )
                .is_err()
                {
                    break;
                }
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                if stdin_closed.load(Ordering::Relaxed) {
                    break;
                }
            }
        }

        if last_poll.elapsed() >= poll_interval {
            if poll_once(
                &mut runtime,
                &mut out,
                &mut seq,
                &mut last_fingerprint,
                &mut last_position_ms,
                &mut last_was_idle,
                &mut last_error_msg,
                &mut last_snapshot,
                read_only,
                false,
            )
            .is_err()
            {
                break;
            }
            last_poll = Instant::now();
        }
    }

    Ok(())
}

/// Structured command rejection tuple `(request_id, error_code, detail_message)`.
pub type HostCommandReject = (Option<String>, &'static str, String);

/// Reads at most `max_bytes` per line from `reader` without allocating unbounded memory
/// when an untrusted stream sends megabytes without a newline (`MESH-HOST-001`).
pub fn read_bounded_stdin_line<R: BufRead>(
    reader: &mut R,
    max_bytes: usize,
) -> io::Result<Option<Result<String, HostCommandReject>>> {
    let mut buf: Vec<u8> = Vec::new();
    let mut overflowed = false;

    loop {
        let available = reader.fill_buf()?;
        if available.is_empty() {
            if buf.is_empty() && !overflowed {
                return Ok(None);
            }
            break;
        }

        if let Some(nl_pos) = available.iter().position(|&b| b == b'\n') {
            if !overflowed {
                if buf.len() + nl_pos <= max_bytes {
                    buf.extend_from_slice(&available[..nl_pos]);
                } else {
                    overflowed = true;
                    buf.clear();
                }
            }
            reader.consume(nl_pos + 1);
            break;
        } else {
            let chunk_len = available.len();
            if !overflowed {
                if buf.len() + chunk_len <= max_bytes {
                    buf.extend_from_slice(available);
                } else {
                    overflowed = true;
                    buf.clear();
                }
            }
            reader.consume(chunk_len);
        }
    }

    if overflowed {
        return Ok(Some(Err((
            None,
            "COMMAND_TOO_LARGE",
            format!("command line exceeds {max_bytes} byte safety limit"),
        ))));
    }

    if buf.last() == Some(&b'\r') {
        buf.pop();
    }

    match String::from_utf8(buf) {
        Ok(s) => Ok(Some(Ok(s))),
        Err(_) => Ok(Some(Err((
            None,
            "INVALID_UTF8",
            "command line contains invalid UTF-8".to_string(),
        )))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_host_command_enforces_strict_allowlist() {
        assert_eq!(
            parse_host_command(r#"{"cmd":"ping","id":"1"}"#).unwrap(),
            HostCommand::Ping {
                id: Some("1".to_string())
            }
        );
        assert_eq!(
            parse_host_command(r#"{"cmd":"control","action":"toggle","id":"2"}"#).unwrap(),
            HostCommand::Control {
                id: Some("2".to_string()),
                action: ControlAction::Toggle
            }
        );
        assert_eq!(
            parse_host_command(r#"{"cmd":"setReadOnly","value":true}"#).unwrap(),
            HostCommand::SetReadOnly {
                id: None,
                value: true
            }
        );

        let err = parse_host_command(r#"{"cmd":"exec","shell":"calc.exe"}"#).unwrap_err();
        assert_eq!(err.1, "COMMAND_NOT_ALLOWED");

        let bad_act = parse_host_command(r#"{"cmd":"control","action":"deleteDb"}"#).unwrap_err();
        assert_eq!(bad_act.1, "INVALID_ACTION");
    }

    #[test]
    fn host_args_default_to_read_only_and_clamp_poll_ms() {
        let cfg = parse_host_args(&[]).unwrap();
        assert!(cfg.read_only);
        assert_eq!(cfg.poll_ms, 500);
        assert!(!cfg.once);

        let cfg2 = parse_host_args(&[
            "--pipe".to_string(),
            "TestPipe".to_string(),
            "--poll-ms".to_string(),
            "10".to_string(),
            "--once".to_string(),
        ])
        .unwrap();
        assert_eq!(cfg2.pipe_path, r"\\.\pipe\TestPipe");
        assert!(cfg2.read_only);
        assert_eq!(cfg2.poll_ms, 100);
        assert!(cfg2.once);
    }
}
