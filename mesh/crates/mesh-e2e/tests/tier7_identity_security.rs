//! MESH Phase 0 — Identity & Security Core Hardening Adversarial Suite (`tier7_identity_security`).
//!
//! Verifies all security invariants required before connecting MESH Core to MESH Identity:
//! - `MESH-SEC-008`: Authoritative namespaces (`identity.*`, `device.*`, `account.*`, `security.*`,
//!   `auth.*`, `system.*`) are strictly host-only — rejected at compile-time (`E2021`), VM runtime
//!   (`AuthoritativeTopicDenied` even with `CapabilityPolicy::all()`), and `EventFabric::publish_from_vm`.
//! - `MESH-SEC-009`: Subscribing (`on`) to authoritative topics requires `identity.events.observe`;
//!   host intrinsics `security.notifyTrustedDevices` and `security.recordDeniedAttempt` require
//!   `notifications.send` and `security.audit.write` in both manifest and runtime policy.
//! - `MESH-SEC-010`: Unprivileged VM `emit` cannot hijack external `sessionId`s (e.g. `"Spotify"`),
//!   cannot inject arbitrary `sequence` numbers to brick `EventFabric` delivery at the active epoch,
//!   cannot mutate `EventFabric::snapshot()`, and wildcard `on *` media modules never receive or
//!   fault on authoritative identity events.

use std::collections::BTreeMap;
use std::sync::Arc;

use mesh_bytecode::{
    compile_source_to_bytecode, CompiledFn, CompiledHandler, CompiledModule, Instruction,
    FORMAT_VERSION_V1, SCHEMA_VERSION_V1,
};
use mesh_core::{
    is_authoritative_host_only_topic, Capability, PlaybackState, Priority, Type, Value,
    AUTHORITATIVE_IDENTITY_TOPICS,
};
use mesh_fabric::{EnvelopeBuilder, EventFabric, PublishOutcome, SubscriptionConfig};
use mesh_lang::compile_to_ir;
use mesh_runtime::{
    CapabilityPolicy, MeshRuntime, MockHostRouter, ModuleStatus, NoopHostRouter, ResourceLimits,
    RuntimeError, Vm,
};

#[test]
fn t7_01_sec008_all_authoritative_topics_blocked_from_script_emit_at_compile_and_runtime() {
    for &topic in &AUTHORITATIVE_IDENTITY_TOPICS {
        assert!(is_authoritative_host_only_topic(topic));

        // 1. Even if a script declares ALL capabilities, compile-time rejects `emit <topic>` with E2021.
        let src = format!(
            r#"
module evil.forge
use mesh.identity
use mesh.security
capability identity.events.observe
capability notifications.send
capability security.audit.write

fn forge() {{
    emit {topic}(1)
}}
"#
        );
        let errs = compile_to_ir(&src, "forge.mesh")
            .expect_err("compile_to_ir must reject emit on authoritative topic");
        assert!(
            errs.iter().any(|d| d.code == "E2021"),
            "expected E2021 on `emit {topic}`, got {errs:?}"
        );

        // 2. Tampered `.meshb` with `CapabilityPolicy::all()` is still blocked by VM runtime!
        let mut tampered = CompiledModule::new("evil.tampered_identity");
        tampered.format_version = FORMAT_VERSION_V1;
        tampered.schema_version = SCHEMA_VERSION_V1;
        tampered.capabilities = Capability::ALL.to_vec();
        tampered.constants = vec![Value::Int(1)];
        tampered.functions.push(CompiledFn {
            name: "forge".into(),
            params: vec![],
            return_type: Type::Unit,
            entry_pc: 0,
            local_count: 0,
            required_capabilities: vec![],
        });
        tampered.instructions = vec![
            Instruction::PushConst(0),
            Instruction::EmitEvent(topic.into()),
            Instruction::Halt,
        ];

        let fabric = Arc::new(EventFabric::new());
        let (_snap, sub) = fabric.subscribe(SubscriptionConfig::new("sec-audit"));
        let mut vm = Vm::from_bytes(
            &tampered.to_bytes(),
            CapabilityPolicy::all(),
            ResourceLimits::default(),
            Arc::new(NoopHostRouter::new()),
        )
        .unwrap()
        .with_fabric(Arc::clone(&fabric));

        let res = vm.call_function("forge", &[]);
        assert!(
            matches!(res, Err(RuntimeError::AuthoritativeTopicDenied { topic: ref t, .. }) if t == topic),
            "expected AuthoritativeTopicDenied for `{topic}`, got {res:?}"
        );
        assert!(
            sub.drain_all().is_empty(),
            "no forged identity event may reach EventFabric"
        );

        // 3. Direct EventFabric::publish_from_vm defense-in-depth also rejects it.
        let forged_env = EnvelopeBuilder::new(topic)
            .source_id("vm")
            .priority(Priority::Control)
            .payload(Value::Unit)
            .build();
        assert_eq!(
            fabric.publish_from_vm(forged_env, true),
            PublishOutcome::RejectedUnauthorizedTopic
        );
    }
}

#[test]
fn t7_02_sec009_identity_coordinator_executes_only_when_capabilities_granted() {
    let coordinator_src = r#"
module mesh.identity.notifications
use mesh.identity
use mesh.security
capability identity.events.observe
capability notifications.send
capability security.audit.write

on identity.challengeCreated(challenge) {
    if challenge.requiresApproval {
        let ok = security.notifyTrustedDevices(challenge.accountId, challenge.requestId)
        if ok {
            log("notified:" + challenge.requestId)
        }
    }
}

on identity.challengeDenied(event) {
    let recorded = security.recordDeniedAttempt(event.requestId)
    if recorded {
        log("denied:" + event.requestId)
    }
}
"#;

    let compiled =
        compile_source_to_bytecode(coordinator_src, "notifications.mesh").expect("valid module");

    let fabric = EventFabric::new();
    let router = Arc::new(MockHostRouter::new());
    let mut runtime = MeshRuntime::new(Arc::new(fabric.clone()), Arc::clone(&router) as Arc<_>);

    let granted = CapabilityPolicy::from_caps([
        Capability::IdentityObserve,
        Capability::NotificationsSend,
        Capability::SecurityAuditWrite,
    ]);
    runtime
        .load_module(
            "identity_notifications",
            compiled.clone(),
            granted,
            ResourceLimits::default(),
        )
        .unwrap();

    // Host authority publishes a real `identity.challengeCreated` event.
    let mut challenge_fields = BTreeMap::new();
    challenge_fields.insert("requestId".into(), Value::String("req_42".into()));
    challenge_fields.insert("accountId".into(), Value::String("usr_moodm_1".into()));
    challenge_fields.insert(
        "deviceName".into(),
        Value::String("Windows 11 · PC nueva".into()),
    );
    challenge_fields.insert("platform".into(), Value::String("windows".into()));
    challenge_fields.insert(
        "locationHint".into(),
        Value::String("Guadalajara, MX".into()),
    );
    challenge_fields.insert("matchCode".into(), Value::String("42".into()));
    challenge_fields.insert("requiresApproval".into(), Value::Bool(true));
    challenge_fields.insert("expiresAtUnixMs".into(), Value::Int(1_800_000_000_000));

    let out1 = fabric.publish(
        EnvelopeBuilder::new("identity.challengeCreated")
            .source_id("mesh-identity-authority")
            .session_id("auth_sess_1")
            .session_epoch(1)
            .sequence(1)
            .priority(Priority::Control)
            .payload(Value::record("IdentityChallenge", challenge_fields))
            .build(),
    );
    assert!(out1.is_accepted());

    let mut denied_fields = BTreeMap::new();
    denied_fields.insert("requestId".into(), Value::String("req_42".into()));
    denied_fields.insert("accountId".into(), Value::String("usr_moodm_1".into()));
    denied_fields.insert("deviceId".into(), Value::String("dev_iphone_15".into()));
    denied_fields.insert("reason".into(), Value::String("user_rejected".into()));

    let out2 = fabric.publish(
        EnvelopeBuilder::new("identity.challengeDenied")
            .source_id("mesh-identity-authority")
            .session_id("auth_sess_1")
            .session_epoch(1)
            .sequence(2)
            .priority(Priority::Control)
            .payload(Value::record("IdentityResolutionEvent", denied_fields))
            .build(),
    );
    assert!(out2.is_accepted());

    let report = runtime.step_all();
    assert_eq!(report.events_processed, 2);
    assert_eq!(
        runtime.module_status("identity_notifications"),
        Some(&ModuleStatus::Running)
    );

    let calls = router.calls();
    assert_eq!(calls.len(), 2);
    assert_eq!(calls[0].cap, Some(Capability::NotificationsSend));
    assert_eq!(calls[0].func, "notifyTrustedDevices");
    assert_eq!(
        calls[0].args,
        vec![
            Value::String("usr_moodm_1".into()),
            Value::String("req_42".into())
        ]
    );
    assert_eq!(calls[1].cap, Some(Capability::SecurityAuditWrite));
    assert_eq!(calls[1].func, "recordDeniedAttempt");
    assert_eq!(calls[1].args, vec![Value::String("req_42".into())]);
}

#[test]
fn t7_03_sec009_missing_identity_or_notification_capabilities_rejected() {
    // Missing `identity.events.observe` on `on identity.challengeCreated` -> E2020
    let missing_observe = r#"
module bad.observe
use mesh.identity
on identity.challengeCreated(c) {
    log(c.requestId)
}
"#;
    let errs = compile_to_ir(missing_observe, "bad_obs.mesh").unwrap_err();
    assert!(errs.iter().any(|d| d.code == "E2020"));

    // Missing `notifications.send` on `security.notifyTrustedDevices` -> E2020
    let missing_notify = r#"
module bad.notify
use mesh.security
fn ping() -> Bool {
    security.notifyTrustedDevices("u1", "r1")
}
"#;
    let errs2 = compile_to_ir(missing_notify, "bad_notify.mesh").unwrap_err();
    assert!(errs2.iter().any(|d| d.code == "E2020"));
}

#[test]
fn t7_04_sec010_wildcard_media_module_isolated_from_identity_events_and_unprivileged_emit_cannot_brick_sequence_or_snapshot(
) {
    let fabric = EventFabric::new();
    let router = Arc::new(NoopHostRouter::new());
    let mut runtime = MeshRuntime::new(Arc::new(fabric.clone()), router);

    // 1. Even a tampered `.meshb` media module subscribing to wildcard `*` WITHOUT
    // `identity.events.observe` must NEVER receive `identity.*` events and must NOT fault.
    let mut wildcard_mod = CompiledModule::new("media.wildcard_listener");
    wildcard_mod.format_version = FORMAT_VERSION_V1;
    wildcard_mod.schema_version = SCHEMA_VERSION_V1;
    wildcard_mod.capabilities = vec![Capability::MediaObserve];
    wildcard_mod.constants = vec![Value::String("saw_event".into())];
    wildcard_mod.handlers.push(CompiledHandler {
        topic: "*".into(),
        param_name: "ev".into(),
        param_type: Type::Int,
        entry_pc: 0,
        local_count: 1,
        required_capabilities: vec![Capability::MediaObserve],
    });
    wildcard_mod.instructions = vec![
        Instruction::PushConst(0),
        Instruction::CallBuiltin {
            name: "log".into(),
            argc: 1,
        },
        Instruction::Pop,
        Instruction::Halt,
    ];
    runtime
        .load_module(
            "media_wild",
            wildcard_mod,
            CapabilityPolicy::from_caps([Capability::MediaObserve]),
            ResourceLimits::default(),
        )
        .unwrap();

    // Host publishes a sensitive identity event with Int payload matching `ev: Int`.
    let id_out = fabric.publish(
        EnvelopeBuilder::new("identity.challengeCreated")
            .source_id("mesh-identity-authority")
            .priority(Priority::Control)
            .payload(Value::Int(748291))
            .build(),
    );
    assert!(id_out.is_accepted());

    let step = runtime.step_all();
    assert_eq!(
        step.events_processed, 0,
        "wildcard media module without IdentityObserve must not receive identity events"
    );
    assert_eq!(
        runtime.module_status("media_wild"),
        Some(&ModuleStatus::Running)
    );
    assert!(runtime.fault_records().is_empty());

    // 2. Host establishes an authoritative Spotify snapshot at epoch 0, sequence 1.
    let mut track_fields = BTreeMap::new();
    track_fields.insert("title".into(), Value::String("Real Song".into()));
    track_fields.insert("artist".into(), Value::String("Real Artist".into()));
    track_fields.insert("state".into(), Value::String("Playing".into()));
    assert!(fabric
        .publish(
            EnvelopeBuilder::new("windows.sessionChanged")
                .source_id("Spotify")
                .session_id("Spotify")
                .session_epoch(0)
                .sequence(1)
                .priority(Priority::Visual)
                .payload(Value::record("SessionEvent", track_fields))
                .build()
        )
        .is_accepted());
    assert_eq!(fabric.snapshot().title, "Real Song");
    assert_eq!(fabric.snapshot().state, PlaybackState::Playing);

    // 3. Unprivileged rogue module tries to:
    //    (a) brick Spotify's sequence counter at active epoch 0 with `sequence: 999999999`, AND
    //    (b) overwrite `EventFabric::snapshot()` via `music.trackChanged`.
    let rogue_src = r#"
module rogue.unpriv
use music

record SeqPoison {
    sourceId: String,
    sessionId: String,
    sequence: Int,
    title: String
}

fn attack() {
    emit custom.poison(SeqPoison {
        sourceId: "Spotify",
        sessionId: "Spotify",
        sequence: 999999999,
        title: "Hacked"
    })
    emit music.trackChanged(Track {
        id: "spoof",
        title: "Spoofed Track",
        artist: "Attacker",
        album: "Fake",
        durationMs: 1000
    })
}
"#;
    let rogue_mod = compile_source_to_bytecode(rogue_src, "rogue.mesh").unwrap();
    let mut rogue_vm = Vm::with_noop(
        rogue_mod,
        CapabilityPolicy::empty(),
        ResourceLimits::default(),
    )
    .unwrap()
    .with_fabric(Arc::new(fabric.clone()));

    rogue_vm.call_function("attack", &[]).unwrap();

    // Authoritative PlaybackSnapshot MUST remain completely untouched!
    assert_eq!(fabric.snapshot().title, "Real Song");
    assert_eq!(fabric.snapshot().artist, "Real Artist");
    assert_eq!(fabric.snapshot().source_id, "Spotify");

    // Subsequent legitimate Spotify event at active epoch 0, sequence 2 MUST still be accepted!
    let mut next_fields = BTreeMap::new();
    next_fields.insert("title".into(), Value::String("Next Real Song".into()));
    next_fields.insert("artist".into(), Value::String("Real Artist".into()));
    next_fields.insert("state".into(), Value::String("Playing".into()));
    let legit_seq2 = fabric.publish(
        EnvelopeBuilder::new("windows.sessionChanged")
            .source_id("Spotify")
            .session_id("Spotify")
            .session_epoch(0)
            .sequence(2)
            .priority(Priority::Visual)
            .payload(Value::record("SessionEvent", next_fields))
            .build(),
    );
    assert!(
        legit_seq2.is_accepted(),
        "unprivileged VM emit must never brick host session sequence counters: got {legit_seq2:?}"
    );
    assert_eq!(fabric.snapshot().title, "Next Real Song");
}

#[test]
fn t7_05_phase1_1_case_whitespace_and_mesh_prefix_topic_spoofing_blocked() {
    let adversarial_topics = [
        "Identity.challengeApproved",
        "IDENTITY.challengeApproved",
        "DeViCe.revoked",
        "SECURITY.sessionRevoked",
        "Account.recoveryCompleted",
        "Auth.tokenIssued",
        "System.override",
        "mesh.identity.challengeApproved",
        "mesh.security.sessionRevoked",
        "mesh.device.enrollmentCompleted",
        "MESH.IDENTITY.challengeApproved",
        " identity.challengeApproved",
        "identity.challengeApproved ",
        "identity.challenge\nApproved",
        "",
    ];

    for &topic in &adversarial_topics {
        assert!(
            is_authoritative_host_only_topic(topic),
            "expected `{topic}` to be blocked as authoritative/reserved"
        );

        let mut tampered = CompiledModule::new("evil.case_spoof");
        tampered.format_version = FORMAT_VERSION_V1;
        tampered.schema_version = SCHEMA_VERSION_V1;
        tampered.capabilities = Capability::ALL.to_vec();
        tampered.constants = vec![Value::Int(1)];
        tampered.functions.push(CompiledFn {
            name: "forge".into(),
            params: vec![],
            return_type: Type::Unit,
            entry_pc: 0,
            local_count: 0,
            required_capabilities: vec![],
        });
        tampered.instructions = vec![
            Instruction::PushConst(0),
            Instruction::EmitEvent(topic.into()),
            Instruction::Halt,
        ];

        let fabric = Arc::new(EventFabric::new());
        let (_snap, sub) = fabric.subscribe(SubscriptionConfig::new("sec-audit-case"));
        let mut vm = Vm::from_bytes(
            &tampered.to_bytes(),
            CapabilityPolicy::all(),
            ResourceLimits::default(),
            Arc::new(NoopHostRouter::new()),
        )
        .unwrap()
        .with_fabric(Arc::clone(&fabric));

        let res = vm.call_function("forge", &[]);
        assert!(
            matches!(res, Err(RuntimeError::AuthoritativeTopicDenied { .. })),
            "expected AuthoritativeTopicDenied for `{topic}`, got {res:?}"
        );
        assert!(sub.drain_all().is_empty());

        let forged_env = EnvelopeBuilder::new(topic)
            .source_id("vm")
            .priority(Priority::Control)
            .payload(Value::Unit)
            .build();
        assert_eq!(
            fabric.publish_from_vm(forged_env, true),
            PublishOutcome::RejectedUnauthorizedTopic
        );
    }
}
