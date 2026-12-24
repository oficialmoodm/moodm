use mesh_core::{Capability, Severity, Type};
use mesh_lang::{check_source, compile_modules, compile_to_ir, IrCallee, IrExprKind, IrStmt};

#[test]
fn compiles_windows_music_observer_prototype() {
    let src = r#"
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
"#;

    let ir = compile_to_ir(src, "windows_music_observer.mesh").expect("should compile cleanly");
    assert_eq!(ir.name, "moodm.windows_observer");
    assert_eq!(ir.capabilities, vec![Capability::MediaObserve]);
    assert_eq!(ir.streams.len(), 1);
    assert_eq!(ir.functions.len(), 1);
    assert_eq!(ir.handlers.len(), 1);
    assert_eq!(ir.handlers[0].topic, "windows.sessionChanged");
}

#[test]
fn compiles_mini_player_widget_prototype() {
    let src = r#"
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
"#;

    let ir = compile_to_ir(src, "mini_player_widget.mesh").expect("widget module should compile");
    assert_eq!(ir.widgets.len(), 1);
    let w = &ir.widgets[0];
    assert_eq!(w.name, "MiniPlayer");
    assert_eq!((w.width, w.height), (320, 120));
    assert_eq!((w.x, w.y), (24, 24));
    assert!(w.always_on_top);
    assert_eq!(w.state_fields.len(), 4);
    assert_eq!(w.view.len(), 4);
    assert!(ir.capabilities.contains(&Capability::UiOverlay));
    assert!(ir.capabilities.contains(&Capability::MediaControl));
}

#[test]
fn compiles_pulse_history_intelligence_prototype() {
    let src = r#"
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
"#;

    let ir = compile_to_ir(src, "pulse_history.mesh").expect("intelligence module should compile");
    assert_eq!(ir.records.len(), 1);
    assert_eq!(ir.functions.len(), 1);
    assert_eq!(
        ir.functions[0].required_capabilities,
        vec![Capability::AnalysisRead, Capability::LyricsRead]
    );
    assert_eq!(
        ir.handlers[0].required_capabilities,
        vec![Capability::HistoryWrite, Capability::AnalysisRead]
    );
}

#[test]
fn supports_options_lists_comments_escapes_and_host_ir_callees() {
    let src = r#"
// Line comment
/* Nested /* block */ comment */
module test.features

use music
use windows

capability media.observe

fn checkActive() -> String {
    let maybe: Option<SessionEvent> = windows.activeSession()
    let empty: List<Int> = []
    let nums = [1, 2, 3]
    let greeting = "Hello\n\u{1F3B5}"
    if isNone(maybe) && len(nums) > len(empty) {
        return greeting
    } else {
        return "active"
    }
}
"#;

    let ir = compile_to_ir(src, "features.mesh").expect("should compile");
    assert_eq!(ir.functions[0].return_type, Type::String);
    if let IrStmt::Let { value, .. } = &ir.functions[0].body.stmts[0] {
        match &value.kind {
            IrExprKind::Call {
                callee:
                    IrCallee::HostCapability {
                        module,
                        func,
                        capability,
                    },
                ..
            } => {
                assert_eq!(module, "windows");
                assert_eq!(func, "activeSession");
                assert_eq!(*capability, Some(Capability::MediaObserve));
            }
            other => panic!("expected HostCapability callee, got {other:?}"),
        }
    } else {
        panic!("expected let statement");
    }
}

#[test]
fn rejects_lexer_errors_with_exact_spans() {
    let unterminated_str = "module a\nfn f() {\n  let s = \"hello\n}\n";
    let errs = compile_to_ir(unterminated_str, "bad_str.mesh").unwrap_err();
    assert_eq!(errs[0].severity, Severity::Error);
    assert_eq!(errs[0].code, "E1003");
    assert_eq!(errs[0].span.file, "bad_str.mesh");
    assert_eq!(errs[0].span.line, 3);

    let unterminated_comment = "module a\n/* open /* nested */";
    let errs2 = compile_to_ir(unterminated_comment, "bad_comment.mesh").unwrap_err();
    assert_eq!(errs2[0].code, "E1001");
    assert_eq!(errs2[0].span.line, 2);

    let bad_char = "module a\nfn f() { let x = @; }";
    let errs3 = compile_to_ir(bad_char, "bad_char.mesh").unwrap_err();
    assert_eq!(errs3[0].code, "E1002");
}

#[test]
fn rejects_parser_errors_with_spans() {
    let bad_syntax = "module a\nfn f(x: Int { return x }";
    let errs = compile_to_ir(bad_syntax, "bad_parse.mesh").unwrap_err();
    assert!(!errs.is_empty());
    assert_eq!(errs[0].span.file, "bad_parse.mesh");
    assert_eq!(errs[0].span.line, 2);
}

#[test]
fn rejects_wrong_emit_payload_and_handler_type() {
    let bad_emit = r#"
module test.bad_emit
use music

fn f() {
    emit music.trackChanged(42)
}
"#;
    let errs = compile_to_ir(bad_emit, "bad_emit.mesh").unwrap_err();
    assert!(errs
        .iter()
        .any(|d| d.code == "E2010" && d.message.contains("music.trackChanged")));

    let bad_on = r#"
module test.bad_on
use windows

on windows.sessionChanged(ev: Int) {
    log("bad")
}
"#;
    let errs2 = compile_to_ir(bad_on, "bad_on.mesh").unwrap_err();
    assert!(errs2
        .iter()
        .any(|d| d.code == "E2010" && d.message.contains("windows.sessionChanged")));
}

#[test]
fn rejects_type_mismatches_and_option_misuse() {
    let src = r#"
module test.types

fn f(x: Int) -> Bool {
    if x {
        return 123
    } else {
        return true
    }
}

fn g() {
    let bad = None
    let wrong = isSome(42)
}
"#;
    let errs = compile_to_ir(src, "bad_types.mesh").unwrap_err();
    assert!(errs
        .iter()
        .any(|d| d.code == "E2013" && d.message.contains("Bool")));
    assert!(errs
        .iter()
        .any(|d| d.code == "E2010" && d.message.contains("return type mismatch")));
    assert!(errs
        .iter()
        .any(|d| d.code == "E2011" && d.message.contains("cannot infer")));
    assert!(errs
        .iter()
        .any(|d| d.code == "E2010" && d.message.contains("isSome")));
}

#[test]
fn rejects_undeclared_capabilities_across_all_six_capabilities() {
    let cases = [
        (
            "use windows\nfn f() { let _s = windows.observeSessions() }",
            "media.observe",
        ),
        (
            "use music\nfn f() { let _b = music.togglePlayback() }",
            "media.control",
        ),
        (
            "use widgets\nwidget W { size: (100, 100), state { t: String = \"a\" } view { text(value: state.t) } }",
            "ui.overlay",
        ),
        (
            "use music\nuse intelligence\nfn f(r: ListenRecord) { let _b = intelligence.recordListen(r) }",
            "history.write",
        ),
        (
            "use intelligence\nfn f() { let _p = intelligence.queryPulse(7) }",
            "analysis.read",
        ),
        (
            "use intelligence\nfn f() { let _l = intelligence.queryLyrics(\"id\") }",
            "lyrics.read",
        ),
    ];

    for (body, expected_cap) in cases {
        let src = format!("module test.cap\n{body}");
        let errs = check_source(&src, "cap.mesh").expect_err("should fail without capability");
        assert!(
            errs.iter()
                .any(|d| d.code == "E2020" && d.message.contains(expected_cap)),
            "expected E2020 for {expected_cap}, got {errs:?}"
        );
    }
}

#[test]
fn rejects_unknown_capability_and_unknown_use_and_import_cycles() {
    let unknown = r#"
module test.unknown
use phantom_mod
capability network.fetch
"#;
    let errs = compile_to_ir(unknown, "unknown.mesh").unwrap_err();
    assert!(errs.iter().any(|d| d.code == "E2002"));
    assert!(errs.iter().any(|d| d.code == "E2003"));

    let mod_a = "module pkg.a\nuse pkg.b\n";
    let mod_b = "module pkg.b\nuse pkg.a\n";
    let cycle_errs = compile_modules(&[("a.mesh", mod_a), ("b.mesh", mod_b)], None).unwrap_err();
    assert!(cycle_errs.iter().any(|d| d.code == "E2021"));
}

#[test]
fn compiles_multi_module_with_shared_record() {
    let mod_a = r#"
module custom.models
record Playlist {
    name: String,
    count: Int
}
"#;
    let mod_b = r#"
module custom.app
use custom.models

fn makePlaylist() -> Playlist {
    Playlist { name: "Night Drive", count: 12 }
}
"#;
    let compiled = compile_modules(&[("models.mesh", mod_a), ("app.mesh", mod_b)], None)
        .expect("multi-module compilation should succeed");
    assert_eq!(compiled.len(), 2);
    assert_eq!(compiled[1].functions[0].name, "makePlaylist");
}

#[test]
fn widget_checks_nested_view_button_action_capabilities_and_unknown_state_fields() {
    let valid_nested = r#"
module test.nested_widget
use music
capability ui.overlay
capability media.control

widget Deck {
    size: (400, 140),
    position: (10, 10),
    alwaysOnTop: false,
    state {
        title: String = "Idle"
    }
    view {
        row(gap: 8) {
            text(value: state.title)
            button(label: "Next") {
                music.nextTrack()
            }
        }
    }
}
"#;
    let ir = compile_to_ir(valid_nested, "deck.mesh").expect("nested widget should compile");
    assert_eq!(ir.widgets[0].view[0].children.len(), 2);
    assert!(ir.widgets[0].view[0].children[1].action.is_some());

    let missing_cap = r#"
module test.bad_btn
use music
capability ui.overlay

widget Deck {
    state { title: String = "Idle" }
    view {
        button(label: "Next") {
            music.nextTrack()
        }
    }
}
"#;
    let errs = compile_to_ir(missing_cap, "bad_btn.mesh").unwrap_err();
    assert!(errs
        .iter()
        .any(|d| d.code == "E2020" && d.message.contains("media.control")));

    let bad_state_field = r#"
module test.bad_state
capability ui.overlay

widget Deck {
    state { title: String = "Idle" }
    view {
        text(value: state.missingField)
    }
}
"#;
    let errs2 = compile_to_ir(bad_state_field, "bad_state.mesh").unwrap_err();
    assert!(errs2
        .iter()
        .any(|d| d.code == "E2015" && d.message.contains("missingField")));
}

#[test]
fn stdlib_registry_can_register_mesh_declarations() {
    let mut reg = mesh_lang::StdlibRegistry::with_builtins();
    reg.register_mesh_source("module extra\nrecord Tag { label: String }\n", "extra.mesh")
        .expect("should register extra stdlib module");
    let src = "module app\nuse extra\nfn makeTag() -> Tag { Tag { label: \"chill\" } }\n";
    let ir = mesh_lang::compile_to_ir_with_registry(src, "app.mesh", &reg)
        .expect("should compile against registered stdlib module");
    assert_eq!(ir.imports, vec!["extra"]);
}

#[test]
fn parses_contextual_keywords_in_dotted_idents_and_anchors_widget_spans() {
    for (mod_name, src) in [
        ("widget.vis", "module widget.vis\nfn ok() {}\n"),
        ("ui.widget", "module ui.widget\nfn ok() {}\n"),
        ("bad.emit", "module bad.emit\nfn ok() {}\n"),
        ("bad.use", "module bad.use\nfn ok() {}\n"),
    ] {
        let ir = check_source(src, "kw.mesh").expect("contextual keyword module name should parse");
        assert_eq!(ir.name, mod_name);
    }

    let rec_err =
        compile_to_ir("module bad.rec\nrecord R {\n  title\n}\n", "bad_rec.mesh").unwrap_err();
    assert_eq!(rec_err[0].code, "E1101");
    assert_eq!(rec_err[0].span.line, 3);

    let wid_err = compile_to_ir(
        "module bad.wid\ncapability ui.overlay\nwidget W {\n  state { x: Int = 1 }\n  view\n}\n",
        "bad_wid.mesh",
    )
    .unwrap_err();
    assert_eq!(wid_err[0].code, "E1101");
    assert_eq!(wid_err[0].span.line, 5);
}

#[test]
fn rejects_windows_session_changed_handler_without_media_observe() {
    let src = r#"
module test.missing_obs
use windows
on windows.sessionChanged(ev: SessionEvent) {
    log(ev.title)
}
"#;
    let errs = check_source(src, "missing_obs.mesh").unwrap_err();
    assert!(
        errs.iter()
            .any(|d| d.code == "E2020" && d.message.contains("media.observe")),
        "expected E2020 for media.observe, got {errs:?}"
    );
}
#[test]
fn handles_64_level_nested_if_expr_within_1mb_stack() {
    let mut expr = String::from("1");
    for _ in 0..64 {
        expr = format!("(if true {{ {expr} }} else {{ 0 }})");
    }
    let src = format!("module test.deep_ast\nfn evalDeep() -> Int {{\n    {expr}\n}}\n");
    let handle = std::thread::Builder::new()
        .stack_size(1024 * 1024)
        .spawn(move || {
            let tokens = mesh_lang::tokenize(&src, "deep.mesh").expect("tokenize");
            let ast = mesh_lang::parse(&tokens, "deep.mesh").expect("parse");
            let ir = mesh_lang::lower::check_and_lower(
                &ast,
                &mesh_lang::StdlibRegistry::with_builtins(),
            )
            .expect("check_and_lower");
            assert_eq!(ir.functions.len(), 1);
        })
        .expect("spawn thread");
    handle.join().expect("1 MB stack thread must not overflow");
}

#[test]
fn rejects_over_limit_deep_if_expr_with_diagnostic_not_overflow() {
    let mut expr = String::from("1");
    for _ in 0..200 {
        expr = format!("(if true {{ {expr} }} else {{ 0 }})");
    }
    let src = format!("module test.too_deep\nfn evalDeep() -> Int {{\n    {expr}\n}}\n");
    let handle = std::thread::Builder::new()
        .stack_size(1024 * 1024)
        .spawn(move || {
            let tokens = mesh_lang::tokenize(&src, "too_deep.mesh").expect("tokenize");
            let diags = mesh_lang::parse(&tokens, "too_deep.mesh")
                .expect_err("deep nesting exceeding limit must fail with structured diagnostic");
            assert!(
                diags.iter().any(|d| d.code == "E1108"),
                "expected E1108 diagnostic, got {diags:?}"
            );
        })
        .expect("spawn thread");
    handle
        .join()
        .expect("1 MB stack thread must not overflow on over-limit AST");
}
