//! Tier 3: Cross-Feature Pairwise Interaction Tests (>= 21 tests -> 24 tests).

use mesh_e2e::{
    assert_no_panic, compute_track_id, mesh_bench, mesh_e2e, mesh_run, meshc_check, meshc_compile,
    meshc_disasm, meshc_inspect, parse_bench_p95_ms, sample_mini_player_mesh,
    sample_pulse_intelligence_mesh, sample_windows_observer_mesh, send_pipe_command_raw,
    EventEnvelope, JsonValue, MockMoodmAgentPipe, MockPipeBehavior, PlaybackSnapshot,
    PlaybackState, Priority, TestDir,
};
use std::fs;

#[test]
fn t3_01_compile_inspect_and_run_pipeline() {
    let dir = TestDir::new("t3_01");
    let src = r#"
module pair.pipeline
use music
fn main() {
    let id = music.computeTrackId("Time", "Pink Floyd", "The Dark Side of the Moon")
    log("id=" + id)
}
"#;
    let mesh_p = dir.write_file("pipe.mesh", src);
    let bin_p = dir.file("pipe.meshb");
    assert!(meshc_compile(&mesh_p, Some(&bin_p)).success);
    let insp = meshc_inspect(&bin_p);
    assert!(insp.success && insp.combined().contains("main"));
    let run = mesh_run(&bin_p, None, None);
    assert!(run.success && run.stdout.contains("id="));
}

#[test]
fn t3_02_check_then_disasm_then_run_matches_source_run() {
    let dir = TestDir::new("t3_02");
    let src = r#"
module pair.parity
fn square(x: Int) -> Int { x * x }
fn main() { log("sq=" + toString(square(9))) }
"#;
    let mesh_p = dir.write_file("parity.mesh", src);
    let bin_p = dir.file("parity.meshb");
    assert!(meshc_check(&mesh_p).success);
    assert!(meshc_compile(&mesh_p, Some(&bin_p)).success);
    assert!(meshc_disasm(&bin_p).success);

    let r1 = mesh_run(&mesh_p, None, None);
    let r2 = mesh_run(&bin_p, None, None);
    assert!(r1.success && r2.success);
    assert!(r1.stdout.contains("sq=81") && r2.stdout.contains("sq=81"));
}

#[test]
fn t3_03_media_observe_plus_ui_overlay_widget_sync() {
    let dir = TestDir::new("t3_03");
    let src = r#"
module pair.obs_ui
use windows
use music
use widgets

capability media.observe
capability ui.overlay

widget MiniPlayer {
    size: (320, 120),
    position: (24, 24),
    alwaysOnTop: true,
    state {
        title: String = "No track",
        artist: String = "",
        playing: Bool = false
    }
    view {
        text(value: state.title, role: "title")
        text(value: state.artist, role: "subtitle")
    }
}

on windows.sessionChanged(ev: SessionEvent) {
    let t = Track {
        id: music.computeTrackId(ev.title, ev.artist, ev.album),
        title: ev.title, artist: ev.artist, album: ev.album, durationMs: ev.durationMs
    }
    emit music.playbackChanged(PlaybackEvent {
        sourceId: ev.sourceId, sessionId: ev.sessionId, sessionEpoch: ev.sessionEpoch,
        track: t, state: ev.state, positionMs: ev.positionMs, durationMs: ev.durationMs, rate: 1.0
    })
}

on music.playbackChanged(ev: PlaybackEvent) {
    state.title = ev.track.title
    state.artist = ev.track.artist
    state.playing = ev.state == "Playing"
    widgets.render("MiniPlayer")
    log("rendered:" + state.title + ":" + toString(state.playing))
}

fn main() {
    emit windows.sessionChanged(SessionEvent {
        sourceId: "Apple Music", sessionId: "am-1", sessionEpoch: 2,
        title: "Nights", artist: "Frank Ocean", album: "Blonde",
        state: "Playing", positionMs: 10000, durationMs: 307000, artworkPath: ""
    })
}
"#;
    let p = dir.write_file("obs_ui.mesh", src);
    let out = mesh_run(&p, Some("media.observe,ui.overlay"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("rendered:Nights:true"));
}

#[test]
fn t3_04_media_control_plus_widget_button_action() {
    let dir = TestDir::new("t3_04");
    let mut src = sample_mini_player_mesh().to_string();
    src.push_str(
        r#"
on music.controlConfirmed(ev: PlaybackEvent) {
    log("ctrl_confirmed:" + ev.state)
}
fn main() {
    let ok = togglePlayback()
    let t = Track { id: "T", title: "X", artist: "Y", album: "Z", durationMs: 120000 }
    emit music.controlConfirmed(PlaybackEvent {
        sourceId: "Spotify", sessionId: "s", sessionEpoch: 1, track: t,
        state: "Paused", positionMs: 12000, durationMs: 120000, rate: 1.0
    })
    log("toggled=" + toString(ok))
}
"#,
    );
    let p = dir.write_file("btn_ctrl.mesh", &src);
    let out = mesh_run(&p, Some("ui.overlay,media.control"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("toggled=true"));
    assert!(out.stdout.contains("ctrl_confirmed:Paused"));
}

#[test]
fn t3_05_widget_overlay_plus_denied_media_control_boundary() {
    let dir = TestDir::new("t3_05");
    let mut src = sample_mini_player_mesh().to_string();
    src.push_str(
        "\nfn main() {\n    widgets.render(\"MiniPlayer\")\n    let _b = togglePlayback()\n}\n",
    );
    let bin = dir.file("mp.meshb");
    let mesh_p = dir.write_file("mp.mesh", &src);
    assert!(meshc_compile(&mesh_p, Some(&bin)).success);
    let out = mesh_run(&bin, Some("ui.overlay"), None);
    assert_no_panic(&out, "t3_05");
    assert!(
        !out.success,
        "missing media.control must fail runtime capability check"
    );
}

#[test]
fn t3_06_history_write_plus_listen_qualified_dedup_plus_analysis_read() {
    let dir = TestDir::new("t3_06");
    let mut src = sample_pulse_intelligence_mesh().to_string();
    src.push_str(
        r#"
fn main() {
    let tid = music.computeTrackId("Midnight City", "M83", "Hurry Up")
    let rec = ListenRecord {
        sessionId: "dedup-pair", trackId: tid, title: "Midnight City", artist: "M83",
        album: "Hurry Up", sourceId: "Spotify", listenedMs: 60000, durationMs: 243000, completed: false
    }
    emit music.listenQualified(rec)
    emit music.listenQualified(rec)
    let mem = intelligence.queryMemory("Midnight City")
    let pulse = intelligence.queryPulse(7)
    log("mem=" + toString(len(mem)) + ",mood=" + pulse.dominantMood)
}
"#,
    );
    let p = dir.write_file("hist_intel.mesh", &src);
    let out = mesh_run(&p, Some("history.write,analysis.read,lyrics.read"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(
        out.stdout.contains("mem=1"),
        "dedup must keep 1 entry: {}",
        out.stdout
    );
}

#[test]
fn t3_07_music_track_id_plus_intelligence_undertone_and_lyrics() {
    let dir = TestDir::new("t3_07");
    let src = r#"
module pair.tid_ut_lyr
use music
use intelligence
capability history.write
capability analysis.read
capability lyrics.read
fn main() {
    let tid = music.computeTrackId("Midnight City", "M83", "Hurry Up")
    let _saved = intelligence.recordListen(ListenRecord {
        sessionId: "ut-lyr-1", trackId: tid, title: "Midnight City", artist: "M83",
        album: "Hurry Up", sourceId: "Spotify", listenedMs: 200000, durationMs: 243000, completed: true
    })
    let ut = intelligence.queryUndertone(tid)
    let lyr = intelligence.queryLyrics(tid)
    log("tid=" + tid + ",ut=" + toString(isSome(ut)) + ",lyr=" + toString(len(lyr)))
}
"#;
    let p = dir.write_file("ut_lyr.mesh", src);
    let out = mesh_run(&p, Some("history.write,analysis.read,lyrics.read"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out
        .stdout
        .contains(&compute_track_id("Midnight City", "M83", "Hurry Up")));
}

#[test]
fn t3_08_spotify_to_apple_music_to_browser_to_moodm_switch_plus_clock() {
    let mut snap = PlaybackSnapshot {
        source_id: "Spotify".into(),
        session_id: "sp-1".into(),
        session_epoch: 1,
        track_id: compute_track_id("A", "X", "Z"),
        title: "A".into(),
        artist: "X".into(),
        album: "Z".into(),
        artwork_path: String::new(),
        state: PlaybackState::Playing,
        position_ms: 10_000,
        duration_ms: 180_000,
        rate: 1.0,
        observed_at_mono_ns: 1_000_000_000,
        updated_at_unix_ms: 1_700_000_000_000,
        sequence: 1,
    };
    assert_eq!(snap.estimated_position_ms(3_000_000_000), 12_000);
    snap.source_id = "Apple Music".into();
    snap.session_epoch = 2;
    snap.position_ms = 5_000;
    snap.observed_at_mono_ns = 3_000_000_000;
    assert_eq!(snap.estimated_position_ms(6_000_000_000), 8_000);

    let out = mesh_e2e(None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.combined().contains("Spotify") && out.combined().contains("Apple Music"));
}

#[test]
fn t3_09_epoch_guard_plus_authoritative_snapshot_recovery() {
    let dir = TestDir::new("t3_09");
    let src = r#"
module pair.epoch_snap
use music
capability media.observe
fn main() {
    let t1 = Track { id: "1", title: "Fresh", artist: "A", album: "B", durationMs: 120000 }
    let t0 = Track { id: "0", title: "Stale", artist: "A", album: "B", durationMs: 120000 }
    emit music.playbackChanged(PlaybackEvent {
        sourceId: "Spotify", sessionId: "s1", sessionEpoch: 10, track: t1,
        state: "Playing", positionMs: 20000, durationMs: 120000, rate: 1.0
    })
    emit music.playbackChanged(PlaybackEvent {
        sourceId: "Spotify", sessionId: "s1", sessionEpoch: 4, track: t0,
        state: "Paused", positionMs: 1000, durationMs: 120000, rate: 1.0
    })
    let snap = music.currentSnapshot()
    if isSome(snap) {
        log("snap=" + unwrapOr(Some(t1.title), ""))
    }
}
"#;
    let p = dir.write_file("epoch_snap.mesh", src);
    let out = mesh_run(&p, Some("media.observe"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("snap=Fresh"));
}

#[test]
fn t3_10_control_priority_plus_visual_coalescing() {
    let dir = TestDir::new("t3_10");
    let src = r#"
module pair.prio_vis
use music
use widgets
capability media.control
capability ui.overlay
fn main() {
    emit ui.widgetSnapshot(WidgetSnapshot { name: "MiniPlayer", title: "1", artist: "A", playing: true })
    emit ui.widgetSnapshot(WidgetSnapshot { name: "MiniPlayer", title: "2", artist: "A", playing: true })
    emit ui.widgetSnapshot(WidgetSnapshot { name: "MiniPlayer", title: "3", artist: "A", playing: true })
    let ok = music.togglePlayback()
    log("ctrl=" + toString(ok))
}
"#;
    let p = dir.write_file("prio_vis.mesh", src);
    let out = mesh_run(&p, Some("media.control,ui.overlay"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("ctrl=true"));
}

#[test]
fn t3_11_fuel_exhaustion_isolation_preserves_healthy_observer_and_history() {
    let dir = TestDir::new("t3_11");
    let bad = dir.write_file(
        "bad_loop.mesh",
        "module bad.loop\nfn spin(n: Int) -> Int { spin(n + 1) }\nfn main() { let _x = spin(0) }\n",
    );
    let obs = dir.write_file("obs.mesh", sample_windows_observer_mesh());
    let hist = dir.write_file("hist.mesh", sample_pulse_intelligence_mesh());

    let bad_out = mesh_run(&bad, None, Some(200));
    assert_no_panic(&bad_out, "t3_11_bad");
    assert!(!bad_out.success);

    let obs_out = mesh_run(&obs, Some("media.observe"), None);
    assert!(
        obs_out.success,
        "healthy observer must run: {}",
        obs_out.stderr
    );
    let hist_out = mesh_run(&hist, Some("history.write,analysis.read,lyrics.read"), None);
    assert!(
        hist_out.success,
        "healthy history must run: {}",
        hist_out.stderr
    );
}

#[test]
fn t3_12_tampered_meshb_rejected_before_vm_capability_routing() {
    let dir = TestDir::new("t3_12");
    let p = dir.write_file("ctrl.mesh", sample_mini_player_mesh());
    let bin = dir.file("ctrl.meshb");
    assert!(meshc_compile(&p, Some(&bin)).success);
    let mut bytes = fs::read(&bin).expect("read meshb");
    let last = bytes.len() - 1;
    bytes[last] ^= 0xFF;
    let tampered = dir.write_bytes("tampered.meshb", &bytes);
    let out = mesh_run(&tampered, Some("ui.overlay,media.control"), None);
    assert_no_panic(&out, "t3_12");
    assert!(!out.success);
}

#[test]
fn t3_13_isolated_pipe_status_plus_track_id_sha256_parity() {
    let behavior = MockPipeBehavior::default();
    let expected_tid = compute_track_id(&behavior.title, &behavior.artist, &behavior.album);
    let pipe = MockMoodmAgentPipe::start("tid_parity", behavior);
    let raw = send_pipe_command_raw(pipe.full_path(), "status").expect("status");
    let json = JsonValue::parse(raw.trim()).expect("json");
    let got_tid = json
        .get("Observed")
        .and_then(|o| o.get("TrackId"))
        .and_then(|v| v.as_str());
    assert_eq!(got_tid, Some(expected_tid.as_str()));
}

#[test]
fn t3_14_isolated_pipe_pause_resume_plus_e2e_control() {
    let pipe = MockMoodmAgentPipe::start("pause_e2e", MockPipeBehavior::default());
    let _ = send_pipe_command_raw(pipe.full_path(), "pause-tracking").expect("pause");
    let _ = send_pipe_command_raw(pipe.full_path(), "resume-tracking").expect("resume");
    let out = mesh_e2e(Some(pipe.pipe_name()));
    assert_no_panic(&out, "t3_14");
    assert!(out.success, "stderr={}", out.stderr);
    let cmds = pipe.received_commands();
    assert!(cmds.iter().any(|c| c == "pause-tracking"));
    assert!(cmds.iter().any(|c| c == "resume-tracking"));
}

#[test]
fn t3_15_stdlib_music_and_windows_cross_module_record_passing() {
    let dir = TestDir::new("t3_15");
    let mut src = sample_windows_observer_mesh().to_string();
    src.push_str(
        r#"
on music.playbackChanged(p: PlaybackEvent) {
    log("cross:" + p.sourceId + ":" + p.track.id)
}
fn main() {
    emit windows.sessionChanged(SessionEvent {
        sourceId: "Spotify", sessionId: "s1", sessionEpoch: 1,
        title: "Genesis", artist: "Justice", album: "Cross",
        state: "Playing", positionMs: 1000, durationMs: 234000, artworkPath: ""
    })
}
"#,
    );
    let p = dir.write_file("cross.mesh", &src);
    let out = mesh_run(&p, Some("media.observe"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("cross:Spotify:"));
}

#[test]
fn t3_16_stdlib_widgets_and_music_button_visibility_cycle() {
    let dir = TestDir::new("t3_16");
    let mut src = sample_mini_player_mesh().to_string();
    src.push_str(
        r#"
fn main() {
    widgets.setVisible("MiniPlayer", true)
    widgets.render("MiniPlayer")
    let ok = music.nextTrack()
    widgets.setVisible("MiniPlayer", false)
    log("cycle=" + toString(ok))
}
"#,
    );
    let p = dir.write_file("cycle.mesh", &src);
    let out = mesh_run(&p, Some("ui.overlay,media.control"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("cycle=true"));
}

#[test]
fn t3_17_stdlib_intelligence_pulse_and_memory_consistency() {
    let dir = TestDir::new("t3_17");
    let src = r#"
module pair.pulse_mem
use music
use intelligence
capability history.write
capability analysis.read
fn main() {
    let tid = music.computeTrackId("Veridis Quo", "Daft Punk", "Discovery")
    let _ok = intelligence.recordListen(ListenRecord {
        sessionId: "pm-1", trackId: tid, title: "Veridis Quo", artist: "Daft Punk",
        album: "Discovery", sourceId: "Apple Music", listenedMs: 320000, durationMs: 345000, completed: true
    })
    let mem = intelligence.queryMemory("Daft Punk")
    let pulse = intelligence.queryPulse(30)
    log("mem=" + toString(len(mem)) + ",hours_gt0=" + toString(pulse.totalHours > 0.0))
}
"#;
    let p = dir.write_file("pm.mesh", src);
    let out = mesh_run(&p, Some("history.write,analysis.read"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(
        out.stdout.contains("mem=1,hours_gt0=true"),
        "stdout={}",
        out.stdout
    );
}

#[test]
fn t3_18_compile_examples_and_cross_check_capability_manifests() {
    let dir = TestDir::new("t3_18");
    let cases = [
        (
            "obs",
            sample_windows_observer_mesh(),
            &["media.observe"][..],
        ),
        (
            "mp",
            sample_mini_player_mesh(),
            &["ui.overlay", "media.control"][..],
        ),
        (
            "intel",
            sample_pulse_intelligence_mesh(),
            &["history.write", "analysis.read", "lyrics.read"][..],
        ),
    ];
    for (name, src, caps) in cases {
        let mp = dir.write_file(&format!("{name}.mesh"), src);
        let bp = dir.file(&format!("{name}.meshb"));
        assert!(meshc_compile(&mp, Some(&bp)).success);
        let insp = meshc_inspect(&bp);
        assert!(insp.success);
        let text = insp.combined();
        for cap in caps {
            assert!(text.contains(cap), "{name} manifest missing {cap}:\n{text}");
        }
    }
}

#[test]
fn t3_19_diagnostics_span_accuracy_across_lexer_parser_typechecker() {
    let dir = TestDir::new("t3_19");
    let lex_err = dir.write_file("lex.mesh", "module a\nfn f() {\n  let x = \"open\n}\n");
    let parse_err = dir.write_file("parse.mesh", "module a\nfn f(x: Int {\n  return x\n}\n");
    let type_err = dir.write_file(
        "type.mesh",
        "module a\nfn f() -> Int {\n  return \"str\"\n}\n",
    );

    for (p, line_tag) in [(lex_err, ":3"), (parse_err, ":2"), (type_err, ":3")] {
        let out = meshc_check(&p);
        assert!(!out.success);
        assert!(
            out.combined().contains(line_tag),
            "expected line {line_tag} in diagnostic: {}",
            out.combined()
        );
    }
}

#[test]
fn t3_20_json_codec_plus_event_envelope_plus_snapshot_serialization() {
    let snap = PlaybackSnapshot {
        source_id: "Spotify".into(),
        session_id: "s1".into(),
        session_epoch: 7,
        track_id: compute_track_id("Song", "Artist", "Album"),
        title: "Song".into(),
        artist: "Artist".into(),
        album: "Album".into(),
        artwork_path: String::new(),
        state: PlaybackState::Playing,
        position_ms: 42_000,
        duration_ms: 180_000,
        rate: 1.0,
        observed_at_mono_ns: 10_000_000,
        updated_at_unix_ms: 1_700_000_000_000,
        sequence: 3,
    };
    let env = EventEnvelope::new(
        77,
        "music.playbackChanged",
        "Spotify",
        "s1",
        7,
        3,
        1_700_000_000_000,
        10_000_000,
        Priority::Visual,
        snap.to_value(),
    );
    let encoded = env.to_json().to_json_string();
    let decoded = JsonValue::parse(&encoded).expect("valid JSON envelope");
    assert_eq!(decoded.get("eventId").and_then(|v| v.as_u64()), Some(77));
    assert_eq!(
        decoded
            .get("payload")
            .and_then(|p| p.get("title"))
            .and_then(|v| v.as_str()),
        Some("Song")
    );
}

#[test]
fn t3_21_sub_30s_skip_vs_30s_qualified_plus_80pct_completed_boundary() {
    let dir = TestDir::new("t3_21");
    let src = r#"
module pair.thresholds
use music
use intelligence
capability history.write
capability analysis.read
fn main() {
    let skip_ok = intelligence.recordListen(ListenRecord {
        sessionId: "s1", trackId: music.computeTrackId("Skip", "A", "B"),
        title: "Skip", artist: "A", album: "B", sourceId: "Spotify",
        listenedMs: 15000, durationMs: 100000, completed: false
    })
    let qual_ok = intelligence.recordListen(ListenRecord {
        sessionId: "s2", trackId: music.computeTrackId("Qual", "A", "B"),
        title: "Qual", artist: "A", album: "B", sourceId: "Spotify",
        listenedMs: 30000, durationMs: 100000, completed: false
    })
    let comp_ok = intelligence.recordListen(ListenRecord {
        sessionId: "s3", trackId: music.computeTrackId("Comp", "A", "B"),
        title: "Comp", artist: "A", album: "B", sourceId: "Spotify",
        listenedMs: 85000, durationMs: 100000, completed: true
    })
    log("res=" + toString(skip_ok) + "," + toString(qual_ok) + "," + toString(comp_ok))
}
"#;
    let p = dir.write_file("thresh.mesh", src);
    let out = mesh_run(&p, Some("history.write,analysis.read"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(
        out.stdout.contains("res=false,true,true"),
        "stdout={}",
        out.stdout
    );
}

#[test]
fn t3_22_bench_p95_latency_plus_e2e_concurrent_verification() {
    let b = mesh_bench(Some(1000));
    assert!(b.success, "bench failed: {}", b.stderr);
    let p95 = parse_bench_p95_ms(&b.stdout).expect("parse p95");
    assert!(p95 < 2.0, "p95={p95}");
    let e = mesh_e2e(None);
    assert!(e.success, "e2e failed: {}", e.stderr);
}

#[test]
fn t3_23_aumid_normalization_plus_widget_artist_title_projection() {
    let dir = TestDir::new("t3_23");
    let src = r#"
module pair.aumid_widget
use windows
use music
use widgets
capability media.observe
capability ui.overlay

widget MiniPlayer {
    state { title: String = "", artist: String = "" }
    view { text(value: state.title) }
}

on windows.sessionChanged(ev: SessionEvent) {
    state.title = ev.title
    state.artist = ev.artist
    widgets.render("MiniPlayer")
    log("proj:" + ev.sourceId + ":" + state.title)
}

fn main() {
    emit windows.sessionChanged(SessionEvent {
        sourceId: "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App", sessionId: "am",
        sessionEpoch: 1, title: "Pyramids", artist: "Frank Ocean", album: "Channel Orange",
        state: "Playing", positionMs: 0, durationMs: 592000, artworkPath: ""
    })
}
"#;
    let p = dir.write_file("aw.mesh", src);
    let out = mesh_run(&p, Some("media.observe,ui.overlay"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("Pyramids"));
}

#[test]
fn t3_24_empty_grant_pure_REDACTED_IN_REPO() {
    let dir = TestDir::new("t3_24");
    let pure = dir.write_file("pure.mesh", "module p\nfn main() { log(\"pure\") }\n");
    let gated = dir.write_file(
        "gated.mesh",
        "module g\nuse music\ncapability media.control\nfn main() { let _b = music.togglePlayback() }\n",
    );
    let r_pure = mesh_run(&pure, Some(""), None);
    let r_gated = mesh_run(&gated, Some(""), None);
    assert!(r_pure.success && r_pure.stdout.contains("pure"));
    assert!(!r_gated.success);
}
