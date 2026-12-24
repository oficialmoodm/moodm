use std::collections::{BTreeMap, HashSet};
use std::thread;
use std::time::{Duration, Instant};

use mesh_core::{compute_track_id, EventEnvelope, PlaybackState, Priority, Value};
use mesh_fabric::{
    CircuitBreakerConfig, CircuitState, EnvelopeBuilder, EventFabric, FabricConfig, PublishOutcome,
    SubscriptionConfig, TOPIC_MUSIC_LISTEN_QUALIFIED, TOPIC_MUSIC_PLAYBACK_CHANGED,
    TOPIC_MUSIC_PLAYBACK_STATE, TOPIC_MUSIC_POSITION_TICK, TOPIC_MUSIC_TRACK_CHANGED,
    TOPIC_UI_WIDGET_SNAPSHOT, TOPIC_WINDOWS_SESSION_CHANGED,
};

fn record(type_name: &str, entries: Vec<(&str, Value)>) -> Value {
    let mut fields = BTreeMap::new();
    for (k, v) in entries {
        fields.insert(k.to_string(), v);
    }
    Value::record(type_name, fields)
}

#[test]
fn assigns_unique_monotonic_event_ids_across_threads() {
    let fabric = EventFabric::new();
    let (_, sub) = fabric.subscribe(SubscriptionConfig::new("collector").with_max_queue_len(1024));

    let mut handles = Vec::new();
    for t in 0..4u64 {
        let f = fabric.clone();
        handles.push(thread::spawn(move || {
            let mut ids = Vec::with_capacity(50);
            let sess = format!("sess-{t}");
            for seq in 1..=50u64 {
                let env = EventEnvelope::new(
                    0, // unset: fabric must assign unique monotonic ID
                    "music.positionTick",
                    "Spotify",
                    sess.clone(),
                    1,
                    seq,
                    1_700_000_000_000 + seq,
                    seq * 1_000_000,
                    Priority::Visual,
                    Value::Unit,
                );
                match f.publish(env) {
                    PublishOutcome::Accepted { event_id, .. } => {
                        assert!(event_id > 0);
                        ids.push(event_id);
                    }
                    other => panic!("unexpected publish outcome: {other:?}"),
                }
            }
            // Verify per-thread returned IDs are strictly increasing
            for w in ids.windows(2) {
                assert!(w[0] < w[1], "IDs not monotonic: {} vs {}", w[0], w[1]);
            }
            ids
        }));
    }

    let mut all_ids = HashSet::new();
    for h in handles {
        for id in h.join().expect("thread join") {
            assert!(all_ids.insert(id), "duplicate event_id {id}");
        }
    }
    assert_eq!(all_ids.len(), 200);
    assert_eq!(fabric.stats().published_count, 200);
    drop(sub);
}

#[test]
fn enforces_per_session_sequence_ordering_and_stale_epoch_rejection() {
    let fabric = EventFabric::new();
    let (_, sub) = fabric.subscribe(SubscriptionConfig::new("seq-check"));

    let make = |sess: &str, epoch: u64, seq: u64| {
        EnvelopeBuilder::new(TOPIC_MUSIC_PLAYBACK_CHANGED)
            .source_id("Spotify")
            .session_id(sess)
            .session_epoch(epoch)
            .sequence(seq)
            .priority(Priority::Control)
            .payload(Value::String("Playing".into()))
    };

    assert!(fabric.publish_builder(make("s1", 1, 1)).is_accepted());
    assert!(fabric
        .publish(make("s1", 1, 2).build_unassigned())
        .is_accepted());
    assert_eq!(
        fabric.publish_builder(make("s1", 1, 2)),
        PublishOutcome::RejectedOutOfOrder
    );
    assert_eq!(
        fabric.publish_builder(make("s1", 1, 1)),
        PublishOutcome::RejectedOutOfOrder
    );
    // Different session in same epoch can start its own sequence at 1
    assert!(fabric.publish_builder(make("s2", 1, 1)).is_accepted());
    assert!(fabric.publish_builder(make("s1", 1, 3)).is_accepted());

    // Advance epoch to 3
    assert!(fabric.publish_builder(make("s2", 3, 1)).is_accepted());
    assert_eq!(fabric.active_epoch(), 3);

    // Stale epochs < 3 must be rejected
    assert_eq!(
        fabric.publish_builder(make("s1", 1, 4)),
        PublishOutcome::RejectedStaleEpoch
    );
    assert_eq!(
        fabric.publish_builder(make("s2", 2, 1)),
        PublishOutcome::RejectedStaleEpoch
    );
    assert_eq!(fabric.last_sequence("s1", 1), Some(3));
    assert_eq!(fabric.stats().rejected_stale_epoch_count, 2);
    assert_eq!(fabric.stats().rejected_out_of_order_count, 2);
    assert_eq!(sub.drain_all().len(), 5);
}

#[test]
fn authoritative_playback_snapshot_recovery_and_monotonic_estimation() {
    let fabric = EventFabric::new();

    // Cold subscribe: no authoritative playback yet
    let (initial_snap, sub1) = fabric.subscribe(SubscriptionConfig::new("initial"));
    assert!(initial_snap.is_none());

    // 1. windows.sessionChanged switches source to Apple Music
    let session_evt = EnvelopeBuilder::new(TOPIC_WINDOWS_SESSION_CHANGED)
        .source_id("Apple Music")
        .session_id("am-1")
        .session_epoch(2)
        .sequence(1)
        .occurred_at_unix_ms(1_700_000_000_000)
        .observed_at_mono_ns(1_000_000_000)
        .priority(Priority::Control)
        .payload(record(
            "SessionChanged",
            vec![
                ("state", Value::String("Paused".into())),
                ("rate", Value::Float(1.0)),
            ],
        ))
        .build();
    assert!(fabric.publish(session_evt).is_accepted());

    // 2. music.trackChanged sets track metadata
    let track_evt = EnvelopeBuilder::new(TOPIC_MUSIC_TRACK_CHANGED)
        .source_id("Apple Music")
        .session_id("am-1")
        .session_epoch(2)
        .sequence(2)
        .occurred_at_unix_ms(1_700_000_000_100)
        .observed_at_mono_ns(1_100_000_000)
        .priority(Priority::Control)
        .payload(record(
            "Track",
            vec![
                ("title", Value::String("Midnight City".into())),
                ("artist", Value::String("M83".into())),
                ("album", Value::String("Hurry Up, We're Dreaming".into())),
                ("durationMs", Value::Int(240_000)),
            ],
        ))
        .build();
    assert!(fabric.publish(track_evt).is_accepted());

    // 3. music.playbackState transitions to Playing at 10s
    let play_evt = EnvelopeBuilder::new(TOPIC_MUSIC_PLAYBACK_STATE)
        .source_id("Apple Music")
        .session_id("am-1")
        .session_epoch(2)
        .sequence(3)
        .occurred_at_unix_ms(1_700_000_000_200)
        .observed_at_mono_ns(2_000_000_000)
        .priority(Priority::Control)
        .payload(record(
            "PlaybackStateUpdate",
            vec![
                ("state", Value::String("Playing".into())),
                ("positionMs", Value::Int(10_000)),
                ("rate", Value::Float(1.0)),
            ],
        ))
        .build();
    assert!(fabric.publish(play_evt).is_accepted());

    // Monotonic clock estimation while Playing
    assert_eq!(fabric.estimated_position_ms(2_000_000_000), 10_000);
    assert_eq!(fabric.estimated_position_ms(5_500_000_000), 13_500);
    // Clamped to duration_ms
    assert_eq!(fabric.estimated_position_ms(500_000_000_000), 240_000);

    // 4. music.positionTick updates position and rate
    let tick_evt = EnvelopeBuilder::new(TOPIC_MUSIC_POSITION_TICK)
        .source_id("Apple Music")
        .session_id("am-1")
        .session_epoch(2)
        .sequence(4)
        .occurred_at_unix_ms(1_700_000_005_000)
        .observed_at_mono_ns(7_000_000_000)
        .priority(Priority::Visual)
        .payload(record(
            "PositionTick",
            vec![
                ("positionMs", Value::Int(20_000)),
                ("rate", Value::Float(1.5)),
            ],
        ))
        .build();
    assert!(fabric.publish(tick_evt).is_accepted());
    assert_eq!(fabric.estimated_position_ms(9_000_000_000), 23_000);

    // 5. Paused stops clock estimation advance
    let pause_evt = EnvelopeBuilder::new(TOPIC_MUSIC_PLAYBACK_CHANGED)
        .source_id("Apple Music")
        .session_id("am-1")
        .session_epoch(2)
        .sequence(5)
        .occurred_at_unix_ms(1_700_000_007_000)
        .observed_at_mono_ns(9_000_000_000)
        .priority(Priority::Control)
        .payload(record(
            "PlaybackChanged",
            vec![
                ("state", Value::String("Paused".into())),
                ("positionMs", Value::Int(23_000)),
            ],
        ))
        .build();
    assert!(fabric.publish(pause_evt).is_accepted());
    assert_eq!(fabric.estimated_position_ms(19_000_000_000), 23_000);

    // Late/reconnecting subscriber receives full authoritative snapshot immediately!
    let (recovered, _sub2) = fabric.subscribe(SubscriptionConfig::new("reconnected-widget"));
    let snap = recovered.expect("snapshot must be present for late subscriber");
    assert_eq!(snap.source_id, "Apple Music");
    assert_eq!(snap.session_id, "am-1");
    assert_eq!(snap.session_epoch, 2);
    assert_eq!(snap.title, "Midnight City");
    assert_eq!(snap.artist, "M83");
    assert_eq!(
        snap.track_id,
        compute_track_id("Midnight City", "M83", "Hurry Up, We're Dreaming")
    );
    assert_eq!(snap.state, PlaybackState::Paused);
    assert_eq!(snap.position_ms, 23_000);
    assert_eq!(snap.duration_ms, 240_000);
    assert_eq!(snap.sequence, 5);
    assert_eq!(sub1.drain_all().len(), 5);
}

#[test]
fn strict_priority_ordering_control_ahead_of_visual_ahead_of_background() {
    let fabric = EventFabric::new();
    let (_, sub) = fabric.subscribe(
        SubscriptionConfig::new("priority-sub")
            .with_coalesce_visual(false)
            .with_max_queue_len(32),
    );

    let items = [
        ("bg-1", Priority::Background),
        ("vis-1", Priority::Visual),
        ("bg-2", Priority::Background),
        ("ctrl-1", Priority::Control),
        ("vis-2", Priority::Visual),
        ("ctrl-2", Priority::Control),
    ];

    for (idx, (label, prio)) in items.iter().enumerate() {
        let env = EnvelopeBuilder::new("test.priority")
            .session_id("prio")
            .session_epoch(1)
            .sequence((idx + 1) as u64)
            .priority(*prio)
            .payload(Value::String((*label).to_string()))
            .build();
        assert!(fabric.publish(env).is_accepted());
    }

    let drained: Vec<String> = sub
        .drain_all()
        .into_iter()
        .map(|e| e.payload.as_str().unwrap().to_string())
        .collect();
    assert_eq!(
        drained,
        vec!["ctrl-1", "ctrl-2", "vis-1", "vis-2", "bg-1", "bg-2"]
    );
}

#[test]
fn slow_consumer_backpressure_REDACTED_IN_REPO() {
    let fabric = EventFabric::new();
    let (_, slow_sub) = fabric.subscribe(
        SubscriptionConfig::new("slow")
            .with_max_queue_len(4)
            .with_coalesce_visual(false),
    );
    let (_, fast_sub) = fabric.subscribe(
        SubscriptionConfig::new("fast")
            .with_max_queue_len(64)
            .with_coalesce_visual(false),
    );

    // Flood slow consumer with 20 Background events, then 2 Control events
    for seq in 1..=20u64 {
        let env = EnvelopeBuilder::new("intel.tick")
            .session_id("s1")
            .session_epoch(1)
            .sequence(seq)
            .priority(Priority::Background)
            .payload(Value::Int(seq as i64))
            .build();
        assert!(fabric.publish(env).is_accepted());
    }
    for seq in 21..=22u64 {
        let env = EnvelopeBuilder::new(TOPIC_MUSIC_PLAYBACK_CHANGED)
            .session_id("s1")
            .session_epoch(1)
            .sequence(seq)
            .priority(Priority::Control)
            .payload(Value::Int(seq as i64))
            .build();
        assert!(fabric.publish(env).is_accepted());
    }

    // Fast consumer got all 22 events without loss
    assert_eq!(fast_sub.drain_all().len(), 22);

    // Slow consumer queue remained bounded at 4, kept both Control events, and kept latest Background events
    let slow_drained = slow_sub.drain_all();
    assert_eq!(slow_drained.len(), 4);
    assert_eq!(slow_drained[0].priority, Priority::Control);
    assert_eq!(slow_drained[0].payload, Value::Int(21));
    assert_eq!(slow_drained[1].priority, Priority::Control);
    assert_eq!(slow_drained[1].payload, Value::Int(22));
    assert_eq!(slow_drained[2].priority, Priority::Background);
    assert_eq!(slow_drained[2].payload, Value::Int(19));
    assert_eq!(slow_drained[3].priority, Priority::Background);
    assert_eq!(slow_drained[3].payload, Value::Int(20));
    assert_eq!(slow_sub.stats().dropped_count, 18);
    assert_eq!(fabric.stats().dropped_count, 18);
}

#[test]
fn visual_events_coalesce_per_topic_and_key() {
    let fabric = EventFabric::new();
    let (_, coalesced_sub) = fabric.subscribe(
        SubscriptionConfig::new("widget-coalesced")
            .with_max_queue_len(4)
            .with_coalesce_visual(true),
    );
    let (_, raw_sub) = fabric.subscribe(
        SubscriptionConfig::new("widget-raw")
            .with_max_queue_len(64)
            .with_coalesce_visual(false),
    );

    // Send 15 positionTicks for sess-1 and 3 widgetSnapshots for two distinct widgets
    for seq in 1..=15u64 {
        let tick = EnvelopeBuilder::new(TOPIC_MUSIC_POSITION_TICK)
            .session_id("sess-1")
            .session_epoch(1)
            .sequence(seq)
            .priority(Priority::Visual)
            .payload(record(
                "PositionTick",
                vec![("positionMs", Value::Int((seq * 100) as i64))],
            ))
            .build();
        assert!(fabric.publish(tick).is_accepted());
    }

    for (idx, (widget_id, title)) in [
        ("mini", "First"),
        ("lyrics", "Line 1"),
        ("mini", "Second"),
        ("lyrics", "Line 2"),
    ]
    .iter()
    .enumerate()
    {
        let snap = EnvelopeBuilder::new(TOPIC_UI_WIDGET_SNAPSHOT)
            .session_id("sess-1")
            .session_epoch(1)
            .sequence(16 + idx as u64)
            .priority(Priority::Visual)
            .payload(record(
                "WidgetSnapshot",
                vec![
                    ("widgetId", Value::String((*widget_id).to_string())),
                    ("title", Value::String((*title).to_string())),
                ],
            ))
            .build();
        assert!(fabric.publish(snap).is_accepted());
    }

    // Raw sub receives all 19 events
    assert_eq!(raw_sub.drain_all().len(), 19);

    // Coalesced sub has only 3 entries: latest positionTick, latest "mini", latest "lyrics"
    let items = coalesced_sub.drain_all();
    assert_eq!(items.len(), 3);
    assert_eq!(items[0].topic, TOPIC_MUSIC_POSITION_TICK);
    assert_eq!(
        items[0].payload.get_field("positionMs"),
        Some(&Value::Int(1500))
    );
    assert_eq!(
        items[1].payload.get_field("widgetId"),
        Some(&Value::String("mini".into()))
    );
    assert_eq!(
        items[1].payload.get_field("title"),
        Some(&Value::String("Second".into()))
    );
    assert_eq!(
        items[2].payload.get_field("widgetId"),
        Some(&Value::String("lyrics".into()))
    );
    assert_eq!(
        items[2].payload.get_field("title"),
        Some(&Value::String("Line 2".into()))
    );
    assert_eq!(coalesced_sub.stats().coalesced_count, 16);
    assert_eq!(coalesced_sub.stats().dropped_count, 0);
}

#[test]
fn music_listen_qualified_idempotent_deduplication() {
    let fabric = EventFabric::with_config(FabricConfig {
        dedup_capacity: 128,
        default_max_queue_len: 64,
    });
    let (_, history_sub) = fabric.subscribe(
        SubscriptionConfig::new("history-writer").with_topics([TOPIC_MUSIC_LISTEN_QUALIFIED]),
    );

    // 1. Deduplicate by explicit idempotencyKey
    let q1 = EnvelopeBuilder::new(TOPIC_MUSIC_LISTEN_QUALIFIED)
        .source_id("Spotify")
        .session_id("sp-1")
        .session_epoch(1)
        .sequence(1)
        .priority(Priority::Background)
        .payload(record(
            "ListenQualified",
            vec![
                (
                    "idempotencyKey",
                    Value::String("sp-1:trackA:1700000000".into()),
                ),
                ("trackId", Value::String("TRACK_A".into())),
            ],
        ))
        .build();
    assert!(fabric.publish(q1).is_accepted());

    let q1_dup = EnvelopeBuilder::new(TOPIC_MUSIC_LISTEN_QUALIFIED)
        .source_id("Spotify")
        .session_id("sp-1")
        .session_epoch(1)
        .sequence(2) // new sequence, same idempotencyKey
        .priority(Priority::Background)
        .payload(record(
            "ListenQualified",
            vec![
                (
                    "idempotencyKey",
                    Value::String("sp-1:trackA:1700000000".into()),
                ),
                ("trackId", Value::String("TRACK_A".into())),
            ],
        ))
        .build();
    assert_eq!(fabric.publish(q1_dup), PublishOutcome::Deduplicated);

    // 2. Deduplicate by (session_id, trackId) when idempotencyKey omitted
    let q2 = EnvelopeBuilder::new(TOPIC_MUSIC_LISTEN_QUALIFIED)
        .source_id("Spotify")
        .session_id("sp-1")
        .session_epoch(1)
        .sequence(3)
        .priority(Priority::Background)
        .payload(record(
            "ListenQualified",
            vec![("trackId", Value::String("TRACK_B".into()))],
        ))
        .build();
    assert!(fabric.publish(q2).is_accepted());

    let q2_dup = EnvelopeBuilder::new(TOPIC_MUSIC_LISTEN_QUALIFIED)
        .source_id("Spotify")
        .session_id("sp-1")
        .session_epoch(1)
        .sequence(4)
        .priority(Priority::Background)
        .payload(record(
            "ListenQualified",
            vec![("trackId", Value::String("TRACK_B".into()))],
        ))
        .build();
    assert_eq!(fabric.publish(q2_dup), PublishOutcome::Deduplicated);

    // 3. Same track in a NEW session_id is NOT deduplicated
    let q3 = EnvelopeBuilder::new(TOPIC_MUSIC_LISTEN_QUALIFIED)
        .source_id("Spotify")
        .session_id("sp-2")
        .session_epoch(1)
        .sequence(1)
        .priority(Priority::Background)
        .payload(record(
            "ListenQualified",
            vec![("trackId", Value::String("TRACK_B".into()))],
        ))
        .build();
    assert!(fabric.publish(q3).is_accepted());

    assert_eq!(history_sub.drain_all().len(), 3);
    assert_eq!(fabric.stats().deduplicated_count, 2);
}

#[test]
fn per_subscriber_circuit_breaker_trip_half_open_and_recovery() {
    let fabric = EventFabric::new();
    let cooldown = Duration::from_millis(25);

    let (_, sub) = fabric.subscribe(SubscriptionConfig::new("flaky-widget").with_breaker(
        CircuitBreakerConfig {
            failure_threshold: 3,
            cooldown,
            trip_on_overflow: false,
        },
    ));
    let (_, healthy) =
        fabric.subscribe(SubscriptionConfig::new("healthy").with_coalesce_visual(false));
    let sub_id = sub.id();

    assert_eq!(fabric.circuit_state(sub_id), Some(CircuitState::Closed));

    // Record 2 failures -> still Closed
    assert_eq!(
        fabric.record_subscriber_failure(sub_id),
        Some(CircuitState::Closed)
    );
    assert_eq!(
        fabric.record_subscriber_failure(sub_id),
        Some(CircuitState::Closed)
    );
    // 3rd failure trips to Open
    assert_eq!(
        fabric.record_subscriber_failure(sub_id),
        Some(CircuitState::Open)
    );
    assert_eq!(fabric.stats().breaker_trips, 1);

    // While Open, events are skipped for flaky-widget, but delivered to healthy
    let e1 = EnvelopeBuilder::new("ui.widgetSnapshot")
        .session_id("s1")
        .session_epoch(1)
        .sequence(1)
        .priority(Priority::Visual)
        .build();
    let outcome = fabric.publish(e1);
    assert_eq!(outcome.delivered_to(), 1);
    assert!(sub.is_empty());
    assert_eq!(sub.stats().breaker_rejected_count, 1);

    // Wait for cooldown -> HalfOpen
    thread::sleep(cooldown + Duration::from_millis(10));
    assert_eq!(fabric.circuit_state(sub_id), Some(CircuitState::HalfOpen));

    // HalfOpen admits 1 probe event, blocks a second before probe resolves
    let probe1 = EnvelopeBuilder::new("ui.widgetSnapshot")
        .session_id("s1")
        .session_epoch(1)
        .sequence(2)
        .priority(Priority::Visual)
        .payload(Value::String("probe-1".into()))
        .build();
    assert_eq!(fabric.publish(probe1).delivered_to(), 2);

    let blocked_during_probe = EnvelopeBuilder::new("ui.widgetSnapshot")
        .session_id("s1")
        .session_epoch(1)
        .sequence(3)
        .priority(Priority::Visual)
        .build();
    assert_eq!(fabric.publish(blocked_during_probe).delivered_to(), 1);
    assert_eq!(sub.drain_all().len(), 1);

    // Probe fails -> immediately back to Open
    assert_eq!(
        fabric.record_subscriber_failure(sub_id),
        Some(CircuitState::Open)
    );
    assert_eq!(fabric.stats().breaker_trips, 2);

    // Wait for cooldown again -> HalfOpen -> probe succeeds -> Closed
    thread::sleep(cooldown + Duration::from_millis(10));
    assert_eq!(fabric.circuit_state(sub_id), Some(CircuitState::HalfOpen));
    let probe2 = EnvelopeBuilder::new("ui.widgetSnapshot")
        .session_id("s1")
        .session_epoch(1)
        .sequence(4)
        .priority(Priority::Visual)
        .payload(Value::String("probe-2".into()))
        .build();
    assert_eq!(fabric.publish(probe2).delivered_to(), 2);
    assert_eq!(sub.drain_all().len(), 1);
    assert_eq!(
        fabric.record_subscriber_success(sub_id),
        Some(CircuitState::Closed)
    );

    // Normal delivery resumes
    let e_ok = EnvelopeBuilder::new("ui.widgetSnapshot")
        .session_id("s1")
        .session_epoch(1)
        .sequence(5)
        .priority(Priority::Visual)
        .build();
    assert_eq!(fabric.publish(e_ok).delivered_to(), 2);
    assert_eq!(sub.drain_all().len(), 1);
    assert_eq!(healthy.drain_all().len(), 5);
}

#[test]
fn overflow_can_trip_circuit_breaker_when_configured() {
    let fabric = EventFabric::new();
    let (_, sub) = fabric.subscribe(
        SubscriptionConfig::new("overflow-breaker")
            .with_max_queue_len(2)
            .with_coalesce_visual(false)
            .with_breaker(
                CircuitBreakerConfig::new(3, Duration::from_millis(50)).with_trip_on_overflow(true),
            ),
    );
    let sub_id = sub.id();

    // 2 fit in queue, next 3 overflow and trip the breaker
    for seq in 1..=6u64 {
        let env = EnvelopeBuilder::new("intel.work")
            .session_id("s1")
            .session_epoch(1)
            .sequence(seq)
            .priority(Priority::Background)
            .build();
        assert!(fabric.publish(env).is_accepted());
    }
    assert_eq!(fabric.circuit_state(sub_id), Some(CircuitState::Open));
    assert_eq!(sub.stats().breaker_trips, 1);
    assert_eq!(sub.stats().breaker_rejected_count, 1);
}

#[test]
fn fabric_dispatch_latency_p95_under_2ms() {
    let fabric = EventFabric::new();
    let (_, widget_sub) = fabric.subscribe(
        SubscriptionConfig::new("mini-player-widget")
            .with_topics(["windows.*", "music.*", "ui.*"])
            .with_max_queue_len(128)
            .with_coalesce_visual(true),
    );
    let (_, history_sub) = fabric.subscribe(
        SubscriptionConfig::new("history-observer")
            .with_topics(["music.*"])
            .with_max_queue_len(512)
            .with_coalesce_visual(true),
    );
    let (_, intel_sub) = fabric.subscribe(
        SubscriptionConfig::new("intelligence-core")
            .with_max_queue_len(512)
            .with_coalesce_visual(true),
    );

    const N: usize = 12_000;
    let mut latencies_ns = Vec::with_capacity(N);

    for i in 1..=N as u64 {
        let env = match i % 4 {
            0 => EnvelopeBuilder::new(TOPIC_MUSIC_PLAYBACK_CHANGED)
                .source_id("Spotify")
                .session_id("bench-sess")
                .session_epoch(1)
                .sequence(i)
                .occurred_at_unix_ms(1_700_000_000_000 + i)
                .observed_at_mono_ns(i * 100_000)
                .priority(Priority::Control)
                .payload(record(
                    "PlaybackChanged",
                    vec![
                        ("state", Value::String("Playing".into())),
                        ("positionMs", Value::Int((i * 10) as i64)),
                        ("durationMs", Value::Int(240_000)),
                    ],
                ))
                .build_unassigned(),
            1 => EnvelopeBuilder::new(TOPIC_MUSIC_POSITION_TICK)
                .source_id("Spotify")
                .session_id("bench-sess")
                .session_epoch(1)
                .sequence(i)
                .occurred_at_unix_ms(1_700_000_000_000 + i)
                .observed_at_mono_ns(i * 100_000)
                .priority(Priority::Visual)
                .payload(record(
                    "PositionTick",
                    vec![("positionMs", Value::Int((i * 10) as i64))],
                ))
                .build_unassigned(),
            2 => EnvelopeBuilder::new(TOPIC_UI_WIDGET_SNAPSHOT)
                .source_id("Runtime")
                .session_id("bench-sess")
                .session_epoch(1)
                .sequence(i)
                .occurred_at_unix_ms(1_700_000_000_000 + i)
                .observed_at_mono_ns(i * 100_000)
                .priority(Priority::Visual)
                .payload(record(
                    "WidgetSnapshot",
                    vec![
                        ("widgetId", Value::String("MiniPlayer".into())),
                        ("title", Value::String("Midnight City".into())),
                    ],
                ))
                .build_unassigned(),
            _ => EnvelopeBuilder::new(TOPIC_MUSIC_LISTEN_QUALIFIED)
                .source_id("Spotify")
                .session_id("bench-sess")
                .session_epoch(1)
                .sequence(i)
                .occurred_at_unix_ms(1_700_000_000_000 + i)
                .observed_at_mono_ns(i * 100_000)
                .priority(Priority::Background)
                .payload(record(
                    "ListenQualified",
                    vec![("idempotencyKey", Value::String(format!("bench:{i}")))],
                ))
                .build_unassigned(),
        };

        let start = Instant::now();
        let outcome = fabric.publish(env);
        let elapsed_ns = start.elapsed().as_nanos() as u64;
        assert!(outcome.is_accepted());
        latencies_ns.push(elapsed_ns);

        // Realistic periodic consumer drain
        if i % 64 == 0 {
            let _ = widget_sub.drain_all();
            let _ = history_sub.drain_all();
            let _ = intel_sub.drain_all();
        }
    }

    latencies_ns.sort_unstable();
    let p50 = latencies_ns[(N * 50) / 100];
    let p95 = latencies_ns[(N * 95) / 100];
    let p99 = latencies_ns[(N * 99) / 100];
    let max = latencies_ns[N - 1];

    println!(
        "mesh-fabric dispatch latency ({N} events, 3 subscribers): p50={p50} ns ({:.3} us), p95={p95} ns ({:.3} us), p99={p99} ns ({:.3} us), max={max} ns ({:.3} us)",
        p50 as f64 / 1000.0,
        p95 as f64 / 1000.0,
        p99 as f64 / 1000.0,
        max as f64 / 1000.0,
    );

    assert!(
        p95 < 2_000_000,
        "p95 dispatch latency {p95} ns exceeded 2,000,000 ns (2 ms)"
    );
}

#[test]
fn recv_timeout_wakes_on_publish_and_unsubscribe() {
    let fabric = EventFabric::new();
    let (_, sub) = fabric.subscribe(SubscriptionConfig::new("waiter"));
    let sub_id = sub.id();

    assert!(sub.recv_timeout(Duration::from_millis(5)).is_none());

    let f_pub = fabric.clone();
    let handle = thread::spawn(move || {
        thread::sleep(Duration::from_millis(10));
        let env = EnvelopeBuilder::new("music.controlRequested")
            .session_id("s1")
            .session_epoch(1)
            .sequence(1)
            .priority(Priority::Control)
            .payload(Value::String("toggle".into()))
            .build();
        f_pub.publish(env);
    });

    let msg = sub
        .recv_timeout(Duration::from_millis(250))
        .expect("should wake up on publish");
    assert_eq!(msg.payload, Value::String("toggle".into()));
    handle.join().unwrap();

    assert!(fabric.unsubscribe(sub_id));
    assert!(!fabric.unsubscribe(sub_id));
    assert_eq!(fabric.subscriber_count(), 0);
    assert!(sub.recv_timeout(Duration::from_millis(50)).is_none());
}

#[test]
fn topic_wildcard_filtering_and_nested_track_snapshot() {
    let fabric = EventFabric::new();
    let (_, music_only) =
        fabric.subscribe(SubscriptionConfig::new("music-only").with_topics(["music.*"]));
    let (_, ui_only) =
        fabric.subscribe(SubscriptionConfig::new("ui-only").with_topics(["ui.widgetSnapshot"]));

    let nested_track = record(
        "Track",
        vec![
            ("title", Value::String("Resonance".into())),
            ("artist", Value::String("HOME".into())),
            ("album", Value::String("Odyssey".into())),
            ("durationMs", Value::Int(212_000)),
        ],
    );

    let e1 = EnvelopeBuilder::new(TOPIC_MUSIC_TRACK_CHANGED)
        .source_id("Spotify")
        .session_id("sp-1")
        .session_epoch(1)
        .sequence(1)
        .priority(Priority::Control)
        .payload(record(
            "TrackChanged",
            vec![
                ("track", nested_track),
                ("state", Value::String("Playing".into())),
            ],
        ))
        .build();
    assert_eq!(fabric.publish(e1).delivered_to(), 1);

    let e2 = EnvelopeBuilder::new(TOPIC_UI_WIDGET_SNAPSHOT)
        .source_id("Runtime")
        .session_id("sp-1")
        .session_epoch(1)
        .sequence(2)
        .priority(Priority::Visual)
        .payload(Value::String("snapshot".into()))
        .build();
    assert_eq!(fabric.publish(e2).delivered_to(), 1);

    assert_eq!(music_only.drain_all().len(), 1);
    assert_eq!(ui_only.drain_all().len(), 1);

    let snap = fabric.latest_snapshot().expect("snapshot exists");
    assert_eq!(snap.title, "Resonance");
    assert_eq!(snap.artist, "HOME");
    assert_eq!(snap.album, "Odyssey");
    assert_eq!(snap.duration_ms, 212_000);
    assert_eq!(snap.state, PlaybackState::Playing);
    assert_eq!(
        snap.track_id,
        compute_track_id("Resonance", "HOME", "Odyssey")
    );
}
