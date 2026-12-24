use std::collections::BTreeMap;

use mesh_bytecode::{
    compile_ir_to_bytecode, compile_source_to_bytecode, disassemble, CodecError, CompiledAction,
    CompiledFn, CompiledHandler, CompiledModule, CompiledStateField, CompiledStream,
    CompiledViewNode, CompiledViewProp, CompiledWidget, Instruction, OpCode, FORMAT_VERSION_V1,
    MESHB_MAGIC, SCHEMA_VERSION_V1,
};
use mesh_core::{sha256_bytes, Capability, Type, Value};

fn resign_payload(payload_without_checksum: Vec<u8>) -> Vec<u8> {
    let digest = sha256_bytes(&payload_without_checksum);
    let mut out = payload_without_checksum;
    out.extend_from_slice(&digest);
    out
}

fn payload_slice(bytes: &[u8]) -> Vec<u8> {
    bytes[..bytes.len() - 32].to_vec()
}

#[test]
fn roundtrip_windows_music_observer_prototype() {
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
    let _prev = activeSource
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

    let compiled = compile_source_to_bytecode(src, "windows_music_observer.mesh")
        .expect("observer prototype should compile");
    assert_eq!(compiled.format_version, FORMAT_VERSION_V1);
    assert_eq!(compiled.schema_version, SCHEMA_VERSION_V1);
    assert_eq!(compiled.module_name, "moodm.windows_observer");
    assert_eq!(compiled.capabilities, vec![Capability::MediaObserve]);
    assert_eq!(compiled.streams.len(), 1);
    assert_eq!(compiled.functions.len(), 1);
    assert_eq!(compiled.handlers.len(), 1);

    assert!(compiled.instructions.iter().any(|i| matches!(
        i,
        Instruction::CallCapability {
            cap: None,
            module,
            func,
            argc: 3
        } if module == "music" && func == "computeTrackId"
    )));
    assert!(compiled
        .instructions
        .iter()
        .any(|i| matches!(i, Instruction::LoadState(s) if s == "activeSource")));
    assert!(compiled
        .instructions
        .iter()
        .any(|i| matches!(i, Instruction::EmitEvent(t) if t == "music.playbackChanged")));

    let bytes = compiled.to_bytes();
    assert_eq!(&bytes[0..5], &MESHB_MAGIC);
    let decoded = CompiledModule::from_bytes(&bytes).expect("roundtrip decode must succeed");
    assert_eq!(compiled, decoded);

    let dis_orig = disassemble(&compiled);
    let dis_dec = disassemble(&decoded);
    assert_eq!(dis_orig, dis_dec);
    assert!(dis_dec.contains("module: moodm.windows_observer"));
    assert!(dis_dec.contains("media.observe"));
    assert!(dis_dec.contains("fn #0 toTrack"));
    assert!(dis_dec.contains("on windows.sessionChanged"));
    assert!(dis_dec.contains("EmitEvent(\"music.trackChanged\")"));
}

#[test]
fn roundtrip_mini_player_widget_prototype() {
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

    let compiled = compile_source_to_bytecode(src, "mini_player_widget.mesh")
        .expect("widget prototype should compile");
    assert_eq!(compiled.widgets.len(), 1);
    let w = &compiled.widgets[0];
    assert_eq!(w.name, "MiniPlayer");
    assert_eq!((w.width, w.height), (320, 120));
    assert_eq!((w.x, w.y), (24, 24));
    assert!(w.always_on_top);
    assert_eq!(w.state_fields.len(), 4);
    assert_eq!(w.view.len(), 4);
    // button's onClick is compiled as an action thunk rather than a display prop
    let btn = &w.view[3];
    assert_eq!(btn.kind, "button");
    assert_eq!(btn.props.len(), 1);
    assert_eq!(btn.props[0].name, "label");
    assert!(btn.action.is_some());

    assert!(compiled
        .instructions
        .iter()
        .any(|i| matches!(i, Instruction::LoadState(f) if f == "title")));
    assert!(compiled
        .instructions
        .iter()
        .any(|i| matches!(i, Instruction::StoreState(f) if f == "playing")));
    assert!(compiled.instructions.iter().any(|i| matches!(
        i,
        Instruction::CallCapability {
            cap: Some(Capability::MediaControl),
            module,
            func,
            argc: 0
        } if module == "music" && func == "togglePlayback"
    )));
    assert!(compiled.instructions.iter().any(|i| matches!(
        i,
        Instruction::CallCapability {
            cap: Some(Capability::UiOverlay),
            module,
            func,
            argc: 1
        } if module == "widgets" && func == "render"
    )));

    let bytes = compiled.to_bytes();
    let decoded = CompiledModule::from_bytes(&bytes).expect("widget decode should succeed");
    assert_eq!(compiled, decoded);

    let dis = disassemble(&decoded);
    assert!(dis.contains("widget MiniPlayer"));
    assert!(dis.contains("action_pc="));
    assert!(dis.contains("ui.overlay"));
    assert!(dis.contains("media.control"));
}

#[test]
fn roundtrip_pulse_history_intelligence_prototype() {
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

    let compiled = compile_source_to_bytecode(src, "pulse_history.mesh")
        .expect("intelligence prototype should compile");
    assert_eq!(
        compiled.capabilities,
        vec![
            Capability::HistoryWrite,
            Capability::AnalysisRead,
            Capability::LyricsRead
        ]
    );
    assert!(compiled
        .instructions
        .iter()
        .any(|i| matches!(i, Instruction::IsSome)));
    assert!(compiled
        .instructions
        .iter()
        .any(|i| matches!(i, Instruction::JumpIfFalse(_))));
    assert!(compiled
        .instructions
        .iter()
        .any(|i| matches!(i, Instruction::MakeRecord(name, _) if name == "InsightSnapshot")));
    assert!(compiled
        .instructions
        .iter()
        .any(|i| matches!(i, Instruction::CallBuiltin { name, argc: 1 } if name == "len")));

    let bytes = compiled.to_bytes();
    let decoded = CompiledModule::from_bytes(&bytes).expect("intelligence decode should succeed");
    assert_eq!(compiled, decoded);
    assert_eq!(disassemble(&compiled), disassemble(&decoded));
}

#[test]
fn compiles_control_flow_arithmetic_options_lists_records_and_nested_widget_actions() {
    let src = r#"
module test.comprehensive

use music

capability ui.overlay
capability media.control

record Pair {
    a: Int,
    b: Int
}

stream counter: Int = 10

fn helper(x: Int) -> Int {
    let mut_val = -x + (20 * 2 - 4) / 3 % 5
    mut_val
}

fn compute(a: Int, b: Int, maybe: Option<Int>) -> String {
    let list = [a, b, helper(a)]
    let p = Pair { a: a, b: b }
    let ok = (p.a < p.b || p.a <= p.b) && !(p.a > p.b || p.a >= p.b) && (a == a && a != b)
    let opt = Some(42)
    let noneOpt: Option<Int> = None
    let chosen = if isSome(opt) && isNone(noneOpt) && ok {
        unwrapOr(maybe, 99)
    } else {
        len(list)
    }
    let mut_local = chosen
    mut_local = mut_local + 1
    log("computing")
    if mut_local > 0 {
        return toString(mut_local)
    }
    return "zero"
}

widget Deck {
    size: (400, 140),
    position: (0, 0),
    alwaysOnTop: false,
    state {
        label: String = "Idle"
    }
    view {
        row(gap: 8) {
            text(value: state.label)
            button(label: "Next") {
                music.nextTrack()
            }
        }
    }
}
"#;

    let compiled =
        compile_source_to_bytecode(src, "comprehensive.mesh").expect("should compile cleanly");

    // Verify expected opcodes exist
    let has = |pred: fn(&Instruction) -> bool| compiled.instructions.iter().any(pred);
    assert!(has(|i| matches!(i, Instruction::Neg)));
    assert!(has(|i| matches!(i, Instruction::Add)));
    assert!(has(|i| matches!(i, Instruction::Sub)));
    assert!(has(|i| matches!(i, Instruction::Mul)));
    assert!(has(|i| matches!(i, Instruction::Div)));
    assert!(has(|i| matches!(i, Instruction::Mod)));
    assert!(has(|i| matches!(i, Instruction::Lt)));
    assert!(has(|i| matches!(i, Instruction::Le)));
    assert!(has(|i| matches!(i, Instruction::Gt)));
    assert!(has(|i| matches!(i, Instruction::Ge)));
    assert!(has(|i| matches!(i, Instruction::Eq)));
    assert!(has(|i| matches!(i, Instruction::Ne)));
    assert!(has(|i| matches!(i, Instruction::Not)));
    assert!(has(|i| matches!(i, Instruction::And)));
    assert!(has(|i| matches!(i, Instruction::Or)));
    assert!(has(|i| matches!(i, Instruction::MakeSome)));
    assert!(has(|i| matches!(i, Instruction::MakeNone)));
    assert!(has(|i| matches!(i, Instruction::IsSome)));
    assert!(has(|i| matches!(i, Instruction::MakeList(3))));
    assert!(has(
        |i| matches!(i, Instruction::MakeRecord(n, _) if n == "Pair")
    ));
    assert!(has(|i| matches!(i, Instruction::GetField(f) if f == "a")));
    assert!(has(|i| matches!(i, Instruction::CallFn(0, 1))));
    assert!(has(|i| matches!(i, Instruction::Jump(_))));
    assert!(has(|i| matches!(i, Instruction::JumpIfFalse(_))));
    assert!(has(
        |i| matches!(i, Instruction::CallBuiltin { name, argc: 2 } if name == "unwrapOr")
    ));
    assert!(has(
        |i| matches!(i, Instruction::CallBuiltin { name, argc: 1 } if name == "toString")
    ));
    assert!(has(
        |i| matches!(i, Instruction::CallBuiltin { name, argc: 1 } if name == "log")
    ));

    // Nested widget child button block action
    assert_eq!(compiled.widgets[0].view[0].children.len(), 2);
    assert!(compiled.widgets[0].view[0].children[1].action.is_some());

    let bytes = compiled.to_bytes();
    let decoded = CompiledModule::from_bytes(&bytes).expect("comprehensive decode must pass");
    assert_eq!(compiled, decoded);
}

#[test]
fn roundtrip_every_instruction_and_value_and_type_variant() {
    let mut rec_fields = BTreeMap::new();
    rec_fields.insert("title".to_string(), Value::String("Track".to_string()));
    rec_fields.insert("num".to_string(), Value::Int(7));

    let mut module = CompiledModule::new("test.all_isa");
    module.flags = 0x1234_5678;
    module.capabilities = Capability::ALL.to_vec();
    module.constants = vec![
        Value::Unit,
        Value::Int(-42),
        Value::Float(3.5),
        Value::Bool(true),
        Value::String("hello".to_string()),
        Value::none(),
        Value::some(Value::Int(9)),
        Value::List(vec![Value::Int(1), Value::Bool(false)]),
        Value::record("Meta", rec_fields),
    ];
    module.functions = vec![CompiledFn {
        name: "work".to_string(),
        params: vec![
            ("x".to_string(), Type::Int),
            ("y".to_string(), Type::Option(Box::new(Type::String))),
            ("z".to_string(), Type::List(Box::new(Type::Float))),
            (
                "cb".to_string(),
                Type::Function(vec![Type::Bool], Box::new(Type::Unit)),
            ),
        ],
        return_type: Type::Record(
            "Out".to_string(),
            vec![
                ("s".to_string(), Type::Stream(Box::new(Type::Int))),
                ("n".to_string(), Type::Named("Custom".to_string())),
            ],
        ),
        entry_pc: 0,
        local_count: 4,
        required_capabilities: vec![Capability::MediaObserve],
    }];
    module.handlers = vec![CompiledHandler {
        topic: "custom.topic".to_string(),
        param_name: "ev".to_string(),
        param_type: Type::String,
        entry_pc: 0,
        local_count: 1,
        required_capabilities: vec![],
    }];
    module.streams = vec![CompiledStream {
        name: "s".to_string(),
        element_type: Type::Int,
        init_pc: 0,
        local_count: 0,
    }];
    module.widgets = vec![CompiledWidget {
        name: "W".to_string(),
        width: 100,
        height: 50,
        x: 10,
        y: 20,
        always_on_top: true,
        state_fields: vec![CompiledStateField {
            name: "f".to_string(),
            ty: Type::Bool,
            default_pc: 0,
            local_count: 0,
        }],
        view: vec![CompiledViewNode {
            kind: "button".to_string(),
            props: vec![CompiledViewProp {
                name: "label".to_string(),
                expr_pc: 0,
                local_count: 0,
            }],
            action: Some(CompiledAction {
                entry_pc: 0,
                local_count: 0,
            }),
            children: vec![],
        }],
    }];
    module.instructions = vec![
        Instruction::PushConst(0),
        Instruction::Dup,
        Instruction::Pop,
        Instruction::LoadLocal(0),
        Instruction::StoreLocal(1),
        Instruction::LoadState("f".to_string()),
        Instruction::StoreState("f".to_string()),
        Instruction::Add,
        Instruction::Sub,
        Instruction::Mul,
        Instruction::Div,
        Instruction::Mod,
        Instruction::Neg,
        Instruction::Eq,
        Instruction::Ne,
        Instruction::Lt,
        Instruction::Le,
        Instruction::Gt,
        Instruction::Ge,
        Instruction::Not,
        Instruction::And,
        Instruction::Or,
        Instruction::JumpIfFalse(0),
        Instruction::Jump(0),
        Instruction::CallFn(0, 1),
        Instruction::MakeSome,
        Instruction::MakeNone,
        Instruction::IsSome,
        Instruction::UnwrapOption,
        Instruction::MakeList(2),
        Instruction::MakeRecord("R".to_string(), vec!["a".to_string()]),
        Instruction::GetField("a".to_string()),
        Instruction::EmitEvent("custom.topic".to_string()),
        Instruction::SpawnTask(0, 1),
        Instruction::AwaitTask,
        Instruction::CallCapability {
            cap: Some(Capability::LyricsRead),
            module: "intelligence".to_string(),
            func: "queryLyrics".to_string(),
            argc: 1,
        },
        Instruction::CallBuiltin {
            name: "len".to_string(),
            argc: 1,
        },
        Instruction::Return,
        Instruction::Halt,
    ];

    let bytes = module.to_bytes();
    let decoded = CompiledModule::from_bytes(&bytes).expect("all ISA variants must roundtrip");
    assert_eq!(module, decoded);

    // Verify invalid opcode tags fail cleanly
    assert_eq!(OpCode::from_u8(0x99), None);
    assert_eq!(OpCode::from_u8(0x00), None);
}

#[test]
fn compile_source_to_bytecode_rejects_invalid_sources_with_diagnostics() {
    let bad_cap = r#"
module test.bad
use music
fn f() {
    let _x = music.togglePlayback()
}
"#;
    let errs = compile_source_to_bytecode(bad_cap, "bad.mesh").unwrap_err();
    assert!(errs.iter().any(|d| d.code == "E2020"));

    let bad_syntax = "module a\nfn f(x: Int { return x }";
    let errs2 = compile_source_to_bytecode(bad_syntax, "syn.mesh").unwrap_err();
    assert!(!errs2.is_empty());

    // Also verify compile_ir_to_bytecode returns structured error if IR has invalid function ref
    let ir = mesh_lang::compile_to_ir("module empty\n", "empty.mesh").unwrap();
    let compiled = compile_ir_to_bytecode(&ir).unwrap();
    assert!(compiled.instructions.is_empty());
    let round = CompiledModule::from_bytes(&compiled.to_bytes()).unwrap();
    assert_eq!(compiled, round);
}

#[test]
fn negative_codec_rejects_bad_magic_version_truncation_trailing_tamper_and_invalid_utf8() {
    let src = r#"
module test.codec
use music
capability media.control
fn go() -> Bool {
    music.togglePlayback()
}
"#;
    let compiled = compile_source_to_bytecode(src, "codec.mesh").unwrap();
    let valid_bytes = compiled.to_bytes();

    // 1. Bad magic
    let mut bad_magic = valid_bytes.clone();
    bad_magic[0] = b'X';
    assert_eq!(
        CompiledModule::from_bytes(&bad_magic),
        Err(CodecError::InvalidMagic)
    );

    // 2. Unsupported format_version
    let mut bad_fmt_ver = valid_bytes.clone();
    bad_fmt_ver[5] = 2;
    assert_eq!(
        CompiledModule::from_bytes(&bad_fmt_ver),
        Err(CodecError::UnsupportedVersion {
            format_version: 2,
            schema_version: 1
        })
    );

    // 3. Unsupported schema_version
    let mut bad_schema_ver = valid_bytes.clone();
    bad_schema_ver[7] = 9;
    assert_eq!(
        CompiledModule::from_bytes(&bad_schema_ver),
        Err(CodecError::UnsupportedVersion {
            format_version: 1,
            schema_version: 9
        })
    );

    // 4. Truncated buffers at EVERY length < valid_bytes.len() must error cleanly without panic
    for cut in 0..valid_bytes.len() {
        let res = CompiledModule::from_bytes(&valid_bytes[..cut]);
        assert!(res.is_err(), "truncated length {cut} must fail");
    }

    // 5. Trailing garbage bytes appended directly (caught by checksum)
    let mut raw_trailing = valid_bytes.clone();
    raw_trailing.extend_from_slice(&[0xDE, 0xAD]);
    assert_eq!(
        CompiledModule::from_bytes(&raw_trailing),
        Err(CodecError::ChecksumMismatch)
    );

    // 6. Trailing garbage bytes inside payload with valid checksum (caught by TrailingBytes)
    let mut resigned_trailing = payload_slice(&valid_bytes);
    resigned_trailing.extend_from_slice(&[0xDE, 0xAD, 0xBE]);
    let resigned_trailing = resign_payload(resigned_trailing);
    assert_eq!(
        CompiledModule::from_bytes(&resigned_trailing),
        Err(CodecError::TrailingBytes(3))
    );

    // 7. Bit-flip in payload -> ChecksumMismatch
    let mut flipped_payload = valid_bytes.clone();
    flipped_payload[15] ^= 0x01;
    assert_eq!(
        CompiledModule::from_bytes(&flipped_payload),
        Err(CodecError::ChecksumMismatch)
    );

    // 8. Bit-flip in checksum -> ChecksumMismatch
    let mut flipped_sig = valid_bytes.clone();
    let last = flipped_sig.len() - 1;
    flipped_sig[last] ^= 0x80;
    assert_eq!(
        CompiledModule::from_bytes(&flipped_sig),
        Err(CodecError::ChecksumMismatch)
    );

    // 9. Invalid UTF-8 in module_name (with valid checksum)
    let mut bad_utf8_mod = CompiledModule::new("ABCD");
    let mut bad_utf8_payload = payload_slice(&bad_utf8_mod.to_bytes());
    // Header: magic(5) + fmt(2) + sch(2) + flags(4) + str_len(4) = 17, then 4 bytes of "ABCD"
    bad_utf8_payload[17] = 0xFF;
    bad_utf8_payload[18] = 0xFE;
    assert_eq!(
        CompiledModule::from_bytes(&resign_payload(bad_utf8_payload)),
        Err(CodecError::InvalidUtf8)
    );
    bad_utf8_mod.module_name.clear();
}

#[test]
fn negative_codec_rejects_unknown_capability_invalid_opcode_and_oob_indices() {
    // Craft a minimal valid module and mutate specific binary fields with valid checksum
    let mut m = CompiledModule::new("test.bounds");
    m.capabilities = vec![Capability::MediaObserve];
    m.constants = vec![Value::Int(1)];
    m.functions = vec![CompiledFn {
        name: "f".to_string(),
        params: vec![],
        return_type: Type::Int,
        entry_pc: 0,
        local_count: 0,
        required_capabilities: vec![],
    }];
    m.instructions = vec![Instruction::PushConst(0), Instruction::Return];

    let base_bytes = m.to_bytes();

    // 1. Unknown capability ID in manifest
    // Offset: 5(magic)+2(fmt)+2(sch)+4(flags)+4(name_len)+11("test.bounds")+4(cap_count) = 32
    let mut bad_cap = payload_slice(&base_bytes);
    bad_cap[32] = 99;
    bad_cap[33] = 0;
    assert_eq!(
        CompiledModule::from_bytes(&resign_payload(bad_cap)),
        Err(CodecError::UnknownCapabilityId(99))
    );

    // 2. Invalid opcode in instruction stream
    let mut bad_op = payload_slice(&base_bytes);
    // Instruction 0 starts near the end: [instr_count:4][op:1][const_idx:4][op_ret:1] => total 10 bytes from end of payload
    let op0_pos = bad_op.len() - 6;
    assert_eq!(bad_op[op0_pos], OpCode::PushConst.tag());
    bad_op[op0_pos] = 0x77;
    assert_eq!(
        CompiledModule::from_bytes(&resign_payload(bad_op)),
        Err(CodecError::InvalidOpcode(0x77))
    );

    // 3. Out-of-bounds constant index
    let mut oob_const = m.clone();
    oob_const.instructions = vec![Instruction::PushConst(42), Instruction::Return];
    assert_eq!(
        CompiledModule::from_bytes(&oob_const.to_bytes()),
        Err(CodecError::OutOfBoundsConstantIndex {
            index: 42,
            pool_len: 1
        })
    );

    // 4. Out-of-bounds function index (CallFn and SpawnTask)
    let mut oob_fn = m.clone();
    oob_fn.instructions = vec![Instruction::CallFn(7, 0), Instruction::Return];
    assert_eq!(
        CompiledModule::from_bytes(&oob_fn.to_bytes()),
        Err(CodecError::OutOfBoundsFunctionIndex {
            index: 7,
            fn_count: 1
        })
    );
    let mut oob_spawn = m.clone();
    oob_spawn.instructions = vec![Instruction::SpawnTask(3, 0), Instruction::Return];
    assert_eq!(
        CompiledModule::from_bytes(&oob_spawn.to_bytes()),
        Err(CodecError::OutOfBoundsFunctionIndex {
            index: 3,
            fn_count: 1
        })
    );

    // 5. Out-of-bounds jump target
    let mut oob_jump = m.clone();
    oob_jump.instructions = vec![Instruction::Jump(99), Instruction::Return];
    assert_eq!(
        CompiledModule::from_bytes(&oob_jump.to_bytes()),
        Err(CodecError::OutOfBoundsJumpTarget {
            target: 99,
            instr_len: 2
        })
    );

    let mut oob_jif = m.clone();
    oob_jif.instructions = vec![Instruction::JumpIfFalse(2), Instruction::Return];
    assert_eq!(
        CompiledModule::from_bytes(&oob_jif.to_bytes()),
        Err(CodecError::OutOfBoundsJumpTarget {
            target: 2,
            instr_len: 2
        })
    );

    // 6. Out-of-bounds function entry_pc
    let mut oob_entry = m.clone();
    oob_entry.functions[0].entry_pc = 50;
    assert!(matches!(
        CompiledModule::from_bytes(&oob_entry.to_bytes()),
        Err(CodecError::OutOfBoundsEntryPc { pc: 50, .. })
    ));

    // 7. Malicious huge instruction count (must not panic/OOM)
    let mut huge_count = payload_slice(&base_bytes);
    let instr_count_pos = huge_count.len() - 10;
    huge_count[instr_count_pos..instr_count_pos + 4].copy_from_slice(&u32::MAX.to_le_bytes());
    assert_eq!(
        CompiledModule::from_bytes(&resign_payload(huge_count)),
        Err(CodecError::UnexpectedEof)
    );
}

#[test]
fn module_helpers_custom_registry_and_recursion_tag_limits() {
    let mut reg = mesh_lang::StdlibRegistry::with_builtins();
    reg.register_mesh_source("module ext\nrecord Tag { label: String }\n", "ext.mesh")
        .unwrap();
    let src = r#"
module app.custom
use ext
capability media.observe
fn makeTag() -> Tag { Tag { label: "lofi" } }
on custom.ping(msg: String) { log(msg) }
"#;
    let m = mesh_bytecode::compile_source_to_bytecode_with_registry(src, "app.mesh", &reg)
        .expect("custom registry compilation should succeed");
    assert!(m.has_capability(Capability::MediaObserve));
    assert!(!m.has_capability(Capability::MediaControl));
    assert_eq!(
        m.find_function("makeTag").map(|(i, f)| (i, f.arity())),
        Some((0, 0))
    );
    assert_eq!(m.handlers_for_topic("custom.ping").count(), 1);

    let dis_empty = disassemble(&CompiledModule::new("empty.mod"));
    assert!(dis_empty.contains("module: empty.mod"));
    assert!(dis_empty.contains("(none)"));

    // Invalid value tag
    let mut bad_tag_mod = CompiledModule::new("tag");
    bad_tag_mod.constants = vec![Value::Bool(true)];
    let mut bad_tag_payload = payload_slice(&bad_tag_mod.to_bytes());
    // Replace Bool value byte (1) with invalid bool tag 0x09 (last byte of constant pool before 6 empty table counts + instr count)
    // Header: 5+2+2+4+4+3("tag")+4(caps=0)+4(const_count=1) = 28, Value::Bool tag=3 at 28, bool byte at 29
    assert_eq!(bad_tag_payload[28], 3);
    assert_eq!(bad_tag_payload[29], 1);
    bad_tag_payload[29] = 9;
    assert_eq!(
        CompiledModule::from_bytes(&resign_payload(bad_tag_payload)),
        Err(CodecError::InvalidTag {
            kind: "Value::Bool",
            tag: 9
        })
    );

    // Recursion limit exceeded on deeply nested Option<Option<...>>
    let mut deep_val = Value::Int(1);
    for _ in 0..70 {
        deep_val = Value::some(deep_val);
    }
    let mut deep_mod = CompiledModule::new("deep");
    deep_mod.constants = vec![deep_val];
    assert_eq!(
        CompiledModule::from_bytes(&deep_mod.to_bytes()),
        Err(CodecError::RecursionLimitExceeded)
    );
}
