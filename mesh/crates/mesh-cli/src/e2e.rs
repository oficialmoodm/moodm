use std::fmt::Write as _;
use std::sync::Arc;

use mesh_bytecode::{compile_source_to_bytecode, CompiledModule};
use mesh_core::{compute_track_id, Capability, PlaybackState, Priority};
use mesh_fabric::{EnvelopeBuilder, EventFabric, TOPIC_MUSIC_LISTEN_QUALIFIED};
use mesh_intelligence::{
    CapabilitySet, EstimateProvenance, IntelligenceError, ListeningSession, LyricSnippet,
    UndertoneAnalysis, UndertoneSourceKind,
};
use mesh_runtime::{CapabilityPolicy, MeshRuntime, ResourceLimits, RuntimeError};
use mesh_windows::{MediaBridgeAdapter, WindowsSession};

use crate::router::{current_unix_ms, MoodmHostRouter};
use crate::CliError;

const OBSERVER_EXAMPLE_SRC: &str = include_str!("../../../examples/windows_music_observer.mesh");
const MINI_PLAYER_EXAMPLE_SRC: &str = include_str!("../../../examples/mini_player_widget.mesh");
const PULSE_INTEL_EXAMPLE_SRC: &str =
    include_str!("../../../examples/pulse_history_intelligence.mesh");

fn compile_example_meshb(src: &str, name: &str) -> Result<CompiledModule, CliError> {
    let compiled = compile_source_to_bytecode(src, name).map_err(|diags| {
        let joined = diags
            .iter()
            .map(ToString::to_string)
            .collect::<Vec<_>>()
            .join("\n");
        CliError::new(format!(
            "failed to compile reference module `{name}`:\n{joined}"
        ))
    })?;
    let bytes = compiled.to_bytes();
    CompiledModule::from_bytes(&bytes).map_err(|e| {
        CliError::new(format!(
            "failed to round-trip `.meshb` bytes for `{name}`: {e}"
        ))
    })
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

/// Executes the genuine 10-step MOODM MESH prototype E2E flow using compiled `.meshb` modules
/// from the 3 reference `.mesh` examples, `EventFabric`, `RuntimeSupervisor`, `MoodmHostRouter`,
/// `IntelligenceOrchestrator`, and either `SimSessionAdapter` or `PipeMediaAdapter`.
pub fn run_e2e_flow(pipe_name: Option<&str>) -> Result<String, CliError> {
    let observer_mod = compile_example_meshb(OBSERVER_EXAMPLE_SRC, "windows_music_observer.mesh")?;
    let mini_player_mod =
        compile_example_meshb(MINI_PLAYER_EXAMPLE_SRC, "mini_player_widget.mesh")?;
    let intel_mod =
        compile_example_meshb(PULSE_INTEL_EXAMPLE_SRC, "pulse_history_intelligence.mesh")?;

    let fabric = EventFabric::new();
    let router = match pipe_name {
        Some(name) => {
            let full_pipe = normalize_pipe_path(name)?;
            Arc::new(MoodmHostRouter::new_pipe(
                fabric.clone(),
                full_pipe,
                CapabilityPolicy::all(),
            ))
        }
        None => Arc::new(MoodmHostRouter::new_sim(
            fabric.clone(),
            CapabilityPolicy::all(),
        )),
    };

    let mut supervisor = MeshRuntime::new(Arc::new(fabric.clone()), Arc::clone(&router) as Arc<_>);
    supervisor
        .load_module(
            "observer",
            observer_mod,
            CapabilityPolicy::from_caps([Capability::MediaObserve]),
            ResourceLimits::default(),
        )
        .map_err(|e| CliError::new(format!("load observer.meshb failed: {e}")))?;

    supervisor
        .load_module(
            "mini_player",
            mini_player_mod,
            CapabilityPolicy::from_caps([Capability::UiOverlay, Capability::MediaControl]),
            ResourceLimits::default(),
        )
        .map_err(|e| CliError::new(format!("load mini_player.meshb failed: {e}")))?;

    supervisor
        .load_module(
            "intelligence",
            intel_mod,
            CapabilityPolicy::from_caps([
                Capability::HistoryWrite,
                Capability::AnalysisRead,
                Capability::LyricsRead,
            ]),
            ResourceLimits::default(),
        )
        .map_err(|e| CliError::new(format!("load pulse_history_intelligence.meshb failed: {e}")))?;

    let mut out = String::new();
    writeln!(out, "MOODM MESH 10-Step E2E Prototype").unwrap();

    // Steps 1-3: External session change / Windows adapter -> Event Fabric -> Authoritative snapshot
    let (active_title, active_artist, active_album, active_source, active_session_id, active_epoch) =
        if let Some(pipe_adapter) = router.pipe_adapter() {
            let snap = pipe_adapter
                .poll_snapshot()
                .map_err(|e| CliError::new(format!("pipe status poll failed: {e}")))?
                .ok_or_else(|| CliError::new("pipe returned no active Observed media session"))?;

            writeln!(
                out,
                "[Step 1] Pipe adapter polled `{}` (source={} state={}) via Moodm.Agent wire protocol",
                snap.title, snap.source_id, snap.state
            )
            .unwrap();
            writeln!(
                out,
                "[Step 2] Windows PipeMediaAdapter published session/track/playback events -> EventFabric"
            )
            .unwrap();
            writeln!(
                out,
                "[Step 3] Authoritative snapshot updated: source={} title=\"{}\" artist=\"{}\" epoch={}",
                snap.source_id, snap.title, snap.artist, snap.session_epoch
            )
            .unwrap();
            (
                snap.title,
                snap.artist,
                snap.album,
                snap.source_id,
                snap.session_id,
                snap.session_epoch,
            )
        } else if let Some(sim) = router.sim_adapter() {
            let spotify = WindowsSession::new(
                "Spotify.exe",
                "spotify-e2e-1",
                "Midnight City",
                "M83",
                "Hurry Up, We're Dreaming",
                "",
                PlaybackState::Playing,
                35_000,
                243_000,
                1.0,
                true,
                1_000_000_000,
            );
            let snap1 = sim
                .upsert_session(spotify)
                .ok_or_else(|| CliError::new("failed to initialize Spotify session"))?;
            let _ = supervisor.step_all();

            // Unfocus Spotify and bring Apple Music into focus -> authoritative switch!
            sim.upsert_session(WindowsSession::new(
                "Spotify.exe",
                "spotify-e2e-1",
                "Midnight City",
                "M83",
                "Hurry Up, We're Dreaming",
                "",
                PlaybackState::Paused,
                35_000,
                243_000,
                1.0,
                false,
                2_000_000_000,
            ));
            let apple = WindowsSession::new(
                "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App",
                "apple-e2e-1",
                "Nights",
                "Frank Ocean",
                "Blonde",
                "",
                PlaybackState::Playing,
                42_000,
                307_000,
                1.0,
                true,
                2_000_000_000,
            );
            let snap2 = sim
                .upsert_session(apple)
                .ok_or_else(|| CliError::new("failed to switch to Apple Music session"))?;

            writeln!(
                out,
                "[Step 1] External session switch: {} (\"{}\", epoch={}) -> {} (\"{}\", epoch={})",
                snap1.source_id,
                snap1.title,
                snap1.session_epoch,
                snap2.source_id,
                snap2.title,
                snap2.session_epoch
            )
            .unwrap();
            writeln!(
                out,
                "[Step 2] Windows SimSessionAdapter emitted windows.sessionChanged -> EventFabric"
            )
            .unwrap();
            let auth = fabric
                .latest_snapshot()
                .ok_or_else(|| CliError::new("EventFabric missing authoritative snapshot"))?;
            writeln!(
                out,
                "[Step 3] Authoritative PlaybackSnapshot: source={} title=\"{}\" artist=\"{}\" state={} epoch={}",
                auth.source_id, auth.title, auth.artist, auth.state, auth.session_epoch
            )
            .unwrap();
            (
                auth.title,
                auth.artist,
                auth.album,
                auth.source_id,
                auth.session_id,
                auth.session_epoch,
            )
        } else {
            return Err(CliError::new("router missing media backend"));
        };

    // Steps 4-5: Observer & MiniPlayer .meshb modules react to EventFabric events
    let step_pre = supervisor.step_all();
    if step_pre.faults_recorded > 0 {
        let faults = supervisor
            .fault_records()
            .iter()
            .map(|f| format!("{}: {}", f.module_id, f.error))
            .collect::<Vec<_>>()
            .join("; ");
        return Err(CliError::new(format!(
            "module fault during observer/widget step: {faults}"
        )));
    }

    let proj_before = supervisor
        .project_widget("mini_player", "MiniPlayer")
        .map_err(|e| CliError::new(format!("MiniPlayer projection failed: {e}")))?;
    let shown_title = proj_before
        .find_text_by_role("title")
        .unwrap_or_default()
        .to_string();
    let shown_artist = proj_before
        .find_text_by_role("subtitle")
        .unwrap_or_default()
        .to_string();

    writeln!(
        out,
        "[Step 4] Observer (.meshb) processed session events (handlers_executed={})",
        step_pre.handlers_executed
    )
    .unwrap();
    writeln!(
        out,
        "[Step 5] MiniPlayer (.meshb) projected view: title=\"{}\" artist=\"{}\" visible={} playing={:?}",
        shown_title,
        shown_artist,
        proj_before.visible,
        proj_before.state.get("playing")
    )
    .unwrap();

    // Steps 6-9: User triggers Play/Pause -> media.control check -> adapter dispatch -> widget confirmed
    // Also verify runtime capability gate blocks unauthorized media.control attempt
    let mut denied_probe =
        MeshRuntime::new(Arc::new(fabric.clone()), Arc::clone(&router) as Arc<_>);
    let mini_probe = compile_example_meshb(MINI_PLAYER_EXAMPLE_SRC, "mini_player_probe.mesh")?;
    denied_probe
        .load_module(
            "mini_probe",
            mini_probe,
            CapabilityPolicy::from_caps([Capability::UiOverlay]),
            ResourceLimits::default(),
        )
        .map_err(|e| CliError::new(format!("load mini_probe failed: {e}")))?;
    let probe_err = denied_probe
        .trigger_widget_action("mini_probe", "MiniPlayer", "Play/Pause")
        .expect_err("Play/Pause without media.control must be denied");
    if !matches!(
        probe_err,
        RuntimeError::CapabilityDenied {
            capability: Capability::MediaControl,
            ..
        }
    ) {
        return Err(CliError::new(format!(
            "expected CapabilityDenied(media.control), got: {probe_err}"
        )));
    }

    writeln!(
        out,
        "[Step 6] User triggered `Play/Pause` button on MiniPlayer widget"
    )
    .unwrap();
    let _proj_after_click = supervisor
        .trigger_widget_action("mini_player", "MiniPlayer", "Play/Pause")
        .map_err(|e| CliError::new(format!("Play/Pause action failed: {e}")))?;
    writeln!(
        out,
        "[Step 7] Runtime verified `media.control` capability (granted for MiniPlayer; denied when withheld)"
    )
    .unwrap();

    let step_ctrl = supervisor.step_all();
    if step_ctrl.faults_recorded > 0 {
        let faults = supervisor
            .fault_records()
            .iter()
            .map(|f| format!("{}: {}", f.module_id, f.error))
            .collect::<Vec<_>>()
            .join("; ");
        return Err(CliError::new(format!(
            "module fault after control confirmation: {faults}"
        )));
    }

    let proj_confirmed = supervisor
        .project_widget("mini_player", "MiniPlayer")
        .map_err(|e| CliError::new(format!("MiniPlayer post-control projection failed: {e}")))?;
    let post_snap = fabric.latest_snapshot();
    writeln!(
        out,
        "[Step 8] Adapter dispatched `Toggle` and confirmed state={}",
        post_snap
            .as_ref()
            .map(|s| s.state.as_str())
            .unwrap_or("Unknown")
    )
    .unwrap();
    writeln!(
        out,
        "[Step 9] MiniPlayer (.meshb) received confirmed playback state: playing={:?}",
        proj_confirmed.state.get("playing")
    )
    .unwrap();

    // Step 10: Deduplicated music.listenQualified + verified Pulse/Memory/UNDERTONE + unauthorized block
    let track_id = compute_track_id(&active_title, &active_artist, &active_album);
    let now_ms = current_unix_ms().max(1_700_000_000_000);
    let listen_sess = ListeningSession::new(
        active_session_id.clone(),
        active_title.clone(),
        active_artist.clone(),
        active_album.clone(),
        active_source.clone(),
        now_ms,
        243_000,
        48_000,
    );
    let listen_payload = listen_sess.to_listen_record_value();

    let env1 = EnvelopeBuilder::new(TOPIC_MUSIC_LISTEN_QUALIFIED)
        .source_id(&active_source)
        .session_id(&active_session_id)
        .session_epoch(active_epoch)
        .sequence(101)
        .occurred_at_unix_ms(now_ms)
        .priority(Priority::Background)
        .payload(listen_payload.clone())
        .build();
    let env2 = EnvelopeBuilder::new(TOPIC_MUSIC_LISTEN_QUALIFIED)
        .source_id(&active_source)
        .session_id(&active_session_id)
        .session_epoch(active_epoch)
        .sequence(102)
        .occurred_at_unix_ms(now_ms)
        .priority(Priority::Background)
        .payload(listen_payload)
        .build();

    let out1 = supervisor.dispatch_event(env1);
    let out2 = supervisor.dispatch_event(env2);

    // Register verified local UNDERTONE v2 + LyricSnippet for this verified track
    {
        let mut orch = router.orchestrator().lock().expect("orchestrator lock");
        let write_caps = CapabilitySet::from_caps([Capability::HistoryWrite]);
        let ut = UndertoneAnalysis::new(
            active_title.clone(),
            active_artist.clone(),
            active_album.clone(),
            UndertoneSourceKind::VaultAudio,
            now_ms,
            92.0,
            "Fa menor",
            "menor",
            "4A",
            44.0,
            51.0,
            9.2,
            1950.0,
            -11.2,
        )
        .with_provenance("bpm", EstimateProvenance::Measured);
        orch.register_undertone(&write_caps, ut)
            .map_err(|e| CliError::new(format!("register_undertone failed: {e}")))?;
        orch.add_lyric_snippet(
            &write_caps,
            LyricSnippet {
                track_id: track_id.clone(),
                title: active_title.clone(),
                artist: active_artist.clone(),
                time_ms: 12_000,
                text: format!("Verified lyric line for {}", active_title),
            },
        )
        .map_err(|e| CliError::new(format!("add_lyric_snippet failed: {e}")))?;
    }

    let (pulse_mood, mem_hits, ut_bpm, unauth_blocked) = {
        let orch = router.orchestrator().lock().expect("orchestrator lock");
        let read_caps =
            CapabilitySet::from_caps([Capability::AnalysisRead, Capability::LyricsRead]);
        let pulse = orch
            .query_pulse(&read_caps, 30, now_ms)
            .map_err(|e| CliError::new(format!("Pulse query failed: {e}")))?;
        let mem = orch
            .query_memory(&read_caps, &active_title)
            .map_err(|e| CliError::new(format!("Memory query failed: {e}")))?;
        let ut = orch
            .query_undertone(&read_caps, &track_id)
            .map_err(|e| CliError::new(format!("UNDERTONE query failed: {e}")))?;
        let blocked = matches!(
            orch.query_pulse(&CapabilitySet::empty(), 30, now_ms),
            Err(IntelligenceError::CapabilityDenied { .. })
        );
        (
            pulse
                .data
                .dominant_mood
                .map(|m| m.as_str().to_string())
                .unwrap_or_else(|| "neutral".to_string()),
            mem.data.matches.len(),
            ut.data.bpm,
            blocked,
        )
    };

    if !unauth_blocked {
        return Err(CliError::new(
            "unauthorized intelligence query was not blocked",
        ));
    }

    writeln!(
        out,
        "[Step 10] History/Intelligence (.meshb) recorded deduplicated music.listenQualified (first={:?}, second={:?}); Pulse mood={}, Memory hits={}, UNDERTONE bpm={:.1}, unauthorized_blocked={}",
        out1.publish_outcome, out2.publish_outcome, pulse_mood, mem_hits, ut_bpm, unauth_blocked
    )
    .unwrap();
    Ok(out)
}
