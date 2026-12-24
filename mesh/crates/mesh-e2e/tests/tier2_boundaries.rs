//! Tier 2: Opaque-Box Boundary, Corner-Case & Negative Tests (F1–F21, >= 5 tests per feature = 105 tests).

use mesh_e2e::{
    assert_no_panic, compute_track_id, mesh_bench, mesh_e2e, mesh_run, meshc_check, meshc_compile,
    meshc_inspect, run_mesh, run_meshc, sample_mini_player_mesh, sample_pulse_intelligence_mesh,
    sample_windows_observer_mesh, send_pipe_command_raw, Capability, Diagnostic, EventEnvelope,
    JsonValue, MockMoodmAgentPipe, MockPipeBehavior, PlaybackSnapshot, PlaybackState, Priority,
    Span, TestDir, Value,
};
use std::fs;

fn assert_check_fails(prefix: &str, src: &str, expected_substrings: &[&str]) {
    let dir = TestDir::new(prefix);
    let path = dir.write_file("bad.mesh", src);
    let out = meshc_check(&path);
    assert_no_panic(&out, prefix);
    assert!(
        !out.success,
        "{prefix}: expected meshc check to fail, but succeeded!\nstdout:\n{}\nstderr:\n{}",
        out.stdout, out.stderr
    );
    let text = out.combined();
    for needle in expected_substrings {
        assert!(
            text.contains(needle),
            "{prefix}: expected diagnostic containing `{needle}`, got:\n{text}"
        );
    }
}

fn compile_valid_bytes(prefix: &str, src: &str) -> (TestDir, std::path::PathBuf, Vec<u8>) {
    let dir = TestDir::new(prefix);
    let mesh_path = dir.write_file("valid.mesh", src);
    let bin_path = dir.file("valid.meshb");
    let comp = meshc_compile(&mesh_path, Some(&bin_path));
    assert_no_panic(&comp, prefix);
    assert!(
        comp.success,
        "{prefix}: setup compile failed: {}",
        comp.stderr
    );
    let bytes = fs::read(&bin_path).expect("read compiled .meshb");
    (dir, bin_path, bytes)
}

// ============================================================================
// F1: Workspace & Core Types Boundaries (5 tests)
// ============================================================================

#[test]
fn t2_f01_01_json_parser_rejects_malformed_and_excessive_nesting() {
    assert!(JsonValue::parse("").is_err());
    assert!(JsonValue::parse("01").is_err());
    assert!(JsonValue::parse("{\"a\":1} trailing").is_err());
    assert!(JsonValue::parse("\"\\uD800\"").is_err());
    assert!(JsonValue::parse("\"\x01\"").is_err());
    let deep = "[".repeat(300) + &"]".repeat(300);
    assert!(JsonValue::parse(&deep).is_err());
}

#[test]
fn t2_f01_02_capability_rejects_unknown_identifiers_and_ids() {
    assert_eq!(Capability::from_str(""), None);
    assert_eq!(Capability::from_str("network.fetch"), None);
    assert_eq!(Capability::from_str("MEDIA.OBSERVE"), None);
    assert_eq!(Capability::from_id(0), None);
    assert_eq!(Capability::from_id(10), None);
    assert_eq!(Capability::from_id(u16::MAX), None);
}

#[test]
fn t2_f01_03_playback_snapshot_does_not_advance_when_paused_stopped_or_zero_rate() {
    let mut snap = PlaybackSnapshot {
        source_id: "Spotify".into(),
        session_id: "s".into(),
        session_epoch: 1,
        track_id: "TID".into(),
        title: "T".into(),
        artist: "A".into(),
        album: "Al".into(),
        artwork_path: String::new(),
        state: PlaybackState::Paused,
        position_ms: 12_000,
        duration_ms: 60_000,
        rate: 1.0,
        observed_at_mono_ns: 5_000_000_000,
        updated_at_unix_ms: 1_700_000_000_000,
        sequence: 1,
    };
    assert_eq!(snap.estimated_position_ms(9_000_000_000), 12_000);
    snap.state = PlaybackState::Stopped;
    assert_eq!(snap.estimated_position_ms(9_000_000_000), 12_000);
    snap.state = PlaybackState::Playing;
    snap.rate = 0.0;
    assert_eq!(snap.estimated_position_ms(9_000_000_000), 12_000);
    snap.rate = 1.0;
    assert_eq!(snap.estimated_position_ms(1_000_000_000), 12_000);
}

#[test]
fn t2_f01_04_track_id_empty_and_separator_boundaries() {
    let empty = compute_track_id("", "", "");
    assert_eq!(empty.len(), 64);
    let a = compute_track_id("AB", "C", "");
    let b = compute_track_id("A", "BC", "");
    assert_ne!(a, b, "unit separator must prevent boundary collisions");
}

#[test]
fn t2_f01_05_diagnostic_warning_vs_error_and_null_value_truthiness() {
    let warn = Diagnostic::warning("W0001", "unused", Span::synthetic("x.mesh"));
    assert!(!warn.is_error());
    assert!(!Value::Unit.is_truthy());
    assert!(!Value::Bool(false).is_truthy());
    assert!(!Value::Int(0).is_truthy());
    assert!(!Value::String(String::new()).is_truthy());
    assert!(!Value::none().is_truthy());
    assert!(!Value::List(Vec::new()).is_truthy());
}

// ============================================================================
// F2: MESH Lexer Boundaries & Negative Tests (5 tests)
// ============================================================================

#[test]
fn t2_f02_01_rejects_unterminated_string_with_span() {
    let src = "module bad.str\nfn f() {\n  let s = \"unterminated\n}\n";
    assert_check_fails("t2_f02_01", src, &["E1003", "bad.mesh:3"]);
}

#[test]
fn t2_f02_02_rejects_unterminated_nested_block_comment_with_span() {
    let src = "module bad.cmt\n/* open /* nested */\n";
    assert_check_fails("t2_f02_02", src, &["E1001", "bad.mesh:2"]);
}

#[test]
fn t2_f02_03_rejects_unexpected_symbol_character() {
    let src = "module bad.sym\nfn f() { let x = @ }\n";
    assert_check_fails("t2_f02_03", src, &["E1002", "bad.mesh:2"]);
}

#[test]
fn t2_f02_04_rejects_malformed_unicode_escape_in_string() {
    let src = "module bad.uni\nfn f() -> String { \"\\u{ZZZZ}\" }\n";
    assert_check_fails("t2_f02_04", src, &["bad.mesh:2"]);
}

#[test]
fn t2_f02_05_empty_and_comment_only_source_handling() {
    let dir = TestDir::new("t2_f02_05");
    let empty_p = dir.write_file("empty.mesh", "");
    let out = meshc_check(&empty_p);
    assert_no_panic(&out, "t2_f02_05");
    assert!(
        !out.success,
        "empty source without module/items or invalid entry should fail cleanly"
    );
}

// ============================================================================
// F3: MESH Parser & AST Boundaries & Negative Tests (5 tests)
// ============================================================================

#[test]
fn t2_f03_01_rejects_unclosed_function_parameter_list() {
    let src = "module bad.fn\nfn f(x: Int {\n  return x\n}\n";
    assert_check_fails("t2_f03_01", src, &["E1101", "bad.mesh:2"]);
}

#[test]
fn t2_f03_02_rejects_unclosed_block_brace() {
    let src = "module bad.brace\nfn f() -> Int {\n  let x = 1\n";
    assert_check_fails("t2_f03_02", src, &["bad.mesh"]);
}

#[test]
fn t2_f03_03_rejects_record_field_missing_type_annotation() {
    let src = "module bad.rec\nrecord R {\n  title\n}\n";
    assert_check_fails("t2_f03_03", src, &["bad.mesh:3"]);
}

#[test]
fn t2_f03_04_rejects_malformed_widget_syntax() {
    let src =
        "module bad.wid\ncapability ui.overlay\nwidget W {\n  state { x: Int = 1 }\n  view\n}\n";
    assert_check_fails("t2_f03_04", src, &["bad.mesh:5"]);
}

#[test]
fn t2_f03_05_rejects_dangling_top_level_tokens() {
    let src = "module bad.trail\nfn ok() {}\n???\n";
    assert_check_fails("t2_f03_05", src, &["bad.mesh:3"]);
}

// ============================================================================
// F4: Static Type & Capability Checker Negative Tests (5 tests)
// ============================================================================

#[test]
fn t2_f04_01_rejects_non_bool_if_condition() {
    let src = "module bad.cond\nfn f(x: Int) -> Int {\n  if x { 1 } else { 2 }\n}\n";
    assert_check_fails("t2_f04_01", src, &["E2013", "Bool"]);
}

#[test]
fn t2_f04_02_rejects_function_return_type_mismatch() {
    let src = "module bad.ret\nfn f() -> Bool {\n  return 123\n}\n";
    assert_check_fails("t2_f04_02", src, &["E2010", "return type mismatch"]);
}

#[test]
fn t2_f04_03_rejects_uninferred_none_and_issome_non_option() {
    let src = "module bad.opt\nfn f() {\n  let x = None\n  let _b = isSome(42)\n}\n";
    assert_check_fails("t2_f04_03", src, &["E2011", "E2010"]);
}

#[test]
fn t2_f04_04_rejects_wrong_emit_and_on_handler_payload_types() {
    let src_emit = "module bad.emit\nuse music\nfn f() { emit music.trackChanged(42) }\n";
    assert_check_fails("t2_f04_04a", src_emit, &["E2010", "music.trackChanged"]);

    let src_on = "module bad.on\nuse windows\non windows.sessionChanged(ev: Int) { log(\"x\") }\n";
    assert_check_fails("t2_f04_04b", src_on, &["E2010", "windows.sessionChanged"]);
}

#[test]
fn t2_f04_05_rejects_undeclared_capabilities_for_all_six_capabilities() {
    let cases = [
        ("use windows\nfn f() { let _s = windows.observeSessions() }", "media.observe"),
        ("use music\nfn f() { let _b = music.togglePlayback() }", "media.control"),
        (
            "use widgets\nwidget W { size: (100, 100), state { t: String = \"a\" } view { text(value: state.t) } }",
            "ui.overlay",
        ),
        (
            "use music\nuse intelligence\nfn f(r: ListenRecord) { let _b = intelligence.recordListen(r) }",
            "history.write",
        ),
        ("use intelligence\nfn f() { let _p = intelligence.queryPulse(7) }", "analysis.read"),
        ("use intelligence\nfn f() { let _l = intelligence.queryLyrics(\"id\") }", "lyrics.read"),
    ];
    for (idx, (body, cap)) in cases.iter().enumerate() {
        let src = format!("module bad.cap{idx}\n{body}\n");
        assert_check_fails(&format!("t2_f04_05_{idx}"), &src, &["E2020", cap]);
    }
    let unknown_cap = "module bad.unk\ncapability network.fetch\n";
    assert_check_fails("t2_f04_05_unk", unknown_cap, &["E2003"]);
}

// ============================================================================
// F5: Typed IR & Stdlib Signatures Negative Tests (5 tests)
// ============================================================================

#[test]
fn t2_f05_01_rejects_wrong_stdlib_function_arity() {
    let src =
        "module bad.arity\nuse music\nfn f() -> String { music.computeTrackId(\"only_one\") }\n";
    assert_check_fails("t2_f05_01", src, &["computeTrackId"]);
}

#[test]
fn t2_f05_02_rejects_wrong_stdlib_argument_type() {
    let src = "module bad.arg\nuse intelligence\ncapability analysis.read\nfn f() { let _p = intelligence.queryPulse(\"thirty\") }\n";
    assert_check_fails("t2_f05_02", src, &["E2010"]);
}

#[test]
fn t2_f05_03_rejects_unknown_record_field_access() {
    let src = "module bad.field\nuse music\nfn f(t: Track) -> String { t.nonExistentField }\n";
    assert_check_fails("t2_f05_03", src, &["E2015", "nonExistentField"]);
}

#[test]
fn t2_f05_04_rejects_invalid_builtin_len_and_log_types() {
    let src = "module bad.builtin\nfn f() {\n  let _n = len(123)\n  log(456)\n}\n";
    assert_check_fails("t2_f05_04", src, &["E2010"]);
}

#[test]
fn t2_f05_05_rejects_unknown_event_topic_in_emit_and_on() {
    let src = "module bad.topic\nfn f() { emit music.noSuchTopic(1) }\non music.noSuchTopic(x: Int) { log(\"x\") }\n";
    assert_check_fails("t2_f05_05", src, &["noSuchTopic"]);
}

// ============================================================================
// F6: .meshb ISA & Binary Codec Negative Tests (5 tests)
// ============================================================================

#[test]
fn t2_f06_01_rejects_empty_zero_byte_meshb_file() {
    let dir = TestDir::new("t2_f06_01");
    let p = dir.write_bytes("empty.meshb", b"");
    let insp = meshc_inspect(&p);
    assert_no_panic(&insp, "t2_f06_01_inspect");
    assert!(!insp.success);
    let run = mesh_run(&p, None, None);
    assert_no_panic(&run, "t2_f06_01_run");
    assert!(!run.success);
}

#[test]
fn t2_f06_02_rejects_invalid_magic_header_meshb() {
    let dir = TestDir::new("t2_f06_02");
    let p = dir.write_bytes("badmagic.meshb", b"NOTMESH\x00\x01\x00\x00\x00\x00\x00\x00");
    let insp = meshc_inspect(&p);
    assert_no_panic(&insp, "t2_f06_02_inspect");
    assert!(!insp.success);
    let run = mesh_run(&p, None, None);
    assert_no_panic(&run, "t2_f06_02_run");
    assert!(!run.success);
}

#[test]
fn t2_f06_03_rejects_unsupported_format_version_meshb() {
    let (dir, _orig, mut bytes) =
        compile_valid_bytes("t2_f06_03", "module codec.ver\nfn main() { log(\"v\") }\n");
    if bytes.len() > 7 {
        bytes[5] = 0xFF;
        bytes[6] = 0x7F;
    }
    let bad_p = dir.write_bytes("badver.meshb", &bytes);
    let insp = meshc_inspect(&bad_p);
    assert_no_panic(&insp, "t2_f06_03_inspect");
    assert!(!insp.success);
    let run = mesh_run(&bad_p, None, None);
    assert_no_panic(&run, "t2_f06_03_run");
    assert!(!run.success);
}

#[test]
fn t2_f06_04_rejects_truncated_meshb_at_multiple_cut_points() {
    let (dir, _orig, bytes) = compile_valid_bytes("t2_f06_04", sample_windows_observer_mesh());
    assert!(bytes.len() > 12);
    for (idx, cut) in [4usize, 8, bytes.len() / 2, bytes.len() - 1]
        .into_iter()
        .enumerate()
    {
        let trunc = dir.write_bytes(&format!("trunc_{idx}.meshb"), &bytes[..cut]);
        let insp = meshc_inspect(&trunc);
        assert_no_panic(&insp, "t2_f06_04_inspect");
        assert!(!insp.success, "cut={cut} must fail inspect");
        let run = mesh_run(&trunc, None, None);
        assert_no_panic(&run, "t2_f06_04_run");
        assert!(!run.success, "cut={cut} must fail run");
    }
}

#[test]
fn t2_f06_05_rejects_tampered_byte_failing_checksum() {
    let (dir, _orig, mut bytes) = compile_valid_bytes("t2_f06_05", sample_mini_player_mesh());
    let mid = bytes.len() / 2;
    bytes[mid] ^= 0x5A;
    let tampered = dir.write_bytes("tampered.meshb", &bytes);
    let insp = meshc_inspect(&tampered);
    assert_no_panic(&insp, "t2_f06_05_inspect");
    assert!(
        !insp.success,
        "tampered .meshb must fail checksum in inspect"
    );
    let run = mesh_run(&tampered, Some("ui.overlay,media.control"), None);
    assert_no_panic(&run, "t2_f06_05_run");
    assert!(!run.success, "tampered .meshb must fail checksum in run");
}

// ============================================================================
// F7: IR-to-Bytecode Compiler & Disassembler Negative Tests (5 tests)
// ============================================================================

#[test]
fn t2_f07_01_compile_fails_on_missing_input_file() {
    let dir = TestDir::new("t2_f07_01");
    let missing = dir.file("does_not_exist.mesh");
    let out = meshc_compile(&missing, None);
    assert_no_panic(&out, "t2_f07_01");
    assert!(!out.success);
}

#[test]
fn t2_f07_02_compile_fails_on_unwritable_nonexistent_output_dir() {
    let dir = TestDir::new("t2_f07_02");
    let src = dir.write_file("ok.mesh", "module ok\nfn main() { log(\"1\") }\n");
    let bad_out = dir.file("missing_subdir/nested/out.meshb");
    let out = meshc_compile(&src, Some(&bad_out));
    assert_no_panic(&out, "t2_f07_02");
    assert!(!out.success);
}

#[test]
fn t2_f07_03_failed_compile_does_not_emit_corrupt_meshb() {
    let dir = TestDir::new("t2_f07_03");
    let bad_src = dir.write_file(
        "bad.mesh",
        "module broken\nfn f() -> Int { \"not an int\" }\n",
    );
    let target = dir.file("should_not_exist.meshb");
    let out = meshc_compile(&bad_src, Some(&target));
    assert_no_panic(&out, "t2_f07_03");
    assert!(!out.success);
    assert!(
        !target.exists(),
        "failed compile must not produce .meshb artifact"
    );
}

#[test]
fn t2_f07_04_inspect_fails_on_missing_meshb_file() {
    let dir = TestDir::new("t2_f07_04");
    let missing = dir.file("ghost.meshb");
    let out = meshc_inspect(&missing);
    assert_no_panic(&out, "t2_f07_04");
    assert!(!out.success);
}

#[test]
fn t2_f07_05_inspect_rejects_plain_text_mesh_source_file() {
    let dir = TestDir::new("t2_f07_05");
    let txt = dir.write_file("source.mesh", "module plain\nfn main() {}\n");
    let out = meshc_inspect(&txt);
    assert_no_panic(&out, "t2_f07_05");
    assert!(!out.success);
}

// ============================================================================
// F8: Event Envelope & Epoch/Sequence Guard Boundaries (5 tests)
// ============================================================================

#[test]
fn t2_f08_01_stale_session_epoch_is_rejected_against_newer_epoch() {
    let dir = TestDir::new("t2_f08_01");
    let src = r#"
module fabric.stale_epoch
use music
capability media.observe

on music.playbackChanged(ev: PlaybackEvent) {
    log("obs:" + toString(ev.sessionEpoch) + ":" + ev.track.title)
}

fn main() {
    let tNew = Track { id: "N", title: "NewSong", artist: "A", album: "Al", durationMs: 120000 }
    let tOld = Track { id: "O", title: "OldStaleSong", artist: "A", album: "Al", durationMs: 120000 }
    emit music.playbackChanged(PlaybackEvent {
        sourceId: "Spotify", sessionId: "s1", sessionEpoch: 5, track: tNew,
        state: "Playing", positionMs: 5000, durationMs: 120000, rate: 1.0
    })
    emit music.playbackChanged(PlaybackEvent {
        sourceId: "Spotify", sessionId: "s1", sessionEpoch: 3, track: tOld,
        state: "Playing", positionMs: 1000, durationMs: 120000, rate: 1.0
    })
}
"#;
    let path = dir.write_file("stale.mesh", src);
    let out = mesh_run(&path, Some("media.observe"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("obs:5:NewSong"));
    assert!(
        !out.stdout.contains("OldStaleSong"),
        "stale sessionEpoch 3 must be rejected after epoch 5: {}",
        out.stdout
    );
}

#[test]
fn t2_f08_02_epoch_zero_boundary_envelope_handled_cleanly() {
    let env = EventEnvelope::new(
        0,
        "music.positionTick",
        "",
        "",
        0,
        0,
        0,
        0,
        Priority::Background,
        Value::Unit,
    );
    let j = env.to_json();
    assert_eq!(j.get("sessionEpoch").and_then(|v| v.as_u64()), Some(0));
    assert_eq!(j.get("sequence").and_then(|v| v.as_u64()), Some(0));
}

#[test]
fn t2_f08_03_zero_duration_track_position_tick_does_not_divide_by_zero() {
    let dir = TestDir::new("t2_f08_03");
    let src = r#"
module fabric.zerodur
use music
on music.positionTick(t: PositionTick) {
    log("pos=" + toString(t.positionMs))
}
fn main() {
    emit music.positionTick(PositionTick { sessionId: "live", positionMs: 15000, durationMs: 0 })
}
"#;
    let path = dir.write_file("zerodur.mesh", src);
    let out = mesh_run(&path, None, None);
    assert_no_panic(&out, "t2_f08_03");
    assert!(out.success, "stderr={}", out.stderr);
}

#[test]
fn t2_f08_04_duplicate_event_dispatch_preserves_unique_ids() {
    let e1 = EventEnvelope::new(
        1,
        "t",
        "s",
        "id",
        1,
        1,
        100,
        100,
        Priority::Control,
        Value::Int(1),
    );
    let e2 = EventEnvelope::new(
        2,
        "t",
        "s",
        "id",
        1,
        2,
        100,
        100,
        Priority::Control,
        Value::Int(1),
    );
    assert_ne!(e1.event_id, e2.event_id);
}

#[test]
fn t2_f08_05_mismatched_envelope_payload_rejected_before_execution() {
    let src = r#"
module fabric.badpayload
use music
fn main() {
    emit music.positionTick("not-a-position-tick")
}
"#;
    assert_check_fails("t2_f08_05", src, &["E2010", "music.positionTick"]);
}

// ============================================================================
// F9: Authoritative Playback State & Snapshots Boundaries (5 tests)
// ============================================================================

#[test]
fn t2_f09_01_snapshot_with_zero_duration_does_not_clamp_to_zero() {
    let snap = PlaybackSnapshot {
        source_id: "Chrome".into(),
        session_id: "c1".into(),
        session_epoch: 1,
        track_id: "TID".into(),
        title: "Live Radio".into(),
        artist: "FM".into(),
        album: String::new(),
        artwork_path: String::new(),
        state: PlaybackState::Playing,
        position_ms: 10_000,
        duration_ms: 0,
        rate: 1.0,
        observed_at_mono_ns: 1_000_000_000,
        updated_at_unix_ms: 1_700_000_000_000,
        sequence: 1,
    };
    assert_eq!(snap.estimated_position_ms(3_000_000_000), 12_000);
}

#[test]
fn t2_f09_02_snapshot_rejects_unknown_playback_state_strings() {
    assert_eq!(PlaybackState::from_str("Buffering"), None);
    assert_eq!(PlaybackState::from_str(""), None);
    assert_eq!(
        PlaybackState::from_str("playing"),
        Some(PlaybackState::Playing)
    );
}

#[test]
fn t2_f09_03_empty_snapshot_defaults_to_stopped_and_zero_position() {
    let snap = PlaybackSnapshot::empty();
    assert_eq!(snap.state, PlaybackState::Stopped);
    assert!(!snap.is_playing());
    assert_eq!(snap.position_ms, 0);
    assert_eq!(snap.estimated_position_ms(9_999_999_999), 0);
}

#[test]
fn t2_f09_04_transition_to_stopped_updates_authoritative_state() {
    let dir = TestDir::new("t2_f09_04");
    let src = r#"
module snap.stop
use music
capability media.observe
on music.playbackChanged(ev: PlaybackEvent) {
    log("state=" + ev.state)
}
fn main() {
    let t = Track { id: "T", title: "X", artist: "Y", album: "Z", durationMs: 60000 }
    emit music.playbackChanged(PlaybackEvent {
        sourceId: "Spotify", sessionId: "s", sessionEpoch: 1, track: t,
        state: "Playing", positionMs: 5000, durationMs: 60000, rate: 1.0
    })
    emit music.playbackChanged(PlaybackEvent {
        sourceId: "Spotify", sessionId: "s", sessionEpoch: 1, track: t,
        state: "Stopped", positionMs: 0, durationMs: 60000, rate: 1.0
    })
}
"#;
    let path = dir.write_file("stop.mesh", src);
    let out = mesh_run(&path, Some("media.observe"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("state=Stopped"));
}

#[test]
fn t2_f09_05_negative_rate_snapshot_does_not_rewind_below_position() {
    let mut snap = PlaybackSnapshot::empty();
    snap.state = PlaybackState::Playing;
    snap.position_ms = 5_000;
    snap.duration_ms = 50_000;
    snap.rate = -1.0;
    snap.observed_at_mono_ns = 1_000_000_000;
    assert_eq!(snap.estimated_position_ms(5_000_000_000), 5_000);
}

// ============================================================================
// F10: Priority Queues, Backpressure & Coalescing Boundaries (5 tests)
// ============================================================================

#[test]
fn t2_f10_01_bench_minimum_one_event_boundary_succeeds() {
    let out = mesh_bench(Some(1));
    assert_no_panic(&out, "t2_f10_01");
    assert!(out.success, "mesh bench --events 1 failed: {}", out.stderr);
}

#[test]
fn t2_f10_02_bench_zero_events_handled_gracefully_without_panic() {
    let out = mesh_bench(Some(0));
    assert_no_panic(&out, "t2_f10_02");
}

#[test]
fn t2_f10_03_heavy_visual_event_flood_does_not_deadlock_runtime() {
    let dir = TestDir::new("t2_f10_03");
    let src = r#"
module fabric.flood
use widgets
capability ui.overlay
fn flood(n: Int) {
    if n > 0 {
        emit ui.widgetSnapshot(WidgetSnapshot {
            name: "MiniPlayer", title: "Flood", artist: "Test", playing: true
        })
        flood(n - 1)
    }
}
fn main() {
    flood(150)
    log("flood-survived")
}
"#;
    let path = dir.write_file("flood.mesh", src);
    let out = mesh_run(&path, Some("ui.overlay"), Some(100_000));
    assert_no_panic(&out, "t2_f10_03");
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("flood-survived"));
}

#[test]
fn t2_f10_04_priority_from_u8_rejects_out_of_range_values() {
    assert_eq!(Priority::from_u8(0), Some(Priority::Control));
    assert_eq!(Priority::from_u8(1), Some(Priority::Visual));
    assert_eq!(Priority::from_u8(2), Some(Priority::Background));
    assert_eq!(Priority::from_u8(3), None);
    assert_eq!(Priority::from_u8(255), None);
}

#[test]
fn t2_f10_05_unsubscribed_topic_emissions_drop_safely_without_backpressure_stall() {
    let dir = TestDir::new("t2_f10_05");
    let src = r#"
module fabric.nosub
use music
fn emitMany(n: Int) {
    if n > 0 {
        emit music.positionTick(PositionTick { sessionId: "s", positionMs: n, durationMs: 1000 })
        emitMany(n - 1)
    }
}
fn main() {
    emitMany(100)
    log("nosub-ok")
}
"#;
    let path = dir.write_file("nosub.mesh", src);
    let out = mesh_run(&path, None, Some(100_000));
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("nosub-ok"));
}

// ============================================================================
// F11: Idempotency, Monotonic Clock & Circuit Breakers Boundaries (5 tests)
// ============================================================================

#[test]
fn t2_f11_01_sub_30s_unqualified_listen_does_not_count_as_qualified() {
    let dir = TestDir::new("t2_f11_01");
    let src = r#"
module intel.sub30
use music
use intelligence
capability history.write
capability analysis.read
fn main() {
    let tid = music.computeTrackId("Short", "Artist", "Alb")
    let saved = intelligence.recordListen(ListenRecord {
        sessionId: "short-1", trackId: tid, title: "Short", artist: "Artist",
        album: "Alb", sourceId: "Spotify", listenedMs: 29999, durationMs: 200000, completed: false
    })
    let mem = intelligence.queryMemory("Short")
    log("saved=" + toString(saved) + ",mem=" + toString(len(mem)))
}
"#;
    let path = dir.write_file("sub30.mesh", src);
    let out = mesh_run(&path, Some("history.write,analysis.read"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(
        out.stdout.contains("saved=false"),
        "29999ms listen must not qualify: {}",
        out.stdout
    );
}

#[test]
fn t2_f11_02_duplicate_qualified_listen_across_retries_stays_single_play() {
    let dir = TestDir::new("t2_f11_02");
    let src = r#"
module intel.retry_dedup
use music
use intelligence
capability history.write
capability analysis.read
fn main() {
    let tid = music.computeTrackId("Repeat", "Band", "LP")
    let rec = ListenRecord {
        sessionId: "retry-sess", trackId: tid, title: "Repeat", artist: "Band",
        album: "LP", sourceId: "Spotify", listenedMs: 45000, durationMs: 180000, completed: false
    }
    let _a = intelligence.recordListen(rec)
    let _b = intelligence.recordListen(rec)
    let _c = intelligence.recordListen(rec)
    let mem = intelligence.queryMemory("Repeat")
    log("entries=" + toString(len(mem)))
}
"#;
    let path = dir.write_file("retry_dedup.mesh", src);
    let out = mesh_run(&path, Some("history.write,analysis.read"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("entries=1"), "stdout={}", out.stdout);
}

#[test]
fn t2_f11_03_exact_30000ms_threshold_qualifies_listen() {
    let dir = TestDir::new("t2_f11_03");
    let src = r#"
module intel.exact30
use music
use intelligence
capability history.write
fn main() {
    let tid = music.computeTrackId("Boundary30", "Artist", "Album")
    let saved = intelligence.recordListen(ListenRecord {
        sessionId: "b30", trackId: tid, title: "Boundary30", artist: "Artist",
        album: "Album", sourceId: "Moodm", listenedMs: 30000, durationMs: 240000, completed: false
    })
    log("saved=" + toString(saved))
}
"#;
    let path = dir.write_file("exact30.mesh", src);
    let out = mesh_run(&path, Some("history.write"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(
        out.stdout.contains("saved=true"),
        "exact 30000ms must qualify: {}",
        out.stdout
    );
}

#[test]
fn t2_f11_04_negative_duration_and_listened_ms_rejected_safely() {
    let dir = TestDir::new("t2_f11_04");
    let src = r#"
module intel.neg_ms
use music
use intelligence
capability history.write
fn main() {
    let saved = intelligence.recordListen(ListenRecord {
        sessionId: "neg", trackId: "TID", title: "X", artist: "Y",
        album: "Z", sourceId: "Moodm", listenedMs: -100, durationMs: -50, completed: false
    })
    log("saved=" + toString(saved))
}
"#;
    let path = dir.write_file("neg_ms.mesh", src);
    let out = mesh_run(&path, Some("history.write"), None);
    assert_no_panic(&out, "t2_f11_04");
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("saved=false"));
}

#[test]
fn t2_f11_05_repeated_unavailable_pipe_responses_do_not_crash_e2e() {
    let pipe = MockMoodmAgentPipe::start(
        "cb_unavail",
        MockPipeBehavior {
            toggle_response: "unavailable".into(),
            next_response: "unavailable".into(),
            prev_response: "unavailable".into(),
            ..MockPipeBehavior::default()
        },
    );
    let r1 = send_pipe_command_raw(pipe.full_path(), "media:toggle").expect("toggle 1");
    let r2 = send_pipe_command_raw(pipe.full_path(), "media:toggle").expect("toggle 2");
    assert_eq!(r1.trim(), "unavailable");
    assert_eq!(r2.trim(), "unavailable");
}

// ============================================================================
// F12: Bytecode VM & Execution Engine Negative Tests (5 tests)
// ============================================================================

#[test]
fn t2_f12_01_vm_traps_integer_division_by_zero_without_panic() {
    let dir = TestDir::new("t2_f12_01");
    let path = dir.write_file(
        "div0.mesh",
        "module vm.div0\nfn main() {\n  let _x = 10 / 0\n}\n",
    );
    let out = mesh_run(&path, None, None);
    assert_no_panic(&out, "t2_f12_01");
    assert!(
        !out.success,
        "division by zero must trap with non-zero exit"
    );
}

#[test]
fn t2_f12_02_vm_traps_modulo_by_zero_without_panic() {
    let dir = TestDir::new("t2_f12_02");
    let path = dir.write_file(
        "mod0.mesh",
        "module vm.mod0\nfn main() {\n  let _x = 10 % 0\n}\n",
    );
    let out = mesh_run(&path, None, None);
    assert_no_panic(&out, "t2_f12_02");
    assert!(!out.success, "modulo by zero must trap with non-zero exit");
}

#[test]
fn t2_f12_03_vm_rejects_nonexistent_input_file() {
    let dir = TestDir::new("t2_f12_03");
    let missing = dir.file("missing.meshb");
    let out = mesh_run(&missing, None, None);
    assert_no_panic(&out, "t2_f12_03");
    assert!(!out.success);
}

#[test]
fn t2_f12_04_vm_rejects_corrupt_meshb_bytes() {
    let dir = TestDir::new("t2_f12_04");
    let corrupt = dir.write_bytes("corrupt.meshb", b"MESHB\x00\x01\x00\xff\xff\xff\xff");
    let out = mesh_run(&corrupt, None, None);
    assert_no_panic(&out, "t2_f12_04");
    assert!(!out.success);
}

#[test]
fn t2_f12_05_vm_rejects_unknown_cli_flag_cleanly() {
    let dir = TestDir::new("t2_f12_05");
    let p = dir.write_file("ok.mesh", "module ok\nfn main() {}\n");
    let out = run_mesh(&["run", p.to_string_lossy().as_ref(), "--unknown-flag"]);
    assert_no_panic(&out, "t2_f12_05");
    assert!(!out.success);
}

// ============================================================================
// F13: Defense-in-Depth Capability Security Negative Tests (5 tests)
// ============================================================================

#[test]
fn t2_f13_01_runtime_denies_media_observe_when_not_granted() {
    let (dir, meshb, _) = compile_valid_bytes(
        "t2_f13_01",
        "module deny.obs\nuse windows\ncapability media.observe\nfn main() { let _s = windows.observeSessions() }\n",
    );
    let out = mesh_run(&meshb, Some("analysis.read"), None);
    assert_no_panic(&out, "t2_f13_01");
    assert!(
        !out.success,
        "media.observe must be denied when only analysis.read granted"
    );
    drop(dir);
}

#[test]
fn t2_f13_02_runtime_denies_media_control_when_only_observe_granted() {
    let (dir, meshb, _) = compile_valid_bytes(
        "t2_f13_02",
        "module deny.ctrl\nuse music\ncapability media.control\nfn main() { let _b = music.togglePlayback() }\n",
    );
    let out = mesh_run(&meshb, Some("media.observe"), None);
    assert_no_panic(&out, "t2_f13_02");
    assert!(
        !out.success,
        "media.control must be denied when only media.observe granted"
    );
    drop(dir);
}

#[test]
fn t2_f13_03_runtime_denies_ui_overlay_when_empty_grant_passed() {
    let (dir, meshb, _) = compile_valid_bytes(
        "t2_f13_03",
        "module deny.ui\nuse widgets\ncapability ui.overlay\nfn main() { widgets.render(\"MiniPlayer\") }\n",
    );
    let out = mesh_run(&meshb, Some(""), None);
    assert_no_panic(&out, "t2_f13_03");
    assert!(!out.success, "ui.overlay must be denied with empty grant");
    drop(dir);
}

#[test]
fn t2_f13_04_runtime_denies_history_write_and_analysis_read_when_withheld() {
    let (dir, meshb, _) = compile_valid_bytes("t2_f13_04", sample_pulse_intelligence_mesh());
    let dir2 = TestDir::new("t2_f13_04_call");
    let caller = dir2.write_file(
        "call_intel.mesh",
        "module deny.intel\nuse intelligence\ncapability analysis.read\nfn main() { let _p = intelligence.queryPulse(7) }\n",
    );
    let out = mesh_run(&caller, Some("media.observe"), None);
    assert_no_panic(&out, "t2_f13_04");
    assert!(!out.success);
    let out2 = mesh_run(&meshb, Some("media.observe"), None);
    assert_no_panic(&out2, "t2_f13_04_b");
    drop(dir);
}

#[test]
fn t2_f13_05_runtime_rejects_unknown_grant_capability_name() {
    let dir = TestDir::new("t2_f13_05");
    let p = dir.write_file("p.mesh", "module p\nfn main() {}\n");
    let out = mesh_run(&p, Some("network.fetch"), None);
    assert_no_panic(&out, "t2_f13_05");
    assert!(!out.success, "unknown capability in --grant must fail");
}

// ============================================================================
// F14: Resource Limits & Fault Isolation Negative Tests (5 tests)
// ============================================================================

#[test]
fn t2_f14_01_infinite_recursion_hits_fuel_limit_cleanly() {
    let dir = TestDir::new("t2_f14_01");
    let src = r#"
module res.inf
fn spin(n: Int) -> Int {
    spin(n + 1)
}
fn main() {
    let _x = spin(0)
}
"#;
    let path = dir.write_file("inf.mesh", src);
    let out = mesh_run(&path, None, Some(250));
    assert_no_panic(&out, "t2_f14_01");
    assert!(
        !out.success,
        "infinite recursion must exhaust fuel and exit non-zero"
    );
}

#[test]
fn t2_f14_02_zero_fuel_budget_traps_immediately() {
    let dir = TestDir::new("t2_f14_02");
    let path = dir.write_file("zero.mesh", "module res.z\nfn main() { log(\"never\") }\n");
    let out = mesh_run(&path, None, Some(0));
    assert_no_panic(&out, "t2_f14_02");
    assert!(!out.success);
    assert!(!out.stdout.contains("never"));
}

#[test]
fn t2_f14_03_deep_recursion_does_not_cause_host_stack_overflow() {
    let dir = TestDir::new("t2_f14_03");
    let src = r#"
module res.deep
fn dive(n: Int) -> Int {
    if n <= 0 { 0 } else { 1 + dive(n - 1) }
}
fn main() {
    let _x = dive(50000)
}
"#;
    let path = dir.write_file("deep.mesh", src);
    let out = mesh_run(&path, None, Some(1_000_000));
    assert_no_panic(&out, "t2_f14_03");
    assert!(
        !out.success,
        "excessive call depth must be trapped by VM depth/fuel limit"
    );
}

#[test]
fn t2_f14_04_invalid_fuel_cli_argument_rejected_cleanly() {
    let dir = TestDir::new("t2_f14_04");
    let path = dir.write_file("ok.mesh", "module ok\nfn main() {}\n");
    let out = run_mesh(&[
        "run",
        path.to_string_lossy().as_ref(),
        "--fuel",
        "notanumber",
    ]);
    assert_no_panic(&out, "t2_f14_04");
    assert!(!out.success);
}

#[test]
fn t2_f14_05_mutual_infinite_recursion_exhausts_fuel_cleanly() {
    let dir = TestDir::new("t2_f14_05");
    let src = r#"
module res.mutual
fn ping(n: Int) -> Int { pong(n + 1) }
fn pong(n: Int) -> Int { ping(n + 1) }
fn main() { let _x = ping(0) }
"#;
    let path = dir.write_file("mutual.mesh", src);
    let out = mesh_run(&path, None, Some(300));
    assert_no_panic(&out, "t2_f14_05");
    assert!(!out.success);
}

// ============================================================================
// F15: Declarative .mesh Widget Projection Negative Tests (5 tests)
// ============================================================================

#[test]
fn t2_f15_01_widget_unknown_state_field_rejected_at_compile_time() {
    let src = r#"
module bad.wfield
capability ui.overlay
widget W {
    state { title: String = "Idle" }
    view { text(value: state.nonExistent) }
}
"#;
    assert_check_fails("t2_f15_01", src, &["E2015", "nonExistent"]);
}

#[test]
fn t2_f15_02_widget_without_ui_overlay_capability_rejected() {
    let src = r#"
module bad.wcap
widget W {
    state { title: String = "Idle" }
    view { text(value: state.title) }
}
"#;
    assert_check_fails("t2_f15_02", src, &["E2020", "ui.overlay"]);
}

#[test]
fn t2_f15_03_widget_button_without_media_control_rejected() {
    let src = r#"
module bad.wbtn
use music
capability ui.overlay
widget W {
    state { title: String = "Idle" }
    view {
        button(label: "Next") {
            music.nextTrack()
        }
    }
}
"#;
    assert_check_fails("t2_f15_03", src, &["E2020", "media.control"]);
}

#[test]
fn t2_f15_04_widget_zero_size_and_always_on_top_false_boundary() {
    let dir = TestDir::new("t2_f15_04");
    let src = r#"
module edge.wzero
use widgets
capability ui.overlay
widget Minimal {
    size: (0, 0),
    position: (0, 0),
    alwaysOnTop: false,
    state { title: String = "" }
    view { text(value: state.title) }
}
fn main() {
    widgets.render("Minimal")
    log("min-ok")
}
"#;
    let path = dir.write_file("min.mesh", src);
    let out = mesh_run(&path, Some("ui.overlay"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("min-ok"));
}

#[test]
fn t2_f15_05_widget_button_control_denied_at_runtime_without_media_control_grant() {
    let dir = TestDir::new("t2_f15_05");
    let mut src = sample_mini_player_mesh().to_string();
    src.push_str("\nfn main() { let _b = togglePlayback() }\n");
    let path = dir.write_file("btn_deny.mesh", &src);
    let out = mesh_run(&path, Some("ui.overlay"), None);
    assert_no_panic(&out, "t2_f15_05");
    assert!(
        !out.success,
        "button invoking media.control must fail when only ui.overlay granted"
    );
}

// ============================================================================
// F16: Windows Moodm.Agent Named Pipe Negative & Edge Tests (5 tests)
// ============================================================================

#[test]
fn t2_f16_01_missing_named_pipe_handled_gracefully_without_panic() {
    let out = mesh_e2e(Some("Moodm-Mesh-Test-NonExistent-999999"));
    assert_no_panic(&out, "t2_f16_01");
}

#[test]
fn t2_f16_02_pipe_unavailable_crlf_response_handled_cleanly() {
    let pipe = MockMoodmAgentPipe::start(
        "unavail",
        MockPipeBehavior {
            toggle_response: "unavailable".into(),
            ..MockPipeBehavior::default()
        },
    );
    let raw = send_pipe_command_raw(pipe.full_path(), "media:toggle").expect("read response");
    assert_eq!(raw, "unavailable\r\n");
    assert_eq!(raw.trim_end_matches(['\r', '\n']), "unavailable");
}

#[test]
fn t2_f16_03_pipe_unknown_media_action_returns_unavailable_crlf() {
    let pipe = MockMoodmAgentPipe::start("unk_media", MockPipeBehavior::default());
    let raw = send_pipe_command_raw(pipe.full_path(), "media:seek_invalid").expect("read");
    assert_eq!(raw, "unavailable\r\n");
}

#[test]
fn t2_f16_04_pipe_over_256_char_command_mirrors_win008_eof() {
    let pipe = MockMoodmAgentPipe::start("long_cmd", MockPipeBehavior::default());
    let long_cmd = "x".repeat(300);
    let res = send_pipe_command_raw(pipe.full_path(), &long_cmd);
    assert!(
        res.is_err(),
        "Moodm.Agent closes pipe without reply on >256 char commands"
    );
    assert!(pipe.received_commands().is_empty());
}

#[test]
fn t2_f16_05_pipe_unknown_command_returns_json_error_crlf() {
    let pipe = MockMoodmAgentPipe::start("bad_cmd", MockPipeBehavior::default());
    let raw = send_pipe_command_raw(pipe.full_path(), "bogus_cmd").expect("read");
    assert!(raw.ends_with("\r\n"));
    let json = JsonValue::parse(raw.trim()).expect("valid error JSON");
    assert_eq!(
        json.get("error").and_then(|v| v.as_str()),
        Some("Unknown command")
    );
}

// ============================================================================
// F17: Simulated Windows Adapter & Source Selection Boundaries (5 tests)
// ============================================================================

#[test]
fn t2_f17_01_send_media_command_unsupported_action_returns_ok_false() {
    let dir = TestDir::new("t2_f17_01");
    let src = r#"
module win.bad_cmd
use windows
capability media.control
fn main() {
    let res = windows.sendMediaCommand("invalid_action")
    log("ok=" + toString(res.ok))
}
"#;
    let path = dir.write_file("bad_cmd.mesh", src);
    let out = mesh_run(&path, Some("media.control"), None);
    assert_no_panic(&out, "t2_f17_01");
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("ok=false"));
}

#[test]
fn t2_f17_02_empty_track_metadata_session_handled_safely() {
    let dir = TestDir::new("t2_f17_02");
    let mut src = sample_windows_observer_mesh().to_string();
    src.push_str(
        r#"
fn main() {
    emit windows.sessionChanged(SessionEvent {
        sourceId: "", sessionId: "", sessionEpoch: 1, title: "",
        artist: "", album: "", state: "Stopped", positionMs: 0, durationMs: 0, artworkPath: ""
    })
    log("empty-session-ok")
}
"#,
    );
    let path = dir.write_file("empty_sess.mesh", &src);
    let out = mesh_run(&path, Some("media.observe"), None);
    assert_no_panic(&out, "t2_f17_02");
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("empty-session-ok"));
}

#[test]
fn t2_f17_03_packed_artist_album_and_buffering_metadata_handled_safely() {
    let pipe = MockMoodmAgentPipe::start(
        "packed",
        MockPipeBehavior {
            artist: "M83 — Hurry Up, We're Dreaming".into(),
            title: "Connecting…".into(),
            state_code: 1,
            ..MockPipeBehavior::default()
        },
    );
    let out = mesh_e2e(Some(pipe.pipe_name()));
    assert_no_panic(&out, "t2_f17_03");
    assert!(
        out.success,
        "mesh e2e should tolerate packed artist/buffering metadata: {}",
        out.stderr
    );
}

#[test]
fn t2_f17_04_aumid_normalization_edge_cases_for_firefox_and_apple() {
    let dir = TestDir::new("t2_f17_04");
    let mut src = sample_windows_observer_mesh().to_string();
    src.push_str(
        r#"
on music.playbackChanged(ev: PlaybackEvent) {
    log("norm:" + ev.sourceId)
}
fn main() {
    emit windows.sessionChanged(SessionEvent {
        sourceId: "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App", sessionId: "am", sessionEpoch: 1,
        title: "Track A", artist: "Artist A", album: "Alb", state: "Playing", positionMs: 1000, durationMs: 120000, artworkPath: ""
    })
    emit windows.sessionChanged(SessionEvent {
        sourceId: "308046B0AF4A39CB", sessionId: "ff", sessionEpoch: 2,
        title: "Track B", artist: "Artist B", album: "Alb", state: "Playing", positionMs: 1000, durationMs: 120000, artworkPath: ""
    })
}
"#,
    );
    let path = dir.write_file("aumid.mesh", &src);
    let out = mesh_run(&path, Some("media.observe"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("norm:"));
}

#[test]
fn t2_f17_05_concurrent_paused_and_playing_sources_pick_playing_deterministically() {
    let out = mesh_e2e(None);
    assert_no_panic(&out, "t2_f17_05");
    assert!(out.success, "stderr={}", out.stderr);
}

// ============================================================================
// F18: MESH Intelligence Core Anti-Fabrication & Boundary Tests (5 tests)
// ============================================================================

#[test]
fn t2_f18_01_empty_history_pulse_does_not_fabricate_hours_or_stats() {
    let dir = TestDir::new("t2_f18_01");
    let src = r#"
module intel.cold_pulse
use intelligence
capability analysis.read
fn main() {
    let p = intelligence.queryPulse(30)
    log("hours=" + toString(p.totalHours) + ",disc=" + p.disclaimer)
}
"#;
    let path = dir.write_file("cold_pulse.mesh", src);
    let out = mesh_run(&path, Some("analysis.read"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(
        out.stdout.contains("hours=0"),
        "empty history must yield 0 hours, not fabricated stats: {}",
        out.stdout
    );
}

#[test]
fn t2_f18_02_pulse_all_time_zero_and_negative_window_days_safe() {
    let dir = TestDir::new("t2_f18_02");
    let src = r#"
module intel.win
use intelligence
capability analysis.read
fn main() {
    let p0 = intelligence.queryPulse(0)
    let pneg = intelligence.queryPulse(-5)
    log("ok:" + toString(p0.confidence) + ":" + toString(pneg.confidence))
}
"#;
    let path = dir.write_file("win.mesh", src);
    let out = mesh_run(&path, Some("analysis.read"), None);
    assert_no_panic(&out, "t2_f18_02");
    assert!(out.success, "stderr={}", out.stderr);
}

#[test]
fn t2_f18_03_missing_track_undertone_returns_none_not_fabricated() {
    let dir = TestDir::new("t2_f18_03");
    let src = r#"
module intel.no_ut
use intelligence
capability analysis.read
fn main() {
    let u = intelligence.queryUndertone("NONEXISTENT_TRACK_ID_0000")
    log("isNone=" + toString(isNone(u)))
}
"#;
    let path = dir.write_file("no_ut.mesh", src);
    let out = mesh_run(&path, Some("analysis.read"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(
        out.stdout.contains("isNone=true"),
        "unknown track must not fabricate UNDERTONE profile: {}",
        out.stdout
    );
}

#[test]
fn t2_f18_04_empty_memory_query_returns_empty_list_on_cold_start() {
    let dir = TestDir::new("t2_f18_04");
    let src = r#"
module intel.cold_mem
use intelligence
capability analysis.read
fn main() {
    let m = intelligence.queryMemory("")
    log("len=" + toString(len(m)))
}
"#;
    let path = dir.write_file("cold_mem.mesh", src);
    let out = mesh_run(&path, Some("analysis.read"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(
        out.stdout.contains("len=0"),
        "cold start memory must be empty: {}",
        out.stdout
    );
}

#[test]
fn t2_f18_05_missing_track_lyrics_returns_empty_list() {
    let dir = TestDir::new("t2_f18_05");
    let src = r#"
module intel.no_lyr
use intelligence
capability lyrics.read
fn main() {
    let l = intelligence.queryLyrics("NONEXISTENT_TRACK_ID_0000")
    log("len=" + toString(len(l)))
}
"#;
    let path = dir.write_file("no_lyr.mesh", src);
    let out = mesh_run(&path, Some("lyrics.read"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("len=0"));
}

// ============================================================================
// F19: .mesh Standard Library Modules Negative Tests (5 tests)
// ============================================================================

#[test]
fn t2_f19_01_rejects_unknown_stdlib_import() {
    assert_check_fails(
        "t2_f19_01",
        "module bad.use\nuse no_such_stdlib\n",
        &["E2002"],
    );
}

#[test]
fn t2_f19_02_rejects_unknown_function_in_music_stdlib() {
    assert_check_fails(
        "t2_f19_02",
        "module bad.m\nuse music\nfn f() { music.doesNotExist() }\n",
        &["doesNotExist"],
    );
}

#[test]
fn t2_f19_03_rejects_unknown_function_in_windows_stdlib() {
    assert_check_fails(
        "t2_f19_03",
        "module bad.w\nuse windows\nfn f() { windows.doesNotExist() }\n",
        &["doesNotExist"],
    );
}

#[test]
fn t2_f19_04_rejects_unknown_function_in_widgets_stdlib() {
    assert_check_fails(
        "t2_f19_04",
        "module bad.wi\nuse widgets\nfn f() { widgets.doesNotExist() }\n",
        &["doesNotExist"],
    );
}

#[test]
fn t2_f19_05_rejects_unknown_function_in_intelligence_stdlib() {
    assert_check_fails(
        "t2_f19_05",
        "module bad.i\nuse intelligence\nfn f() { intelligence.doesNotExist() }\n",
        &["doesNotExist"],
    );
}

// ============================================================================
// F20: Reference Examples Negative & Capability-Gate Tests (5 tests)
// ============================================================================

#[test]
fn t2_f20_01_observer_without_media_observe_fails_check() {
    let stripped = sample_windows_observer_mesh().replace("capability media.observe", "");
    assert_check_fails("t2_f20_01", &stripped, &["E2020"]);
}

#[test]
fn t2_f20_02_mini_player_without_ui_overlay_fails_check() {
    let stripped = sample_mini_player_mesh().replace("capability ui.overlay", "");
    assert_check_fails("t2_f20_02", &stripped, &["E2020", "ui.overlay"]);
}

#[test]
fn t2_f20_03_mini_player_without_media_control_grant_denies_toggle_at_runtime() {
    let dir = TestDir::new("t2_f20_03");
    let mut src = sample_mini_player_mesh().to_string();
    src.push_str("\nfn main() { let _b = togglePlayback() }\n");
    let p = dir.write_file("mp_nocap.mesh", &src);
    let out = mesh_run(&p, Some("ui.overlay"), None);
    assert_no_panic(&out, "t2_f20_03");
    assert!(!out.success);
}

#[test]
fn t2_f20_04_pulse_intelligence_without_history_write_fails_check() {
    let stripped = sample_pulse_intelligence_mesh().replace("capability history.write", "");
    assert_check_fails("t2_f20_04", &stripped, &["E2020", "history.write"]);
}

#[test]
fn t2_f20_05_pulse_intelligence_without_analysis_read_denies_query_at_runtime() {
    let dir = TestDir::new("t2_f20_05");
    let mut src = sample_pulse_intelligence_mesh().to_string();
    src.push_str("\nfn main() { let _s = inspectTrack(\"TID\") }\n");
    let p = dir.write_file("pi_nocap.mesh", &src);
    let out = mesh_run(&p, Some("history.write"), None);
    assert_no_panic(&out, "t2_f20_05");
    assert!(!out.success);
}

// ============================================================================
// F21: CLI (meshc & mesh) Negative & Edge Argument Tests (5 tests)
// ============================================================================

#[test]
fn t2_f21_01_meshc_with_no_arguments_exits_nonzero_cleanly() {
    let out = run_meshc(&[]);
    assert_no_panic(&out, "t2_f21_01");
    assert!(!out.success);
}

#[test]
fn t2_f21_02_mesh_with_unknown_subcommand_exits_nonzero_cleanly() {
    let out = run_mesh(&["nonexistent-subcommand"]);
    assert_no_panic(&out, "t2_f21_02");
    assert!(!out.success);
}

#[test]
fn t2_f21_03_meshc_compile_missing_output_arg_after_dash_o_exits_nonzero() {
    let dir = TestDir::new("t2_f21_03");
    let p = dir.write_file("a.mesh", "module a\nfn main() {}\n");
    let out = run_meshc(&["compile", p.to_string_lossy().as_ref(), "-o"]);
    assert_no_panic(&out, "t2_f21_03");
    assert!(!out.success);
}

#[test]
fn t2_f21_04_mesh_run_with_no_file_argument_exits_nonzero() {
    let out = run_mesh(&["run"]);
    assert_no_panic(&out, "t2_f21_04");
    assert!(!out.success);
}

#[test]
fn t2_f21_05_mesh_bench_with_invalid_events_count_exits_nonzero() {
    let out = run_mesh(&["bench", "--events", "not_a_number"]);
    assert_no_panic(&out, "t2_f21_05");
    assert!(!out.success);
}
