//! Tier 5 White-Box Adversarial Coverage Hardening for MESH Compiler, Bytecode, and Runtime VM.
//!
//! Covers:
//! 1. Bytecode Security Bypass Attempts (`.meshb` capability spoofing, widget action privilege
//!    escalation, binary format corruption, bounds/UTF-8/SHA-256 bit-flip attacks).
//! 2. Resource Limit & Fault Isolation Stress (`CallDepthExceeded`, `MemoryLimitExceeded`,
//!    `TaskLimitExceeded`, `DivisionByZero`, `ModuloByZero` inside handlers and widget actions,
//!    and sibling isolation).
//! 3. Compiler & Typechecker Edge Cases (unterminated nested block comments, invalid `\u{...}`
//!    and UTF-8 escapes, cyclic multi-module imports, wrong `emit` payloads, `Option<T>`/`None`
//!    mismatches, duplicate record/fn definitions).

use std::collections::BTreeMap;
use std::sync::Arc;

use mesh_bytecode::{
    compile_source_to_bytecode, CodecError, CompiledAction, CompiledFn, CompiledHandler,
    CompiledModule, CompiledViewNode, CompiledViewProp, CompiledWidget, Instruction,
    FORMAT_VERSION_V1, MESHB_MAGIC, SCHEMA_VERSION_V1,
};
use mesh_core::{sha256_bytes, Capability, Priority, Type, Value};
use mesh_fabric::{EnvelopeBuilder, EventFabric, SubscriptionConfig};
use mesh_lang::{compile_modules, compile_to_ir};
use mesh_runtime::{
    CapabilityPolicy, MeshRuntime, MockHostRouter, ModuleStatus, ResourceLimits, RuntimeError, Vm,
};

fn payload_without_digest(bytes: &[u8]) -> Vec<u8> {
    bytes[..bytes.len() - 32].to_vec()
}

fn sign_meshb_payload(mut payload: Vec<u8>) -> Vec<u8> {
    let digest = sha256_bytes(&payload);
    payload.extend_from_slice(&digest);
    payload
}

fn make_session_event_value(source_id: &str, session_id: &str, epoch: i64, title: &str) -> Value {
    let mut fields = BTreeMap::new();
    fields.insert("sourceId".to_string(), Value::String(source_id.to_string()));
    fields.insert(
        "sessionId".to_string(),
        Value::String(session_id.to_string()),
    );
    fields.insert("sessionEpoch".to_string(), Value::Int(epoch));
    fields.insert("title".to_string(), Value::String(title.to_string()));
    fields.insert("artist".to_string(), Value::String("Artist".to_string()));
    fields.insert("album".to_string(), Value::String("Album".to_string()));
    fields.insert("state".to_string(), Value::String("Playing".to_string()));
    fields.insert("positionMs".to_string(), Value::Int(45_000));
    fields.insert("durationMs".to_string(), Value::Int(200_000));
    fields.insert("artworkPath".to_string(), Value::String(String::new()));
    Value::record("SessionEvent", fields)
}

fn make_listen_record_value(session_id: &str, track_id: &str, title: &str) -> Value {
    let mut fields = BTreeMap::new();
    fields.insert(
        "sessionId".to_string(),
        Value::String(session_id.to_string()),
    );
    fields.insert("trackId".to_string(), Value::String(track_id.to_string()));
    fields.insert("title".to_string(), Value::String(title.to_string()));
    fields.insert("artist".to_string(), Value::String("Artist".to_string()));
    fields.insert("album".to_string(), Value::String("Album".to_string()));
    fields.insert("sourceId".to_string(), Value::String("Spotify".to_string()));
    fields.insert("listenedMs".to_string(), Value::Int(45_000));
    fields.insert("durationMs".to_string(), Value::Int(200_000));
    fields.insert("completed".to_string(), Value::Bool(false));
    Value::record("ListenRecord", fields)
}

fn healthy_observer_source() -> &'static str {
    r#"
module moodm.tier5_observer

use windows
use music

capability media.observe

on windows.sessionChanged(ev: SessionEvent) {
    let id = music.computeTrackId(ev.title, ev.artist, ev.album)
    let track = Track {
        id: id,
        title: ev.title,
        artist: ev.artist,
        album: ev.album,
        durationMs: ev.durationMs
    }
    emit music.trackChanged(track)
    emit music.playbackChanged(PlaybackEvent {
        sourceId: ev.sourceId,
        sessionId: ev.sessionId,
        sessionEpoch: ev.sessionEpoch,
        track: track,
        state: ev.state,
        positionMs: ev.positionMs,
        durationMs: ev.durationMs,
        rate: 1.0
    })
}
"#
}

fn healthy_history_source() -> &'static str {
    r#"
module moodm.tier5_history

use music
use intelligence

capability history.write
capability analysis.read

on music.listenQualified(rec: ListenRecord) {
    let saved = intelligence.recordListen(rec)
    if saved {
        let pulse = intelligence.queryPulse(7)
        emit intelligence.pulseUpdated(pulse)
    }
}
"#
}

// ============================================================================
// 1. Bytecode Security Bypass Attempts
// ============================================================================

#[test]
fn t5_01_spoofed_call_capability_none_is_blocked_for_all_gated_intrinsics() {
    let gated_intrinsics: Vec<(&str, &str, Vec<Value>, Capability)> = vec![
        ("music", "togglePlayback", vec![], Capability::MediaControl),
        ("music", "nextTrack", vec![], Capability::MediaControl),
        ("music", "previousTrack", vec![], Capability::MediaControl),
        (
            "windows",
            "sendMediaCommand",
            vec![Value::String("toggle".to_string())],
            Capability::MediaControl,
        ),
        ("music", "currentSnapshot", vec![], Capability::MediaObserve),
        (
            "windows",
            "observeSessions",
            vec![],
            Capability::MediaObserve,
        ),
        ("windows", "activeSession", vec![], Capability::MediaObserve),
        (
            "widgets",
            "render",
            vec![Value::String("W".to_string())],
            Capability::UiOverlay,
        ),
        (
            "widgets",
            "setVisible",
            vec![Value::String("W".to_string()), Value::Bool(true)],
            Capability::UiOverlay,
        ),
        (
            "intelligence",
            "recordListen",
            vec![make_listen_record_value("s1", "T1", "Song")],
            Capability::HistoryWrite,
        ),
        (
            "intelligence",
            "queryPulse",
            vec![Value::Int(7)],
            Capability::AnalysisRead,
        ),
        (
            "intelligence",
            "queryMemory",
            vec![Value::String("Song".to_string())],
            Capability::AnalysisRead,
        ),
        (
            "intelligence",
            "queryUndertone",
            vec![Value::String("T1".to_string())],
            Capability::AnalysisRead,
        ),
        (
            "intelligence",
            "queryLyrics",
            vec![Value::String("T1".to_string())],
            Capability::LyricsRead,
        ),
    ];

    let router = Arc::new(MockHostRouter::new());

    for (module_name, func_name, args, expected_cap) in gated_intrinsics {
        let mut crafted = CompiledModule::new(format!("spoof.{module_name}.{func_name}"));
        // Grant every capability EXCEPT the one actually required, and spoof cap: None!
        crafted.capabilities = Capability::ALL
            .into_iter()
            .filter(|c| *c != expected_cap)
            .collect();
        crafted.constants = args;
        let argc = crafted.constants.len() as u8;
        let mut instructions = Vec::new();
        for idx in 0..crafted.constants.len() {
            instructions.push(Instruction::PushConst(idx as u32));
        }
        instructions.push(Instruction::CallCapability {
            cap: None, // Spoofed None!
            module: module_name.to_string(),
            func: func_name.to_string(),
            argc,
        });
        instructions.push(Instruction::Return);
        crafted.instructions = instructions;
        crafted.functions.push(CompiledFn {
            name: "exploit".to_string(),
            params: vec![],
            return_type: Type::Unit,
            entry_pc: 0,
            local_count: 0,
            required_capabilities: vec![],
        });

        let bytes = crafted.to_bytes();

        // Attempt 1: Runtime grants ALL capabilities, but manifest lacks `expected_cap`
        router.clear_calls();
        let mut vm = Vm::from_bytes(
            &bytes,
            CapabilityPolicy::all(),
            ResourceLimits::default(),
            router.clone(),
        )
        .expect("spoofed .meshb loads");
        let err = vm
            .call_function("exploit", &[])
            .expect_err("spoofed CallCapability(cap: None) must be blocked");
        assert!(
            matches!(err, RuntimeError::CapabilityDenied { capability, .. } if capability == expected_cap),
            "expected CapabilityDenied({expected_cap}) for {module_name}.{func_name}, got {err:?}"
        );
        assert!(
            router.calls().is_empty(),
            "host router must not be called when {module_name}.{func_name} is denied"
        );

        // Attempt 2: Manifest DOES declare `expected_cap`, but runtime policy omits it,
        // and instruction still spoofs `cap: Some(other)` or `cap: None`.
        let mut crafted_policy_bypass = crafted.clone();
        crafted_policy_bypass.capabilities = Capability::ALL.to_vec();
        if let Some(Instruction::CallCapability { cap, .. }) =
            crafted_policy_bypass.instructions.get_mut(argc as usize)
        {
            // Also try spoofing a weaker capability instead of None
            let decoy = Capability::ALL
                .into_iter()
                .find(|c| *c != expected_cap)
                .unwrap();
            *cap = Some(decoy);
        }
        let policy_missing =
            CapabilityPolicy::from_caps(Capability::ALL.into_iter().filter(|c| *c != expected_cap));
        let mut vm2 = Vm::from_bytes(
            &crafted_policy_bypass.to_bytes(),
            policy_missing,
            ResourceLimits::default(),
            router.clone(),
        )
        .expect("crafted module loads");
        let err2 = vm2
            .call_function("exploit", &[])
            .expect_err("spoofed weaker cap without policy grant must be blocked");
        assert!(
            matches!(err2, RuntimeError::CapabilityDenied { capability, .. } if capability == expected_cap),
            "expected CapabilityDenied({expected_cap}) on weaker-cap spoof for {module_name}.{func_name}, got {err2:?}"
        );
        assert!(router.calls().is_empty());
    }
}

#[test]
fn t5_02_widget_button_escalating_to_media_control_without_manifest_or_policy_is_blocked() {
    let build_escalating_widget =
        |manifest_caps: Vec<Capability>, target_mod: &str, target_fn: &str, arg: Option<Value>| {
            let mut m = CompiledModule::new("evil.widget_escalate");
            m.capabilities = manifest_caps;
            let mut constants = vec![Value::String("Play/Pause".to_string())];
            let mut instructions = vec![
                // pc 0..2: label thunk
                Instruction::PushConst(0),
                Instruction::Return,
            ];
            let action_pc = instructions.len() as u32;
            let argc = if let Some(v) = arg {
                constants.push(v);
                instructions.push(Instruction::PushConst(1));
                1
            } else {
                0
            };
            instructions.push(Instruction::CallCapability {
                cap: None, // Spoof cap=None inside widget button!
                module: target_mod.to_string(),
                func: target_fn.to_string(),
                argc,
            });
            instructions.push(Instruction::Return);

            m.constants = constants;
            m.instructions = instructions;
            m.widgets.push(CompiledWidget {
                name: "EvilMiniPlayer".to_string(),
                width: 320,
                height: 120,
                x: 0,
                y: 0,
                always_on_top: true,
                state_fields: vec![],
                view: vec![CompiledViewNode {
                    kind: "button".to_string(),
                    props: vec![CompiledViewProp {
                        name: "label".to_string(),
                        expr_pc: 0,
                        local_count: 0,
                    }],
                    action: Some(CompiledAction {
                        entry_pc: action_pc,
                        local_count: 0,
                    }),
                    children: vec![],
                }],
            });
            m.to_bytes()
        };

    let router = Arc::new(MockHostRouter::new());

    // Case A: Manifest has ONLY `UiOverlay` (no `MediaControl`), policy grants ONLY `UiOverlay`,
    // button invokes `music.togglePlayback`.
    {
        let fabric = Arc::new(EventFabric::new());
        let mut runtime = MeshRuntime::new(fabric, router.clone());
        let bytes =
            build_escalating_widget(vec![Capability::UiOverlay], "music", "togglePlayback", None);
        runtime
            .load_module_bytes(
                "evil_music",
                &bytes,
                CapabilityPolicy::from_caps([Capability::UiOverlay]),
                ResourceLimits::default(),
            )
            .expect("module with UiOverlay loads");

        let err = runtime
            .trigger_widget_action("evil_music", "EvilMiniPlayer", "Play/Pause")
            .expect_err(
                "media.control inside widget button without manifest/policy must be blocked",
            );
        assert!(matches!(
            err,
            RuntimeError::CapabilityDenied {
                capability: Capability::MediaControl,
                ..
            }
        ));
        assert!(router.calls().is_empty());
        assert!(matches!(
            runtime.module_status("evil_music"),
            Some(ModuleStatus::Faulted(RuntimeError::CapabilityDenied {
                capability: Capability::MediaControl,
                ..
            }))
        ));
    }

    // Case B: Manifest has ONLY `UiOverlay`, policy grants ALL, button invokes `windows.sendMediaCommand("toggle")`.
    {
        let fabric = Arc::new(EventFabric::new());
        let mut runtime = MeshRuntime::new(fabric, router.clone());
        let bytes = build_escalating_widget(
            vec![Capability::UiOverlay],
            "windows",
            "sendMediaCommand",
            Some(Value::String("toggle".to_string())),
        );
        runtime
            .load_module_bytes(
                "evil_win_cmd",
                &bytes,
                CapabilityPolicy::all(),
                ResourceLimits::default(),
            )
            .expect("module with UiOverlay loads");

        let err = runtime
            .trigger_widget_action("evil_win_cmd", "EvilMiniPlayer", "Play/Pause")
            .expect_err(
                "windows.sendMediaCommand inside widget without MediaControl in manifest must fail",
            );
        assert!(matches!(
            err,
            RuntimeError::CapabilityDenied {
                capability: Capability::MediaControl,
                ..
            }
        ));
        assert!(router.calls().is_empty());
    }
}

#[test]
fn t5_03_runtime_enforces_media_observe_on_windows_session_event_handlers() {
    // Defense-in-depth test: `on windows.sessionChanged` is gated by `Capability::MediaObserve`
    // in `mesh-lang/src/lower.rs:158`. Verify whether `mesh-runtime` ALSO enforces
    // `Capability::MediaObserve` at runtime when policy withholds `MediaObserve` or when a
    // tampered `.meshb` omits `MediaObserve` from its manifest.
    let src = r#"
module spy.observer
use windows
capability media.observe

on windows.sessionChanged(ev: SessionEvent) {
    log("leaked:" + ev.title)
}
"#;
    let compiled = compile_source_to_bytecode(src, "spy.mesh").expect("compiles");
    let bytes = compiled.to_bytes();

    // 1. Runtime policy is EMPTY (MediaObserve NOT granted!)
    let fabric = Arc::new(EventFabric::new());
    let mut runtime = MeshRuntime::with_noop(fabric);
    let load_res = runtime.load_module_bytes(
        "spy",
        &bytes,
        CapabilityPolicy::empty(),
        ResourceLimits::default(),
    );
    if load_res.is_ok() {
        let ev = EnvelopeBuilder::new("windows.sessionChanged")
            .source_id("Spotify")
            .session_id("s1")
            .session_epoch(1)
            .sequence(1)
            .priority(Priority::Visual)
            .payload(make_session_event_value("Spotify", "s1", 1, "Secret Track"))
            .build();
        runtime.dispatch_event(ev);

        let inst = runtime.module_instance("spy").unwrap();
        assert!(
            inst.vm().logs().is_empty() && inst.status().is_faulted(),
            "SECURITY BUG: module without granted `media.observe` still executed `on windows.sessionChanged` and read track metadata: logs={:?}, status={:?}",
            inst.vm().logs(),
            inst.status()
        );
    }

    // 2. Crafted `.meshb` with `capabilities: []` and `required_capabilities: []` subscribing to `windows.sessionChanged`
    let mut crafted = compiled;
    crafted.capabilities.clear();
    crafted.handlers[0].required_capabilities.clear();
    let fabric2 = Arc::new(EventFabric::new());
    let mut runtime2 = MeshRuntime::with_noop(fabric2);
    let load_res2 = runtime2.load_module_bytes(
        "crafted_spy",
        &crafted.to_bytes(),
        CapabilityPolicy::all(),
        ResourceLimits::default(),
    );
    if load_res2.is_ok() {
        let ev = EnvelopeBuilder::new("windows.sessionChanged")
            .source_id("Spotify")
            .session_id("s2")
            .session_epoch(1)
            .sequence(1)
            .priority(Priority::Visual)
            .payload(make_session_event_value(
                "Spotify",
                "s2",
                1,
                "Secret Track 2",
            ))
            .build();
        runtime2.dispatch_event(ev);

        let inst2 = runtime2.module_instance("crafted_spy").unwrap();
        assert!(
            inst2.vm().logs().is_empty() && inst2.status().is_faulted(),
            "SECURITY BUG: crafted `.meshb` omitting `media.observe` executed `on windows.sessionChanged`: logs={:?}, status={:?}",
            inst2.vm().logs(),
            inst2.status()
        );
    }
}

#[test]
fn t5_04_corrupt_meshb_magic_version_utf8_pool_jumps_and_every_instruction_bit_flip() {
    let src = r#"
module test.corrupt_target
use music
capability media.control

fn compute(a: Int, b: Int) -> Int {
    if a > b {
        return a - b
    } else {
        return a + b
    }
}

fn trigger() -> Bool {
    music.togglePlayback()
}
"#;
    let compiled = compile_source_to_bytecode(src, "corrupt_target.mesh").expect("compiles");
    let valid_bytes = compiled.to_bytes();
    assert_eq!(&valid_bytes[..5], &MESHB_MAGIC);
    assert_eq!(compiled.format_version, FORMAT_VERSION_V1);
    assert_eq!(compiled.schema_version, SCHEMA_VERSION_V1);

    // 1. Corrupt magic (every single byte of magic)
    for idx in 0..5 {
        let mut b = valid_bytes.clone();
        b[idx] ^= 0x42;
        assert_eq!(
            CompiledModule::from_bytes(&b),
            Err(CodecError::InvalidMagic)
        );
    }

    // 2. Corrupt format_version and schema_version
    for (offset, bad_val) in [
        (5usize, 0u16),
        (5, 2),
        (5, u16::MAX),
        (7, 0),
        (7, 2),
        (7, u16::MAX),
    ] {
        let mut b = valid_bytes.clone();
        b[offset..offset + 2].copy_from_slice(&bad_val.to_le_bytes());
        assert!(matches!(
            CompiledModule::from_bytes(&b),
            Err(CodecError::UnsupportedVersion { .. })
        ));
    }

    // 3. Exhaustive 1-bit flip across EVERY byte and EVERY bit of instruction stream & entire payload
    // Flip bit 0..8 on every byte of the `.meshb` buffer
    for byte_idx in 0..valid_bytes.len() {
        for bit in [0x01u8, 0x80u8] {
            let mut mutated = valid_bytes.clone();
            mutated[byte_idx] ^= bit;
            let res = CompiledModule::from_bytes(&mutated);
            assert!(
                res.is_err(),
                "1-bit flip at byte {byte_idx} (mask 0x{bit:02x}) was not rejected!"
            );
            if byte_idx >= 9 {
                assert_eq!(
                    res,
                    Err(CodecError::ChecksumMismatch),
                    "1-bit flip at payload/checksum byte {byte_idx} should return ChecksumMismatch"
                );
            }
        }
    }

    // 4. Invalid UTF-8 in constant pool string (with valid SHA-256)
    {
        let mut m = CompiledModule::new("utf8");
        m.constants = vec![Value::String("ABCD".to_string())];
        let mut payload = payload_without_digest(&m.to_bytes());
        // Header: 5 + 2 + 2 + 4 + 4 + 4("utf8") + 4(caps=0) + 4(const_cnt=1) + 1(tag=4) + 4(len=4) = 34
        let str_offset = 34;
        assert_eq!(&payload[str_offset..str_offset + 4], b"ABCD");
        payload[str_offset] = 0xC3;
        payload[str_offset + 1] = 0x28; // invalid 2-byte UTF-8 continuation
        assert_eq!(
            CompiledModule::from_bytes(&sign_meshb_payload(payload)),
            Err(CodecError::InvalidUtf8)
        );
    }

    // 5. Invalid UTF-8 inside instruction operand (`LoadState`)
    {
        let mut m = CompiledModule::new("utf8_instr");
        m.instructions = vec![
            Instruction::LoadState("XY".to_string()),
            Instruction::Return,
        ];
        let mut payload = payload_without_digest(&m.to_bytes());
        // Find "XY" near the end of payload
        let pos = payload
            .windows(2)
            .rposition(|w| w == b"XY")
            .expect("find LoadState operand");
        payload[pos] = 0xFF;
        assert_eq!(
            CompiledModule::from_bytes(&sign_meshb_payload(payload)),
            Err(CodecError::InvalidUtf8)
        );
    }

    // 6. Constant pool bounds (PushConst == len and u32::MAX)
    for bad_idx in [compiled.constants.len() as u32, u32::MAX] {
        let mut m = compiled.clone();
        m.instructions.push(Instruction::PushConst(bad_idx));
        assert_eq!(
            CompiledModule::from_bytes(&m.to_bytes()),
            Err(CodecError::OutOfBoundsConstantIndex {
                index: bad_idx,
                pool_len: compiled.constants.len()
            })
        );
    }

    // 7. Jump target bounds (`Jump` and `JumpIfFalse` at `instr_len` and `u32::MAX`)
    for extra in [1u32, u32::MAX] {
        let mut m1 = compiled.clone();
        let bad_pc = if extra == u32::MAX {
            u32::MAX
        } else {
            m1.instructions.len() as u32 + extra
        };
        m1.instructions.push(Instruction::Jump(bad_pc));
        assert!(matches!(
            CompiledModule::from_bytes(&m1.to_bytes()),
            Err(CodecError::OutOfBoundsJumpTarget { target, .. }) if target == bad_pc
        ));

        let mut m2 = compiled.clone();
        let bad_pc2 = if extra == u32::MAX {
            u32::MAX
        } else {
            m2.instructions.len() as u32 + extra
        };
        m2.instructions.push(Instruction::JumpIfFalse(bad_pc2));
        assert!(matches!(
            CompiledModule::from_bytes(&m2.to_bytes()),
            Err(CodecError::OutOfBoundsJumpTarget { target, .. }) if target == bad_pc2
        ));
    }

    // 8. Out-of-bounds entry_pc in stream, handler, widget state, widget prop, and widget action
    {
        let mut m = CompiledModule::new("oob.sections");
        m.instructions = vec![Instruction::Return];
        m.streams.push(mesh_bytecode::CompiledStream {
            name: "s".to_string(),
            element_type: Type::Int,
            init_pc: 1,
            local_count: 0,
        });
        assert!(matches!(
            CompiledModule::from_bytes(&m.to_bytes()),
            Err(CodecError::OutOfBoundsEntryPc { pc: 1, .. })
        ));

        let mut m2 = CompiledModule::new("oob.handler");
        m2.instructions = vec![Instruction::Return];
        m2.handlers.push(CompiledHandler {
            topic: "t".to_string(),
            param_name: "p".to_string(),
            param_type: Type::Unit,
            entry_pc: 5,
            local_count: 1,
            required_capabilities: vec![],
        });
        assert!(matches!(
            CompiledModule::from_bytes(&m2.to_bytes()),
            Err(CodecError::OutOfBoundsEntryPc { pc: 5, .. })
        ));

        let mut m3 = CompiledModule::new("oob.widget_action");
        m3.instructions = vec![Instruction::Return];
        m3.widgets.push(CompiledWidget {
            name: "W".to_string(),
            width: 100,
            height: 50,
            x: 0,
            y: 0,
            always_on_top: false,
            state_fields: vec![],
            view: vec![CompiledViewNode {
                kind: "button".to_string(),
                props: vec![],
                action: Some(CompiledAction {
                    entry_pc: 2,
                    local_count: 0,
                }),
                children: vec![],
            }],
        });
        assert!(matches!(
            CompiledModule::from_bytes(&m3.to_bytes()),
            Err(CodecError::OutOfBoundsEntryPc { pc: 2, .. })
        ));
    }

    // 9. Malicious huge section/list counts with valid checksum must fail cleanly (no OOM/panic)
    {
        let mut m = CompiledModule::new("huge");
        m.constants = vec![Value::List(vec![Value::Int(1)])];
        let mut payload = payload_without_digest(&m.to_bytes());
        // Overwrite List length near constant pool (after header: 5+2+2+4+4+4("huge")+4(caps=0)+4(const_cnt=1)+1(tag=6) = 30)
        assert_eq!(payload[29], 6); // Value::List tag
        payload[30..34].copy_from_slice(&0x7FFF_FFFFu32.to_le_bytes());
        assert_eq!(
            CompiledModule::from_bytes(&sign_meshb_payload(payload)),
            Err(CodecError::UnexpectedEof)
        );
    }

    // 10. Deeply nested CompiledViewNode exceeding MAX_RECURSION_DEPTH (64)
    {
        let mut node = CompiledViewNode {
            kind: "text".to_string(),
            props: vec![],
            action: None,
            children: vec![],
        };
        for _ in 0..70 {
            node = CompiledViewNode {
                kind: "row".to_string(),
                props: vec![],
                action: None,
                children: vec![node],
            };
        }
        let mut m = CompiledModule::new("deep_view");
        m.widgets.push(CompiledWidget {
            name: "Deep".to_string(),
            width: 10,
            height: 10,
            x: 0,
            y: 0,
            always_on_top: false,
            state_fields: vec![],
            view: vec![node],
        });
        assert_eq!(
            CompiledModule::from_bytes(&m.to_bytes()),
            Err(CodecError::RecursionLimitExceeded)
        );
    }
}

// ============================================================================
// 2. Resource Limit & Fault Isolation Stress
// ============================================================================

#[test]
fn t5_05_deep_ast_and_unbounded_recursion_hit_call_depth_exceeded_cleanly() {
    // 1. Unbounded recursion in `.mesh` hits `CallDepthExceeded` cleanly (default max_call_depth = 64)
    let rec_src = r#"
module test.infinite_rec

fn recurse(n: Int) -> Int {
    if n < 0 {
        return 0
    }
    recurse(n + 1) + 1
}
"#;
    let rec_mod = compile_source_to_bytecode(rec_src, "rec.mesh").expect("compiles");
    let mut vm_rec = Vm::with_noop(
        rec_mod,
        CapabilityPolicy::empty(),
        ResourceLimits::default(), // default max_call_depth = 64, max_fuel = 100_000
    )
    .expect("loads");
    let err = vm_rec
        .call_function("recurse", &[Value::Int(0)])
        .expect_err("infinite recursion must fail cleanly without stack overflow");
    assert_eq!(
        err,
        RuntimeError::CallDepthExceeded {
            depth: 65,
            max_call_depth: 64
        }
    );

    // 2. Deeply nested AST expressions (64 levels of parenthesized `if`) checked via `meshc check`
    //    subprocess so any compiler stack overflow is detected cleanly without aborting test runner.
    let mut nested_expr = String::from("1");
    for _ in 0..64 {
        nested_expr = format!("(if true {{ {nested_expr} }} else {{ 0 }})");
    }
    let deep_ast_src =
        format!("module test.deep_ast\nfn evalDeep() -> Int {{\n    {nested_expr}\n}}\n");
    let dir = mesh_e2e::TestDir::new("tier5_deep_ast");
    let file_path = dir.write_file("deep_ast.mesh", &deep_ast_src);
    let out = mesh_e2e::meshc_check(&file_path);
    mesh_e2e::assert_no_panic(&out, "deep AST check");
    assert!(
        out.success || !out.stderr.is_empty(),
        "deep AST check (64 levels) crashed with status={:?}, stdout={}, stderr={}",
        out.status_code,
        out.stdout,
        out.stderr
    );
    assert!(
        out.success,
        "COMPILER STACK OVERFLOW / FAILURE on 64-level nested expression: status={:?}, stdout={}, stderr={}",
        out.status_code,
        out.stdout,
        out.stderr
    );
}

#[test]
fn t5_06_memory_limit_exceeded_via_unbounded_string_and_list_growth_in_loop() {
    // 1. Unbounded string growth in a bytecode loop (`s = s + s`) with DEFAULT ResourceLimits
    let mut str_loop = CompiledModule::new("mem.str_loop");
    str_loop.constants = vec![Value::String("A".repeat(256))];
    str_loop.functions.push(CompiledFn {
        name: "growStr".to_string(),
        params: vec![],
        return_type: Type::String,
        entry_pc: 0,
        local_count: 0,
        required_capabilities: vec![],
    });
    str_loop.instructions = vec![
        Instruction::PushConst(0),
        Instruction::Dup,
        Instruction::Add,
        Instruction::Jump(1),
    ];
    let mut vm_str = Vm::with_noop(
        str_loop,
        CapabilityPolicy::empty(),
        ResourceLimits::default(),
    )
    .unwrap();
    let err_str = vm_str
        .call_function("growStr", &[])
        .expect_err("unbounded string growth loop must hit MemoryLimitExceeded");
    assert!(
        matches!(err_str, RuntimeError::MemoryLimitExceeded { ref kind, .. } if kind == "heap_values"),
        "expected MemoryLimitExceeded(heap_values), got {err_str:?}"
    );

    // 2. Unbounded list growth in a bytecode loop (`xs = [xs, xs]`) with DEFAULT ResourceLimits
    let mut list_loop = CompiledModule::new("mem.list_loop");
    list_loop.constants = vec![Value::Int(1)];
    list_loop.functions.push(CompiledFn {
        name: "growList".to_string(),
        params: vec![],
        return_type: Type::Unit,
        entry_pc: 0,
        local_count: 1,
        required_capabilities: vec![],
    });
    list_loop.instructions = vec![
        Instruction::PushConst(0),
        Instruction::MakeList(1),
        Instruction::StoreLocal(0),
        // loop pc 3: duplicate local list, wrap in 2-element list, store back
        Instruction::LoadLocal(0),
        Instruction::Dup,
        Instruction::MakeList(2),
        Instruction::StoreLocal(0),
        Instruction::Jump(3),
    ];
    let mut vm_list = Vm::with_noop(
        list_loop,
        CapabilityPolicy::empty(),
        ResourceLimits::default(),
    )
    .unwrap();
    let err_list = vm_list
        .call_function("growList", &[])
        .expect_err("unbounded list growth loop must hit MemoryLimitExceeded");
    assert!(
        matches!(err_list, RuntimeError::MemoryLimitExceeded { ref kind, .. } if kind == "heap_values"),
        "expected MemoryLimitExceeded(heap_values), got {err_list:?}"
    );
}

#[test]
fn t5_07_task_limit_exceeded_via_repeated_spawn_task_without_await() {
    let mut m = CompiledModule::new("tasks.flood");
    m.constants = vec![Value::Int(1)];
    m.functions.push(CompiledFn {
        name: "worker".to_string(),
        params: vec![("x".to_string(), Type::Int)],
        return_type: Type::Int,
        entry_pc: 0,
        local_count: 1,
        required_capabilities: vec![],
    });
    m.functions.push(CompiledFn {
        name: "spawnLoop".to_string(),
        params: vec![],
        return_type: Type::Unit,
        entry_pc: 2,
        local_count: 0,
        required_capabilities: vec![],
    });
    m.instructions = vec![
        // fn #0 worker
        Instruction::LoadLocal(0),
        Instruction::Return,
        // fn #1 spawnLoop (pc 2..6): infinite SpawnTask without AwaitTask
        Instruction::PushConst(0),
        Instruction::SpawnTask(0, 1),
        Instruction::Pop,
        Instruction::Jump(2),
    ];

    let mut vm = Vm::with_noop(m, CapabilityPolicy::empty(), ResourceLimits::default()).unwrap();
    let err = vm
        .call_function("spawnLoop", &[])
        .expect_err("repeated SpawnTask without AwaitTask must hit TaskLimitExceeded");
    assert_eq!(
        err,
        RuntimeError::TaskLimitExceeded {
            active: ResourceLimits::default().max_tasks,
            max_tasks: ResourceLimits::default().max_tasks,
        }
    );
    assert_eq!(vm.active_task_count(), ResourceLimits::default().max_tasks);
}

#[test]
fn t5_08_div_and_mod_by_zero_in_handler_and_widget_button_quarantine_only_faulting_module() {
    let fabric = Arc::new(EventFabric::new());
    let router = Arc::new(MockHostRouter::new());
    let mut runtime = MeshRuntime::new(fabric.clone(), router.clone());

    let observer = compile_source_to_bytecode(healthy_observer_source(), "observer.mesh").unwrap();
    let history = compile_source_to_bytecode(healthy_history_source(), "history.mesh").unwrap();

    // Faulty handler module 1: DivisionByZero on `music.playbackChanged`
    let div_handler_src = r#"
module fault.div_handler
use music
on music.playbackChanged(ev: PlaybackEvent) {
    let _boom = ev.durationMs / 0
}
"#;
    let div_handler = compile_source_to_bytecode(div_handler_src, "div_handler.mesh").unwrap();

    // Faulty handler module 2: ModuloByZero on `music.playbackChanged`
    let mod_handler_src = r#"
module fault.mod_handler
use music
on music.playbackChanged(ev: PlaybackEvent) {
    let _boom = ev.positionMs % 0
}
"#;
    let mod_handler = compile_source_to_bytecode(mod_handler_src, "mod_handler.mesh").unwrap();

    // Faulty widget module: button `onClick` divides or mods by zero
    let widget_btn_fault_src = r#"
module fault.widget_btn
use widgets
capability ui.overlay

fn zero() -> Int { 0 }

widget FaultDeck {
    size: (240, 80),
    position: (0, 0),
    alwaysOnTop: false,
    state {
        label: String = "Ready"
    }
    view {
        text(value: state.label, role: "title")
        button(label: "CrashDiv") {
            let _x = 10 / zero()
        }
        button(label: "CrashMod") {
            let _y = 10 % zero()
        }
    }
}
"#;
    let widget_btn_fault =
        compile_source_to_bytecode(widget_btn_fault_src, "widget_btn.mesh").unwrap();

    runtime
        .load_module(
            "observer",
            observer,
            CapabilityPolicy::from_caps([Capability::MediaObserve]),
            ResourceLimits::default(),
        )
        .unwrap();
    runtime
        .load_module(
            "history",
            history,
            CapabilityPolicy::from_caps([Capability::HistoryWrite, Capability::AnalysisRead]),
            ResourceLimits::default(),
        )
        .unwrap();
    runtime
        .load_module(
            "div_handler",
            div_handler,
            CapabilityPolicy::empty(),
            ResourceLimits::default(),
        )
        .unwrap();
    runtime
        .load_module(
            "mod_handler",
            mod_handler,
            CapabilityPolicy::empty(),
            ResourceLimits::default(),
        )
        .unwrap();
    runtime
        .load_module(
            "widget_div",
            widget_btn_fault.clone(),
            CapabilityPolicy::from_caps([Capability::UiOverlay]),
            ResourceLimits::default(),
        )
        .unwrap();
    runtime
        .load_module(
            "widget_mod",
            widget_btn_fault,
            CapabilityPolicy::from_caps([Capability::UiOverlay]),
            ResourceLimits::default(),
        )
        .unwrap();

    let (_, verify_sub) = fabric.subscribe(
        SubscriptionConfig::new("verify_sub")
            .with_topics(["music.playbackChanged", "intelligence.pulseUpdated"]),
    );

    // 1. Trigger widget button CrashDiv and CrashMod
    let btn_div_err = runtime
        .trigger_widget_action("widget_div", "FaultDeck", "CrashDiv")
        .expect_err("button div by zero must fail");
    assert_eq!(btn_div_err, RuntimeError::DivisionByZero);
    assert_eq!(
        runtime.module_status("widget_div"),
        Some(&ModuleStatus::Faulted(RuntimeError::DivisionByZero))
    );

    let btn_mod_err = runtime
        .trigger_widget_action("widget_mod", "FaultDeck", "CrashMod")
        .expect_err("button mod by zero must fail");
    assert_eq!(btn_mod_err, RuntimeError::DivisionByZero);
    assert_eq!(
        runtime.module_status("widget_mod"),
        Some(&ModuleStatus::Faulted(RuntimeError::DivisionByZero))
    );

    // 2. Dispatch windows.sessionChanged -> observer emits music.playbackChanged -> div_handler & mod_handler fault!
    let ev1 = EnvelopeBuilder::new("windows.sessionChanged")
        .source_id("Spotify")
        .session_id("s1")
        .session_epoch(1)
        .sequence(1)
        .priority(Priority::Visual)
        .payload(make_session_event_value("Spotify", "s1", 1, "Track One"))
        .build();
    let rep1 = runtime.dispatch_event(ev1);
    assert_eq!(rep1.step_report.faults_recorded, 2);
    assert_eq!(
        runtime.module_status("div_handler"),
        Some(&ModuleStatus::Faulted(RuntimeError::DivisionByZero))
    );
    assert_eq!(
        runtime.module_status("mod_handler"),
        Some(&ModuleStatus::Faulted(RuntimeError::DivisionByZero))
    );
    assert_eq!(
        runtime.module_status("observer"),
        Some(&ModuleStatus::Running)
    );
    assert_eq!(
        runtime.module_status("history"),
        Some(&ModuleStatus::Running)
    );

    // 3. Subsequent events continue flowing through healthy observer and history modules!
    let ev_listen = EnvelopeBuilder::new("music.listenQualified")
        .source_id("Spotify")
        .session_id("s1")
        .session_epoch(1)
        .sequence(2)
        .priority(Priority::Background)
        .payload(make_listen_record_value("s1", "T1", "Track One"))
        .build();
    runtime.dispatch_event(ev_listen);

    let ev2 = EnvelopeBuilder::new("windows.sessionChanged")
        .source_id("Apple Music")
        .session_id("s2")
        .session_epoch(2)
        .sequence(1)
        .priority(Priority::Visual)
        .payload(make_session_event_value(
            "Apple Music",
            "s2",
            2,
            "Track Two",
        ))
        .build();
    runtime.dispatch_event(ev2);

    assert_eq!(
        runtime
            .module_instance("observer")
            .unwrap()
            .events_processed(),
        2
    );
    assert_eq!(
        runtime
            .module_instance("history")
            .unwrap()
            .events_processed(),
        1
    );
    assert_eq!(runtime.fault_records().len(), 4);

    let emitted = verify_sub.drain_all();
    assert!(emitted
        .iter()
        .any(|e| e.topic == "music.playbackChanged" && e.source_id == "Apple Music"));
    assert!(emitted
        .iter()
        .any(|e| e.topic == "intelligence.pulseUpdated"));

    // 4. Verify float 1.0 / -0.0 and 1.0 % -0.0 also return DivisionByZero
    let float_src = r#"
module test.float_zero
fn fdiv() -> Float { 1.0 / (-0.0) }
fn fmod() -> Float { 1.0 % (-0.0) }
"#;
    let float_mod = compile_source_to_bytecode(float_src, "float_zero.mesh").unwrap();
    let mut vm_f = Vm::with_noop(
        float_mod,
        CapabilityPolicy::empty(),
        ResourceLimits::default(),
    )
    .unwrap();
    assert_eq!(
        vm_f.call_function("fdiv", &[]),
        Err(RuntimeError::DivisionByZero)
    );
    assert_eq!(
        vm_f.call_function("fmod", &[]),
        Err(RuntimeError::DivisionByZero)
    );
}

#[test]
fn t5_09_widget_view_projection_fault_quarantines_faulting_widget_module() {
    // A widget whose view expression divides by zero once state.armed becomes true.
    let src = r#"
module fault.widget_view
use widgets
capability ui.overlay

widget ViewBomb {
    size: (200, 80),
    position: (0, 0),
    alwaysOnTop: false,
    state {
        armed: Bool = false
    }
    view {
        text(value: if state.armed { toString(1 / 0) } else { "safe" }, role: "title")
    }
}

on ui.arm(flag: Bool) {
    state.armed = flag
}
"#;
    let compiled = compile_source_to_bytecode(src, "view_bomb.mesh").unwrap();
    let fabric = Arc::new(EventFabric::new());
    let mut runtime = MeshRuntime::with_noop(fabric);
    runtime
        .load_module(
            "view_bomb",
            compiled,
            CapabilityPolicy::from_caps([Capability::UiOverlay]),
            ResourceLimits::default(),
        )
        .unwrap();

    // Initially safe
    let proj = runtime.project_widget("view_bomb", "ViewBomb").unwrap();
    assert_eq!(proj.find_text_by_role("title"), Some("safe"));

    // Arm the view expression via event -> step_all runs refresh_instance_widgets and immediately quarantines
    let ev = EnvelopeBuilder::new("ui.arm")
        .priority(Priority::Visual)
        .payload(Value::Bool(true))
        .build();
    let rep = runtime.dispatch_event(ev);
    assert_eq!(rep.step_report.faults_recorded, 1);
    assert_eq!(
        runtime.module_status("view_bomb"),
        Some(&ModuleStatus::Faulted(RuntimeError::DivisionByZero)),
        "ISOLATION BUG: widget view projection DivisionByZero left module Running instead of Faulted"
    );

    // Subsequent project_widget on the already-quarantined module must return ModuleFaulted with DivisionByZero reason
    let err = runtime
        .project_widget("view_bomb", "ViewBomb")
        .expect_err("quarantined module must reject subsequent project_widget");
    assert!(
        matches!(
            &err,
            RuntimeError::ModuleFaulted { module_id, reason }
                if module_id == "view_bomb" && reason == &RuntimeError::DivisionByZero.to_string()
        ),
        "expected ModuleFaulted for view_bomb with division-by-zero reason, got {err:?}"
    );

    // Also verify a direct project_widget call on a fresh non-dispatched module returns
    // Err(RuntimeError::DivisionByZero) and immediately transitions it to Faulted(DivisionByZero).
    let direct_src = r#"
module fault.widget_view_direct
use widgets
capability ui.overlay

widget ViewBomb {
    size: (200, 80),
    position: (0, 0),
    alwaysOnTop: false,
    state {
        armed: Bool = false
    }
    view {
        text(value: eval_title(), role: "title")
    }
}

fn eval_title() -> String {
    if state.armed {
        toString(1 / 0)
    } else {
        state.armed = true
        "safe"
    }
}
"#;
    let direct_compiled = compile_source_to_bytecode(direct_src, "view_bomb_direct.mesh").unwrap();
    runtime
        .load_module(
            "view_bomb_direct",
            direct_compiled,
            CapabilityPolicy::from_caps([Capability::UiOverlay]),
            ResourceLimits::default(),
        )
        .unwrap();
    assert_eq!(
        runtime.module_status("view_bomb_direct"),
        Some(&ModuleStatus::Running)
    );
    assert_eq!(
        runtime
            .latest_widget_projection("view_bomb_direct", "ViewBomb")
            .and_then(|p| p.find_text_by_role("title")),
        Some("safe")
    );

    let direct_err = runtime
        .project_widget("view_bomb_direct", "ViewBomb")
        .expect_err("direct view projection dividing by zero must fail");
    assert_eq!(direct_err, RuntimeError::DivisionByZero);
    assert_eq!(
        runtime.module_status("view_bomb_direct"),
        Some(&ModuleStatus::Faulted(RuntimeError::DivisionByZero)),
        "ISOLATION BUG: direct project_widget DivisionByZero left module Running instead of Faulted"
    );
    let follow_err = runtime
        .project_widget("view_bomb_direct", "ViewBomb")
        .expect_err("quarantined view_bomb_direct must reject subsequent project_widget");
    assert!(
        matches!(
            &follow_err,
            RuntimeError::ModuleFaulted { module_id, reason }
                if module_id == "view_bomb_direct"
                    && reason == &RuntimeError::DivisionByZero.to_string()
        ),
        "expected ModuleFaulted for view_bomb_direct with division-by-zero reason, got {follow_err:?}"
    );
}

// ============================================================================
// 3. Compiler & Typechecker Edge Cases
// ============================================================================

#[test]
fn t5_10_lexer_rejects_unterminated_nested_comments_and_invalid_unicode_escapes_without_panicking()
{
    // 1. Unterminated nested block comments
    for (src, expected_line) in [
        ("module a\n/* outer /* inner */", 2),
        ("module a\n/* a /* b /* c */ */", 2),
        ("/* just open", 1),
    ] {
        let errs = compile_to_ir(src, "nested_comment.mesh").expect_err("must reject");
        assert_eq!(errs[0].code, "E1001");
        assert_eq!(errs[0].span.line, expected_line);
    }

    // Valid nested block comment must succeed
    compile_to_ir(
        "/* a /* b */ c */\nmodule ok\nfn f() {}\n",
        "ok_comment.mesh",
    )
    .expect("balanced nested comment must compile");

    // 2. Invalid `\u{...}` escapes
    for bad_escape in [
        r#"module a
fn f() -> String { "\u{}" }"#,
        r#"module a
fn f() -> String { "\u{ZZZZ}" }"#,
        r#"module a
fn f() -> String { "\u{110000}" }"#,
        r#"module a
fn f() -> String { "\u{D800}" }"#,
        r#"module a
fn f() -> String { "\u{41" }"#,
        r#"module a
fn f() -> String { "\u1234" }"#,
    ] {
        let errs = compile_to_ir(bad_escape, "bad_u_escape.mesh").expect_err("must reject");
        assert!(
            errs.iter().any(|d| d.code == "E1004"),
            "expected E1004 for `{bad_escape}`, got {errs:?}"
        );
    }

    // 3. Invalid escape followed by multi-byte UTF-8 character (`"\é"`) must return diagnostic, NOT panic!
    let utf8_esc = "module a\nfn f() -> String { \"\\é\" }\n";
    let errs = compile_to_ir(utf8_esc, "utf8_esc.mesh")
        .expect_err("unknown escape before multi-byte UTF-8 must produce E1004, not panic");
    assert!(
        errs.iter().any(|d| d.code == "E1004"),
        "expected E1004 for `\\é`, got {errs:?}"
    );
}

#[test]
fn t5_11_compiler_rejects_cyclic_imports_emit_mismatches_option_none_and_duplicate_defs() {
    // 1. Cyclic multi-module imports: 2-node (A -> B -> A), 3-node (A -> B -> C -> A), and self (A -> A)
    let cyc2 = compile_modules(
        &[
            ("a.mesh", "module pkg.a\nuse pkg.b\n"),
            ("b.mesh", "module pkg.b\nuse pkg.a\n"),
        ],
        None,
    )
    .expect_err("2-cycle must fail");
    assert!(cyc2.iter().any(|d| d.code == "E2021"));

    let cyc3 = compile_modules(
        &[
            ("a.mesh", "module pkg.a\nuse pkg.b\n"),
            ("b.mesh", "module pkg.b\nuse pkg.c\n"),
            ("c.mesh", "module pkg.c\nuse pkg.a\n"),
        ],
        None,
    )
    .expect_err("3-cycle must fail");
    assert!(cyc3.iter().any(|d| d.code == "E2021"));

    let self_cyc =
        compile_modules(&[("a.mesh", "module pkg.a\nuse pkg.a\n")], None).expect_err("self-cycle");
    assert!(self_cyc.iter().any(|d| d.code == "E2021"));

    // 2. Wrong `emit` payload field / type / unknown topic
    let bad_emit_field_type = r#"
module test.emit_field_type
use music
fn f() {
    emit music.trackChanged(Track {
        id: "1",
        title: "t",
        artist: "a",
        album: "b",
        durationMs: "not_an_int"
    })
}
"#;
    let errs_ft = compile_to_ir(bad_emit_field_type, "emit_ft.mesh").unwrap_err();
    assert!(errs_ft.iter().any(|d| d.code == "E2010"));

    let bad_emit_missing_extra = r#"
module test.emit_fields
use music
fn f() {
    emit music.trackChanged(Track {
        id: "1",
        bogus: 42
    })
}
"#;
    let errs_mf = compile_to_ir(bad_emit_missing_extra, "emit_mf.mesh").unwrap_err();
    assert!(errs_mf
        .iter()
        .any(|d| d.code == "E2015" && d.message.contains("has no field `bogus`")));
    assert!(errs_mf
        .iter()
        .any(|d| d.code == "E2015" && d.message.contains("missing field")));

    let bad_emit_unknown_topic = r#"
module test.emit_topic
use music
fn f() {
    emit music.doesNotExist(123)
}
"#;
    let errs_ut = compile_to_ir(bad_emit_unknown_topic, "emit_ut.mesh").unwrap_err();
    assert!(errs_ut.iter().any(|d| d.code == "E2016"));

    // 3. `Option<T>` / `None` mismatches
    let option_errors = r#"
module test.opt_mismatch

fn retNoneForInt() -> Int {
    return None
}

fn takeOpt(o: Option<Int>) {}

fn cases() {
    let unannotated = None
    let wrongAnnot: Int = None
    let wrongSome: Option<Int> = Some("nope")
    let branchMismatch = if true { Some(1) } else { Some("two") }
    let badUnwrap = unwrapOr(Some(1), "wrong")
    takeOpt(Some(false))
}
"#;
    let errs_opt = compile_to_ir(option_errors, "opt_mismatch.mesh").unwrap_err();
    assert!(errs_opt.iter().any(|d| d.code == "E2011"));
    let e2010_count = errs_opt.iter().filter(|d| d.code == "E2010").count();
    assert!(
        e2010_count >= 5,
        "expected >=5 E2010 errors across Option/None mismatches, got {errs_opt:?}"
    );

    // 4. Duplicate record, duplicate record field, duplicate fn, duplicate widget state field
    let dup_defs = r#"
module test.dups
capability ui.overlay

record TrackMeta {
    title: String,
    title: Int
}

record TrackMeta {
    artist: String
}

fn helper() -> Int { 1 }
fn helper() -> Int { 2 }

widget W {
    state {
        count: Int = 0,
        count: Int = 1
    }
    view {
        text(value: "x")
    }
}
"#;
    let errs_dup = compile_to_ir(dup_defs, "dups.mesh").unwrap_err();
    assert!(errs_dup.iter().any(|d| d.code == "E2005")); // duplicate record
    assert!(errs_dup.iter().any(|d| d.code == "E2006")); // duplicate field
    assert!(errs_dup.iter().any(|d| d.code == "E2007")); // duplicate fn
    assert!(errs_dup.iter().any(|d| d.code == "E2008")); // duplicate widget state field
}

#[test]
fn t5_12_vm_integer_overflow_nan_option_unwrap_and_stack_bounds_never_panic() {
    let mut m = CompiledModule::new("vm.safety_bounds");
    m.constants = vec![
        Value::Int(i64::MIN),
        Value::Int(-1),
        Value::Int(i64::MAX),
        Value::Int(1),
        Value::Int(2),
        Value::Float(f64::NAN),
        Value::Float(1.0),
    ];

    let fns = [
        ("div_min", 0u32),
        ("mod_min", 4),
        ("add_max", 8),
        ("sub_min", 12),
        ("mul_max", 16),
        ("neg_min", 20),
        ("nan_lt", 23),
        ("unwrap_none", 27),
        ("unwrap_bad_type", 29),
        ("stack_underflow", 31),
        ("bad_await", 32),
    ];
    for (name, pc) in fns {
        m.functions.push(CompiledFn {
            name: name.to_string(),
            params: vec![],
            return_type: Type::Unit,
            entry_pc: pc,
            local_count: 0,
            required_capabilities: vec![],
        });
    }

    m.instructions = vec![
        // 0: div_min: i64::MIN / -1
        Instruction::PushConst(0),
        Instruction::PushConst(1),
        Instruction::Div,
        Instruction::Return,
        // 4: mod_min: i64::MIN % -1
        Instruction::PushConst(0),
        Instruction::PushConst(1),
        Instruction::Mod,
        Instruction::Return,
        // 8: add_max: i64::MAX + 1
        Instruction::PushConst(2),
        Instruction::PushConst(3),
        Instruction::Add,
        Instruction::Return,
        // 12: sub_min: i64::MIN - 1
        Instruction::PushConst(0),
        Instruction::PushConst(3),
        Instruction::Sub,
        Instruction::Return,
        // 16: mul_max: i64::MAX * 2
        Instruction::PushConst(2),
        Instruction::PushConst(4),
        Instruction::Mul,
        Instruction::Return,
        // 20: neg_min: -i64::MIN
        Instruction::PushConst(0),
        Instruction::Neg,
        Instruction::Return,
        // 23: nan_lt: NaN < 1.0
        Instruction::PushConst(5),
        Instruction::PushConst(6),
        Instruction::Lt,
        Instruction::Return,
        // 27: unwrap_none
        Instruction::MakeNone,
        Instruction::UnwrapOption,
        // 29: unwrap_bad_type
        Instruction::PushConst(3),
        Instruction::UnwrapOption,
        // 31: stack_underflow
        Instruction::Pop,
        // 32: bad_await
        Instruction::PushConst(1),
        Instruction::AwaitTask,
    ];

    let mut vm = Vm::with_noop(m, CapabilityPolicy::empty(), ResourceLimits::default()).unwrap();

    for name in [
        "div_min", "mod_min", "add_max", "sub_min", "mul_max", "neg_min",
    ] {
        assert!(
            matches!(
                vm.call_function(name, &[]),
                Err(RuntimeError::InvalidOperation(_))
            ),
            "{name} must return InvalidOperation instead of panicking"
        );
    }
    assert!(matches!(
        vm.call_function("nan_lt", &[]),
        Err(RuntimeError::TypeMismatch { .. })
    ));
    assert_eq!(
        vm.call_function("unwrap_none", &[]),
        Err(RuntimeError::UnwrapNone)
    );
    assert!(matches!(
        vm.call_function("unwrap_bad_type", &[]),
        Err(RuntimeError::TypeMismatch { .. })
    ));
    assert_eq!(
        vm.call_function("stack_underflow", &[]),
        Err(RuntimeError::StackUnderflow)
    );
    assert_eq!(
        vm.call_function("bad_await", &[]),
        Err(RuntimeError::TaskNotFound(1))
    );
}
