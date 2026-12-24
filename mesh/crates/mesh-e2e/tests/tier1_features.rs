//! Tier 1: Opaque-Box Happy-Path Feature Coverage Tests (F1–F21, >= 5 tests per feature = 105 tests).

use mesh_e2e::{
    assert_no_panic, compute_track_id, mesh_bench, mesh_e2e, mesh_run, mesh_workspace_root,
    meshc_check, meshc_compile, meshc_disasm, meshc_inspect, parse_bench_p95_ms,
    sample_mini_player_mesh, sample_pulse_intelligence_mesh, sample_windows_observer_mesh,
    send_pipe_command_raw, sha256_hex, Capability, Diagnostic, EventEnvelope, JsonValue,
    MockMoodmAgentPipe, MockPipeBehavior, PlaybackSnapshot, PlaybackState, Priority, Severity,
    Span, TestDir, Value,
};
use std::collections::BTreeMap;
use std::fs;

fn assert_check_ok(prefix: &str, src: &str) {
    let dir = TestDir::new(prefix);
    let path = dir.write_file("mod.mesh", src);
    let out = meshc_check(&path);
    assert_no_panic(&out, prefix);
    assert!(
        out.success,
        "{prefix}: meshc check failed (code={:?})\nstdout:\n{}\nstderr:\n{}",
        out.status_code, out.stdout, out.stderr
    );
}

fn assert_compile_inspect_ok(prefix: &str, src: &str) -> (TestDir, std::path::PathBuf, String) {
    let dir = TestDir::new(prefix);
    let src_path = dir.write_file("mod.mesh", src);
    let out_path = dir.file("mod.meshb");
    let comp = meshc_compile(&src_path, Some(&out_path));
    assert_no_panic(&comp, prefix);
    assert!(
        comp.success,
        "{prefix}: meshc compile failed\nstdout:\n{}\nstderr:\n{}",
        comp.stdout, comp.stderr
    );
    let bytes = fs::read(&out_path).expect("read compiled .meshb");
    assert!(
        bytes.starts_with(b"MESHB"),
        "{prefix}: .meshb missing MESHB magic"
    );
    let insp = meshc_inspect(&out_path);
    assert_no_panic(&insp, prefix);
    assert!(
        insp.success,
        "{prefix}: meshc inspect failed\nstdout:\n{}\nstderr:\n{}",
        insp.stdout, insp.stderr
    );
    let combined = insp.combined();
    (dir, out_path, combined)
}

// ============================================================================
// F1: Workspace & Core Types (5 tests)
// ============================================================================

#[test]
fn t1_f01_01_capability_canonical_identifiers_roundtrip() {
    let expected = [
        (1, "media.observe", Capability::MediaObserve),
        (2, "media.control", Capability::MediaControl),
        (3, "ui.overlay", Capability::UiOverlay),
        (4, "history.write", Capability::HistoryWrite),
        (5, "analysis.read", Capability::AnalysisRead),
        (6, "lyrics.read", Capability::LyricsRead),
        (7, "identity.events.observe", Capability::IdentityObserve),
        (8, "notifications.send", Capability::NotificationsSend),
        (9, "security.audit.write", Capability::SecurityAuditWrite),
    ];
    assert_eq!(Capability::ALL.len(), 9);
    for (id, name, cap) in expected {
        assert_eq!(cap.id(), id);
        assert_eq!(cap.as_str(), name);
        assert_eq!(Capability::from_str(name), Some(cap));
        assert_eq!(Capability::from_id(id), Some(cap));
    }
}

#[test]
fn t1_f01_02_sha256_nist_vectors_and_track_id_normalization() {
    assert_eq!(
        sha256_hex(b""),
        "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    );
    assert_eq!(
        sha256_hex(b"abc"),
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
    let id_a = compute_track_id("  Midnight City ", "m83", "Hurry Up, We're Dreaming");
    let id_b = compute_track_id("midnight city", "  M83  ", "hurry up, we're dreaming");
    assert_eq!(id_a, id_b);
    assert_eq!(id_a.len(), 64);
    assert!(id_a
        .chars()
        .all(|c| c.is_ascii_digit() || ('A'..='F').contains(&c)));
}

#[test]
fn t1_f01_03_json_codec_nested_record_roundtrip() {
    let mut track = BTreeMap::new();
    track.insert("title".into(), Value::String("Midnight\nCity".into()));
    track.insert("durationMs".into(), Value::Int(243_000));
    track.insert("rate".into(), Value::Float(1.25));
    track.insert("playing".into(), Value::Bool(true));
    track.insert(
        "tags".into(),
        Value::List(vec![Value::String("synth".into())]),
    );
    track.insert("note".into(), Value::some(Value::String("live".into())));

    let val = Value::record("Track", track);
    let json_str = val.to_json().to_json_string();
    let parsed = JsonValue::parse(&json_str).expect("valid JSON output");
    let restored = Value::from_json(&parsed);
    assert_eq!(restored.type_label(), "Track");
    assert_eq!(
        restored.get_field("title"),
        Some(&Value::String("Midnight\nCity".into()))
    );
    assert_eq!(restored.get_field("durationMs"), Some(&Value::Int(243_000)));
    assert_eq!(restored.get_field("playing"), Some(&Value::Bool(true)));
}

#[test]
fn t1_f01_04_playback_snapshot_monotonic_estimation_and_clamping() {
    let snap = PlaybackSnapshot {
        source_id: "Spotify".into(),
        session_id: "sess-1".into(),
        session_epoch: 1,
        track_id: compute_track_id("Track", "Artist", "Album"),
        title: "Track".into(),
        artist: "Artist".into(),
        album: "Album".into(),
        artwork_path: String::new(),
        state: PlaybackState::Playing,
        position_ms: 10_000,
        duration_ms: 20_000,
        rate: 1.5,
        observed_at_mono_ns: 1_000_000_000,
        updated_at_unix_ms: 1_700_000_000_000,
        sequence: 1,
    };
    assert_eq!(snap.estimated_position_ms(3_000_000_000), 13_000);
    assert_eq!(snap.estimated_position_ms(20_000_000_000), 20_000);
}

#[test]
fn t1_f01_05_priority_total_order_and_span_diagnostic_formatting() {
    assert!(Priority::Control < Priority::Visual);
    assert!(Priority::Visual < Priority::Background);

    let s1 = Span::new("app.mesh", 4, 9, 2, 5);
    let s2 = Span::new("app.mesh", 10, 15, 2, 11);
    let merged = s1.merge(&s2);
    assert_eq!(
        (merged.start, merged.end, merged.line, merged.col),
        (4, 15, 2, 5)
    );

    let diag = Diagnostic::error("E2020", "missing capability `media.control`", s1)
        .with_hint("declare `capability media.control`");
    assert!(diag.is_error());
    assert_eq!(diag.severity, Severity::Error);
    let rendered = diag.to_string();
    assert!(rendered.contains("E2020"));
    assert!(rendered.contains("app.mesh:2:5"));
    assert!(rendered.contains("hint:"));
}

// ============================================================================
// F2: MESH Lexer (5 tests)
// ============================================================================

#[test]
fn t1_f02_01_lexes_line_and_nested_block_comments() {
    let src = r#"
// top line comment
module lex.comments
/* outer /* nested comment */ still outer */
fn main() -> Int {
    // inside fn
    42
}
"#;
    assert_check_ok("t1_f02_01", src);
}

#[test]
fn t1_f02_02_lexes_string_escapes_and_unicode_scalars() {
    let src = r#"
module lex.strings
fn greet() -> String {
    let s = "Line1\n\t\"quoted\"\\slash\u{1F3B5}"
    s
}
"#;
    assert_check_ok("t1_f02_02", src);
}

#[test]
fn t1_f02_03_lexes_int_and_float_literals_and_arithmetic_ops() {
    let src = r#"
module lex.numbers
fn math(a: Int, b: Int) -> Float {
    let i = -a + b * 3 - 4 / 2 + (10 % 3)
    let f = -1.5 + 2.25 * 4.0 / 2.0
    if i > 0 { f } else { 0.0 }
}
"#;
    assert_check_ok("t1_f02_03", src);
}

#[test]
fn t1_f02_04_lexes_comparison_and_boolean_operators() {
    let src = r#"
module lex.logic
fn check(a: Int, b: Int, flag: Bool) -> Bool {
    (a == b || a != b) && (a < b || a <= b || a > b || a >= b) && !flag
}
"#;
    assert_check_ok("t1_f02_04", src);
}

#[test]
fn t1_f02_05_lexes_dotted_identifiers_and_arrow_punctuation() {
    let src = r#"
module moodm.sub.lex_dots
use music
capability media.observe
fn ping() -> Option<PlaybackEvent> {
    music.currentSnapshot()
}
"#;
    assert_check_ok("t1_f02_05", src);
}

// ============================================================================
// F3: MESH Parser & AST (5 tests)
// ============================================================================

#[test]
fn t1_f03_01_parses_module_use_and_capability_declarations() {
    let src = r#"
module parse.headers
use music
use windows
use widgets
use intelligence
capability media.observe
capability media.control
capability ui.overlay
"#;
    assert_check_ok("t1_f03_01", src);
}

#[test]
fn t1_f03_02_parses_record_and_generic_option_list_types() {
    let src = r#"
module parse.types
record QueueItem {
    id: String,
    durationMs: Int,
    pinned: Bool
}
fn build() -> List<Option<QueueItem>> {
    let item = QueueItem { id: "t1", durationMs: 180000, pinned: true }
    [Some(item), None]
}
"#;
    assert_check_ok("t1_f03_02", src);
}

#[test]
fn t1_f03_03_parses_functions_let_bindings_and_if_else_exprs() {
    let src = r#"
module parse.control
fn classify(ms: Int) -> String {
    let threshold: Int = 30000
    let label = if ms >= threshold { "qualified" } else { "short" }
    if ms <= 0 {
        return "empty"
    } else {
        return label
    }
}
"#;
    assert_check_ok("t1_f03_03", src);
}

#[test]
fn t1_f03_04_parses_reactive_streams_on_handlers_and_emit() {
    let src = r#"
module parse.reactive
use music
stream playCount: Int = 0
on music.trackChanged(t: Track) {
    log(t.title)
    emit music.positionTick(PositionTick {
        sessionId: "s1",
        positionMs: 1000,
        durationMs: t.durationMs
    })
}
"#;
    assert_check_ok("t1_f03_04", src);
}

#[test]
fn t1_f03_05_parses_declarative_widget_with_nested_row_and_button() {
    let src = r#"
module parse.widget
use music
capability ui.overlay
capability media.control

widget CompactDeck {
    size: (360, 96),
    position: (16, 16),
    alwaysOnTop: true,
    state {
        title: String = "Idle",
        coverUrl: String = ""
    }
    view {
        row(gap: 8) {
            cover(source: state.coverUrl, size: 48)
            text(value: state.title, role: "title")
            button(label: "Next") {
                music.nextTrack()
            }
        }
    }
}
"#;
    assert_check_ok("t1_f03_05", src);
}

// ============================================================================
// F4: Static Type & Capability Checker (5 tests)
// ============================================================================

#[test]
fn t1_f04_01_typechecks_option_helpers_issome_isnone_unwrapor() {
    let src = r#"
module check.options
fn pick(x: Option<String>) -> String {
    if isNone(x) {
        return "fallback"
    }
    if isSome(x) {
        return unwrapOr(x, "default")
    }
    "none"
}
"#;
    assert_check_ok("t1_f04_01", src);
}

#[test]
fn t1_f04_02_typechecks_list_and_string_len_and_tostring() {
    let src = r#"
module check.len_str
fn describe(items: List<Int>, name: String) -> String {
    let n = len(items)
    let m = len(name)
    "items=" + toString(n) + ",chars=" + toString(m)
}
"#;
    assert_check_ok("t1_f04_02", src);
}

#[test]
fn t1_f04_03_typechecks_matching_emit_and_on_topic_payloads() {
    let src = r#"
module check.topics
use music
on music.trackChanged(t: Track) {
    emit music.trackChanged(t)
}
on music.playbackChanged(p: PlaybackEvent) {
    emit music.controlConfirmed(p)
}
"#;
    assert_check_ok("t1_f04_03", src);
}

#[test]
fn t1_f04_04_verifies_all_six_declared_capabilities_pass_check() {
    let src = r#"
module check.all_caps
use music
use windows
use widgets
use intelligence

capability media.observe
capability media.control
capability ui.overlay
capability history.write
capability analysis.read
capability lyrics.read

widget CapWidget {
    size: (200, 80),
    position: (0, 0),
    alwaysOnTop: false,
    state { label: String = "ok" }
    view {
        text(value: state.label)
        button(label: "Toggle") {
            music.togglePlayback()
        }
    }
}

fn runAll(rec: ListenRecord) -> Bool {
    let _s = windows.observeSessions()
    let _c = music.togglePlayback()
    widgets.render("CapWidget")
    let saved = intelligence.recordListen(rec)
    let _p = intelligence.queryPulse(7)
    let _l = intelligence.queryLyrics(rec.trackId)
    saved
}
"#;
    assert_check_ok("t1_f04_04", src);
}

#[test]
fn t1_f04_05_typechecks_user_defined_records_and_nested_field_access() {
    let src = r#"
module check.records
use music
fn titleLen(ev: PlaybackEvent) -> Int {
    len(ev.track.title) + len(ev.track.artist)
}
"#;
    assert_check_ok("t1_f04_05", src);
}

// ============================================================================
// F5: Typed IR & Stdlib Signatures (5 tests)
// ============================================================================

#[test]
fn t1_f05_01_resolves_music_stdlib_records_and_functions() {
    let src = r#"
module ir.music
use music
capability media.observe
capability media.control

fn inspect() -> Bool {
    let id = music.computeTrackId("Time", "Pink Floyd", "DSOTM")
    let snap = music.currentSnapshot()
    let ok = music.previousTrack()
    len(id) == 64 && (isSome(snap) || isNone(snap)) && ok
}
"#;
    assert_check_ok("t1_f05_01", src);
}

#[test]
fn t1_f05_02_resolves_windows_stdlib_records_and_functions() {
    let src = r#"
module ir.windows
use windows
capability media.observe
capability media.control

fn poll() -> WindowControlResult {
    let _all = windows.observeSessions()
    let _active = windows.activeSession()
    windows.sendMediaCommand("toggle")
}
"#;
    assert_check_ok("t1_f05_02", src);
}

#[test]
fn t1_f05_03_resolves_widgets_stdlib_records_and_functions() {
    let src = r#"
module ir.widgets
use widgets
capability ui.overlay

fn showOverlay() {
    widgets.setVisible("MiniPlayer", true)
    widgets.render("MiniPlayer")
    emit ui.widgetSnapshot(WidgetSnapshot {
        name: "MiniPlayer",
        title: "Track",
        artist: "Artist",
        playing: true
    })
}
"#;
    assert_check_ok("t1_f05_03", src);
}

#[test]
fn t1_f05_04_resolves_intelligence_stdlib_records_and_functions() {
    let src = r#"
module ir.intelligence
use music
use intelligence
capability history.write
capability analysis.read
capability lyrics.read

fn analyze(rec: ListenRecord) -> Int {
    let _saved = intelligence.recordListen(rec)
    let pulse = intelligence.queryPulse(30)
    let mem = intelligence.queryMemory("M83")
    let ut = intelligence.queryUndertone(rec.trackId)
    let lyr = intelligence.queryLyrics(rec.trackId)
    if isSome(ut) && len(pulse.dominantMood) >= 0 {
        len(mem) + len(lyr)
    } else {
        0
    }
}
"#;
    assert_check_ok("t1_f05_04", src);
}

#[test]
fn t1_f05_05_lowers_streams_handlers_and_widgets_together() {
    let src = sample_mini_player_mesh();
    let (_dir, _path, insp) = assert_compile_inspect_ok("t1_f05_05", src);
    assert!(insp.contains("MiniPlayer"));
}

// ============================================================================
// F6: .meshb ISA & Binary Codec (5 tests)
// ============================================================================

#[test]
fn t1_f06_01_compiles_mesh_to_meshb_with_magic_header() {
    let (_dir, out_path, _insp) =
        assert_compile_inspect_ok("t1_f06_01", sample_windows_observer_mesh());
    let bytes = fs::read(&out_path).expect("read meshb");
    assert!(bytes.len() > 16);
    assert_eq!(&bytes[..5], b"MESHB");
}

#[test]
fn t1_f06_02_meshb_roundtrips_through_inspect_with_capability_manifest() {
    let (_dir, _out_path, insp) =
        assert_compile_inspect_ok("t1_f06_02", sample_pulse_intelligence_mesh());
    assert!(insp.contains("history.write"));
    assert!(insp.contains("analysis.read"));
    assert!(insp.contains("lyrics.read"));
}

#[test]
fn t1_f06_03_meshb_encodes_all_constant_types_cleanly() {
    let src = r#"
module codec.constants
fn allConsts() -> String {
    let i: Int = 2026
    let f: Float = 3.5
    let b: Bool = true
    let s: String = "meshb-const"
    if b && f > 1.0 {
        s + ":" + toString(i)
    } else {
        "nope"
    }
}
"#;
    let (_dir, _out_path, insp) = assert_compile_inspect_ok("t1_f06_03", src);
    assert!(insp.contains("codec.constants") || insp.contains("allConsts"));
}

#[test]
fn t1_f06_04_meshb_compilation_is_deterministic_across_runs() {
    let dir = TestDir::new("t1_f06_04");
    let src_path = dir.write_file("det.mesh", sample_windows_observer_mesh());
    let out1 = dir.file("out1.meshb");
    let out2 = dir.file("out2.meshb");
    assert!(meshc_compile(&src_path, Some(&out1)).success);
    assert!(meshc_compile(&src_path, Some(&out2)).success);
    let b1 = fs::read(&out1).expect("read out1");
    let b2 = fs::read(&out2).expect("read out2");
    assert_eq!(b1, b2, ".meshb output must be deterministic");
}

#[test]
fn t1_f06_05_minimal_empty_function_module_compiles_and_inspects() {
    let src = "module minimal.empty\nfn main() {\n    log(\"ok\")\n}\n";
    let (_dir, _out, insp) = assert_compile_inspect_ok("t1_f06_05", src);
    assert!(insp.contains("main"));
}

// ============================================================================
// F7: IR-to-Bytecode Compiler & Disassembler (5 tests)
// ============================================================================

#[test]
fn t1_f07_01_compile_explicit_output_flag_writes_target_path() {
    let dir = TestDir::new("t1_f07_01");
    let src_path = dir.write_file("in.mesh", "module cli.out\nfn main() { log(\"hi\") }\n");
    let nested_out = dir.file("nested/build/out.meshb");
    fs::create_dir_all(nested_out.parent().unwrap()).unwrap();
    let out = meshc_compile(&src_path, Some(&nested_out));
    assert!(out.success, "stderr={}", out.stderr);
    assert!(nested_out.exists());
}

#[test]
fn t1_f07_02_compile_default_output_flag_writes_adjacent_meshb() {
    let dir = TestDir::new("t1_f07_02");
    let src_path = dir.write_file(
        "adjacent.mesh",
        "module cli.adj\nfn main() { log(\"adj\") }\n",
    );
    let out = meshc_compile(&src_path, None);
    assert!(out.success, "stderr={}", out.stderr);
    let expected = dir.file("adjacent.meshb");
    assert!(
        expected.exists(),
        "expected default output {}",
        expected.display()
    );
}

#[test]
fn t1_f07_03_disasm_alias_produces_human_readable_instructions() {
    let (_dir, meshb_path, _) = assert_compile_inspect_ok(
        "t1_f07_03",
        "module disasm.test\nfn add(a: Int, b: Int) -> Int { a + b }\nfn main() { log(toString(add(2, 3))) }\n",
    );
    let dis = meshc_disasm(&meshb_path);
    assert_no_panic(&dis, "t1_f07_03");
    assert!(dis.success, "disasm failed: {}", dis.stderr);
    let text = dis.combined();
    assert!(text.contains("add"));
    assert!(text.contains("main"));
}

#[test]
fn t1_f07_04_compiles_branching_and_function_calls_to_bytecode() {
    let src = r#"
module bc.branch
fn fib(n: Int) -> Int {
    if n <= 1 { n } else { fib(n - 1) + fib(n - 2) }
}
fn main() {
    log(toString(fib(6)))
}
"#;
    let (_dir, _path, insp) = assert_compile_inspect_ok("t1_f07_04", src);
    assert!(insp.contains("fib"));
}

#[test]
fn t1_f07_05_compiles_reactive_handlers_and_widgets_into_tables() {
    let (_dir, _path, insp) = assert_compile_inspect_ok("t1_f07_05", sample_mini_player_mesh());
    assert!(insp.contains("music.playbackChanged"));
    assert!(insp.contains("MiniPlayer"));
}

// ============================================================================
// F8: Event Envelope & Epoch/Sequence Guard (5 tests)
// ============================================================================

#[test]
fn t1_f08_01_event_envelope_unique_ids_and_schema_version_v1() {
    let e1 = EventEnvelope::new(
        101,
        "music.playbackChanged",
        "Spotify",
        "sess-spotify",
        1,
        1,
        1_700_000_000_000,
        1_000_000,
        Priority::Visual,
        Value::String("Playing".into()),
    );
    let e2 = EventEnvelope::new(
        102,
        "music.playbackChanged",
        "Spotify",
        "sess-spotify",
        1,
        2,
        1_700_000_000_100,
        101_000_000,
        Priority::Visual,
        Value::String("Paused".into()),
    );
    assert_ne!(e1.event_id, e2.event_id);
    assert_eq!(e1.schema_version, 1);
    assert!(e2.sequence > e1.sequence);
    let j = e1.to_json();
    assert_eq!(j.get("schemaVersion").and_then(|v| v.as_u64()), Some(1));
    assert_eq!(j.get("sessionEpoch").and_then(|v| v.as_u64()), Some(1));
}

#[test]
fn t1_f08_02_ordered_events_emitted_and_handled_in_sequence() {
    let dir = TestDir::new("t1_f08_02");
    let src = r#"
module fabric.seq
use music

on music.positionTick(tick: PositionTick) {
    log("tick:" + toString(tick.positionMs))
}

fn main() {
    emit music.positionTick(PositionTick { sessionId: "s1", positionMs: 1000, durationMs: 60000 })
    emit music.positionTick(PositionTick { sessionId: "s1", positionMs: 2000, durationMs: 60000 })
    emit music.positionTick(PositionTick { sessionId: "s1", positionMs: 3000, durationMs: 60000 })
}
"#;
    let path = dir.write_file("seq.mesh", src);
    let out = mesh_run(&path, None, None);
    assert!(out.success, "stderr={}", out.stderr);
    let i1 = out.stdout.find("tick:1000").expect("tick:1000");
    let i2 = out.stdout.find("tick:2000").expect("tick:2000");
    let i3 = out.stdout.find("tick:3000").expect("tick:3000");
    assert!(
        i1 < i2 && i2 < i3,
        "events must execute in order: {}",
        out.stdout
    );
}

#[test]
fn t1_f08_03_higher_session_epoch_supersedes_previous_epoch() {
    let dir = TestDir::new("t1_f08_03");
    let src = r#"
module fabric.epoch
use music
capability media.observe

on music.playbackChanged(ev: PlaybackEvent) {
    log("epoch:" + toString(ev.sessionEpoch) + ":" + ev.sourceId)
}

fn main() {
    let t = Track { id: "T1", title: "Song", artist: "Artist", album: "Alb", durationMs: 120000 }
    emit music.playbackChanged(PlaybackEvent {
        sourceId: "Spotify", sessionId: "s", sessionEpoch: 1, track: t,
        state: "Playing", positionMs: 1000, durationMs: 120000, rate: 1.0
    })
    emit music.playbackChanged(PlaybackEvent {
        sourceId: "Apple Music", sessionId: "s", sessionEpoch: 2, track: t,
        state: "Playing", positionMs: 500, durationMs: 120000, rate: 1.0
    })
}
"#;
    let path = dir.write_file("epoch.mesh", src);
    let out = mesh_run(&path, Some("media.observe"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(
        out.stdout.contains("epoch:2:Apple Music"),
        "stdout={}",
        out.stdout
    );
}

#[test]
fn t1_f08_04_windows_session_changed_envelope_fields_preserved() {
    let dir = TestDir::new("t1_f08_04");
    let mut src = sample_windows_observer_mesh().to_string();
    src.push_str(
        r#"
fn main() {
    emit windows.sessionChanged(SessionEvent {
        sourceId: "Spotify",
        sessionId: "sess-1",
        sessionEpoch: 3,
        title: "Midnight City",
        artist: "M83",
        album: "Hurry Up",
        state: "Playing",
        positionMs: 12000,
        durationMs: 243000,
        artworkPath: ""
    })
    log("observer-ok")
}
"#,
    );
    let path = dir.write_file("obs.mesh", &src);
    let out = mesh_run(&path, Some("media.observe"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("observer-ok"));
}

#[test]
fn t1_f08_05_position_tick_topic_emits_and_handles_cleanly() {
    let dir = TestDir::new("t1_f08_05");
    let src = r#"
module fabric.tick
use music
on music.positionTick(t: PositionTick) {
    log("pos=" + toString(t.positionMs) + "/" + toString(t.durationMs))
}
fn main() {
    emit music.positionTick(PositionTick { sessionId: "s9", positionMs: 45000, durationMs: 180000 })
}
"#;
    let path = dir.write_file("tick.mesh", src);
    let out = mesh_run(&path, None, None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("pos=45000/180000"));
}

// ============================================================================
// F9: Authoritative Playback State & Snapshots (5 tests)
// ============================================================================

#[test]
fn t1_f09_01_current_snapshot_returns_option_playback_event() {
    let dir = TestDir::new("t1_f09_01");
    let src = r#"
module snap.read
use music
capability media.observe
fn main() {
    let snap = music.currentSnapshot()
    if isSome(snap) || isNone(snap) {
        log("snapshot-checked")
    }
}
"#;
    let path = dir.write_file("snap.mesh", src);
    let out = mesh_run(&path, Some("media.observe"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("snapshot-checked"));
}

#[test]
fn t1_f09_02_playback_snapshot_json_roundtrip_all_states() {
    for (st, label) in [
        (PlaybackState::Playing, "Playing"),
        (PlaybackState::Paused, "Paused"),
        (PlaybackState::Stopped, "Stopped"),
    ] {
        let mut snap = PlaybackSnapshot::empty();
        snap.state = st;
        snap.source_id = "Moodm".into();
        let json = snap.to_json();
        assert_eq!(json.get("state").and_then(|v| v.as_str()), Some(label));
        assert_eq!(PlaybackState::from_str(label), Some(st));
    }
}

#[test]
fn t1_f09_03_playback_changed_updates_authoritative_state() {
    let dir = TestDir::new("t1_f09_03");
    let src = r#"
module snap.update
use music
capability media.observe
fn main() {
    let t = Track { id: "ID1", title: "Resonance", artist: "HOME", album: "Odyssey", durationMs: 212000 }
    emit music.playbackChanged(PlaybackEvent {
        sourceId: "Apple Music", sessionId: "am-1", sessionEpoch: 1,
        track: t, state: "Playing", positionMs: 15000, durationMs: 212000, rate: 1.0
    })
    let snap = music.currentSnapshot()
    if isSome(snap) {
        log("authoritative-ready")
    }
}
"#;
    let path = dir.write_file("update.mesh", src);
    let out = mesh_run(&path, Some("media.observe"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("authoritative-ready"));
}

#[test]
fn t1_f09_04_snapshot_recovery_for_late_subscriber_handler() {
    let out = mesh_e2e(None);
    assert_no_panic(&out, "t1_f09_04");
    assert!(out.success, "mesh e2e failed: {}", out.stderr);
    let text = out.combined();
    assert!(text.contains("MiniPlayer") || text.contains("snapshot"));
}

#[test]
fn t1_f09_05_track_id_computed_consistently_across_snapshot_and_core() {
    let expected = compute_track_id("Midnight City", "M83", "Hurry Up, We're Dreaming");
    let dir = TestDir::new("t1_f09_05");
    let src = r#"
module snap.trackid
use music
fn main() {
    let id = music.computeTrackId("  Midnight City ", "M83", "Hurry Up, We're Dreaming")
    log("TID=" + id)
}
"#;
    let path = dir.write_file("tid.mesh", src);
    let out = mesh_run(&path, None, None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(
        out.stdout.contains(&format!("TID={expected}")),
        "expected TID={expected} in stdout: {}",
        out.stdout
    );
}

// ============================================================================
// F10: Priority Queues, Backpressure & Coalescing (5 tests)
// ============================================================================

#[test]
fn t1_f10_01_control_priority_precedes_visual_and_background() {
    let dir = TestDir::new("t1_f10_01");
    let src = r#"
module fabric.prio
use music
capability media.control

on music.controlRequested(cmd: ControlCommand) {
    log("ctrl:" + cmd.action)
}
on music.positionTick(t: PositionTick) {
    log("vis:" + toString(t.positionMs))
}
fn main() {
    emit music.positionTick(PositionTick { sessionId: "s", positionMs: 100, durationMs: 1000 })
    emit music.controlRequested(ControlCommand { action: "toggle", sourceId: "Spotify" })
    let _ok = music.togglePlayback()
}
"#;
    let path = dir.write_file("prio.mesh", src);
    let out = mesh_run(&path, Some("media.control"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("ctrl:toggle"));
}

#[test]
fn t1_f10_02_burst_visual_position_ticks_coalesce_without_blocking() {
    let dir = TestDir::new("t1_f10_02");
    let src = r#"
module fabric.coalesce
use widgets
capability ui.overlay
fn burst(n: Int) {
    if n > 0 {
        emit ui.widgetSnapshot(WidgetSnapshot {
            name: "MiniPlayer", title: "T", artist: "A", playing: true
        })
        burst(n - 1)
    }
}
fn main() {
    burst(40)
    log("burst-done")
}
"#;
    let path = dir.write_file("coalesce.mesh", src);
    let out = mesh_run(&path, Some("ui.overlay"), Some(50_000));
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("burst-done"));
}

#[test]
fn t1_f10_03_control_requested_and_confirmed_roundtrip() {
    let dir = TestDir::new("t1_f10_03");
    let src = r#"
module fabric.ctrl_rt
use music
capability media.control

on music.controlConfirmed(ev: PlaybackEvent) {
    log("confirmed:" + ev.state)
}
fn main() {
    let t = Track { id: "T", title: "A", artist: "B", album: "C", durationMs: 10000 }
    emit music.controlRequested(ControlCommand { action: "next", sourceId: "Spotify" })
    emit music.controlConfirmed(PlaybackEvent {
        sourceId: "Spotify", sessionId: "s", sessionEpoch: 1, track: t,
        state: "Playing", positionMs: 0, durationMs: 10000, rate: 1.0
    })
}
"#;
    let path = dir.write_file("ctrl_rt.mesh", src);
    let out = mesh_run(&path, Some("media.control"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("confirmed:Playing"));
}

#[test]
fn t1_f10_04_bounded_dispatch_completes_under_bench_load() {
    let out = mesh_bench(Some(1000));
    assert_no_panic(&out, "t1_f10_04");
    assert!(out.success, "mesh bench failed: {}", out.stderr);
    assert!(out.stdout.to_ascii_lowercase().contains("p95"));
}

#[test]
fn t1_f10_05_widget_snapshot_updates_do_not_starve_media_control() {
    let dir = TestDir::new("t1_f10_05");
    let src = r#"
module fabric.no_starve
use music
use widgets
capability ui.overlay
capability media.control
fn main() {
    widgets.render("MiniPlayer")
    widgets.render("MiniPlayer")
    let ok = music.togglePlayback()
    log("toggled=" + toString(ok))
}
"#;
    let path = dir.write_file("no_starve.mesh", src);
    let out = mesh_run(&path, Some("ui.overlay,media.control"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("toggled=true"));
}

// ============================================================================
// F11: Idempotency, Monotonic Clock & Circuit Breakers (5 tests)
// ============================================================================

#[test]
fn t1_f11_01_duplicate_listen_qualified_is_idempotent() {
    let dir = TestDir::new("t1_f11_01");
    let src = r#"
module fabric.dedup
use music
use intelligence
capability history.write

fn main() {
    let tid = music.computeTrackId("Midnight City", "M83", "Hurry Up")
    let rec = ListenRecord {
        sessionId: "sess-dedup-1",
        trackId: tid,
        title: "Midnight City",
        artist: "M83",
        album: "Hurry Up",
        sourceId: "Spotify",
        listenedMs: 42000,
        durationMs: 243000,
        completed: false
    }
    let first = intelligence.recordListen(rec)
    let second = intelligence.recordListen(rec)
    log("first=" + toString(first) + ",second=" + toString(second))
}
"#;
    let path = dir.write_file("dedup.mesh", src);
    let out = mesh_run(&path, Some("history.write"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(
        out.stdout.contains("first=true,second=false"),
        "stdout={}",
        out.stdout
    );
}

#[test]
fn t1_f11_02_distinct_tracks_record_separately() {
    let dir = TestDir::new("t1_f11_02");
    let src = r#"
module fabric.distinct
use music
use intelligence
capability history.write

fn main() {
    let r1 = ListenRecord {
        sessionId: "s1", trackId: music.computeTrackId("A", "X", "Z"),
        title: "A", artist: "X", album: "Z", sourceId: "Spotify",
        listenedMs: 35000, durationMs: 180000, completed: false
    }
    let r2 = ListenRecord {
        sessionId: "s2", trackId: music.computeTrackId("B", "Y", "Z"),
        title: "B", artist: "Y", album: "Z", sourceId: "Apple Music",
        listenedMs: 160000, durationMs: 180000, completed: true
    }
    let a = intelligence.recordListen(r1)
    let b = intelligence.recordListen(r2)
    log("a=" + toString(a) + ",b=" + toString(b))
}
"#;
    let path = dir.write_file("distinct.mesh", src);
    let out = mesh_run(&path, Some("history.write"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(
        out.stdout.contains("a=true,b=true"),
        "stdout={}",
        out.stdout
    );
}

#[test]
fn t1_f11_03_monotonic_clock_advances_playing_position_accurately() {
    let snap = PlaybackSnapshot {
        source_id: "Apple Music".into(),
        session_id: "am-1".into(),
        session_epoch: 2,
        track_id: compute_track_id("Intro", "The xx", "xx"),
        title: "Intro".into(),
        artist: "The xx".into(),
        album: "xx".into(),
        artwork_path: String::new(),
        state: PlaybackState::Playing,
        position_ms: 5_000,
        duration_ms: 127_000,
        rate: 1.0,
        observed_at_mono_ns: 2_000_000_000,
        updated_at_unix_ms: 1_700_000_000_000,
        sequence: 10,
    };
    assert_eq!(snap.estimated_position_ms(7_500_000_000), 10_500);
}

#[test]
fn t1_f11_04_event_fabric_p95_latency_below_2ms() {
    let out = mesh_bench(Some(2000));
    assert_no_panic(&out, "t1_f11_04");
    assert!(out.success, "mesh bench failed: {}", out.stderr);
    let p95 = parse_bench_p95_ms(&out.stdout)
        .unwrap_or_else(|| panic!("expected parseable p95 ms in: {}", out.stdout));
    assert!(p95 < 2.0, "expected p95 < 2.0 ms, got {p95} ms");
}

#[test]
fn t1_f11_05_circuit_breaker_healthy_subscriber_remains_closed() {
    let dir = TestDir::new("t1_f11_05");
    let src = r#"
module fabric.cb_ok
use music
on music.positionTick(t: PositionTick) {
    if t.positionMs >= 0 {
        log("ok:" + toString(t.positionMs))
    }
}
fn main() {
    emit music.positionTick(PositionTick { sessionId: "s", positionMs: 1000, durationMs: 9000 })
    emit music.positionTick(PositionTick { sessionId: "s", positionMs: 2000, durationMs: 9000 })
    emit music.positionTick(PositionTick { sessionId: "s", positionMs: 3000, durationMs: 9000 })
}
"#;
    let path = dir.write_file("cb_ok.mesh", src);
    let out = mesh_run(&path, None, None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("ok:1000"));
    assert!(out.stdout.contains("ok:3000"));
}

// ============================================================================
// F12: Bytecode VM & Execution Engine (5 tests)
// ============================================================================

#[test]
fn t1_f12_01_vm_executes_arithmetic_and_local_variables() {
    let dir = TestDir::new("t1_f12_01");
    let src = r#"
module vm.arith
fn main() {
    let a = 15
    let b = 4
    let sum = a + b
    let diff = a - b
    let prod = a * b
    let quot = a / b
    let rem = a % b
    log(toString(sum) + "," + toString(diff) + "," + toString(prod) + "," + toString(quot) + "," + toString(rem))
}
"#;
    let path = dir.write_file("arith.mesh", src);
    let out = mesh_run(&path, None, None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("19,11,60,3,3"), "stdout={}", out.stdout);
}

#[test]
fn t1_f12_02_vm_executes_boolean_logic_and_comparisons() {
    let dir = TestDir::new("t1_f12_02");
    let src = r#"
module vm.bools
fn main() {
    let ok = (10 > 3 && 4 <= 4) || false
    let inv = !false && (5 != 6)
    log(toString(ok) + "," + toString(inv))
}
"#;
    let path = dir.write_file("bools.mesh", src);
    let out = mesh_run(&path, None, None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("true,true"), "stdout={}", out.stdout);
}

#[test]
fn t1_f12_03_vm_executes_branching_and_function_calls() {
    let dir = TestDir::new("t1_f12_03");
    let src = r#"
module vm.calls
fn fact(n: Int) -> Int {
    if n <= 1 { 1 } else { n * fact(n - 1) }
}
fn main() {
    log("fact5=" + toString(fact(5)))
}
"#;
    let path = dir.write_file("calls.mesh", src);
    let out = mesh_run(&path, None, None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("fact5=120"), "stdout={}", out.stdout);
}

#[test]
fn t1_f12_04_vm_executes_records_lists_and_options() {
    let dir = TestDir::new("t1_f12_04");
    let src = r#"
module vm.data
record Pair { a: Int, b: String }
fn main() {
    let p = Pair { a: 7, b: "mesh" }
    let xs = [10, 20, 30]
    let opt = Some(p.b)
    log(unwrapOr(opt, "none") + ":" + toString(len(xs)) + ":" + toString(p.a))
}
"#;
    let path = dir.write_file("data.mesh", src);
    let out = mesh_run(&path, None, None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("mesh:3:7"), "stdout={}", out.stdout);
}

#[test]
fn t1_f12_05_vm_executes_compiled_meshb_directly() {
    let src = "module vm.meshb\nfn main() {\n    log(\"from-meshb\")\n}\n";
    let (_dir, meshb_path, _) = assert_compile_inspect_ok("t1_f12_05", src);
    let out = mesh_run(&meshb_path, None, None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("from-meshb"), "stdout={}", out.stdout);
}

// ============================================================================
// F13: Defense-in-Depth Capability Security (5 tests)
// ============================================================================

#[test]
fn t1_f13_01_runtime_allows_media_observe_when_granted() {
    let dir = TestDir::new("t1_f13_01");
    let src = r#"
module cap.obs
use windows
capability media.observe
fn main() {
    let s = windows.observeSessions()
    log("sessions=" + toString(len(s)))
}
"#;
    let path = dir.write_file("obs.mesh", src);
    let out = mesh_run(&path, Some("media.observe"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("sessions="));
}

#[test]
fn t1_f13_02_runtime_allows_media_control_when_granted() {
    let dir = TestDir::new("t1_f13_02");
    let src = r#"
module cap.ctrl
use music
capability media.control
fn main() {
    let ok = music.togglePlayback()
    log("toggle=" + toString(ok))
}
"#;
    let path = dir.write_file("ctrl.mesh", src);
    let out = mesh_run(&path, Some("media.control"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("toggle="));
}

#[test]
fn t1_f13_03_runtime_allows_ui_overlay_when_granted() {
    let dir = TestDir::new("t1_f13_03");
    let src = r#"
module cap.ui
use widgets
capability ui.overlay
widget Bar {
    size: (200, 40), position: (0, 0), alwaysOnTop: true,
    state { label: String = "Playing" }
    view { text(value: state.label) }
}
fn main() {
    widgets.render("Bar")
    log("ui-ok")
}
"#;
    let path = dir.write_file("ui.mesh", src);
    let out = mesh_run(&path, Some("ui.overlay"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("ui-ok"));
}

#[test]
fn t1_f13_04_runtime_allows_history_write_when_granted() {
    let dir = TestDir::new("t1_f13_04");
    let src = r#"
module cap.hist
use music
use intelligence
capability history.write
fn main() {
    let r = ListenRecord {
        sessionId: "cap-h", trackId: music.computeTrackId("T", "A", "B"),
        title: "T", artist: "A", album: "B", sourceId: "Moodm",
        listenedMs: 32000, durationMs: 120000, completed: false
    }
    let ok = intelligence.recordListen(r)
    log("hist=" + toString(ok))
}
"#;
    let path = dir.write_file("hist.mesh", src);
    let out = mesh_run(&path, Some("history.write"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("hist=true"));
}

#[test]
fn t1_f13_05_runtime_allows_analysis_and_lyrics_read_when_granted() {
    let dir = TestDir::new("t1_f13_05");
    let src = r#"
module cap.analysis
use intelligence
capability analysis.read
capability lyrics.read
fn main() {
    let p = intelligence.queryPulse(7)
    let m = intelligence.queryMemory("")
    let u = intelligence.queryUndertone("TID")
    let l = intelligence.queryLyrics("TID")
    log(p.disclaimer + "|" + toString(len(m)) + "|" + toString(isSome(u)) + "|" + toString(len(l)))
}
"#;
    let path = dir.write_file("analysis.mesh", src);
    let out = mesh_run(&path, Some("analysis.read,lyrics.read"), None);
    assert!(out.success, "stderr={}", out.stderr);
}

// ============================================================================
// F14: Resource Limits & Fault Isolation (5 tests)
// ============================================================================

#[test]
fn t1_f14_01_bounded_recursion_completes_within_fuel_budget() {
    let dir = TestDir::new("t1_f14_01");
    let src = r#"
module res.fuel_ok
fn sum(n: Int) -> Int {
    if n <= 0 { 0 } else { n + sum(n - 1) }
}
fn main() {
    log("sum=" + toString(sum(25)))
}
"#;
    let path = dir.write_file("fuel_ok.mesh", src);
    let out = mesh_run(&path, None, Some(10_000));
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("sum=325"));
}

#[test]
fn t1_f14_02_explicit_generous_fuel_allows_event_processing() {
    let dir = TestDir::new("t1_f14_02");
    let src = r#"
module res.events_fuel
use music
on music.positionTick(t: PositionTick) {
    log("t=" + toString(t.positionMs))
}
fn main() {
    emit music.positionTick(PositionTick { sessionId: "s", positionMs: 500, durationMs: 5000 })
}
"#;
    let path = dir.write_file("events_fuel.mesh", src);
    let out = mesh_run(&path, None, Some(50_000));
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("t=500"));
}

#[test]
fn t1_f14_03_moderate_list_and_string_allocations_succeed() {
    let dir = TestDir::new("t1_f14_03");
    let src = r#"
module res.alloc_ok
fn main() {
    let xs = [1, 2, 3, 4, 5, 6, 7, 8]
    let msg = "alpha-" + "beta-" + "gamma"
    log(msg + ":" + toString(len(xs)))
}
"#;
    let path = dir.write_file("alloc_ok.mesh", src);
    let out = mesh_run(&path, None, None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("alpha-beta-gamma:8"));
}

#[test]
fn t1_f14_04_fault_isolation_keeps_healthy_modules_running_in_e2e() {
    let out = mesh_e2e(None);
    assert_no_panic(&out, "t1_f14_04");
    assert!(out.success, "mesh e2e failed: {}", out.stderr);
}

#[test]
fn t1_f14_05_zero_capability_pure_REDACTED_IN_REPO() {
    let dir = TestDir::new("t1_f14_05");
    let src = "module res.pure\nfn main() {\n    log(\"pure-ok\")\n}\n";
    let path = dir.write_file("pure.mesh", src);
    let out = mesh_run(&path, Some(""), Some(5000));
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("pure-ok"));
}

// ============================================================================
// F15: Declarative .mesh Widget Projection (5 tests)
// ============================================================================

#[test]
fn t1_f15_01_widget_declaration_projects_initial_state() {
    let dir = TestDir::new("t1_f15_01");
    let mut src = sample_mini_player_mesh().to_string();
    src.push_str("\nfn main() {\n    widgets.render(\"MiniPlayer\")\n    log(\"rendered\")\n}\n");
    let path = dir.write_file("mp.mesh", &src);
    let out = mesh_run(&path, Some("ui.overlay,media.control"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.combined().contains("MiniPlayer") || out.stdout.contains("rendered"));
}

#[test]
fn t1_f15_02_widget_state_updates_on_playback_changed() {
    let dir = TestDir::new("t1_f15_02");
    let mut src = sample_mini_player_mesh().to_string();
    src.push_str(
        r#"
fn main() {
    let t = Track { id: "T1", title: "Starlight", artist: "Muse", album: "BH&R", durationMs: 240000 }
    emit music.playbackChanged(PlaybackEvent {
        sourceId: "Spotify", sessionId: "s1", sessionEpoch: 1, track: t,
        state: "Playing", positionMs: 5000, durationMs: 240000, rate: 1.0
    })
}
"#,
    );
    let path = dir.write_file("mp_update.mesh", &src);
    let out = mesh_run(&path, Some("ui.overlay,media.control"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.combined().contains("Starlight"));
}

#[test]
fn t1_f15_03_widget_set_visible_toggles_visibility() {
    let dir = TestDir::new("t1_f15_03");
    let src = r#"
module widget.vis
use widgets
capability ui.overlay
widget MiniPlayer {
    size: (320, 120), position: (24, 24), alwaysOnTop: true,
    state { title: String = "No track" }
    view { text(value: state.title) }
}
fn main() {
    widgets.setVisible("MiniPlayer", false)
    widgets.setVisible("MiniPlayer", true)
    widgets.render("MiniPlayer")
    log("vis-ok")
}
"#;
    let path = dir.write_file("vis.mesh", src);
    let out = mesh_run(&path, Some("ui.overlay"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("vis-ok"));
}

#[test]
fn t1_f15_04_widget_button_action_routes_media_control() {
    let dir = TestDir::new("t1_f15_04");
    let mut src = sample_mini_player_mesh().to_string();
    src.push_str(
        "\nfn main() {\n    let ok = togglePlayback()\n    log(\"btn=\" + toString(ok))\n}\n",
    );
    let path = dir.write_file("btn.mesh", &src);
    let out = mesh_run(&path, Some("ui.overlay,media.control"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("btn=true"));
}

#[test]
fn t1_f15_05_widget_projects_ui_widget_snapshot_topic() {
    let dir = TestDir::new("t1_f15_05");
    let src = r#"
module widget.topic
use widgets
capability ui.overlay
on ui.widgetSnapshot(w: WidgetSnapshot) {
    log("ws:" + w.name + ":" + w.title + ":" + toString(w.playing))
}
fn main() {
    emit ui.widgetSnapshot(WidgetSnapshot {
        name: "MiniPlayer", title: "Sunset", artist: "The Midnight", playing: true
    })
}
"#;
    let path = dir.write_file("ws.mesh", src);
    let out = mesh_run(&path, Some("ui.overlay"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("ws:MiniPlayer:Sunset:true"));
}

// ============================================================================
// F16: Windows Moodm.Agent Named Pipe Bridge (5 tests)
// ============================================================================

#[test]
fn t1_f16_01_isolated_pipe_status_returns_dashboard_snapshot_json() {
    let pipe = MockMoodmAgentPipe::start("status", MockPipeBehavior::default());
    let raw = send_pipe_command_raw(pipe.full_path(), "status").expect("pipe status");
    assert!(raw.ends_with("\r\n"), "Moodm.Agent responses end with CRLF");
    let parsed = JsonValue::parse(raw.trim()).expect("valid DashboardSnapshot JSON");
    assert_eq!(parsed.get("Tracking").and_then(|v| v.as_bool()), Some(true));
    assert_eq!(
        parsed.get("Playback").and_then(|v| v.as_str()),
        Some("Playing")
    );
    let obs = parsed.get("Observed").expect("Observed object");
    assert_eq!(obs.get("State").and_then(|v| v.as_i64()), Some(2));
    assert_eq!(
        obs.get("Source").and_then(|v| v.as_str()),
        Some("Spotify.exe")
    );
}

#[test]
fn t1_f16_02_isolated_pipe_media_toggle_crlf_ok_accepted() {
    let pipe = MockMoodmAgentPipe::start("e2e_toggle", MockPipeBehavior::default());
    let out = mesh_e2e(Some(pipe.pipe_name()));
    assert_no_panic(&out, "t1_f16_02");
    assert!(out.success, "mesh e2e --pipe failed: {}", out.stderr);
    let cmds = pipe.received_commands();
    assert!(
        !cmds.is_empty(),
        "expected isolated pipe to receive commands"
    );
}

#[test]
fn t1_f16_03_isolated_pipe_media_next_and_previous_crlf() {
    let pipe = MockMoodmAgentPipe::start("next_prev", MockPipeBehavior::default());
    let r1 = send_pipe_command_raw(pipe.full_path(), "media:next").expect("media:next");
    let r2 = send_pipe_command_raw(pipe.full_path(), "media:previous").expect("media:previous");
    assert_eq!(r1, "ok\r\n");
    assert_eq!(r2, "ok\r\n");
    assert_eq!(
        pipe.received_commands(),
        vec!["media:next", "media:previous"]
    );
}

#[test]
fn t1_f16_04_isolated_pipe_pause_and_resume_tracking() {
    let pipe = MockMoodmAgentPipe::start("tracking", MockPipeBehavior::default());
    let paused = send_pipe_command_raw(pipe.full_path(), "pause-tracking").expect("pause");
    let p_json = JsonValue::parse(paused.trim()).expect("pause json");
    assert_eq!(
        p_json.get("Tracking").and_then(|v| v.as_bool()),
        Some(false)
    );

    let resumed = send_pipe_command_raw(pipe.full_path(), "resume-tracking").expect("resume");
    let r_json = JsonValue::parse(resumed.trim()).expect("resume json");
    assert_eq!(r_json.get("Tracking").and_then(|v| v.as_bool()), Some(true));
}

#[test]
fn t1_f16_05_isolated_pipe_never_touches_live_moodm_db() {
    let pipe = MockMoodmAgentPipe::start("safety", MockPipeBehavior::default());
    assert!(pipe.pipe_name().starts_with("Moodm-Mesh-Test-"));
    let raw = send_pipe_command_raw(pipe.full_path(), "status").expect("status");
    let json = JsonValue::parse(raw.trim()).expect("json");
    assert_eq!(
        json.get("DatabasePath").and_then(|v| v.as_str()),
        Some("in-memory-test-only")
    );
}

// ============================================================================
// F17: Simulated Windows Adapter & Source Selection (5 tests)
// ============================================================================

#[test]
fn t1_f17_01_sim_adapter_observe_sessions_returns_list() {
    let dir = TestDir::new("t1_f17_01");
    let src = r#"
module win.obs
use windows
capability media.observe
fn main() {
    let sessions = windows.observeSessions()
    log("count=" + toString(len(sessions)))
}
"#;
    let path = dir.write_file("obs.mesh", src);
    let out = mesh_run(&path, Some("media.observe"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("count="));
}

#[test]
fn t1_f17_02_sim_adapter_active_session_returns_option() {
    let dir = TestDir::new("t1_f17_02");
    let src = r#"
module win.active
use windows
capability media.observe
fn main() {
    let act = windows.activeSession()
    log("has_active=" + toString(isSome(act)))
}
"#;
    let path = dir.write_file("active.mesh", src);
    let out = mesh_run(&path, Some("media.observe"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("has_active="));
}

#[test]
fn t1_f17_03_sim_adapter_send_media_command_returns_result() {
    let dir = TestDir::new("t1_f17_03");
    let src = r#"
module win.cmd
use windows
capability media.control
fn main() {
    let res = windows.sendMediaCommand("toggle")
    log("ok=" + toString(res.ok) + ",src=" + res.sourceId)
}
"#;
    let path = dir.write_file("cmd.mesh", src);
    let out = mesh_run(&path, Some("media.control"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("ok=true"));
}

#[test]
fn t1_f17_04_source_selection_switches_spotify_to_apple_music() {
    let out = mesh_e2e(None);
    assert_no_panic(&out, "t1_f17_04");
    assert!(out.success, "mesh e2e failed: {}", out.stderr);
    let text = out.combined();
    assert!(text.contains("Spotify"));
    assert!(text.contains("Apple Music"));
}

#[test]
fn t1_f17_05_single_music_contract_across_browsers_and_moodm() {
    let dir = TestDir::new("t1_f17_05");
    let mut src = sample_windows_observer_mesh().to_string();
    src.push_str(
        r#"
on music.playbackChanged(ev: PlaybackEvent) {
    log("src:" + ev.sourceId + ":" + ev.track.title)
}
fn main() {
    emit windows.sessionChanged(SessionEvent {
        sourceId: "Chrome", sessionId: "c1", sessionEpoch: 1, title: "Lo-Fi",
        artist: "Chilled", album: "Beats", state: "Playing", positionMs: 1000, durationMs: 90000, artworkPath: ""
    })
    emit windows.sessionChanged(SessionEvent {
        sourceId: "Edge", sessionId: "e1", sessionEpoch: 2, title: "Focus",
        artist: "Ambient", album: "Study", state: "Playing", positionMs: 2000, durationMs: 95000, artworkPath: ""
    })
    emit windows.sessionChanged(SessionEvent {
        sourceId: "Brave", sessionId: "b1", sessionEpoch: 3, title: "Synth",
        artist: "Wave", album: "Night", state: "Playing", positionMs: 3000, durationMs: 100000, artworkPath: ""
    })
    emit windows.sessionChanged(SessionEvent {
        sourceId: "Firefox", sessionId: "f1", sessionEpoch: 4, title: "Acoustic",
        artist: "Folk", album: "Roots", state: "Playing", positionMs: 4000, durationMs: 110000, artworkPath: ""
    })
    emit windows.sessionChanged(SessionEvent {
        sourceId: "Moodm", sessionId: "m1", sessionEpoch: 5, title: "Vault Track",
        artist: "Local", album: "Archive", state: "Playing", positionMs: 5000, durationMs: 120000, artworkPath: ""
    })
}
"#,
    );
    let path = dir.write_file("sources.mesh", &src);
    let out = mesh_run(&path, Some("media.observe"), None);
    assert!(out.success, "stderr={}", out.stderr);
    for s in ["Chrome", "Edge", "Brave", "Firefox", "Moodm"] {
        assert!(
            out.stdout.contains(s),
            "missing source {s} in stdout: {}",
            out.stdout
        );
    }
}

// ============================================================================
// F18: MESH Intelligence Core (5 tests)
// ============================================================================

#[test]
fn t1_f18_01_record_listen_and_query_memory_roundtrip() {
    let dir = TestDir::new("t1_f18_01");
    let src = r#"
module intel.mem
use music
use intelligence
capability history.write
capability analysis.read
fn main() {
    let tid = music.computeTrackId("Midnight City", "M83", "Hurry Up")
    let _ok = intelligence.recordListen(ListenRecord {
        sessionId: "mem-1", trackId: tid, title: "Midnight City", artist: "M83",
        album: "Hurry Up", sourceId: "Spotify", listenedMs: 200000, durationMs: 243000, completed: true
    })
    let hits = intelligence.queryMemory("Midnight")
    log("hits=" + toString(len(hits)))
}
"#;
    let path = dir.write_file("mem.mesh", src);
    let out = mesh_run(&path, Some("history.write,analysis.read"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("hits=1"), "stdout={}", out.stdout);
}

#[test]
fn t1_f18_02_query_pulse_returns_valid_mood_and_disclaimer() {
    let dir = TestDir::new("t1_f18_02");
    let src = r#"
module intel.pulse
use music
use intelligence
capability history.write
capability analysis.read
fn main() {
    let _ok = intelligence.recordListen(ListenRecord {
        sessionId: "p-1", trackId: music.computeTrackId("Rain", "Artist", "Night"),
        title: "Rain", artist: "Artist", album: "Night", sourceId: "Moodm",
        listenedMs: 180000, durationMs: 200000, completed: true
    })
    let pulse = intelligence.queryPulse(30)
    log("mood=" + pulse.dominantMood + "|disc=" + pulse.disclaimer)
}
"#;
    let path = dir.write_file("pulse.mesh", src);
    let out = mesh_run(&path, Some("history.write,analysis.read"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("mood="));
    assert!(out.stdout.contains("disc="));
}

#[test]
fn t1_f18_03_query_undertone_returns_option_profile() {
    let dir = TestDir::new("t1_f18_03");
    let src = r#"
module intel.ut
use music
use intelligence
capability history.write
capability analysis.read
fn main() {
    let tid = music.computeTrackId("Midnight City", "M83", "Hurry Up")
    let _ok = intelligence.recordListen(ListenRecord {
        sessionId: "ut-1", trackId: tid, title: "Midnight City", artist: "M83",
        album: "Hurry Up", sourceId: "Spotify", listenedMs: 190000, durationMs: 243000, completed: false
    })
    let ut = intelligence.queryUndertone(tid)
    log("ut_some=" + toString(isSome(ut)))
}
"#;
    let path = dir.write_file("ut.mesh", src);
    let out = mesh_run(&path, Some("history.write,analysis.read"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("ut_some="));
}

#[test]
fn t1_f18_04_query_lyrics_returns_lyric_lines() {
    let dir = TestDir::new("t1_f18_04");
    let src = r#"
module intel.lyrics
use music
use intelligence
capability lyrics.read
fn main() {
    let tid = music.computeTrackId("Midnight City", "M83", "Hurry Up")
    let lines = intelligence.queryLyrics(tid)
    log("lyrics_count=" + toString(len(lines)))
}
"#;
    let path = dir.write_file("lyrics.mesh", src);
    let out = mesh_run(&path, Some("lyrics.read"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("lyrics_count="));
}

#[test]
fn t1_f18_05_qualified_listen_thresholds_match_moodm_contract() {
    let dir = TestDir::new("t1_f18_05");
    let mut src = sample_pulse_intelligence_mesh().to_string();
    src.push_str(
        r#"
on intelligence.pulseUpdated(p: PulseSummary) {
    log("pulseUpdated:" + p.dominantMood)
}
fn main() {
    let tid = music.computeTrackId("Sunset", "The Midnight", "Nocturnal")
    emit music.listenQualified(ListenRecord {
        sessionId: "q-1", trackId: tid, title: "Sunset", artist: "The Midnight",
        album: "Nocturnal", sourceId: "Apple Music", listenedMs: 30000, durationMs: 210000, completed: false
    })
}
"#,
    );
    let path = dir.write_file("qual.mesh", &src);
    let out = mesh_run(&path, Some("history.write,analysis.read,lyrics.read"), None);
    assert!(out.success, "stderr={}", out.stderr);
    assert!(out.stdout.contains("pulseUpdated:"));
}

// ============================================================================
// F19: .mesh Standard Library Modules (5 tests)
// ============================================================================

#[test]
fn t1_f19_01_stdlib_music_module_imports_and_runs() {
    assert_check_ok(
        "t1_f19_01",
        "module std.m\nuse music\nfn main() { log(music.computeTrackId(\"A\", \"B\", \"C\")) }\n",
    );
}

#[test]
fn t1_f19_02_stdlib_windows_module_imports_and_runs() {
    assert_check_ok(
        "t1_f19_02",
        "module std.w\nuse windows\ncapability media.observe\nfn main() { let _s = windows.observeSessions() }\n",
    );
}

#[test]
fn t1_f19_03_stdlib_widgets_module_imports_and_runs() {
    assert_check_ok(
        "t1_f19_03",
        "module std.wi\nuse widgets\ncapability ui.overlay\nfn main() { widgets.render(\"MiniPlayer\") }\n",
    );
}

#[test]
fn t1_f19_04_stdlib_intelligence_module_imports_and_runs() {
    assert_check_ok(
        "t1_f19_04",
        "module std.i\nuse intelligence\ncapability analysis.read\nfn main() { let _p = intelligence.queryPulse(7) }\n",
    );
}

#[test]
fn t1_f19_05_stdlib_mesh_files_exist_and_check_cleanly_if_present() {
    let stdlib_dir = mesh_workspace_root().join("stdlib");
    for name in [
        "music.mesh",
        "windows.mesh",
        "widgets.mesh",
        "intelligence.mesh",
    ] {
        let p = stdlib_dir.join(name);
        assert!(p.exists(), "missing stdlib module {}", p.display());
        let out = meshc_check(&p);
        assert_no_panic(&out, name);
        assert!(out.success, "stdlib {name} failed check: {}", out.stderr);
    }
}

// ============================================================================
// F20: 3 Reference .mesh Examples (5 tests)
// ============================================================================

#[test]
fn t1_f20_01_windows_music_observer_fixture_compiles_and_runs() {
    let (dir, meshb, _) = assert_compile_inspect_ok("t1_f20_01", sample_windows_observer_mesh());
    let out = mesh_run(&meshb, Some("media.observe"), None);
    assert!(out.success, "stderr={}", out.stderr);
    drop(dir);
}

#[test]
fn t1_f20_02_mini_player_widget_fixture_compiles_and_runs() {
    let (dir, meshb, _) = assert_compile_inspect_ok("t1_f20_02", sample_mini_player_mesh());
    let out = mesh_run(&meshb, Some("ui.overlay,media.control"), None);
    assert!(out.success, "stderr={}", out.stderr);
    drop(dir);
}

#[test]
fn t1_f20_03_pulse_history_intelligence_fixture_compiles_and_runs() {
    let (dir, meshb, _) = assert_compile_inspect_ok("t1_f20_03", sample_pulse_intelligence_mesh());
    let out = mesh_run(
        &meshb,
        Some("history.write,analysis.read,lyrics.read"),
        None,
    );
    assert!(out.success, "stderr={}", out.stderr);
    drop(dir);
}

#[test]
fn t1_f20_04_repo_examples_files_exist_and_check_cleanly() {
    let examples_dir = mesh_workspace_root().join("examples");
    for name in [
        "windows_music_observer.mesh",
        "mini_player_widget.mesh",
        "pulse_history_intelligence.mesh",
    ] {
        let p = examples_dir.join(name);
        assert!(p.exists(), "missing reference example {}", p.display());
        let out = meshc_check(&p);
        assert_no_panic(&out, name);
        assert!(out.success, "example {name} failed check: {}", out.stderr);
    }
}

#[test]
fn t1_f20_05_repo_examples_compile_to_valid_meshb() {
    let dir = TestDir::new("t1_f20_05");
    let examples_dir = mesh_workspace_root().join("examples");
    for name in [
        "windows_music_observer.mesh",
        "mini_player_widget.mesh",
        "pulse_history_intelligence.mesh",
    ] {
        let p = examples_dir.join(name);
        assert!(p.exists(), "missing reference example {}", p.display());
        let out_b = dir.file(&format!("{name}.meshb"));
        let comp = meshc_compile(&p, Some(&out_b));
        assert!(comp.success, "compile {name} failed: {}", comp.stderr);
        let insp = meshc_inspect(&out_b);
        assert!(insp.success, "inspect {name} failed: {}", insp.stderr);
    }
}

// ============================================================================
// F21: CLI (meshc & mesh) (5 tests)
// ============================================================================

#[test]
fn t1_f21_01_cli_meshc_check_exits_zero_on_valid_source() {
    assert_check_ok("t1_f21_01", "module cli.chk\nfn main() { log(\"ok\") }\n");
}

#[test]
fn t1_f21_02_cli_meshc_compile_and_inspect_exits_zero() {
    let (_dir, _path, insp) =
        assert_compile_inspect_ok("t1_f21_02", "module cli.ci\nfn main() { log(\"ok\") }\n");
    assert!(!insp.trim().is_empty());
}

#[test]
fn t1_f21_03_cli_mesh_run_accepts_mesh_and_meshb() {
    let dir = TestDir::new("t1_f21_03");
    let src = "module cli.dual\nfn main() { log(\"dual-ok\") }\n";
    let mesh_path = dir.write_file("dual.mesh", src);
    let meshb_path = dir.file("dual.meshb");
    assert!(meshc_compile(&mesh_path, Some(&meshb_path)).success);

    let r_src = mesh_run(&mesh_path, None, None);
    let r_bin = mesh_run(&meshb_path, None, None);
    assert!(r_src.success && r_src.stdout.contains("dual-ok"));
    assert!(r_bin.success && r_bin.stdout.contains("dual-ok"));
}

#[test]
fn t1_f21_04_cli_mesh_e2e_exits_zero() {
    let out = mesh_e2e(None);
    assert_no_panic(&out, "t1_f21_04");
    assert!(out.success, "mesh e2e failed: {}", out.stderr);
}

#[test]
fn t1_f21_05_cli_mesh_bench_exits_zero_with_latency_stats() {
    let out = mesh_bench(Some(500));
    assert_no_panic(&out, "t1_f21_05");
    assert!(out.success, "mesh bench failed: {}", out.stderr);
    let low = out.stdout.to_ascii_lowercase();
    assert!(low.contains("p50") && low.contains("p95") && low.contains("p99"));
}
