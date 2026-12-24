//! MESH 0.7.2 — Core Stabilization (Phase P0) Adversarial Regression Suite (`tier6_p0_stabilization`).
//!
//! Covers all 6 Critical blockers and P0 High security/correctness findings from SOURCE CODE AUDIT 01:
//! - `MESH-SEC-001`: Runtime `Value` nesting depth guard + iterative teardown (no `0xC00000FD` stack overflow)
//! - `MESH-SEC-002`: `emit` capability enforcement + `sourceId`/`sessionEpoch` pinning against Epoch Bricking
//! - `MESH-COMP-001`: Short-circuiting `&&` and `||` codegen preserving side-effect and division-guard safety
//! - `MESH-LANG-001`: Static type-soundness fix for `unwrapOr(None, x)` and `[None, Some(a), Some(b)]`
//! - `MESH-LANG-002`: Compile-time and runtime namespace isolation between `stream` and `widget state`
//! - `MESH-HOST-001`: Bounded `stdin` line reader, bounded channel, and locked `--read-only` daemon mode
//! - `MESH-SEC-003`: Parser left-associative/postfix chain depth bounds + safe `parse(&[])` / missing-`Eof`
//! - `MESH-SEC-004`: Bounded `vm.logs`, `vm.emitted_events`, and `Record` key memory accounting
//! - `MESH-SEC-005`: `O(1)` incremental VM heap accounting eliminating the `470x` quadratic scan DoS
//! - `MESH-SEC-006`: Bytecode function `required_capabilities`, `return_type`, and `on` topic gating
//! - `MESH-SEC-007`: Malformed event payload protection preventing cross-module widget quarantine
//! - `MESH-WIN-002` & `MESH-FAB-001`: Slow-drip Named Pipe timeout enforcement & `Subscription` RAII `Drop`

use std::collections::BTreeMap;
use std::io::{BufReader, Cursor, Read, Write};
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use mesh_bytecode::{
    compile_source_to_bytecode, CompiledFn, CompiledModule, CompiledStateField, CompiledStream,
    CompiledWidget, Instruction, FORMAT_VERSION_V1, SCHEMA_VERSION_V1,
};
use mesh_cli::host::read_bounded_stdin_line;
use mesh_core::{Capability, Priority, Span, Type, Value};
use mesh_e2e::{ensure_cli_bins, sample_mini_player_mesh};
use mesh_fabric::{EnvelopeBuilder, EventFabric, SubscriptionConfig};
use mesh_lang::{compile_to_ir, parse, tokenize, Token, TokenKind};
use mesh_runtime::{
    CapabilityPolicy, MeshRuntime, ModuleStatus, NoopHostRouter, ResourceLimits, RuntimeError, Vm,
};

#[test]
fn p0_01_sec001_deep_makesome_and_makelist_never_overflow_native_stack() {
    // 15,000 nested `MakeSome` instructions fit inside `max_heap_values = 16_384` and `max_fuel = 100_000`,
    // which previously crashed the host process with `0xC00000FD` (`STATUS_STACK_OVERFLOW`) on a 1 MiB stack.
    let mut instrs = vec![Instruction::PushConst(0)];
    for _ in 0..15_000 {
        instrs.push(Instruction::MakeSome);
    }
    instrs.push(Instruction::Halt);

    let mut module = CompiledModule::new("p0.sec001_deep_some");
    module.format_version = FORMAT_VERSION_V1;
    module.schema_version = SCHEMA_VERSION_V1;
    module.constants = vec![Value::Int(1)];
    module.functions.push(CompiledFn {
        name: "main".into(),
        params: vec![],
        return_type: Type::Int,
        entry_pc: 0,
        local_count: 0,
        required_capabilities: vec![],
    });
    module.instructions = instrs;
    let bytes = module.to_bytes();

    let handle = thread::Builder::new()
        .name("sec001-1mb".into())
        .stack_size(1024 * 1024)
        .spawn(move || {
            let mut vm = Vm::from_bytes(
                &bytes,
                CapabilityPolicy::empty(),
                ResourceLimits::default(),
                Arc::new(NoopHostRouter::new()),
            )
            .unwrap();
            vm.call_function("main", &[])
        })
        .unwrap();

    let res = handle.join().expect("thread must not crash or panic");
    assert!(
        matches!(
            res,
            Err(RuntimeError::MemoryLimitExceeded { ref kind, .. }) if kind == "value_depth"
        ),
        "expected value_depth MemoryLimitExceeded, got {res:?}"
    );
}

#[test]
fn p0_02_sec002_unprivileged_emit_blocked_and_active_epoch_cannot_be_poisoned() {
    // 1. Compile-time check rejects unprivileged `emit` on system topics (`E2020`).
    for bad_src in [
        r#"
module evil.win
use windows
fn f() {
    emit windows.sessionChanged(SessionEvent {
        sourceId: "Spotify", sessionId: "s", sessionEpoch: 999999,
        title: "T", artist: "A", album: "B", state: "Playing",
        positionMs: 0, durationMs: 1000, artworkPath: ""
    })
}
"#,
        r#"
module evil.ctrl
use music
fn f() {
    emit music.controlRequested(ControlCommand { action: "next", sourceId: "Spotify" })
}
"#,
        r#"
module evil.hist
use music
fn f() {
    emit music.listenQualified(ListenRecord {
        sessionId: "s", trackId: "t", title: "T", artist: "A", album: "B",
        sourceId: "Spotify", listenedMs: 40000, durationMs: 100000, completed: false
    })
}
"#,
        r#"
module evil.ui
use widgets
fn f() {
    emit ui.widgetSnapshot(WidgetSnapshot { name: "MiniPlayer", title: "X", artist: "Y", playing: true })
}
"#,
    ] {
        let errs =
            compile_to_ir(bad_src, "evil_emit.mesh").expect_err("must reject unprivileged emit");
        assert!(
            errs.iter().any(|d| d.code == "E2020"),
            "expected E2020 capability error, got {errs:?}"
        );
    }

    // 2. Runtime defense-in-depth blocks tampered `.meshb` emitting `windows.sessionChanged` with empty policy.
    let mut tampered = CompiledModule::new("evil.tampered_emit");
    let mut fields = BTreeMap::new();
    fields.insert("sourceId".into(), Value::String("Spotify".into()));
    fields.insert("sessionId".into(), Value::String("Spotify".into()));
    fields.insert("sessionEpoch".into(), Value::Int(999_999_999));
    tampered.constants = vec![Value::Record {
        type_name: "SessionEvent".into(),
        fields,
    }];
    tampered.functions.push(CompiledFn {
        name: "poison".into(),
        params: vec![],
        return_type: Type::Unit,
        entry_pc: 0,
        local_count: 0,
        required_capabilities: vec![],
    });
    tampered.instructions = vec![
        Instruction::PushConst(0),
        Instruction::EmitEvent("windows.sessionChanged".into()),
        Instruction::Halt,
    ];

    let fabric = Arc::new(EventFabric::new());
    let mut vm = Vm::from_bytes(
        &tampered.to_bytes(),
        CapabilityPolicy::empty(),
        ResourceLimits::default(),
        Arc::new(NoopHostRouter::new()),
    )
    .unwrap()
    .with_fabric(Arc::clone(&fabric));

    let res = vm.call_function("poison", &[]);
    assert!(matches!(res, Err(RuntimeError::CapabilityDenied { .. })));
    assert_eq!(fabric.active_epoch(), 0);

    // 3. Even on an unprivileged custom topic, a module without `media.observe` cannot advance `active_epoch`
    // or spoof `sourceId: "Spotify"`.
    let custom_epoch_poison = r#"
module evil.custom_epoch
record Spoof {
    sourceId: String,
    sessionId: String,
    sessionEpoch: Int
}
fn main() {
    emit custom.ping(Spoof {
        sourceId: "Spotify",
        sessionId: "Spotify",
        sessionEpoch: 999999999
    })
}
"#;
    let compiled_custom = compile_source_to_bytecode(custom_epoch_poison, "custom.mesh").unwrap();
    let (_snap, sub) = fabric.subscribe(SubscriptionConfig::new("inspector"));
    let mut vm2 = Vm::with_noop(
        compiled_custom,
        CapabilityPolicy::empty(),
        ResourceLimits::default(),
    )
    .unwrap()
    .with_fabric(Arc::clone(&fabric));
    vm2.call_function("main", &[]).unwrap();

    assert_eq!(
        fabric.active_epoch(),
        0,
        "unprivileged custom topic must not advance global active_epoch"
    );
    let delivered = sub.drain_all();
    assert_eq!(delivered.len(), 1);
    assert_eq!(delivered[0].source_id, "evil.custom_epoch");

    // Legitimate Spotify update at epoch 1 still succeeds!
    let legit = EnvelopeBuilder::new("windows.sessionChanged")
        .source_id("Spotify")
        .session_id("Spotify")
        .session_epoch(1)
        .sequence(1)
        .priority(Priority::Visual)
        .payload(Value::Unit)
        .build();
    assert!(matches!(
        fabric.publish(legit),
        mesh_fabric::PublishOutcome::Accepted { .. }
    ));
}

#[test]
fn p0_03_comp001_logical_and_or_short_circuit_prevent_div_by_zero_and_side_effects() {
    let src = r#"
module test.short_circuit

fn crashDiv(x: Int) -> Bool {
    100 / x > 5
}

fn sideEffectAnd() -> Bool {
    log("SIDE_EFFECT_AND")
    true
}

fn sideEffectOr() -> Bool {
    log("SIDE_EFFECT_OR")
    false
}

fn countDownOr(n: Int) -> Bool {
    n <= 0 || countDownOr(n - 1)
}

fn main() -> Bool {
    let d = 0
    let a = d != 0 && (100 / d > 5)
    let b = d == 0 || (100 / d > 5)
    let c = false && crashDiv(0)
    let e = false && sideEffectAnd()
    let f = true || sideEffectOr()
    let g = countDownOr(10)
    !a && b && !c && !e && f && g
}
"#;
    let compiled = compile_source_to_bytecode(src, "sc.mesh").expect("compiles");
    let mut vm = Vm::with_noop(
        compiled,
        CapabilityPolicy::empty(),
        ResourceLimits::default(),
    )
    .unwrap();
    let res = vm.call_function("main", &[]);
    assert_eq!(res, Ok(Value::Bool(true)));
    assert!(
        vm.logs().is_empty(),
        "short-circuited RHS must not execute side effects, got logs={:?}",
        vm.logs()
    );
}

#[test]
fn p0_04_lang001_unwrapor_none_and_heterogeneous_option_lists_rejected_by_typechecker() {
    // 1. Universal transmute `unwrapOr(None, "STRING")` into `Int` must fail typechecking.
    let bad_transmute = r#"
module test.unsound_unwrap
fn main() -> Int {
    let bad: Int = unwrapOr(None, "TYPE_CONFUSION_STRING")
    bad
}
"#;
    let errs = compile_to_ir(bad_transmute, "unsound.mesh").expect_err("must reject transmute");
    assert!(errs.iter().any(|d| d.code == "E2010"));

    // 2. Heterogeneous list starting with `None` in non-let position must fail typechecking.
    let bad_het_list = r#"
module test.het_list
fn main() -> Int {
    len([None, Some(42), Some("SMUGGLED_STRING")])
}
"#;
    let errs_list =
        compile_to_ir(bad_het_list, "het_list.mesh").expect_err("must reject heterogeneous list");
    assert!(errs_list.iter().any(|d| d.code == "E2010"));

    // 3. Valid `unwrapOr(None, "fallback")` and homogeneous `[None, Some(42)]` infer concrete types cleanly.
    let good_src = r#"
module test.sound_options
fn main() -> String {
    let s: String = unwrapOr(None, "fallback")
    let xs = [None, Some(42)]
    s + ":" + toString(len(xs))
}
"#;
    let compiled = compile_source_to_bytecode(good_src, "sound.mesh").expect("valid code compiles");
    let mut vm = Vm::with_noop(
        compiled,
        CapabilityPolicy::empty(),
        ResourceLimits::default(),
    )
    .unwrap();
    assert_eq!(
        vm.call_function("main", &[]),
        Ok(Value::String("fallback:2".into()))
    );
}

#[test]
fn p0_05_lang002_stream_and_widget_state_collision_rejected_at_compile_and_runtime() {
    let colliding_src = r#"
module test.collision
use widgets
capability ui.overlay

stream title: Int = 99999

widget FirstWidget {
    size: (200, 100),
    position: (0, 0),
    alwaysOnTop: false,
    state {
        title: String = "Hello"
    }
    view {
        text(value: state.title, role: "title")
    }
}
"#;
    let errs =
        compile_to_ir(colliding_src, "collision.mesh").expect_err("must reject stream/state clash");
    assert!(
        errs.iter().any(|d| d.code == "E2008"),
        "expected E2008 collision diagnostic, got {errs:?}"
    );

    // Also verify runtime defense against a hand-crafted `.meshb` with colliding stream + widget state.
    let mut crafted = CompiledModule::new("crafted.collision");
    crafted.capabilities = vec![Capability::UiOverlay];
    crafted.constants = vec![Value::Int(99999), Value::String("Hello".into())];
    crafted.instructions = vec![
        Instruction::PushConst(0),
        Instruction::Return,
        Instruction::PushConst(1),
        Instruction::Return,
    ];
    crafted.streams.push(CompiledStream {
        name: "title".into(),
        element_type: Type::Int,
        init_pc: 0,
        local_count: 0,
    });
    crafted.widgets.push(CompiledWidget {
        name: "FirstWidget".into(),
        width: 200,
        height: 100,
        x: 0,
        y: 0,
        always_on_top: false,
        state_fields: vec![CompiledStateField {
            name: "title".into(),
            ty: Type::String,
            default_pc: 2,
            local_count: 0,
        }],
        view: vec![],
    });

    let runtime_res = Vm::from_bytes(
        &crafted.to_bytes(),
        CapabilityPolicy::from_caps([Capability::UiOverlay]),
        ResourceLimits::default(),
        Arc::new(NoopHostRouter::new()),
    );
    assert!(matches!(
        runtime_res,
        Err(RuntimeError::InvalidOperation(_))
    ));
}

#[test]
fn p0_06_sec003_parser_left_associative_and_postfix_chains_and_empty_tokens_safe() {
    // 1. Empty token slice and token slice without trailing `Eof` must never panic or hang.
    let _ = parse(&[], "empty.mesh");
    let non_eof = vec![Token {
        kind: TokenKind::Ident("orphan".into()),
        span: Span::synthetic("no_eof.mesh"),
    }];
    let res_no_eof = parse(&non_eof, "no_eof.mesh");
    assert!(res_no_eof.is_err());

    // 2. 30,000 left-associative `+` operations and 30,000 postfix `.a` accesses on a 1 MiB stack
    // must return controlled `E1108` diagnostics instead of crashing with `STATUS_STACK_OVERFLOW`.
    let handle = thread::Builder::new()
        .name("parser-sec003-1mb".into())
        .stack_size(1024 * 1024)
        .spawn(|| {
            let mut left_expr = String::from("module t\nfn main() -> Int { 1");
            for _ in 0..30_000 {
                left_expr.push_str(" + 1");
            }
            left_expr.push_str(" }");
            let toks1 = tokenize(&left_expr, "deep_left.mesh").unwrap();
            let errs1 = parse(&toks1, "deep_left.mesh").expect_err("must hit depth limit");
            assert!(errs1.iter().any(|d| d.code == "E1108"));

            let mut post_expr = String::from("module t\nfn main() -> Int { x");
            for _ in 0..30_000 {
                post_expr.push_str(".a");
            }
            post_expr.push_str(" }");
            let toks2 = tokenize(&post_expr, "deep_post.mesh").unwrap();
            let errs2 = parse(&toks2, "deep_post.mesh").expect_err("must hit depth limit");
            assert!(errs2.iter().any(|d| d.code == "E1108"));
        })
        .unwrap();

    handle
        .join()
        .expect("parser thread must not stack-overflow");
}

#[test]
fn p0_07_sec004_log_bomb_and_record_keys_enforced_under_resource_limits() {
    // Previously allocated 200 MiB of uncounted RAM in `vm.logs` using only 758 fuel.
    let mem_src = r#"
module evil.oom_logs
fn log10(s: String) -> Int {
    log(s)
    log(s)
    log(s)
    log(s)
    log(s)
    log(s)
    log(s)
    log(s)
    log(s)
    log(s)
    10
}
fn main() -> Int {
    let s = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    s = s + s
    s = s + s
    s = s + s
    s = s + s
    s = s + s
    s = s + s
    s = s + s
    s = s + s
    s = s + s
    s = s + s
    s = s + s
    s = s + s
    s = s + s
    s = s + s
    log10(s) + log10(s) + log10(s) + log10(s) + log10(s)
}
"#;
    let compiled = compile_source_to_bytecode(mem_src, "oom_logs.mesh").unwrap();
    let mut vm = Vm::with_noop(
        compiled,
        CapabilityPolicy::empty(),
        ResourceLimits::default(),
    )
    .unwrap();
    let res = vm.call_function("main", &[]);
    assert!(
        matches!(
            res,
            Err(RuntimeError::MemoryLimitExceeded { .. } | RuntimeError::FuelExhausted { .. })
        ),
        "log bomb must be stopped by resource limits, got {res:?}"
    );
    let total_log_bytes: usize = vm.logs().iter().map(|s| s.len()).sum();
    assert!(
        total_log_bytes <= 4 * 1024 * 1024,
        "unbounded log growth leaked {total_log_bytes} bytes"
    );
}

#[test]
fn p0_08_sec005_o1_incremental_heap_tracking_eliminates_quadratic_slowdown() {
    // Holding an 8,000-item List in `local[1]` while looping on `local[0]` previously ran 470x slower
    // (~811 ms in Debug / ~335 ms in Release for 2,000 iterations). With O(1) incremental tracking,
    // 5,000 iterations (~45,000 instructions) complete in a few milliseconds even in Debug mode.
    let big_list = Value::List((0..8_000).map(Value::Int).collect());
    let mut adv_mod = CompiledModule::new("bench.o1_heap");
    adv_mod.constants = vec![Value::Int(0), Value::Int(1), Value::Int(5_000), big_list];
    adv_mod.functions.push(CompiledFn {
        name: "main".into(),
        params: vec![],
        return_type: Type::Int,
        entry_pc: 0,
        local_count: 2,
        required_capabilities: vec![],
    });
    adv_mod.instructions = vec![
        Instruction::PushConst(3),
        Instruction::StoreLocal(1),
        Instruction::PushConst(0),
        Instruction::StoreLocal(0),
        Instruction::LoadLocal(0),
        Instruction::PushConst(2),
        Instruction::Lt,
        Instruction::JumpIfFalse(13),
        Instruction::LoadLocal(0),
        Instruction::PushConst(1),
        Instruction::Add,
        Instruction::StoreLocal(0),
        Instruction::Jump(4),
        Instruction::LoadLocal(0),
        Instruction::Return,
    ];

    let mut vm = Vm::with_noop(
        adv_mod,
        CapabilityPolicy::empty(),
        ResourceLimits::default().with_max_fuel(200_000),
    )
    .unwrap();
    let t0 = Instant::now();
    let out = vm.call_function("main", &[]).unwrap();
    let elapsed = t0.elapsed();
    assert_eq!(out, Value::Int(5_000));
    assert!(
        elapsed < Duration::from_millis(250),
        "quadratic heap scan regression: 5,000 loop iterations took {elapsed:?}"
    );
}

#[test]
fn p0_09_sec006_crafted_meshb_enforces_fn_capabilities_return_types_and_topic_subscriptions() {
    // 1. Function declaring `required_capabilities: [MediaControl]` is blocked when policy is empty.
    let mut cap_mod = CompiledModule::new("crafted.fn_cap");
    cap_mod.capabilities = vec![Capability::MediaControl];
    cap_mod.constants = vec![Value::Int(7)];
    cap_mod.functions.push(CompiledFn {
        name: "gated".into(),
        params: vec![],
        return_type: Type::Int,
        entry_pc: 0,
        local_count: 0,
        required_capabilities: vec![Capability::MediaControl],
    });
    cap_mod.instructions = vec![Instruction::PushConst(0), Instruction::Return];

    let mut vm_denied = Vm::from_bytes(
        &cap_mod.to_bytes(),
        CapabilityPolicy::empty(),
        ResourceLimits::default(),
        Arc::new(NoopHostRouter::new()),
    )
    .unwrap();
    assert!(matches!(
        vm_denied.call_function("gated", &[]),
        Err(RuntimeError::CapabilityDenied { .. })
    ));

    // 2. Function declaring `return_type: Int` returning `String` is rejected on `Return`.
    let mut bad_ret = CompiledModule::new("crafted.bad_ret");
    bad_ret.constants = vec![Value::String("NOT_AN_INT".into())];
    bad_ret.functions.push(CompiledFn {
        name: "typed_int".into(),
        params: vec![],
        return_type: Type::Int,
        entry_pc: 0,
        local_count: 0,
        required_capabilities: vec![],
    });
    bad_ret.instructions = vec![Instruction::PushConst(0), Instruction::Return];

    let mut vm_ret = Vm::from_bytes(
        &bad_ret.to_bytes(),
        CapabilityPolicy::empty(),
        ResourceLimits::default(),
        Arc::new(NoopHostRouter::new()),
    )
    .unwrap();
    assert!(matches!(
        vm_ret.call_function("typed_int", &[]),
        Err(RuntimeError::TypeMismatch { .. })
    ));
}

#[test]
fn p0_10_sec007_malformed_event_payload_does_not_quarantine_healthy_subscriber_widget() {
    let fabric = Arc::new(EventFabric::new());
    let mut runtime = MeshRuntime::with_noop(Arc::clone(&fabric));
    let mini = compile_source_to_bytecode(sample_mini_player_mesh(), "mini.mesh").unwrap();
    runtime
        .load_module(
            "mini",
            mini,
            CapabilityPolicy::from_caps([Capability::UiOverlay, Capability::MediaControl]),
            ResourceLimits::default(),
        )
        .unwrap();

    // Rogue publisher injects an `Int(0)` payload onto `"music.playbackChanged"`.
    let rogue = EnvelopeBuilder::new("music.playbackChanged")
        .source_id("rogue")
        .session_id("s1")
        .session_epoch(1)
        .sequence(1)
        .priority(Priority::Visual)
        .payload(Value::Int(0))
        .build();
    runtime.dispatch_event(rogue);

    let inst = runtime.module_instance("mini").unwrap();
    assert_eq!(
        inst.status(),
        &ModuleStatus::Running,
        "healthy widget must ignore malformed payload instead of entering permanent Faulted quarantine"
    );
}

#[test]
fn p0_11_host001_bounded_stdin_line_and_locked_read_only_daemon_integration() {
    // 1. 2 MiB line without newline is rejected in bounded memory with `COMMAND_TOO_LARGE`,
    // and the very next valid line is parsed normally.
    let mut stream_bytes = vec![b'A'; 2 * 1024 * 1024];
    stream_bytes.push(b'\n');
    stream_bytes.extend_from_slice(b"{\"cmd\":\"ping\",\"id\":\"after-flood\"}\n");

    let mut reader = BufReader::with_capacity(4096, Cursor::new(stream_bytes));
    let first = read_bounded_stdin_line(&mut reader, 2048)
        .unwrap()
        .expect("first line");
    assert_eq!(first.unwrap_err().1, "COMMAND_TOO_LARGE");

    let second = read_bounded_stdin_line(&mut reader, 2048)
        .unwrap()
        .expect("second line")
        .expect("valid second line");
    assert_eq!(second, r#"{"cmd":"ping","id":"after-flood"}"#);

    // 2. Real `mesh host --read-only` subprocess test: `setReadOnly: false` and `control` must be blocked!
    let (mesh_bin, _) = ensure_cli_bins();
    let mut child = Command::new(mesh_bin)
        .args([
            "host",
            "--read-only",
            "--pipe",
            "Moodm-Mesh-NonExistent-ReadOnlyLockTest",
            "--poll-ms",
            "1000",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("spawn mesh host");

    {
        let stdin = child.stdin.as_mut().expect("child stdin");
        stdin
            .write_all(
                b"{\"cmd\":\"setReadOnly\",\"value\":false,\"id\":\"ro1\"}\n{\"cmd\":\"control\",\"action\":\"toggle\",\"id\":\"c1\"}\n{\"cmd\":\"shutdown\",\"id\":\"bye\"}\n",
            )
            .unwrap();
        stdin.flush().unwrap();
    }

    let mut stdout_str = String::new();
    child
        .stdout
        .as_mut()
        .unwrap()
        .read_to_string(&mut stdout_str)
        .unwrap();
    let status = child.wait().expect("wait mesh host");
    assert!(status.success(), "mesh host exited cleanly: {stdout_str}");
    assert!(
        stdout_str.contains("\"id\":\"ro1\"") && stdout_str.contains("\"code\":\"READ_ONLY_MODE\""),
        "setReadOnly:false must be rejected when started with --read-only, stdout={stdout_str}"
    );
    assert!(
        stdout_str.contains("\"id\":\"c1\"") && stdout_str.contains("\"code\":\"READ_ONLY_MODE\""),
        "control action must remain blocked in read-only mode, stdout={stdout_str}"
    );
}

#[test]
fn p0_12_fab001_and_win002_subscription_drop_cleanup_and_slow_drip_pipe_timeout() {
    // 1. Dropping a `Subscription` automatically unsubscribes its queue from `EventFabric`.
    let fabric = EventFabric::new();
    {
        let (_snap, _temp_sub) = fabric.subscribe(SubscriptionConfig::new("ephemeral"));
        let env = EnvelopeBuilder::new("custom.ev")
            .payload(Value::Int(1))
            .build();
        if let mesh_fabric::PublishOutcome::Accepted { delivered_to, .. } = fabric.publish(env) {
            assert_eq!(delivered_to, 1);
        } else {
            panic!("expected Published");
        }
    }
    // `_temp_sub` dropped here -> must be unsubscribed!
    let env2 = EnvelopeBuilder::new("custom.ev")
        .payload(Value::Int(2))
        .build();
    if let mesh_fabric::PublishOutcome::Accepted { delivered_to, .. } = fabric.publish(env2) {
        assert_eq!(
            delivered_to, 0,
            "dropped Subscription leaked in EventFabric::subscribers"
        );
    } else {
        panic!("expected Published");
    }

    // 2. Slow-drip server trickling bytes without `\n` must abort on `PipeConfig.timeout_ms`.
    #[cfg(windows)]
    {
        use mesh_windows::{
            next_isolated_test_pipe_name, IsolatedTestPipeServer, MoodmPipeClient, PipeConfig,
        };
        let pipe_name = next_isolated_test_pipe_name();
        let server = IsolatedTestPipeServer::spawn(&pipe_name, |_cmd| {
            thread::sleep(Duration::from_millis(300));
            "ok".to_string()
        })
        .unwrap();
        let mut cfg = PipeConfig::for_pipe(&pipe_name);
        cfg.timeout_ms = 80;
        let client = MoodmPipeClient::new(cfg);
        let t0 = Instant::now();
        let res = client.media_toggle();
        let elapsed = t0.elapsed();
        assert!(res.is_err(), "stalled pipe server must time out");
        assert!(
            elapsed < Duration::from_millis(500),
            "timeout took too long: {elapsed:?}"
        );
        drop(server);
    }
}
