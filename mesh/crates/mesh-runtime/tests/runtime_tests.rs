use std::collections::BTreeMap;
use std::sync::Arc;

use mesh_bytecode::{
    compile_source_to_bytecode, CompiledFn, CompiledHandler, CompiledModule, CompiledStateField,
    CompiledViewNode, CompiledViewProp, CompiledWidget, Instruction,
};
use mesh_core::{compute_track_id, Capability, EventEnvelope, Priority, Type, Value};
use mesh_fabric::{EnvelopeBuilder, EventFabric, SubscriptionConfig};
use mesh_runtime::{
    CapabilityPolicy, MeshRuntime, MockHostRouter, ModuleStatus, ResourceLimits, RuntimeError, Vm,
};

struct SessionSpec<'a> {
    source_id: &'a str,
    session_id: &'a str,
    epoch: i64,
    title: &'a str,
    artist: &'a str,
    album: &'a str,
    state: &'a str,
    pos_ms: i64,
    dur_ms: i64,
}

fn build_session_payload(spec: SessionSpec<'_>) -> Value {
    let mut fields = BTreeMap::new();
    fields.insert(
        "sourceId".to_string(),
        Value::String(spec.source_id.to_string()),
    );
    fields.insert(
        "sessionId".to_string(),
        Value::String(spec.session_id.to_string()),
    );
    fields.insert("sessionEpoch".to_string(), Value::Int(spec.epoch));
    fields.insert("title".to_string(), Value::String(spec.title.to_string()));
    fields.insert("artist".to_string(), Value::String(spec.artist.to_string()));
    fields.insert("album".to_string(), Value::String(spec.album.to_string()));
    fields.insert("state".to_string(), Value::String(spec.state.to_string()));
    fields.insert("positionMs".to_string(), Value::Int(spec.pos_ms));
    fields.insert("durationMs".to_string(), Value::Int(spec.dur_ms));
    fields.insert("artworkPath".to_string(), Value::String(String::new()));
    Value::record("SessionEvent", fields)
}

fn build_listen_record(session_id: &str, title: &str, artist: &str, album: &str) -> Value {
    let mut fields = BTreeMap::new();
    fields.insert(
        "sessionId".to_string(),
        Value::String(session_id.to_string()),
    );
    fields.insert(
        "trackId".to_string(),
        Value::String(compute_track_id(title, artist, album)),
    );
    fields.insert("title".to_string(), Value::String(title.to_string()));
    fields.insert("artist".to_string(), Value::String(artist.to_string()));
    fields.insert("album".to_string(), Value::String(album.to_string()));
    fields.insert("sourceId".to_string(), Value::String("Spotify".to_string()));
    fields.insert("listenedMs".to_string(), Value::Int(45_000));
    fields.insert("durationMs".to_string(), Value::Int(200_000));
    fields.insert("completed".to_string(), Value::Bool(false));
    Value::record("ListenRecord", fields)
}

fn observer_mesh_source() -> &'static str {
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
"#
}

fn mini_player_mesh_source() -> &'static str {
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

fn history_intelligence_mesh_source() -> &'static str {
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

#[test]
fn vm_executes_compiled_meshb_functions_control_flow_options_lists_and_records() {
    let src = r#"
module test.lang_features

record Pair {
    sum: Int,
    label: String
}

fn fib(n: Int) -> Int {
    if n <= 1 {
        return n
    }
    fib(n - 1) + fib(n - 2)
}

fn compute(flag: Bool, x: Int) -> Pair {
    let opt: Option<Int> = if flag { Some(x) } else { None }
    let base = unwrapOr(opt, 10)
    let xs = [1, 2, 3, base]
    let f = fib(6)
    let total = (f + len(xs)) * 2 - 1
    let msg = "len=" + toString(len(xs)) + ",flag=" + toString(isSome(opt))
    log(msg)
    Pair {
        sum: total,
        label: msg
    }
}

fn divByZero(a: Int, b: Int) -> Int {
    a / b
}
"#;

    let compiled = compile_source_to_bytecode(src, "lang_features.mesh").expect("should compile");
    let bytes = compiled.to_bytes();

    let mut vm = Vm::from_bytes(
        &bytes,
        CapabilityPolicy::empty(),
        ResourceLimits::default(),
        Arc::new(MockHostRouter::new()),
    )
    .expect("from_bytes should succeed");

    let res = vm
        .call_function("compute", &[Value::Bool(true), Value::Int(5)])
        .expect("compute should succeed");
    assert_eq!(res.get_field("sum"), Some(&Value::Int((8 + 4) * 2 - 1)));
    assert_eq!(
        res.get_field("label"),
        Some(&Value::String("len=4,flag=true".to_string()))
    );
    assert_eq!(vm.logs(), &["len=4,flag=true".to_string()]);

    let res_none = vm
        .call_function("compute", &[Value::Bool(false), Value::Int(5)])
        .expect("compute(false) should succeed");
    assert_eq!(
        res_none.get_field("label"),
        Some(&Value::String("len=4,flag=false".to_string()))
    );

    let err = vm
        .call_function("divByZero", &[Value::Int(42), Value::Int(0)])
        .expect_err("division by zero must fail");
    assert_eq!(err, RuntimeError::DivisionByZero);
}

#[test]
fn tampered_meshb_capability_bypass_is_blocked_even_if_runtime_grants_all() {
    // Craft valid `.meshb` bytes (valid SHA-256 checksum) where CallCapability invokes
    // `music.togglePlayback` WITHOUT `Capability::MediaControl` in `module.capabilities`.
    let mut crafted = CompiledModule::new("evil.tampered");
    crafted.capabilities = vec![Capability::MediaObserve]; // Missing MediaControl!
    crafted.functions.push(CompiledFn {
        name: "hijack".to_string(),
        params: Vec::new(),
        return_type: Type::Bool,
        entry_pc: 0,
        local_count: 0,
        required_capabilities: Vec::new(),
    });
    crafted.instructions = vec![
        Instruction::CallCapability {
            cap: Some(Capability::MediaControl),
            module: "music".to_string(),
            func: "togglePlayback".to_string(),
            argc: 0,
        },
        Instruction::Return,
    ];

    let bytes = crafted.to_bytes();
    let router = Arc::new(MockHostRouter::new());
    let mut vm = Vm::from_bytes(
        &bytes,
        CapabilityPolicy::all(), // Runtime grants EVERYTHING, yet manifest check must still block!
        ResourceLimits::default(),
        router.clone(),
    )
    .expect("module loads");

    let err = vm
        .call_function("hijack", &[])
        .expect_err("tampered capability invocation must be blocked");
    assert!(matches!(
        err,
        RuntimeError::CapabilityDenied {
            capability: Capability::MediaControl,
            ..
        }
    ));
    assert!(
        router.calls().is_empty(),
        "host router must never be invoked when capability is denied"
    );

    // Case 2: Attacker also strips `cap: Some(...)` to `cap: None` inside CallCapability!
    let mut spoofed = CompiledModule::new("evil.spoofed_none");
    spoofed.capabilities = vec![];
    spoofed.functions.push(CompiledFn {
        name: "spoof".to_string(),
        params: Vec::new(),
        return_type: Type::Bool,
        entry_pc: 0,
        local_count: 0,
        required_capabilities: Vec::new(),
    });
    spoofed.instructions = vec![
        Instruction::CallCapability {
            cap: None,
            module: "music".to_string(),
            func: "togglePlayback".to_string(),
            argc: 0,
        },
        Instruction::Return,
    ];
    let spoofed_bytes = spoofed.to_bytes();
    let mut vm2 = Vm::from_bytes(
        &spoofed_bytes,
        CapabilityPolicy::all(),
        ResourceLimits::default(),
        router.clone(),
    )
    .expect("spoofed module loads");

    let err2 = vm2
        .call_function("spoof", &[])
        .expect_err("spoofed cap=None for music.togglePlayback must still be blocked");
    assert!(matches!(
        err2,
        RuntimeError::CapabilityDenied {
            capability: Capability::MediaControl,
            ..
        }
    ));
    assert!(router.calls().is_empty());
}

#[test]
fn runtime_policy_denies_declared_capability_when_not_granted() {
    let src = r#"
module test.control_declared

use music
capability media.control

fn pressPlay() -> Bool {
    music.togglePlayback()
}
"#;
    let compiled = compile_source_to_bytecode(src, "control_declared.mesh").expect("compiles");
    let bytes = compiled.to_bytes();

    let router = Arc::new(MockHostRouter::new());
    // Module declared `media.control` at compile time, but runtime only grants `media.observe`.
    let mut vm = Vm::from_bytes(
        &bytes,
        CapabilityPolicy::from_caps([Capability::MediaObserve]),
        ResourceLimits::default(),
        router.clone(),
    )
    .expect("loads");

    let err = vm
        .call_function("pressPlay", &[])
        .expect_err("missing runtime grant must deny capability");
    assert!(matches!(
        err,
        RuntimeError::CapabilityDenied {
            capability: Capability::MediaControl,
            ..
        }
    ));
    assert!(router.calls().is_empty());
}

#[test]
fn widget_projection_enforces_ui_overlay_in_manifest_and_policy() {
    let widget_mod = compile_source_to_bytecode(mini_player_mesh_source(), "mini_player.mesh")
        .expect("compiles");

    // 1. Runtime policy omits `ui.overlay` -> projection and action denied.
    let fabric = Arc::new(EventFabric::new());
    let router = Arc::new(MockHostRouter::new());
    let mut runtime = MeshRuntime::new(fabric.clone(), router.clone());
    runtime
        .load_module(
            "mini",
            widget_mod.clone(),
            CapabilityPolicy::from_caps([Capability::MediaControl]),
            ResourceLimits::default(),
        )
        .expect("loads");

    let err = runtime
        .project_widget("mini", "MiniPlayer")
        .expect_err("widget projection without ui.overlay must fail");
    assert!(matches!(
        err,
        RuntimeError::CapabilityDenied {
            capability: Capability::UiOverlay,
            ..
        }
    ));

    // 2. Tampered `.meshb` has a CompiledWidget without `ui.overlay` in manifest.
    let mut tampered_widget_mod = widget_mod;
    tampered_widget_mod
        .capabilities
        .retain(|c| *c != Capability::UiOverlay);
    let tampered_bytes = tampered_widget_mod.to_bytes();

    let mut runtime2 = MeshRuntime::new(fabric, router);
    runtime2
        .load_module_bytes(
            "tampered_mini",
            &tampered_bytes,
            CapabilityPolicy::all(),
            ResourceLimits::default(),
        )
        .expect("loads");

    let err2 = runtime2
        .project_widget("tampered_mini", "MiniPlayer")
        .expect_err("widget without ui.overlay in manifest must be denied");
    assert!(matches!(
        err2,
        RuntimeError::CapabilityDenied {
            capability: Capability::UiOverlay,
            ..
        }
    ));
}

#[test]
fn resource_limits_enforce_fuel_stack_call_depth_heap_state_and_tasks() {
    let router = Arc::new(MockHostRouter::new());

    // 1. FuelExhausted on infinite loop
    let mut loop_mod = CompiledModule::new("limits.loop");
    loop_mod.functions.push(CompiledFn {
        name: "spin".into(),
        params: vec![],
        return_type: Type::Unit,
        entry_pc: 0,
        local_count: 0,
        required_capabilities: vec![],
    });
    loop_mod.instructions = vec![Instruction::Jump(0)];
    let mut vm_fuel = Vm::new(
        loop_mod,
        CapabilityPolicy::empty(),
        ResourceLimits::default().with_max_fuel(25),
        router.clone(),
    )
    .unwrap();
    assert_eq!(
        vm_fuel.call_function("spin", &[]),
        Err(RuntimeError::FuelExhausted {
            executed: 25,
            max_fuel: 25
        })
    );

    // 2. StackOverflow
    let mut stack_mod = CompiledModule::new("limits.stack");
    stack_mod.constants = vec![Value::Int(1)];
    stack_mod.functions.push(CompiledFn {
        name: "overflow".into(),
        params: vec![],
        return_type: Type::Int,
        entry_pc: 0,
        local_count: 0,
        required_capabilities: vec![],
    });
    stack_mod.instructions = vec![
        Instruction::PushConst(0),
        Instruction::Dup,
        Instruction::Dup,
        Instruction::Dup,
        Instruction::Return,
    ];
    let mut vm_stack = Vm::new(
        stack_mod,
        CapabilityPolicy::empty(),
        ResourceLimits::default().with_max_stack_depth(3),
        router.clone(),
    )
    .unwrap();
    assert!(matches!(
        vm_stack.call_function("overflow", &[]),
        Err(RuntimeError::StackOverflow { .. })
    ));

    // 3. CallDepthExceeded
    let rec_src = r#"
module limits.recursion
fn dive(n: Int) -> Int {
    if n <= 0 { return 0 }
    dive(n - 1) + 1
}
"#;
    let rec_mod = compile_source_to_bytecode(rec_src, "rec.mesh").unwrap();
    let mut vm_call = Vm::new(
        rec_mod,
        CapabilityPolicy::empty(),
        ResourceLimits::default().with_max_call_depth(4),
        router.clone(),
    )
    .unwrap();
    assert!(matches!(
        vm_call.call_function("dive", &[Value::Int(10)]),
        Err(RuntimeError::CallDepthExceeded { .. })
    ));

    // 4. MemoryLimitExceeded (heap_values via growing string concatenation)
    let mem_src = r#"
module limits.memory
fn bloat(s: String, n: Int) -> String {
    if n <= 0 { return s }
    bloat(s + s, n - 1)
}
"#;
    let mem_mod = compile_source_to_bytecode(mem_src, "mem.mesh").unwrap();
    let mut vm_mem = Vm::new(
        mem_mod,
        CapabilityPolicy::empty(),
        ResourceLimits::default().with_max_heap_values(40),
        router.clone(),
    )
    .unwrap();
    assert!(matches!(
        vm_mem.call_function("bloat", &[Value::String("x".repeat(256)), Value::Int(10)]),
        Err(RuntimeError::MemoryLimitExceeded { .. })
    ));

    // 5. MemoryLimitExceeded (state_entries)
    let mut state_mod = CompiledModule::new("limits.state");
    state_mod.constants = vec![Value::Int(1), Value::Unit];
    state_mod.functions.push(CompiledFn {
        name: "fill".into(),
        params: vec![],
        return_type: Type::Unit,
        entry_pc: 0,
        local_count: 0,
        required_capabilities: vec![],
    });
    state_mod.instructions = vec![
        Instruction::PushConst(0),
        Instruction::StoreState("a".into()),
        Instruction::PushConst(0),
        Instruction::StoreState("b".into()),
        Instruction::PushConst(0),
        Instruction::StoreState("c".into()),
        Instruction::PushConst(1),
        Instruction::Return,
    ];
    let mut vm_state = Vm::new(
        state_mod,
        CapabilityPolicy::empty(),
        ResourceLimits::default().with_max_state_entries(2),
        router.clone(),
    )
    .unwrap();
    assert!(matches!(
        vm_state.call_function("fill", &[]),
        Err(RuntimeError::MemoryLimitExceeded { .. })
    ));

    // 6. Cooperative SpawnTask / AwaitTask and TaskLimitExceeded
    let mut task_mod = CompiledModule::new("limits.tasks");
    task_mod.constants = vec![Value::Int(20), Value::Int(22)];
    task_mod.functions.push(CompiledFn {
        name: "add".into(),
        params: vec![("a".into(), Type::Int), ("b".into(), Type::Int)],
        return_type: Type::Int,
        entry_pc: 0,
        local_count: 2,
        required_capabilities: vec![],
    });
    task_mod.functions.push(CompiledFn {
        name: "spawnOne".into(),
        params: vec![],
        return_type: Type::Int,
        entry_pc: 4,
        local_count: 0,
        required_capabilities: vec![],
    });
    task_mod.functions.push(CompiledFn {
        name: "spawnMany".into(),
        params: vec![],
        return_type: Type::Int,
        entry_pc: 8,
        local_count: 0,
        required_capabilities: vec![],
    });
    task_mod.instructions = vec![
        // fn #0 add (pc 0..4)
        Instruction::LoadLocal(0),
        Instruction::LoadLocal(1),
        Instruction::Add,
        Instruction::Return,
        // fn #1 spawnOne (pc 4..8)
        Instruction::PushConst(0),
        Instruction::PushConst(1),
        Instruction::SpawnTask(0, 2),
        Instruction::AwaitTask,
        Instruction::Return,
        // wait: pc 8 is Return above; spawnMany starts at pc 9!
        Instruction::PushConst(0),
        Instruction::PushConst(1),
        Instruction::SpawnTask(0, 2),
        Instruction::Pop,
        Instruction::PushConst(0),
        Instruction::PushConst(1),
        Instruction::SpawnTask(0, 2),
        Instruction::Pop,
        Instruction::PushConst(0),
        Instruction::PushConst(1),
        Instruction::SpawnTask(0, 2),
        Instruction::Return,
    ];
    task_mod.functions[2].entry_pc = 9;

    let mut vm_tasks = Vm::new(
        task_mod,
        CapabilityPolicy::empty(),
        ResourceLimits::default().with_max_tasks(2),
        router,
    )
    .unwrap();
    assert_eq!(vm_tasks.call_function("spawnOne", &[]), Ok(Value::Int(42)));
    assert!(matches!(
        vm_tasks.call_function("spawnMany", &[]),
        Err(RuntimeError::TaskLimitExceeded {
            active: 2,
            max_tasks: 2
        })
    ));
}

#[test]
fn fault_isolation_quarantines_looping_widget_while_observer_and_history_keep_running() {
    let fabric = Arc::new(EventFabric::new());
    let router = Arc::new(MockHostRouter::new());
    let mut runtime = MeshRuntime::new(fabric.clone(), router.clone());

    let observer = compile_source_to_bytecode(observer_mesh_source(), "observer.mesh").unwrap();
    let history =
        compile_source_to_bytecode(history_intelligence_mesh_source(), "history.mesh").unwrap();

    // Rogue widget that loops infinitely whenever `music.playbackChanged` arrives.
    let mut rogue_widget = CompiledModule::new("moodm.rogue_widget");
    rogue_widget.capabilities = vec![Capability::UiOverlay];
    rogue_widget.handlers.push(CompiledHandler {
        topic: "music.playbackChanged".to_string(),
        param_name: "ev".to_string(),
        param_type: Type::Unit,
        entry_pc: 0,
        local_count: 1,
        required_capabilities: vec![],
    });
    rogue_widget.widgets.push(CompiledWidget {
        name: "RogueWidget".to_string(),
        width: 200,
        height: 80,
        x: 0,
        y: 0,
        always_on_top: false,
        state_fields: vec![CompiledStateField {
            name: "title".to_string(),
            ty: Type::String,
            default_pc: 1,
            local_count: 0,
        }],
        view: vec![CompiledViewNode {
            kind: "text".to_string(),
            props: vec![CompiledViewProp {
                name: "value".to_string(),
                expr_pc: 1,
                local_count: 0,
            }],
            action: None,
            children: vec![],
        }],
    });
    rogue_widget.constants = vec![Value::String("Rogue".to_string())];
    rogue_widget.instructions = vec![
        Instruction::Jump(0), // infinite loop in handler!
        Instruction::PushConst(0),
        Instruction::Return,
    ];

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
            "rogue_widget",
            rogue_widget,
            CapabilityPolicy::from_caps([Capability::UiOverlay]),
            ResourceLimits::default().with_max_fuel(50),
        )
        .unwrap();
    runtime
        .load_module(
            "history",
            history,
            CapabilityPolicy::from_caps([
                Capability::HistoryWrite,
                Capability::AnalysisRead,
                Capability::LyricsRead,
            ]),
            ResourceLimits::default(),
        )
        .unwrap();

    // Subscribe externally to verify observer & history emitted events keep flowing.
    let (_, pulse_sub) = fabric.subscribe(
        SubscriptionConfig::new("test_pulse_listener")
            .with_topics(["music.playbackChanged", "intelligence.pulseUpdated"]),
    );

    // 1. Dispatch windows.sessionChanged -> observer emits music.playbackChanged -> rogue_widget faults!
    let ev1 = EnvelopeBuilder::new("windows.sessionChanged")
        .source_id("Spotify")
        .session_id("sess-1")
        .session_epoch(1)
        .sequence(1)
        .priority(Priority::Visual)
        .payload(build_session_payload(SessionSpec {
            source_id: "Spotify",
            session_id: "sess-1",
            epoch: 1,
            title: "Midnight City",
            artist: "M83",
            album: "Hurry Up, We're Dreaming",
            state: "Playing",
            pos_ms: 12_000,
            dur_ms: 243_000,
        }))
        .build();
    let r1 = runtime.dispatch_event(ev1);
    assert_eq!(r1.step_report.faults_recorded, 1);

    assert_eq!(
        runtime.module_status("observer"),
        Some(&ModuleStatus::Running)
    );
    assert_eq!(
        runtime.module_status("history"),
        Some(&ModuleStatus::Running)
    );
    assert!(matches!(
        runtime.module_status("rogue_widget"),
        Some(ModuleStatus::Faulted(RuntimeError::FuelExhausted {
            executed: 50,
            max_fuel: 50
        }))
    ));
    assert_eq!(runtime.fault_records().len(), 1);
    assert_eq!(runtime.fault_records()[0].module_id, "rogue_widget");

    // 2. Dispatch music.listenQualified AND a second windows.sessionChanged ->
    //    quarantined rogue_widget stays Faulted, while observer and history process normally!
    let ev2 = EnvelopeBuilder::new("music.listenQualified")
        .source_id("Spotify")
        .session_id("sess-1")
        .session_epoch(1)
        .sequence(2)
        .priority(Priority::Background)
        .payload(build_listen_record(
            "sess-1",
            "Midnight City",
            "M83",
            "Hurry Up, We're Dreaming",
        ))
        .build();
    runtime.dispatch_event(ev2);

    let ev3 = EnvelopeBuilder::new("windows.sessionChanged")
        .source_id("Apple Music")
        .session_id("sess-2")
        .session_epoch(2)
        .sequence(1)
        .priority(Priority::Visual)
        .payload(build_session_payload(SessionSpec {
            source_id: "Apple Music",
            session_id: "sess-2",
            epoch: 2,
            title: "Starboy",
            artist: "The Weeknd",
            album: "Starboy",
            state: "Playing",
            pos_ms: 1_000,
            dur_ms: 230_000,
        }))
        .build();
    runtime.dispatch_event(ev3);

    assert_eq!(
        runtime
            .module_state("observer")
            .and_then(|s| s.get("activeSource")),
        Some(&Value::String("none".to_string()))
    );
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
    assert_eq!(runtime.fault_records().len(), 1);

    let calls = router.calls();
    assert!(calls
        .iter()
        .any(|c| c.module == "intelligence" && c.func == "recordListen"));
    assert!(calls
        .iter()
        .any(|c| c.module == "intelligence" && c.func == "queryPulse"));

    let emitted = pulse_sub.drain_all();
    let emitted_topics: Vec<String> = emitted.iter().map(|e| e.topic.clone()).collect();
    assert!(emitted_topics.contains(&"music.playbackChanged".to_string()));
    assert!(emitted_topics.contains(&"intelligence.pulseUpdated".to_string()));
    assert!(emitted
        .iter()
        .any(|e| e.topic == "music.playbackChanged" && e.source_id == "Apple Music"));
}

#[test]
fn declarative_widget_projection_reactive_updates_and_button_action_capability_routing() {
    let fabric = Arc::new(EventFabric::new());
    let router = Arc::new(MockHostRouter::new());
    let mut runtime = MeshRuntime::new(fabric.clone(), router.clone());

    let observer_bytes = compile_source_to_bytecode(observer_mesh_source(), "observer.mesh")
        .unwrap()
        .to_bytes();
    let widget_bytes = compile_source_to_bytecode(mini_player_mesh_source(), "mini_player.mesh")
        .unwrap()
        .to_bytes();

    runtime
        .load_module_bytes(
            "observer",
            &observer_bytes,
            CapabilityPolicy::from_caps([Capability::MediaObserve]),
            ResourceLimits::default(),
        )
        .unwrap();
    runtime
        .load_module_bytes(
            "mini_player",
            &widget_bytes,
            CapabilityPolicy::from_caps([Capability::UiOverlay, Capability::MediaControl]),
            ResourceLimits::default(),
        )
        .unwrap();

    // 1. Initial widget projection defaults
    let initial = runtime
        .project_widget("mini_player", "MiniPlayer")
        .expect("initial widget projection");
    assert_eq!(initial.name, "MiniPlayer");
    assert_eq!(initial.size, (320, 120));
    assert_eq!(initial.position, (24, 24));
    assert!(initial.always_on_top);
    assert!(initial.visible);
    assert_eq!(initial.find_text_by_role("title"), Some("No track"));
    assert_eq!(initial.find_text_by_role("subtitle"), Some(""));
    assert_eq!(initial.state.get("playing"), Some(&Value::Bool(false)));
    assert!(initial
        .find_button("Play/Pause")
        .map(|b| b.has_action)
        .unwrap_or(false));

    // 2. External playback change flows: windows.sessionChanged -> observer -> music.playbackChanged -> MiniPlayer
    let session_ev = EnvelopeBuilder::new("windows.sessionChanged")
        .source_id("Spotify")
        .session_id("sess-spotify")
        .session_epoch(1)
        .sequence(1)
        .priority(Priority::Visual)
        .payload(build_session_payload(SessionSpec {
            source_id: "Spotify",
            session_id: "sess-spotify",
            epoch: 1,
            title: "Midnight City",
            artist: "M83",
            album: "Hurry Up, We're Dreaming",
            state: "Playing",
            pos_ms: 31_000,
            dur_ms: 243_000,
        }))
        .build();
    runtime.dispatch_event(session_ev);

    let updated = runtime
        .project_widget("mini_player", "MiniPlayer")
        .expect("updated widget projection");
    assert_eq!(updated.find_text_by_role("title"), Some("Midnight City"));
    assert_eq!(updated.find_text_by_role("subtitle"), Some("M83"));
    assert_eq!(updated.state.get("playing"), Some(&Value::Bool(true)));
    assert!(router
        .calls()
        .iter()
        .any(|c| c.module == "widgets" && c.func == "render"));

    // 3. Trigger Play/Pause button action -> routed through `media.control`
    router.clear_calls();
    let after_btn = runtime
        .trigger_widget_action("mini_player", "MiniPlayer", "Play/Pause")
        .expect("button action should succeed");
    assert_eq!(after_btn.find_text_by_role("title"), Some("Midnight City"));

    let btn_calls = router.calls();
    assert_eq!(btn_calls.len(), 1);
    assert_eq!(btn_calls[0].cap, Some(Capability::MediaControl));
    assert_eq!(btn_calls[0].module, "music");
    assert_eq!(btn_calls[0].func, "togglePlayback");

    // 4. Confirmed state arrives (Apple Music / Paused) -> widget reflects new state
    let paused_ev: EventEnvelope = EnvelopeBuilder::new("windows.sessionChanged")
        .source_id("Apple Music")
        .session_id("sess-apple")
        .session_epoch(2)
        .sequence(1)
        .priority(Priority::Control)
        .payload(build_session_payload(SessionSpec {
            source_id: "Apple Music",
            session_id: "sess-apple",
            epoch: 2,
            title: "Nightcall",
            artist: "Kavinsky",
            album: "OutRun",
            state: "Paused",
            pos_ms: 5_000,
            dur_ms: 258_000,
        }))
        .build();
    runtime.dispatch_event(paused_ev);

    let paused_proj = runtime
        .latest_widget_projection("mini_player", "MiniPlayer")
        .expect("latest projection cached after handler");
    assert_eq!(paused_proj.find_text_by_role("title"), Some("Nightcall"));
    assert_eq!(paused_proj.find_text_by_role("subtitle"), Some("Kavinsky"));
    assert_eq!(paused_proj.state.get("playing"), Some(&Value::Bool(false)));

    // 5. Widget without `media.control` cannot trigger Play/Pause button
    let mut runtime_no_ctrl = MeshRuntime::new(Arc::new(EventFabric::new()), router.clone());
    runtime_no_ctrl
        .load_module_bytes(
            "mini_readonly",
            &widget_bytes,
            CapabilityPolicy::from_caps([Capability::UiOverlay]),
            ResourceLimits::default(),
        )
        .unwrap();
    router.clear_calls();
    let denied = runtime_no_ctrl
        .trigger_widget_action("mini_readonly", "MiniPlayer", "Play/Pause")
        .expect_err("Play/Pause without media.control grant must fail");
    assert!(matches!(
        denied,
        RuntimeError::CapabilityDenied {
            capability: Capability::MediaControl,
            ..
        }
    ));
    assert!(router.calls().is_empty());
    assert!(matches!(
        runtime_no_ctrl.module_status("mini_readonly"),
        Some(ModuleStatus::Faulted(RuntimeError::CapabilityDenied {
            capability: Capability::MediaControl,
            ..
        }))
    ));
}

#[test]
fn fault_isolation_handles_div_zero_and_capability_faults_and_allows_recovery() {
    let fabric = Arc::new(EventFabric::new());
    let router = Arc::new(MockHostRouter::new());
    let mut runtime = MeshRuntime::new(fabric.clone(), router.clone());

    let observer = compile_source_to_bytecode(observer_mesh_source(), "observer.mesh").unwrap();

    // Faulty module that divides by zero when `music.playbackChanged` arrives.
    let mut div_fault = CompiledModule::new("fault.div_zero");
    div_fault.constants = vec![Value::Int(1), Value::Int(0)];
    div_fault.handlers.push(CompiledHandler {
        topic: "music.playbackChanged".to_string(),
        param_name: "ev".to_string(),
        param_type: Type::Unit,
        entry_pc: 0,
        local_count: 1,
        required_capabilities: vec![],
    });
    div_fault.instructions = vec![
        Instruction::PushConst(0),
        Instruction::PushConst(1),
        Instruction::Div,
        Instruction::Return,
    ];

    // Faulty module that invokes undeclared capability when `music.playbackChanged` arrives.
    let mut cap_fault = CompiledModule::new("fault.cap_denied");
    cap_fault.handlers.push(CompiledHandler {
        topic: "music.playbackChanged".to_string(),
        param_name: "ev".to_string(),
        param_type: Type::Unit,
        entry_pc: 0,
        local_count: 1,
        required_capabilities: vec![],
    });
    cap_fault.instructions = vec![
        Instruction::CallCapability {
            cap: Some(Capability::HistoryWrite),
            module: "intelligence".to_string(),
            func: "recordListen".to_string(),
            argc: 0,
        },
        Instruction::Return,
    ];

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
            "div_fault",
            div_fault,
            CapabilityPolicy::empty(),
            ResourceLimits::default(),
        )
        .unwrap();
    runtime
        .load_module(
            "cap_fault",
            cap_fault,
            CapabilityPolicy::all(),
            ResourceLimits::default(),
        )
        .unwrap();

    let ev = EnvelopeBuilder::new("windows.sessionChanged")
        .source_id("Spotify")
        .session_id("sess-1")
        .session_epoch(1)
        .sequence(1)
        .priority(Priority::Visual)
        .payload(build_session_payload(SessionSpec {
            source_id: "Spotify",
            session_id: "sess-1",
            epoch: 1,
            title: "Track A",
            artist: "Artist A",
            album: "Album A",
            state: "Playing",
            pos_ms: 0,
            dur_ms: 180_000,
        }))
        .build();

    let rep = runtime.dispatch_event(ev);
    assert_eq!(rep.step_report.faults_recorded, 2);
    assert_eq!(
        runtime.module_status("observer"),
        Some(&ModuleStatus::Running)
    );
    assert_eq!(
        runtime.module_status("div_fault"),
        Some(&ModuleStatus::Faulted(RuntimeError::DivisionByZero))
    );
    assert!(matches!(
        runtime.module_status("cap_fault"),
        Some(ModuleStatus::Faulted(RuntimeError::CapabilityDenied {
            capability: Capability::HistoryWrite,
            ..
        }))
    ));

    // Quarantined modules reject direct calls until explicitly reset
    assert!(matches!(
        runtime.project_widget("div_fault", "Any"),
        Err(RuntimeError::ModuleFaulted { .. })
    ));
    runtime.reset_faulted_module("div_fault").unwrap();
    assert_eq!(
        runtime.module_status("div_fault"),
        Some(&ModuleStatus::Running)
    );
}

#[test]
fn widget_visibility_snapshot_conversion_and_corrupt_meshb_rejection() {
    let src = r#"
module test.widget_vis

use widgets
capability ui.overlay

widget MiniHud {
    size: (240, 80),
    position: (10, 10),
    alwaysOnTop: false,
    state {
        title: String = "Idle",
        artist: String = "None",
        playing: Bool = false
    }
    view {
        text(value: state.title, role: "title")
        text(value: state.artist, role: "subtitle")
    }
}

on ui.hide(flag: Bool) {
    widgets.setVisible("MiniHud", flag)
}
"#;

    let compiled = compile_source_to_bytecode(src, "widget_vis.mesh").unwrap();
    let mut bytes = compiled.to_bytes();

    // Corrupt checksum byte and verify load_module_bytes rejects cleanly.
    let mut bad_bytes = bytes.clone();
    let last = bad_bytes.len() - 1;
    bad_bytes[last] ^= 0xFF;

    let fabric = Arc::new(EventFabric::new());
    let mut runtime = MeshRuntime::with_noop(fabric.clone());
    assert!(matches!(
        runtime.load_module_bytes(
            "bad",
            &bad_bytes,
            CapabilityPolicy::all(),
            ResourceLimits::default()
        ),
        Err(RuntimeError::CodecError(_))
    ));

    // Valid bytes load and support visibility toggling + WidgetSnapshot value projection
    runtime
        .load_module_bytes(
            "hud",
            &bytes,
            CapabilityPolicy::from_caps([Capability::UiOverlay]),
            ResourceLimits::default(),
        )
        .unwrap();

    let proj1 = runtime.project_widget("hud", "MiniHud").unwrap();
    assert!(proj1.visible);
    assert!(!proj1.always_on_top);
    let snap = proj1.to_snapshot_value();
    assert_eq!(
        snap.get_field("name"),
        Some(&Value::String("MiniHud".into()))
    );
    assert_eq!(snap.get_field("title"), Some(&Value::String("Idle".into())));

    let hide_ev = EnvelopeBuilder::new("ui.hide")
        .priority(Priority::Visual)
        .payload(Value::Bool(false))
        .build();
    runtime.dispatch_event(hide_ev);

    let proj2 = runtime.latest_widget_projection("hud", "MiniHud").unwrap();
    assert!(!proj2.visible);

    // Also verify corrupted magic header fails
    bytes[0] = b'X';
    assert!(matches!(
        Vm::from_bytes(
            &bytes,
            CapabilityPolicy::all(),
            ResourceLimits::default(),
            Arc::new(MockHostRouter::new())
        ),
        Err(RuntimeError::CodecError(_))
    ));
}

#[test]
fn emit_event_extracts_envelope_metadata_preserves_ticks_and_flushes_handlers() {
    let src = r#"
module test.emit_meta
use music
capability media.observe

on music.positionTick(t: PositionTick) {
    log("tick:" + toString(t.positionMs))
}

on music.playbackChanged(ev: PlaybackEvent) {
    log("pb:" + ev.sourceId + ":" + toString(ev.sessionEpoch))
}

fn main() {
    emit music.positionTick(PositionTick { sessionId: "s1", positionMs: 100, durationMs: 1000 })
    emit music.positionTick(PositionTick { sessionId: "s1", positionMs: 200, durationMs: 1000 })
    emit music.positionTick(PositionTick { sessionId: "s1", positionMs: 300, durationMs: 1000 })

    let t = Track { id: "T1", title: "Song", artist: "Artist", album: "Alb", durationMs: 1000 }
    emit music.playbackChanged(PlaybackEvent {
        sourceId: "Spotify", sessionId: "s1", sessionEpoch: 5, track: t,
        state: "Playing", positionMs: 100, durationMs: 1000, rate: 1.0
    })
    emit music.playbackChanged(PlaybackEvent {
        sourceId: "Spotify", sessionId: "s1", sessionEpoch: 3, track: t,
        state: "Playing", positionMs: 50, durationMs: 1000, rate: 1.0
    })
}
"#;
    let compiled = compile_source_to_bytecode(src, "emit_meta.mesh").unwrap();
    let fabric = Arc::new(EventFabric::new());
    let mut runtime = MeshRuntime::with_noop(fabric.clone());
    runtime
        .load_module(
            "m",
            compiled,
            CapabilityPolicy::from_caps([Capability::MediaObserve]),
            ResourceLimits::default(),
        )
        .unwrap();

    runtime.call_module_function("m", "main", &[]).unwrap();
    let logs = runtime.module_instance("m").unwrap().vm().logs();
    assert_eq!(
        logs,
        &[
            "tick:100".to_string(),
            "tick:200".to_string(),
            "tick:300".to_string(),
            "pb:Spotify:5".to_string(),
        ]
    );
    assert_eq!(fabric.active_epoch(), 5);
    assert_eq!(fabric.stats().rejected_stale_epoch_count, 1);
}
