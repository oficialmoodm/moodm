//! Opaque-box E2E test harness for MOODM MESH (0.1–0.6).
//!
//! Uses only `std` and `mesh-core` public domain contracts — zero internal
//! compiler, bytecode, fabric, VM, Windows, or intelligence internals.

use std::env;
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

pub use mesh_core::{
    compute_track_id, sha256_hex, sha256_hex_upper, Capability, Diagnostic, EventEnvelope,
    JsonValue, PlaybackSnapshot, PlaybackState, Priority, Severity, Span, Type, Value,
};

static COUNTER: AtomicU64 = AtomicU64::new(1);
static CLI_BINS: OnceLock<(PathBuf, PathBuf)> = OnceLock::new();

/// Unique temporary directory per test case, cleaned up automatically on drop.
pub struct TestDir {
    path: PathBuf,
}

impl TestDir {
    pub fn new(prefix: &str) -> Self {
        let id = COUNTER.fetch_add(1, Ordering::Relaxed);
        let pid = std::process::id();
        let path = env::temp_dir().join(format!("mesh_e2e_{prefix}_{pid}_{id}"));
        fs::create_dir_all(&path).expect("create isolated temp dir");
        Self { path }
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn file(&self, name: &str) -> PathBuf {
        self.path.join(name)
    }

    pub fn write_file(&self, name: &str, content: &str) -> PathBuf {
        let p = self.file(name);
        if let Some(parent) = p.parent() {
            fs::create_dir_all(parent).expect("create parent dirs");
        }
        fs::write(&p, content).expect("write temp fixture file");
        p
    }

    pub fn write_bytes(&self, name: &str, bytes: &[u8]) -> PathBuf {
        let p = self.file(name);
        if let Some(parent) = p.parent() {
            fs::create_dir_all(parent).expect("create parent dirs");
        }
        fs::write(&p, bytes).expect("write temp binary file");
        p
    }
}

impl Drop for TestDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

#[derive(Debug, Clone)]
pub struct CliOutput {
    pub status_code: Option<i32>,
    pub success: bool,
    pub stdout: String,
    pub stderr: String,
}

impl CliOutput {
    pub fn combined(&self) -> String {
        format!("{}\n{}", self.stdout, self.stderr)
    }
}

pub fn mesh_workspace_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .and_then(|p| p.parent())
        .expect("mesh-e2e lives at mesh/crates/mesh-e2e")
        .to_path_buf()
}

pub fn ensure_cli_bins() -> &'static (PathBuf, PathBuf) {
    CLI_BINS.get_or_init(|| {
        if let (Some(m), Some(mc)) = (
            option_env!("CARGO_BIN_EXE_mesh"),
            option_env!("CARGO_BIN_EXE_meshc"),
        ) {
            return (PathBuf::from(m), PathBuf::from(mc));
        }

        let root = mesh_workspace_root();
        let manifest = root.join("Cargo.toml");
        let exe_dir = env::current_exe()
            .expect("locate current test executable")
            .parent()
            .and_then(|p| {
                if p.ends_with("deps") {
                    p.parent()
                } else {
                    Some(p)
                }
            })
            .expect("locate target profile dir")
            .to_path_buf();

        let mut cmd = Command::new("cargo");
        cmd.args([
            "build",
            "--manifest-path",
            manifest.to_string_lossy().as_ref(),
            "-p",
            "mesh-cli",
            "--bins",
            "--offline",
        ]);
        if let Some(target_root) = exe_dir.parent() {
            cmd.arg("--target-dir").arg(target_root);
        }
        if !cfg!(debug_assertions) {
            cmd.arg("--release");
        }
        let status = cmd.status().expect("invoke cargo build for mesh-cli bins");
        assert!(
            status.success(),
            "cargo build -p mesh-cli --bins --offline failed"
        );

        let ext = env::consts::EXE_EXTENSION;
        let mesh_name = if ext.is_empty() {
            "mesh".to_string()
        } else {
            format!("mesh.{ext}")
        };
        let meshc_name = if ext.is_empty() {
            "meshc".to_string()
        } else {
            format!("meshc.{ext}")
        };

        let mesh_bin = exe_dir.join(mesh_name);
        let meshc_bin = exe_dir.join(meshc_name);
        assert!(
            mesh_bin.exists(),
            "missing mesh binary at {}",
            mesh_bin.display()
        );
        assert!(
            meshc_bin.exists(),
            "missing meshc binary at {}",
            meshc_bin.display()
        );
        (mesh_bin, meshc_bin)
    })
}

fn run_bin(bin: &Path, args: &[&str]) -> CliOutput {
    let out = Command::new(bin)
        .args(args)
        .current_dir(mesh_workspace_root())
        .output()
        .expect("spawn CLI binary");
    CliOutput {
        status_code: out.status.code(),
        success: out.status.success(),
        stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
    }
}

pub fn run_mesh(args: &[&str]) -> CliOutput {
    let (mesh_bin, _) = ensure_cli_bins();
    run_bin(mesh_bin, args)
}

pub fn run_meshc(args: &[&str]) -> CliOutput {
    let (_, meshc_bin) = ensure_cli_bins();
    run_bin(meshc_bin, args)
}

pub fn meshc_check(input: &Path) -> CliOutput {
    run_meshc(&["check", input.to_string_lossy().as_ref()])
}

pub fn meshc_compile(input: &Path, output: Option<&Path>) -> CliOutput {
    let in_s = input.to_string_lossy();
    match output {
        Some(out) => run_meshc(&[
            "compile",
            in_s.as_ref(),
            "-o",
            out.to_string_lossy().as_ref(),
        ]),
        None => run_meshc(&["compile", in_s.as_ref()]),
    }
}

pub fn meshc_inspect(input: &Path) -> CliOutput {
    run_meshc(&["inspect", input.to_string_lossy().as_ref()])
}

pub fn meshc_disasm(input: &Path) -> CliOutput {
    run_meshc(&["disasm", input.to_string_lossy().as_ref()])
}

pub fn mesh_run(input: &Path, grant: Option<&str>, fuel: Option<u64>) -> CliOutput {
    let in_s = input.to_string_lossy().into_owned();
    let mut args = vec!["run".to_string(), in_s];
    if let Some(g) = grant {
        args.push("--grant".to_string());
        args.push(g.to_string());
    }
    if let Some(f) = fuel {
        args.push("--fuel".to_string());
        args.push(f.to_string());
    }
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    run_mesh(&refs)
}

pub fn mesh_e2e(pipe: Option<&str>) -> CliOutput {
    match pipe {
        Some(p) => run_mesh(&["e2e", "--pipe", p]),
        None => run_mesh(&["e2e"]),
    }
}

pub fn mesh_bench(events: Option<usize>) -> CliOutput {
    match events {
        Some(n) => {
            let s = n.to_string();
            run_mesh(&["bench", "--events", &s])
        }
        None => run_mesh(&["bench"]),
    }
}

pub fn assert_no_panic(out: &CliOutput, context: &str) {
    assert!(
        out.status_code.is_some(),
        "{context}: process terminated by signal/abort; stderr={}",
        out.stderr
    );
    assert!(
        !out.stderr.contains("panicked at"),
        "{context}: CLI panicked unexpectedly: {}",
        out.stderr
    );
}

/// Extracts `p95` latency in milliseconds from `mesh bench` output.
pub fn parse_bench_p95_ms(stdout: &str) -> Option<f64> {
    for line in stdout.lines() {
        let lower = line.to_ascii_lowercase();
        if let Some(idx) = lower.find("p95") {
            let tail = &line[idx + 3..];
            let mut num = String::new();
            let mut started = false;
            for ch in tail.chars() {
                if ch.is_ascii_digit() || (ch == '.' && started) {
                    started = true;
                    num.push(ch);
                } else if started {
                    break;
                }
            }
            if let Ok(val) = num.parse::<f64>() {
                return Some(val);
            }
        }
    }
    None
}

/// Canonical `.mesh` source for the Windows Music Observer prototype.
pub fn sample_windows_observer_mesh() -> &'static str {
    r#"
module moodm.windows_observer

use windows
use music

capability media.observe

stream activeSource: String = "none"

fn toTrack(ev: SessionEvent) -> Track {
    let id = music.computeTrackId(ev.title, ev.artist, ev.album)
    Track {
        id: id,
        title: ev.title,
        artist: ev.artist,
        album: ev.album,
        durationMs: ev.durationMs
    }
}

on windows.sessionChanged(ev: SessionEvent) {
    let track = toTrack(ev)
    emit music.trackChanged(track)
    let playback = PlaybackEvent {
        sourceId: ev.sourceId,
        sessionId: ev.sessionId,
        sessionEpoch: ev.sessionEpoch,
        track: track,
        state: ev.state,
        positionMs: ev.positionMs,
        durationMs: ev.durationMs,
        rate: 1.0
    }
    emit music.playbackChanged(playback)
}
"#
}

/// Canonical `.mesh` source for the MiniPlayer declarative widget prototype.
pub fn sample_mini_player_mesh() -> &'static str {
    r#"
module moodm.mini_player

use music
use widgets

capability ui.overlay
capability media.control

fn togglePlayback() -> Bool {
    music.togglePlayback()
}

widget MiniPlayer {
    size: (320, 120),
    position: (24, 24),
    alwaysOnTop: true,
    state {
        title: String = "No track",
        artist: String = "",
        coverUrl: String = "",
        playing: Bool = false
    }
    view {
        cover(source: state.coverUrl, size: 64)
        text(value: state.title, role: "title")
        text(value: state.artist, role: "subtitle")
        button(label: "Play/Pause", onClick: togglePlayback())
    }
}

on music.playbackChanged(ev: PlaybackEvent) {
    state.title = ev.track.title
    state.artist = ev.track.artist
    state.playing = ev.state == "Playing"
    widgets.render("MiniPlayer")
}
"#
}

/// Canonical `.mesh` source for the Pulse / History / Intelligence prototype.
pub fn sample_pulse_intelligence_mesh() -> &'static str {
    r#"
module moodm.pulse_history

use music
use intelligence

capability history.write
capability analysis.read
capability lyrics.read

record InsightSnapshot {
    mood: String,
    bpm: Float,
    lyricCount: Int
}

fn inspectTrack(trackId: String) -> InsightSnapshot {
    let pulse = intelligence.queryPulse(30)
    let ut = intelligence.queryUndertone(trackId)
    let lyrics = intelligence.queryLyrics(trackId)
    let bpmVal = if isSome(ut) { 120.0 } else { 0.0 }
    InsightSnapshot {
        mood: pulse.dominantMood,
        bpm: bpmVal,
        lyricCount: len(lyrics)
    }
}

on music.listenQualified(rec: ListenRecord) {
    let saved = intelligence.recordListen(rec)
    if saved {
        let pulse = intelligence.queryPulse(7)
        emit intelligence.pulseUpdated(pulse)
    }
}
"#
}

/// Configuration for isolated `Moodm.Agent` named pipe protocol simulation.
#[derive(Debug, Clone)]
pub struct MockPipeBehavior {
    pub toggle_response: String,
    pub next_response: String,
    pub prev_response: String,
    pub source_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub state_code: i64,
    pub position_ms: i64,
    pub duration_ms: i64,
    pub tracking: bool,
    pub qualified_plays: i64,
    pub total_listened_ms: i64,
}

impl Default for MockPipeBehavior {
    fn default() -> Self {
        Self {
            toggle_response: "ok".to_string(),
            next_response: "ok".to_string(),
            prev_response: "ok".to_string(),
            source_id: "Spotify.exe".to_string(),
            title: "Midnight City".to_string(),
            artist: "M83".to_string(),
            album: "Hurry Up, We're Dreaming".to_string(),
            state_code: 2, // Playing
            position_ms: 45_000,
            duration_ms: 243_000,
            tracking: true,
            qualified_plays: 1,
            total_listened_ms: 45_000,
        }
    }
}

/// Isolated test-only named pipe server speaking exact `Moodm.Agent` CRLF framing.
/// Uses `\\.\pipe\Moodm-Mesh-Test-...` and never touches `%LOCALAPPDATA%\Moodm` or `moodm.db`.
pub struct MockMoodmAgentPipe {
    pipe_name: String,
    full_path: String,
    commands: Arc<Mutex<Vec<String>>>,
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl MockMoodmAgentPipe {
    pub fn pipe_name(&self) -> &str {
        &self.pipe_name
    }

    pub fn full_path(&self) -> &str {
        &self.full_path
    }

    pub fn received_commands(&self) -> Vec<String> {
        self.commands.lock().expect("commands lock").clone()
    }

    #[cfg(windows)]
    pub fn start(prefix: &str, behavior: MockPipeBehavior) -> Self {
        let id = COUNTER.fetch_add(1, Ordering::Relaxed);
        let pipe_name = format!("Moodm-Mesh-Test-{prefix}-{}-{id}", std::process::id());
        let full_path = format!(r"\\.\pipe\{pipe_name}");
        let commands = Arc::new(Mutex::new(Vec::new()));
        let stop = Arc::new(AtomicBool::new(false));

        let ready = Arc::new(AtomicBool::new(false));
        let full_path_t = full_path.clone();
        let commands_t = Arc::clone(&commands);
        let stop_t = Arc::clone(&stop);
        let ready_t = Arc::clone(&ready);

        let thread = thread::spawn(move || {
            win_pipe::run_server(&full_path_t, behavior, commands_t, stop_t, ready_t);
        });

        let deadline = Instant::now() + Duration::from_secs(3);
        while !ready.load(Ordering::Acquire) && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(5));
        }

        Self {
            pipe_name,
            full_path,
            commands,
            stop,
            thread: Some(thread),
        }
    }

    #[cfg(not(windows))]
    pub fn start(prefix: &str, _behavior: MockPipeBehavior) -> Self {
        let id = COUNTER.fetch_add(1, Ordering::Relaxed);
        let pipe_name = format!("Moodm-Mesh-Test-{prefix}-{}-{id}", std::process::id());
        let full_path = format!(r"\\.\pipe\{pipe_name}");
        Self {
            pipe_name,
            full_path,
            commands: Arc::new(Mutex::new(Vec::new())),
            stop: Arc::new(AtomicBool::new(false)),
            thread: None,
        }
    }
}

impl Drop for MockMoodmAgentPipe {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        #[cfg(windows)]
        {
            let _ = fs::OpenOptions::new()
                .read(true)
                .write(true)
                .open(&self.full_path);
        }
        if let Some(handle) = self.thread.take() {
            let _ = handle.join();
        }
    }
}

/// Sends a single line command to an isolated test named pipe and returns the raw line response.
pub fn send_pipe_command_raw(pipe_path: &str, command: &str) -> Result<String, String> {
    let deadline = Instant::now() + Duration::from_millis(500);
    let mut file = loop {
        match fs::OpenOptions::new()
            .read(true)
            .write(true)
            .open(pipe_path)
        {
            Ok(f) => break f,
            Err(e) if e.raw_os_error() == Some(231) && Instant::now() < deadline => {
                thread::sleep(Duration::from_millis(2));
            }
            Err(e) => return Err(format!("open pipe failed: {e}")),
        }
    };
    file.write_all(command.as_bytes())
        .and_then(|_| file.write_all(b"\n"))
        .and_then(|_| file.flush())
        .map_err(|e| format!("write pipe failed: {e}"))?;

    let mut reader = BufReader::new(file);
    let mut line = String::new();
    let n = reader
        .read_line(&mut line)
        .map_err(|e| format!("read pipe failed: {e}"))?;
    if n == 0 {
        return Err("EOF without response line".to_string());
    }
    Ok(line)
}

fn build_dashboard_json(behavior: &MockPipeBehavior, tracking: bool) -> String {
    let track_id = compute_track_id(&behavior.title, &behavior.artist, &behavior.album);
    let playback_str = match behavior.state_code {
        2 => "Playing",
        1 => "Paused",
        _ => "Stopped",
    };
    let status_str = if tracking {
        "Detectando · guardado local"
    } else {
        "Seguimiento pausado"
    };
    let mut observed = std::collections::BTreeMap::new();
    observed.insert(
        "Source".into(),
        JsonValue::String(behavior.source_id.clone()),
    );
    observed.insert(
        "SessionKey".into(),
        JsonValue::String(behavior.source_id.clone()),
    );
    observed.insert("Title".into(), JsonValue::String(behavior.title.clone()));
    observed.insert("Artist".into(), JsonValue::String(behavior.artist.clone()));
    observed.insert("Album".into(), JsonValue::String(behavior.album.clone()));
    observed.insert(
        "State".into(),
        JsonValue::Number(behavior.state_code as f64),
    );
    observed.insert(
        "PositionMs".into(),
        JsonValue::Number(behavior.position_ms as f64),
    );
    observed.insert(
        "DurationMs".into(),
        JsonValue::Number(behavior.duration_ms as f64),
    );
    observed.insert(
        "Utc".into(),
        JsonValue::String("2026-11-23T20:00:00.0000000+00:00".into()),
    );
    observed.insert("ClockMs".into(), JsonValue::Number(12345.67));
    observed.insert("ArtworkPath".into(), JsonValue::Null);
    observed.insert("Genres".into(), JsonValue::Array(Vec::new()));
    observed.insert("TrackId".into(), JsonValue::String(track_id));

    let mut snap = std::collections::BTreeMap::new();
    snap.insert("Tracking".into(), JsonValue::Bool(tracking));
    snap.insert("Status".into(), JsonValue::String(status_str.into()));
    snap.insert("Playback".into(), JsonValue::String(playback_str.into()));
    snap.insert("Current".into(), JsonValue::Null);
    snap.insert("History".into(), JsonValue::Array(Vec::new()));
    snap.insert(
        "TotalListenedMs".into(),
        JsonValue::Number(behavior.total_listened_ms as f64),
    );
    snap.insert(
        "QualifiedPlays".into(),
        JsonValue::Number(behavior.qualified_plays as f64),
    );
    snap.insert("PendingSync".into(), JsonValue::Number(0.0));
    snap.insert(
        "DatabasePath".into(),
        JsonValue::String("in-memory-test-only".into()),
    );
    snap.insert("Observed".into(), JsonValue::Object(observed));

    JsonValue::Object(snap).to_json_string()
}

#[cfg(windows)]
mod win_pipe {
    use super::{build_dashboard_json, MockPipeBehavior};
    use std::ffi::c_void;
    use std::ptr;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex};

    const PIPE_ACCESS_DUPLEX: u32 = 0x0000_0003;
    const PIPE_TYPE_BYTE: u32 = 0x0000_0000;
    const PIPE_READMODE_BYTE: u32 = 0x0000_0000;
    const PIPE_WAIT: u32 = 0x0000_0000;
    const INVALID_HANDLE_VALUE: isize = -1;
    const ERROR_PIPE_CONNECTED: u32 = 535;

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateNamedPipeW(
            lp_name: *const u16,
            dw_open_mode: u32,
            dw_pipe_mode: u32,
            n_max_instances: u32,
            n_out_buffer_size: u32,
            n_in_buffer_size: u32,
            n_default_time_out: u32,
            lp_security_attributes: *mut c_void,
        ) -> isize;
        fn ConnectNamedPipe(h_named_pipe: isize, lp_overlapped: *mut c_void) -> i32;
        fn DisconnectNamedPipe(h_named_pipe: isize) -> i32;
        fn ReadFile(
            h_file: isize,
            lp_buffer: *mut u8,
            n_number_of_bytes_to_read: u32,
            lp_number_of_bytes_read: *mut u32,
            lp_overlapped: *mut c_void,
        ) -> i32;
        fn WriteFile(
            h_file: isize,
            lp_buffer: *const u8,
            n_number_of_bytes_to_write: u32,
            lp_number_of_bytes_written: *mut u32,
            lp_overlapped: *mut c_void,
        ) -> i32;
        fn FlushFileBuffers(h_file: isize) -> i32;
        fn CloseHandle(h_object: isize) -> i32;
        fn GetLastError() -> u32;
    }

    pub fn run_server(
        full_path: &str,
        behavior: MockPipeBehavior,
        commands: Arc<Mutex<Vec<String>>>,
        stop: Arc<AtomicBool>,
        ready: Arc<AtomicBool>,
    ) {
        let mut wide: Vec<u16> = full_path.encode_utf16().collect();
        wide.push(0);
        let mut tracking = behavior.tracking;

        let handle = unsafe {
            CreateNamedPipeW(
                wide.as_ptr(),
                PIPE_ACCESS_DUPLEX,
                PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT,
                1,
                65536,
                65536,
                0,
                ptr::null_mut(),
            )
        };
        ready.store(true, Ordering::Release);
        if handle == INVALID_HANDLE_VALUE {
            return;
        }

        while !stop.load(Ordering::Acquire) {
            let connected = unsafe { ConnectNamedPipe(handle, ptr::null_mut()) };
            let err = unsafe { GetLastError() };
            if connected == 0 && err != ERROR_PIPE_CONNECTED {
                unsafe {
                    DisconnectNamedPipe(handle);
                }
                continue;
            }

            if stop.load(Ordering::Acquire) {
                unsafe {
                    DisconnectNamedPipe(handle);
                }
                break;
            }

            let mut line_bytes = Vec::new();
            let mut buf = [0u8; 512];
            loop {
                let mut read = 0u32;
                let ok = unsafe {
                    ReadFile(
                        handle,
                        buf.as_mut_ptr(),
                        buf.len() as u32,
                        &mut read,
                        ptr::null_mut(),
                    )
                };
                if ok == 0 || read == 0 {
                    break;
                }
                line_bytes.extend_from_slice(&buf[..read as usize]);
                if line_bytes.contains(&b'\n') || line_bytes.len() > 1024 {
                    break;
                }
            }

            let raw_cmd = String::from_utf8_lossy(&line_bytes);
            let cmd = raw_cmd.trim_end_matches(['\r', '\n']);

            // Mirror Moodm.Agent Program.cs:31: commands > 256 chars close without reply.
            if !cmd.is_empty() && cmd.chars().count() <= 256 {
                commands
                    .lock()
                    .expect("commands lock")
                    .push(cmd.to_string());
                let resp = match cmd {
                    "status" => build_dashboard_json(&behavior, tracking),
                    "pause-tracking" => {
                        tracking = false;
                        build_dashboard_json(&behavior, tracking)
                    }
                    "resume-tracking" => {
                        tracking = true;
                        build_dashboard_json(&behavior, tracking)
                    }
                    "media:toggle" => behavior.toggle_response.clone(),
                    "media:next" => behavior.next_response.clone(),
                    "media:previous" => behavior.prev_response.clone(),
                    other if other.starts_with("media:") => "unavailable".to_string(),
                    "stop" => {
                        stop.store(true, Ordering::Release);
                        build_dashboard_json(&behavior, tracking)
                    }
                    _ => r#"{"error":"Unknown command"}"#.to_string(),
                };
                let wire = format!("{resp}\r\n");
                let mut written = 0u32;
                unsafe {
                    WriteFile(
                        handle,
                        wire.as_ptr(),
                        wire.len() as u32,
                        &mut written,
                        ptr::null_mut(),
                    );
                    FlushFileBuffers(handle);
                }
            }

            unsafe {
                DisconnectNamedPipe(handle);
            }
        }

        unsafe {
            CloseHandle(handle);
        }
    }
}
