//! Tier 4: Real-World Application Scenarios (>= 11 tests -> 12 end-to-end scenarios).

use mesh_e2e::{
    assert_no_panic, compute_track_id, mesh_bench, mesh_e2e, mesh_run, mesh_workspace_root,
    meshc_check, meshc_compile, meshc_inspect, parse_bench_p95_ms, send_pipe_command_raw,
    JsonValue, MockMoodmAgentPipe, MockPipeBehavior, PlaybackSnapshot, PlaybackState, TestDir,
};
use std::fs;

#[test]
fn t4_01_full_10_step_e2e_prototype_sim_adapter_cli() {
    let out = mesh_e2e(None);
    assert_no_panic(&out, "t4_01");
    assert!(
        out.success,
        "mesh e2e failed: {}\n{}",
        out.stdout, out.stderr
    );
    let text = out.combined();
    assert!(text.contains("Spotify"), "missing Spotify step:\n{text}");
    assert!(
        text.contains("Apple Music"),
        "missing Apple Music switch:\n{text}"
    );
    assert!(
        text.contains("MiniPlayer"),
        "missing MiniPlayer widget projection:\n{text}"
    );
    assert!(
        text.contains("media.control"),
        "missing media.control verification:\n{text}"
    );
    assert!(text.contains("Pulse"), "missing Pulse summary:\n{text}");
    assert!(text.contains("Memory"), "missing Memory query:\n{text}");
    assert!(
        text.contains("UNDERTONE") || text.contains("Undertone"),
        "missing UNDERTONE:\n{text}"
    );
}

#[test]
fn t4_02_full_10_step_e2e_prototype_over_isolated_windows_named_pipe() {
    let behavior = MockPipeBehavior {
        source_id: "Spotify.exe".into(),
        title: "Midnight City".into(),
        artist: "M83".into(),
        album: "Hurry Up, We're Dreaming".into(),
        state_code: 2,
        toggle_response: "ok".into(),
        ..MockPipeBehavior::default()
    };
    let pipe = MockMoodmAgentPipe::start("tier4_10step", behavior);
    let out = mesh_e2e(Some(pipe.pipe_name()));
    assert_no_panic(&out, "t4_02");
    assert!(
        out.success,
        "mesh e2e --pipe failed:\n{}\n{}",
        out.stdout, out.stderr
    );
    let cmds = pipe.received_commands();
    assert!(
        cmds.iter().any(|c| c == "status"),
        "expected `status` query on isolated pipe, got {cmds:?}"
    );
    assert!(
        cmds.iter().any(|c| c.starts_with("media:")),
        "expected `media:*` control command on isolated pipe, got {cmds:?}"
    );
}

#[test]
fn t4_03_multi_provider_source_switching_spotify_apple_browsers_moodm() {
    let dir = TestDir::new("t4_03");
    let src = r#"
module scenario.multisource
use windows
use music
use widgets

capability media.observe
capability ui.overlay

widget MiniPlayer {
    size: (320, 120),
    position: (24, 24),
    alwaysOnTop: true,
    state { title: String = "", artist: String = "", source: String = "", playing: Bool = false }
    view {
        text(value: state.title, role: "title")
        text(value: state.artist, role: "subtitle")
    }
}

on windows.sessionChanged(ev: SessionEvent) {
    let track = Track {
        id: music.computeTrackId(ev.title, ev.artist, ev.album),
        title: ev.title, artist: ev.artist, album: ev.album, durationMs: ev.durationMs
    }
    emit music.playbackChanged(PlaybackEvent {
        sourceId: ev.sourceId, sessionId: ev.sessionId, sessionEpoch: ev.sessionEpoch,
        track: track, state: ev.state, positionMs: ev.positionMs, durationMs: ev.durationMs, rate: 1.0
    })
}

on music.playbackChanged(ev: PlaybackEvent) {
    state.title = ev.track.title
    state.artist = ev.track.artist
    state.source = ev.sourceId
    state.playing = ev.state == "Playing"
    widgets.render("MiniPlayer")
    log("SWITCH:" + state.source + "->" + state.title)
}

fn main() {
    emit windows.sessionChanged(SessionEvent {
        sourceId: "Spotify", sessionId: "sp", sessionEpoch: 1, title: "Midnight City",
        artist: "M83", album: "Hurry Up", state: "Playing", positionMs: 12000, durationMs: 243000, artworkPath: ""
    })
    emit windows.sessionChanged(SessionEvent {
        sourceId: "Apple Music", sessionId: "am", sessionEpoch: 2, title: "Nights",
        artist: "Frank Ocean", album: "Blonde", state: "Playing", positionMs: 5000, durationMs: 307000, artworkPath: ""
    })
    emit windows.sessionChanged(SessionEvent {
        sourceId: "Chrome", sessionId: "ch", sessionEpoch: 3, title: "Lo-Fi Radio",
        artist: "ChilledCow", album: "Live", state: "Playing", positionMs: 30000, durationMs: 0, artworkPath: ""
    })
    emit windows.sessionChanged(SessionEvent {
        sourceId: "Moodm", sessionId: "md", sessionEpoch: 4, title: "Vault Demo",
        artist: "Moodm", album: "Local", state: "Playing", positionMs: 1000, durationMs: 180000, artworkPath: ""
    })
}
"#;
    let mesh_p = dir.write_file("multisource.mesh", src);
    let bin_p = dir.file("multisource.meshb");
    assert!(meshc_compile(&mesh_p, Some(&bin_p)).success);
    let out = mesh_run(&bin_p, Some("media.observe,ui.overlay"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("SWITCH:Spotify->Midnight City"));
    assert!(out.stdout.contains("SWITCH:Apple Music->Nights"));
    assert!(out.stdout.contains("SWITCH:Chrome->Lo-Fi Radio"));
    assert!(out.stdout.contains("SWITCH:Moodm->Vault Demo"));
}

#[test]
fn t4_04_reference_example_windows_music_observer_lifecycle() {
    let dir = TestDir::new("t4_04");
    let example = mesh_workspace_root().join("examples/windows_music_observer.mesh");
    assert!(example.exists(), "missing {}", example.display());
    assert!(meshc_check(&example).success);
    let bin = dir.file("obs.meshb");
    assert!(meshc_compile(&example, Some(&bin)).success);
    let insp = meshc_inspect(&bin);
    assert!(insp.success && insp.combined().contains("media.observe"));
    let run = mesh_run(&bin, Some("media.observe"), None);
    assert!(run.success, "stderr={}", run.stderr);
}

#[test]
fn t4_05_reference_example_mini_player_widget_lifecycle() {
    let dir = TestDir::new("t4_05");
    let example = mesh_workspace_root().join("examples/mini_player_widget.mesh");
    assert!(example.exists(), "missing {}", example.display());
    assert!(meshc_check(&example).success);
    let bin = dir.file("mp.meshb");
    assert!(meshc_compile(&example, Some(&bin)).success);
    let insp = meshc_inspect(&bin);
    assert!(insp.success && insp.combined().contains("MiniPlayer"));
    let run = mesh_run(&bin, Some("ui.overlay,media.control"), None);
    assert!(run.success, "stderr={}", run.stderr);
}

#[test]
fn t4_06_reference_example_pulse_history_intelligence_lifecycle() {
    let dir = TestDir::new("t4_06");
    let example = mesh_workspace_root().join("examples/pulse_history_intelligence.mesh");
    assert!(example.exists(), "missing {}", example.display());
    assert!(meshc_check(&example).success);
    let bin = dir.file("intel.meshb");
    assert!(meshc_compile(&example, Some(&bin)).success);
    let insp = meshc_inspect(&bin);
    assert!(insp.success && insp.combined().contains("history.write"));
    let run = mesh_run(&bin, Some("history.write,analysis.read,lyrics.read"), None);
    assert!(run.success, "stderr={}", run.stderr);
}

#[test]
fn t4_07_event_fabric_p95_latency_benchmark_under_2ms() {
    let out = mesh_bench(Some(2000));
    assert_no_panic(&out, "t4_07");
    assert!(out.success, "bench failed: {}", out.stderr);
    let p95 = parse_bench_p95_ms(&out.stdout)
        .unwrap_or_else(|| panic!("expected p95 ms in bench stdout:\n{}", out.stdout));
    assert!(
        p95 < 2.0,
        "Event Fabric p95 latency {p95} ms exceeded 2.0 ms SLA"
    );
}

#[test]
fn t4_08_event_fabric_sustained_10000_event_burst_benchmark() {
    let out = mesh_bench(Some(10_000));
    assert_no_panic(&out, "t4_08");
    assert!(out.success, "10k bench failed: {}", out.stderr);
    let p95 = parse_bench_p95_ms(&out.stdout)
        .unwrap_or_else(|| panic!("expected p95 ms in bench stdout:\n{}", out.stdout));
    assert!(
        p95 < 2.0,
        "10k burst p95 latency {p95} ms exceeded 2.0 ms SLA"
    );
}

#[test]
fn t4_09_isolated_moodm_agent_pipe_full_command_roundtrip() {
    let behavior = MockPipeBehavior {
        source_id: "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App".into(),
        title: "Resonance".into(),
        artist: "HOME".into(),
        album: "Odyssey".into(),
        state_code: 2,
        prev_response: "unavailable".into(),
        ..MockPipeBehavior::default()
    };
    let pipe = MockMoodmAgentPipe::start("roundtrip", behavior);

    let status_raw = send_pipe_command_raw(pipe.full_path(), "status").expect("status");
    assert!(status_raw.ends_with("\r\n"));
    let status_json = JsonValue::parse(status_raw.trim()).expect("status JSON");
    assert_eq!(
        status_json
            .get("Observed")
            .and_then(|o| o.get("Title"))
            .and_then(|v| v.as_str()),
        Some("Resonance")
    );
    assert_eq!(
        status_json
            .get("Observed")
            .and_then(|o| o.get("TrackId"))
            .and_then(|v| v.as_str()),
        Some(compute_track_id("Resonance", "HOME", "Odyssey").as_str())
    );

    assert_eq!(
        send_pipe_command_raw(pipe.full_path(), "media:toggle").unwrap(),
        "ok\r\n"
    );
    assert_eq!(
        send_pipe_command_raw(pipe.full_path(), "media:next").unwrap(),
        "ok\r\n"
    );
    assert_eq!(
        send_pipe_command_raw(pipe.full_path(), "media:previous").unwrap(),
        "unavailable\r\n"
    );

    let paused = send_pipe_command_raw(pipe.full_path(), "pause-tracking").unwrap();
    assert_eq!(
        JsonValue::parse(paused.trim())
            .unwrap()
            .get("Tracking")
            .and_then(|v| v.as_bool()),
        Some(false)
    );
    let resumed = send_pipe_command_raw(pipe.full_path(), "resume-tracking").unwrap();
    assert_eq!(
        JsonValue::parse(resumed.trim())
            .unwrap()
            .get("Tracking")
            .and_then(|v| v.as_bool()),
        Some(true)
    );
}

#[test]
fn t4_10_isolated_pipe_quirks_crlf_and_256_char_and_missing_pipe_resilience() {
    let pipe = MockMoodmAgentPipe::start("quirks", MockPipeBehavior::default());

    let ok_line = send_pipe_command_raw(pipe.full_path(), "media:toggle").unwrap();
    assert_eq!(ok_line, "ok\r\n");
    assert_eq!(ok_line.trim_end_matches(['\r', '\n']), "ok");

    let too_long = "a".repeat(257);
    assert!(send_pipe_command_raw(pipe.full_path(), &too_long).is_err());

    let missing_out = mesh_e2e(Some("Moodm-Mesh-Test-Missing-Pipe-404"));
    assert_no_panic(&missing_out, "t4_10_missing");
}

#[test]
fn t4_11_multi_module_fault_isolation_and_capability_containment_scenario() {
    let dir = TestDir::new("t4_11");
    let rogue = dir.write_file(
        "rogue.mesh",
        r#"
module scenario.rogue
use music
capability media.control
fn spin(n: Int) -> Int { spin(n + 1) }
fn main() {
    let _b = music.togglePlayback()
    let _x = spin(0)
}
"#,
    );
    let rogue_bin = dir.file("rogue.meshb");
    assert!(meshc_compile(&rogue, Some(&rogue_bin)).success);

    // 1) Capability containment blocks rogue when media.control is not granted.
    let denied = mesh_run(&rogue_bin, Some("media.observe"), Some(500));
    assert_no_panic(&denied, "t4_11_denied");
    assert!(!denied.success);

    // 2) Fuel containment traps rogue even when media.control IS granted.
    let fuel_out = mesh_run(&rogue_bin, Some("media.control"), Some(200));
    assert_no_panic(&fuel_out, "t4_11_fuel");
    assert!(!fuel_out.success);

    // 3) Tampered binary is rejected before execution.
    let mut raw = fs::read(&rogue_bin).unwrap();
    raw[10] ^= 0xFF;
    let tampered = dir.write_bytes("tampered.meshb", &raw);
    let tamp_out = mesh_run(&tampered, Some("media.control"), Some(5000));
    assert_no_panic(&tamp_out, "t4_11_tamper");
    assert!(!tamp_out.success);

    // 4) Healthy pipeline continues cleanly.
    let healthy = mesh_e2e(None);
    assert!(
        healthy.success,
        "healthy e2e must remain unaffected: {}",
        healthy.stderr
    );
}

#[test]
fn t4_12_cold_start_intelligence_anti_fabrication_and_clock_estimation_scenario() {
    let dir = TestDir::new("t4_12");
    let src = r#"
module scenario.coldstart
use music
use intelligence
capability analysis.read
capability lyrics.read
fn main() {
    let tid = music.computeTrackId("Unknown Track", "Unknown Artist", "Unknown Album")
    let pulse = intelligence.queryPulse(30)
    let mem = intelligence.queryMemory("Unknown")
    let ut = intelligence.queryUndertone(tid)
    let lyr = intelligence.queryLyrics(tid)
    log("hours=" + toString(pulse.totalHours)
        + ",mem=" + toString(len(mem))
        + ",ut=" + toString(isSome(ut))
        + ",lyr=" + toString(len(lyr))
        + ",disc=" + pulse.disclaimer)
}
"#;
    let p = dir.write_file("coldstart.mesh", src);
    let out = mesh_run(&p, Some("analysis.read,lyrics.read"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("hours=0"));
    assert!(out.stdout.contains("mem=0"));
    assert!(out.stdout.contains("ut=false"));
    assert!(out.stdout.contains("lyr=0"));

    // Verify monotonic clock contract alongside cold-start scenario.
    let snap = PlaybackSnapshot {
        source_id: "Moodm".into(),
        session_id: "cold-1".into(),
        session_epoch: 1,
        track_id: compute_track_id("Unknown Track", "Unknown Artist", "Unknown Album"),
        title: "Unknown Track".into(),
        artist: "Unknown Artist".into(),
        album: "Unknown Album".into(),
        artwork_path: String::new(),
        state: PlaybackState::Playing,
        position_ms: 0,
        duration_ms: 120_000,
        rate: 1.0,
        observed_at_mono_ns: 1_000_000_000,
        updated_at_unix_ms: 1_700_000_000_000,
        sequence: 1,
    };
    assert_eq!(snap.estimated_position_ms(31_000_000_000), 30_000);
}
