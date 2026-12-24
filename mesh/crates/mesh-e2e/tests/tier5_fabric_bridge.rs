//! Tier 5: White-Box Adversarial Coverage Hardening for Event Fabric,
//! Windows Native Bridge, and Intelligence Core (`mesh-fabric`, `mesh-windows`,
//! `mesh-intelligence`, `mesh-cli`).

use std::collections::{BTreeMap, HashSet};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Barrier};
use std::thread;
use std::time::{Duration, Instant};

use mesh_core::{compute_track_id, Capability, PlaybackSnapshot, PlaybackState, Priority, Value};
use mesh_fabric::{
    CircuitBreaker, CircuitBreakerConfig, CircuitState, EnvelopeBuilder, EventFabric, FabricConfig,
    PublishOutcome, SubscriptionConfig, TOPIC_MUSIC_LISTEN_QUALIFIED, TOPIC_MUSIC_PLAYBACK_CHANGED,
    TOPIC_MUSIC_PLAYBACK_STATE, TOPIC_MUSIC_POSITION_TICK, TOPIC_UI_WIDGET_SNAPSHOT,
};
use mesh_intelligence::{
    CapabilitySet, EndReason, EstimateProvenance, HistoryStore, IntelligenceError,
    IntelligenceOrchestrator, JournalEntry, ListeningEventType, ListeningSession, LyricSnippet,
    MoodShiftStrategy, PlaybackTracker, PulseMoodId, RecordOutcome, TrackSample, UndertoneAnalysis,
    UndertoneNote, UndertoneNoteCategory, UndertoneSourceKind, COMPLETED_RATIO,
    MAX_MONOTONIC_GAP_MS, PULSE_ETHICAL_DISCLAIMER, QUALIFIED_THRESHOLD_MS, SKIPPED_RATIO,
};
use mesh_windows::{
    clean_artist_and_album, is_transient_buffering_title, next_isolated_test_pipe_name,
    normalize_source_id, select_authoritative_session, strip_crlf, validate_command, ControlAction,
    ControlReply, DashboardSnapshot, MediaBridgeAdapter, MoodmPipeClient, ObservedMediaSample,
    PipeConfig, PipeError, PipeMediaAdapter, SimSessionAdapter, SimTrack, WindowsSession,
};

#[cfg(windows)]
use mesh_windows::IsolatedTestPipeServer;

fn mk_record(type_name: &str, entries: Vec<(&str, Value)>) -> Value {
    let mut fields = BTreeMap::new();
    for (k, v) in entries {
        fields.insert(k.to_string(), v);
    }
    Value::record(type_name, fields)
}

fn mk_win_session(
    key: &str,
    aumid: &str,
    title: &str,
    state: PlaybackState,
    focused: bool,
) -> WindowsSession {
    WindowsSession::new(
        aumid,
        key,
        title,
        "M83",
        "Hurry Up, We're Dreaming",
        "",
        state,
        10_000,
        243_000,
        1.0,
        focused,
        1_000_000,
    )
}

fn mk_track_sample(
    title: &str,
    artist: &str,
    state: PlaybackState,
    pos_ms: u64,
    dur_ms: u64,
    mono_ms: u64,
) -> TrackSample {
    TrackSample {
        source_id: "Spotify".to_string(),
        session_key: "spotify-1".to_string(),
        title: title.to_string(),
        artist: artist.to_string(),
        album: "Album".to_string(),
        state,
        position_ms: pos_ms,
        duration_ms: dur_ms,
        unix_ms: 1_700_000_000_000 + mono_ms,
        mono_ms,
        genres: vec!["Synthpop".to_string()],
    }
}

// ============================================================================
// 1. EVENT FABRIC STRESS & EDGE CASES
// ============================================================================

#[test]
fn t5_fabric_concurrent_multithread_publishers_backpressure_and_control_priority() {
    let fabric = EventFabric::new();

    // Slow consumer never drains during the burst; queue is large enough for all 80 Control events
    // plus limited visual/background tail, proving Control events are never evicted by floods.
    let (_, slow_sub) = fabric.subscribe(
        SubscriptionConfig::new("slow-stalled")
            .with_max_queue_len(96)
            .with_coalesce_visual(true),
    );
    let (_, fast_control_sub) = fabric.subscribe(
        SubscriptionConfig::new("fast-control")
            .with_topics(["music.playbackChanged", "music.controlConfirmed"])
            .with_max_queue_len(256),
    );

    const BG_THREADS: usize = 4;
    const BG_PER_THREAD: usize = 250;
    const CTRL_THREADS: usize = 2;
    const CTRL_PER_THREAD: usize = 40;
    const TOTAL_CTRL: usize = CTRL_THREADS * CTRL_PER_THREAD;

    let ctrl_received = Arc::new(AtomicUsize::new(0));
    let ctrl_done = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let ctrl_received_t = Arc::clone(&ctrl_received);
    let ctrl_done_t = Arc::clone(&ctrl_done);

    let consumer_handle = thread::spawn(move || {
        while !ctrl_done_t.load(Ordering::Acquire) || !fast_control_sub.is_empty() {
            if let Some(ev) = fast_control_sub.recv_timeout(Duration::from_millis(5)) {
                assert_eq!(ev.priority, Priority::Control);
                ctrl_received_t.fetch_add(1, Ordering::Relaxed);
            }
        }
    });

    let barrier = Arc::new(Barrier::new(BG_THREADS + CTRL_THREADS));
    let mut handles = Vec::new();

    for t in 0..BG_THREADS {
        let f = fabric.clone();
        let b = Arc::clone(&barrier);
        handles.push(thread::spawn(move || {
            b.wait();
            let mut ids = Vec::with_capacity(BG_PER_THREAD);
            let sess = format!("flood-sess-{t}");
            for i in 1..=BG_PER_THREAD as u64 {
                let is_vis = i % 2 == 0;
                let env = if is_vis {
                    EnvelopeBuilder::new(TOPIC_UI_WIDGET_SNAPSHOT)
                        .source_id("Runtime")
                        .session_id(&sess)
                        .session_epoch(1)
                        .sequence(i)
                        .priority(Priority::Visual)
                        .payload(mk_record(
                            "WidgetSnapshot",
                            vec![
                                ("widgetId", Value::String(format!("w-{}", i % 12))),
                                ("seq", Value::Int(i as i64)),
                            ],
                        ))
                        .build_unassigned()
                } else {
                    EnvelopeBuilder::new("intel.bgTick")
                        .source_id("Background")
                        .session_id(&sess)
                        .session_epoch(1)
                        .sequence(i)
                        .priority(Priority::Background)
                        .payload(Value::Int(i as i64))
                        .build_unassigned()
                };
                match f.publish(env) {
                    PublishOutcome::Accepted { event_id, .. } => ids.push(event_id),
                    other => panic!("flood publish unexpected outcome: {other:?}"),
                }
            }
            ids
        }));
    }

    for t in 0..CTRL_THREADS {
        let f = fabric.clone();
        let b = Arc::clone(&barrier);
        handles.push(thread::spawn(move || {
            b.wait();
            let mut ids = Vec::with_capacity(CTRL_PER_THREAD);
            let sess = format!("ctrl-sess-{t}");
            for i in 1..=CTRL_PER_THREAD as u64 {
                let env = EnvelopeBuilder::new(TOPIC_MUSIC_PLAYBACK_CHANGED)
                    .source_id("Spotify")
                    .session_id(&sess)
                    .session_epoch(1)
                    .sequence(i)
                    .priority(Priority::Control)
                    .payload(Value::String(if i % 2 == 0 {
                        "Playing".into()
                    } else {
                        "Paused".into()
                    }))
                    .build_unassigned();
                match f.publish(env) {
                    PublishOutcome::Accepted { event_id, .. } => ids.push(event_id),
                    other => panic!("control publish unexpected outcome: {other:?}"),
                }
            }
            ids
        }));
    }

    let start = Instant::now();
    let mut all_ids = HashSet::new();
    for h in handles {
        for id in h.join().expect("publisher thread join") {
            assert!(id >= 1);
            assert!(all_ids.insert(id), "duplicate event_id {id}");
        }
    }
    let publish_elapsed = start.elapsed();
    assert!(
        publish_elapsed < Duration::from_secs(5),
        "publishers blocked behind slow consumer: elapsed={publish_elapsed:?}"
    );
    assert_eq!(
        all_ids.len(),
        BG_THREADS * BG_PER_THREAD + CTRL_THREADS * CTRL_PER_THREAD
    );

    ctrl_done.store(true, Ordering::Release);
    consumer_handle.join().expect("fast consumer join");
    assert_eq!(ctrl_received.load(Ordering::Relaxed), TOTAL_CTRL);

    // Drain slow consumer: strict priority order puts ALL 80 Control events first without any Control drop.
    let slow_drained = slow_sub.drain_all();
    assert!(slow_drained.len() <= 96);
    let slow_ctrl_count = slow_drained
        .iter()
        .filter(|e| e.priority == Priority::Control)
        .count();
    assert_eq!(
        slow_ctrl_count, TOTAL_CTRL,
        "Control events dropped or starved behind Visual/Background flood"
    );
    // Strict priority prefix check: all Control precede Visual, all Visual precede Background.
    let ranks: Vec<u8> = slow_drained.iter().map(|e| e.priority as u8).collect();
    assert!(
        ranks.windows(2).all(|w| w[0] <= w[1]),
        "drained priority ordering violated: {ranks:?}"
    );
}

#[test]
fn t5_fabric_epoch_regression_and_sequence_wrap_replay_across_sessions() {
    let fabric = EventFabric::new();
    let (_, sub) = fabric.subscribe(SubscriptionConfig::new("guard"));

    let pub_ev = |sess: &str, epoch: u64, seq: u64, state: &str| {
        fabric.publish(
            EnvelopeBuilder::new(TOPIC_MUSIC_PLAYBACK_CHANGED)
                .source_id("Spotify")
                .session_id(sess)
                .session_epoch(epoch)
                .sequence(seq)
                .priority(Priority::Control)
                .payload(Value::String(state.into()))
                .build_unassigned(),
        )
    };

    // Session s1 and s2 independently progress sequences up to u64::MAX in epoch 2
    assert!(pub_ev("s1", 2, 1, "Playing").is_accepted());
    assert!(pub_ev("s2", 2, 1, "Paused").is_accepted());
    assert!(pub_ev("s1", 2, u64::MAX, "Playing").is_accepted());

    // Replay or sequence wrap back to 1 in the same epoch must be rejected
    assert_eq!(
        pub_ev("s1", 2, 1, "Paused"),
        PublishOutcome::RejectedOutOfOrder
    );
    assert_eq!(
        pub_ev("s1", 2, u64::MAX, "Paused"),
        PublishOutcome::RejectedOutOfOrder
    );
    // s2 is still independent at seq=1 -> seq=2 succeeds
    assert!(pub_ev("s2", 2, 2, "Playing").is_accepted());
    assert_eq!(
        pub_ev("s2", 2, 2, "Paused"),
        PublishOutcome::RejectedOutOfOrder
    );

    // Epoch regression (1 or 0 < active_epoch 2) rejected for both existing and new sessions
    assert_eq!(
        pub_ev("s1", 1, 999, "Stopped"),
        PublishOutcome::RejectedStaleEpoch
    );
    assert_eq!(
        pub_ev("s3-new", 0, 1, "Stopped"),
        PublishOutcome::RejectedStaleEpoch
    );

    // Advancing epoch to 3 allows s1 sequence to restart at 1
    assert!(pub_ev("s1", 3, 1, "Paused").is_accepted());
    assert_eq!(fabric.active_epoch(), 3);
    assert_eq!(
        fabric.latest_snapshot().unwrap().state,
        PlaybackState::Paused
    );
    assert_eq!(
        pub_ev("s2", 2, 3, "Playing"),
        PublishOutcome::RejectedStaleEpoch
    );

    let stats = fabric.stats();
    assert_eq!(stats.rejected_out_of_order_count, 3);
    assert_eq!(stats.rejected_stale_epoch_count, 3);
    assert_eq!(sub.drain_all().len(), 5);
}

#[test]
fn t5_fabric_circuit_breaker_full_lifecycle_including_half_open_re_trip() {
    // 1. Deterministic state-machine check on CircuitBreaker directly
    let cooldown = Duration::from_millis(50);
    let mut cb = CircuitBreaker::new(CircuitBreakerConfig::new(2, cooldown));
    let t0 = Instant::now();

    assert_eq!(cb.effective_state(t0), CircuitState::Closed);
    assert!(cb.allow_delivery(t0));
    assert!(!cb.record_failure(t0));
    assert_eq!(cb.effective_state(t0), CircuitState::Closed);
    assert!(cb.record_failure(t0));
    assert_eq!(cb.effective_state(t0), CircuitState::Open);
    assert_eq!(cb.trips(), 1);
    assert!(!cb.allow_delivery(t0 + Duration::from_millis(49)));

    // After cooldown -> HalfOpen admits 1 probe, blocks 2nd probe
    let t1 = t0 + cooldown;
    assert_eq!(cb.effective_state(t1), CircuitState::HalfOpen);
    assert!(cb.allow_delivery(t1));
    assert!(!cb.allow_delivery(t1));

    // HalfOpen failure -> immediately Open again with fresh cooldown
    assert!(cb.record_failure(t1));
    assert_eq!(
        cb.effective_state(t1 + Duration::from_millis(20)),
        CircuitState::Open
    );
    assert_eq!(cb.trips(), 2);
    assert!(!cb.allow_delivery(t1 + Duration::from_millis(40)));

    // 2nd cooldown -> HalfOpen -> success -> Closed
    let t2 = t1 + cooldown;
    assert_eq!(cb.effective_state(t2), CircuitState::HalfOpen);
    assert!(cb.allow_delivery(t2));
    cb.record_success();
    assert_eq!(cb.effective_state(t2), CircuitState::Closed);
    assert_eq!(cb.consecutive_failures(), 0);
    assert!(cb.allow_delivery(t2));

    // 2. Full fabric integration with overflow-driven HalfOpen re-trip
    let fabric = EventFabric::new();
    let (_, flaky) = fabric.subscribe(
        SubscriptionConfig::new("flaky")
            .with_max_queue_len(1)
            .with_coalesce_visual(false)
            .with_breaker(
                CircuitBreakerConfig::new(2, Duration::from_millis(20)).with_trip_on_overflow(true),
            ),
    );
    let (_, healthy) =
        fabric.subscribe(SubscriptionConfig::new("healthy").with_coalesce_visual(false));
    let flaky_id = flaky.id();

    let send = |seq: u64| {
        fabric.publish(
            EnvelopeBuilder::new("intel.work")
                .session_id("cb")
                .session_epoch(1)
                .sequence(seq)
                .priority(Priority::Background)
                .build_unassigned(),
        )
    };

    // Fill queue (1), then 2 overflows trip Closed -> Open
    assert_eq!(send(1).delivered_to(), 2);
    assert_eq!(send(2).delivered_to(), 2); // overflow #1
    assert_eq!(send(3).delivered_to(), 2); // overflow #2 -> Open
    assert_eq!(fabric.circuit_state(flaky_id), Some(CircuitState::Open));

    // Rejected while Open
    assert_eq!(send(4).delivered_to(), 1);
    assert_eq!(flaky.stats().breaker_rejected_count, 1);

    // Wait cooldown -> HalfOpen; since queue is still full (len=1), probe #1 overflows -> re-trips Open!
    thread::sleep(Duration::from_millis(30));
    assert_eq!(fabric.circuit_state(flaky_id), Some(CircuitState::HalfOpen));
    let _ = send(5);
    assert_eq!(fabric.circuit_state(flaky_id), Some(CircuitState::Open));
    assert_eq!(flaky.stats().breaker_trips, 2);

    // Drain queue, wait cooldown -> HalfOpen -> probe succeeds -> Closed
    let _ = flaky.drain_all();
    thread::sleep(Duration::from_millis(30));
    assert_eq!(fabric.circuit_state(flaky_id), Some(CircuitState::HalfOpen));
    assert_eq!(send(6).delivered_to(), 2);
    assert_eq!(flaky.drain_all().len(), 1);
    assert_eq!(
        fabric.record_subscriber_success(flaky_id),
        Some(CircuitState::Closed)
    );
    assert_eq!(send(7).delivered_to(), 2);
    assert_eq!(healthy.drain_all().len(), 7);
}

#[test]
fn t5_fabric_monotonic_position_estimation_clamping_zero_rate_and_states() {
    let mut snap = PlaybackSnapshot {
        source_id: "Apple Music".into(),
        session_id: "am-1".into(),
        session_epoch: 1,
        track_id: compute_track_id("Nights", "Frank Ocean", "Blonde"),
        title: "Nights".into(),
        artist: "Frank Ocean".into(),
        album: "Blonde".into(),
        artwork_path: String::new(),
        state: PlaybackState::Playing,
        position_ms: 290_000,
        duration_ms: 300_000,
        rate: 2.0,
        observed_at_mono_ns: 10_000_000_000,
        updated_at_unix_ms: 1_700_000_000_000,
        sequence: 1,
    };

    // 2.0x rate over 2s = +4,000 ms -> 294,000 ms
    assert_eq!(snap.estimated_position_ms(12_000_000_000), 294_000);
    // Exact boundary clamp at duration_ms
    assert_eq!(snap.estimated_position_ms(15_000_000_000), 300_000);
    // Massive elapsed clamped at duration_ms
    assert_eq!(snap.estimated_position_ms(u64::MAX), 300_000);
    // Clock before observed_at_mono_ns does not underflow or advance
    assert_eq!(snap.estimated_position_ms(5_000_000_000), 290_000);

    // Zero and negative rates stop advance
    snap.rate = 0.0;
    assert_eq!(snap.estimated_position_ms(20_000_000_000), 290_000);
    snap.rate = -1.5;
    assert_eq!(snap.estimated_position_ms(20_000_000_000), 290_000);

    // Paused and Stopped clamp position_ms > duration_ms and never advance
    snap.rate = 1.0;
    snap.position_ms = 310_000;
    snap.state = PlaybackState::Paused;
    assert_eq!(snap.estimated_position_ms(20_000_000_000), 300_000);
    snap.state = PlaybackState::Stopped;
    assert_eq!(snap.estimated_position_ms(20_000_000_000), 300_000);

    // Unknown duration (0) advances without clamping to 0
    snap.state = PlaybackState::Playing;
    snap.duration_ms = 0;
    snap.position_ms = 1_000;
    assert_eq!(snap.estimated_position_ms(13_500_000_000), 4_500);

    // Verify through EventFabric publish -> estimated_position_ms
    let fabric = EventFabric::new();
    fabric.publish(
        EnvelopeBuilder::new(TOPIC_MUSIC_PLAYBACK_STATE)
            .source_id("Spotify")
            .session_id("s1")
            .session_epoch(1)
            .sequence(1)
            .observed_at_mono_ns(1_000_000_000)
            .priority(Priority::Control)
            .payload(mk_record(
                "PlaybackState",
                vec![
                    ("state", Value::String("Playing".into())),
                    ("positionMs", Value::Int(50_000)),
                    ("durationMs", Value::Int(60_000)),
                    ("rate", Value::Float(1.0)),
                ],
            ))
            .build_unassigned(),
    );
    assert_eq!(fabric.estimated_position_ms(6_000_000_000), 55_000);
    assert_eq!(fabric.estimated_position_ms(30_000_000_000), 60_000);

    fabric.publish(
        EnvelopeBuilder::new(TOPIC_MUSIC_POSITION_TICK)
            .source_id("Spotify")
            .session_id("s1")
            .session_epoch(1)
            .sequence(2)
            .observed_at_mono_ns(6_000_000_000)
            .priority(Priority::Visual)
            .payload(mk_record(
                "PositionTick",
                vec![
                    ("positionMs", Value::Int(55_000)),
                    ("rate", Value::Float(0.0)),
                ],
            ))
            .build_unassigned(),
    );
    assert_eq!(fabric.estimated_position_ms(20_000_000_000), 55_000);
}

// ============================================================================
// 2. WINDOWS BRIDGE & PIPE FRAMING STRESS
// ============================================================================

#[test]
fn t5_windows_5_tier_authoritative_selection_tie_breakers() {
    assert_eq!(normalize_source_id("Spotify.exe"), "Spotify");
    assert_eq!(
        normalize_source_id("AppleInc.AppleMusicWin_nzyj5cx40ttqa!App"),
        "Apple Music"
    );
    assert_eq!(normalize_source_id("chrome.exe"), "Chrome");
    assert_eq!(normalize_source_id("msedge.exe"), "Edge");
    assert_eq!(normalize_source_id("308046B0AF4A39CB"), "Firefox");
    assert_eq!(normalize_source_id("Moodm"), "Moodm");

    let sp = mk_win_session(
        "spotify",
        "Spotify.exe",
        "S1",
        PlaybackState::Playing,
        false,
    );
    let am = mk_win_session(
        "apple",
        "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App",
        "S2",
        PlaybackState::Playing,
        true,
    );
    let ch = mk_win_session("chrome", "chrome.exe", "S3", PlaybackState::Playing, false);
    let ed = mk_win_session("edge", "msedge.exe", "S4", PlaybackState::Paused, true);
    let ff = mk_win_session(
        "firefox",
        "308046B0AF4A39CB",
        "S5",
        PlaybackState::Paused,
        false,
    );
    let mm = mk_win_session("moodm", "Moodm", "S6", PlaybackState::Stopped, true);

    // Tier 1: Playing + focused (Apple Music) beats Playing + prev (Spotify) and Paused + focused (Edge)
    let all = [
        sp.clone(),
        ed.clone(),
        am.clone(),
        ch.clone(),
        ff.clone(),
        mm.clone(),
    ];
    assert_eq!(
        select_authoritative_session(&all, Some("spotify")).map(|s| s.session_key.as_str()),
        Some("apple")
    );

    // Tie-breaker within Tier 1: two Playing + focused sessions -> first in slice wins
    let two_focused = [
        mk_win_session("chrome", "chrome.exe", "C", PlaybackState::Playing, true),
        mk_win_session("moodm", "Moodm", "M", PlaybackState::Playing, true),
    ];
    assert_eq!(
        select_authoritative_session(&two_focused, Some("moodm")).map(|s| s.session_key.as_str()),
        Some("chrome")
    );

    // Tier 2: Playing + prev beats other Playing when focused sessions are Paused/Stopped
    let tier2 = [ch.clone(), ed.clone(), sp.clone(), mm.clone()];
    assert_eq!(
        select_authoritative_session(&tier2, Some("spotify")).map(|s| s.session_key.as_str()),
        Some("spotify")
    );

    // Tier 3: First Playing when prev_selected is Paused
    let tier3 = [ed.clone(), ff.clone(), ch.clone(), sp.clone()];
    assert_eq!(
        select_authoritative_session(&tier3, Some("firefox")).map(|s| s.session_key.as_str()),
        Some("chrome")
    );

    // Tier 4: prev_selected (even unfocused Paused) beats focused Paused/Stopped when none Playing
    let tier4 = [ed.clone(), mm.clone(), ff.clone()];
    assert_eq!(
        select_authoritative_session(&tier4, Some("firefox")).map(|s| s.session_key.as_str()),
        Some("firefox")
    );

    // Tier 5: first available when none Playing and prev missing
    assert_eq!(
        select_authoritative_session(&tier4, Some("gone")).map(|s| s.session_key.as_str()),
        Some("edge")
    );

    // SimSessionAdapter end-to-end focus & playing-vs-paused transitions
    let fabric = EventFabric::new();
    let sim = SimSessionAdapter::new(fabric.clone());
    sim.set_track_queue(
        "spotify",
        vec![SimTrack::new("Track 1", "A", "Al", 200_000)],
        0,
    );
    sim.upsert_session(sp);
    sim.upsert_session(mk_win_session(
        "apple",
        "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App",
        "Nights",
        PlaybackState::Paused,
        false,
    ));
    sim.upsert_session(ch);
    assert_eq!(sim.current_authoritative().unwrap().source_id, "Spotify");

    // Focus Chrome (Playing) -> switches to Chrome and bumps epoch
    let e_before = sim.session_epoch();
    let snap = sim.set_focus("chrome").unwrap();
    assert_eq!(snap.source_id, "Chrome");
    assert!(snap.session_epoch > e_before);

    // Apple starts Playing and gets focus -> Apple wins
    sim.set_playback_state("apple", PlaybackState::Playing);
    let snap2 = sim.set_focus("apple").unwrap();
    assert_eq!(snap2.source_id, "Apple Music");

    // Apple pauses while Chrome & Spotify still Playing -> Tier 2/3 promotes Playing source
    sim.set_playback_state("apple", PlaybackState::Paused);
    let auth_after_pause = sim.current_authoritative().unwrap();
    assert_eq!(auth_after_pause.state, PlaybackState::Playing);
    assert!(auth_after_pause.source_id == "Chrome" || auth_after_pause.source_id == "Spotify");
}

#[test]
fn t5_windows_pipe_validation_win001_win008_state_and_artist_album_cleanup() {
    // WIN-001 CRLF stripping
    assert_eq!(strip_crlf("ok\r\n"), "ok");
    assert_eq!(strip_crlf("unavailable\r\n"), "unavailable");
    assert_eq!(
        strip_crlf("{\"Tracking\":true}\r\n\n"),
        "{\"Tracking\":true}"
    );
    assert_eq!(ControlReply::parse("ok\r\n").unwrap(), ControlReply::Ok);
    assert_eq!(
        ControlReply::parse("  unavailable\r\n").unwrap(),
        ControlReply::Unavailable
    );

    // WIN-008 >256 UTF-16 code-unit rejection (exact boundary 256 ok, 257 rejected)
    let exact_256 = "x".repeat(256);
    assert_eq!(validate_command(&exact_256, 256).unwrap(), exact_256);
    let over_257 = "x".repeat(257);
    assert_eq!(
        validate_command(&over_257, 256).unwrap_err(),
        PipeError::CommandTooLong { len: 257, max: 256 }
    );
    // Surrogate-pair emoji counts as 2 UTF-16 units (255 + 2 = 257 > 256)
    let emoji_257 = format!("{}🎵", "a".repeat(255));
    assert_eq!(
        validate_command(&emoji_257, 256).unwrap_err(),
        PipeError::CommandTooLong { len: 257, max: 256 }
    );
    assert!(matches!(
        validate_command("", 256),
        Err(PipeError::EmptyCommand)
    ));
    assert!(matches!(
        validate_command("status\r\nmedia:toggle", 256),
        Err(PipeError::InvalidCommand(_))
    ));

    // Observed.State 0/1/2 + "Artist — Album" (em-dash & en-dash) cleanup
    assert_eq!(
        clean_artist_and_album("Frank Ocean — Blonde", ""),
        ("Frank Ocean".into(), "Blonde".into())
    );
    assert_eq!(
        clean_artist_and_album("Daft Punk – Discovery", ""),
        ("Daft Punk".into(), "Discovery".into())
    );
    assert_eq!(
        clean_artist_and_album("M83 — Live", "Explicit Album"),
        ("M83 — Live".into(), "Explicit Album".into())
    );

    for (code, expected_state) in [
        (0, PlaybackState::Stopped),
        (1, PlaybackState::Paused),
        (2, PlaybackState::Playing),
    ] {
        let json = format!(
            "{{\"Tracking\":true,\"Status\":\"ok\",\"Playback\":\"Sin sesión\",\"Observed\":{{\"Source\":\"msedge.exe\",\"SessionKey\":\"msedge.exe\",\"Title\":\"Nights\",\"Artist\":\"Frank Ocean — Blonde\",\"Album\":\"\",\"State\":{code},\"PositionMs\":1500,\"DurationMs\":307000}}}}\r\n"
        );
        let dash = DashboardSnapshot::from_json_str(&json).expect("valid snapshot");
        let obs = dash.observed.expect("observed present");
        assert_eq!(obs.state, expected_state);
        assert_eq!(dash.playback_state, expected_state);
        assert_eq!(obs.source, "Edge");
        assert_eq!(obs.artist, "Frank Ocean");
        assert_eq!(obs.album, "Blonde");
        assert_eq!(
            obs.track_id,
            compute_track_id("Nights", "Frank Ocean", "Blonde")
        );
    }

    // Transient buffering title filtering predicate
    for transient in [
        "Conectando…",
        "Conectando...",
        "connecting",
        "Cargando…",
        "Loading...",
        "  Buffering...  ",
    ] {
        assert!(
            is_transient_buffering_title(transient),
            "expected transient buffering title: {transient:?}"
        );
    }
    for real in ["Midnight City", "Loading Zone", "Connecting the Dots", ""] {
        assert!(
            !is_transient_buffering_title(real),
            "unexpected transient match for: {real:?}"
        );
    }
}

#[cfg(windows)]
#[test]
fn t5_windows_isolated_pipe_concurrent_clients_serialized_through_adapter() {
    let pipe_name = next_isolated_test_pipe_name();
    let calls = Arc::new(AtomicUsize::new(0));
    let calls_srv = Arc::clone(&calls);

    let mut server = IsolatedTestPipeServer::spawn(pipe_name.clone(), move |cmd| {
        let n = calls_srv.fetch_add(1, Ordering::SeqCst);
        match cmd {
            "media:toggle" => "ok\r\n".to_string(),
            "media:next" => "ok".to_string(),
            "media:previous" => "unavailable".to_string(),
            "status" => {
                let sample = ObservedMediaSample {
                    source: "Spotify".to_string(),
                    raw_source: "Spotify.exe".to_string(),
                    session_key: "Spotify.exe".to_string(),
                    title: "One More Time".to_string(),
                    artist: "Daft Punk — Discovery".to_string(),
                    album: "".to_string(),
                    state: if n.is_multiple_of(2) {
                        PlaybackState::Playing
                    } else {
                        PlaybackState::Paused
                    },
                    position_ms: 42_000,
                    duration_ms: 320_000,
                    utc: "2026-11-23T20:00:00Z".to_string(),
                    clock_ms: 100.0,
                    artwork_path: None,
                    genres: vec![],
                    track_id: String::new(),
                };
                let dash = DashboardSnapshot {
                    tracking: true,
                    status: "Detectando · guardado local".to_string(),
                    playback: sample.state.as_str().to_string(),
                    playback_state: sample.state,
                    current: None,
                    history: vec![],
                    total_listened_ms: 42_000,
                    qualified_plays: 1,
                    pending_sync: 0,
                    database_path: "in-memory-test".to_string(),
                    observed: Some(sample),
                };
                dash.to_json().to_json_string()
            }
            _ => r#"{"error":"Unknown command"}"#.to_string(),
        }
    })
    .expect("spawn isolated test pipe server");

    // Pre-check WIN-008 via MoodmPipeClient without touching live pipe
    let raw_client = MoodmPipeClient::new(PipeConfig::for_pipe(&pipe_name));
    assert!(matches!(
        raw_client.send_raw(&"z".repeat(257)),
        Err(PipeError::CommandTooLong { len: 257, max: 256 })
    ));
    assert_eq!(
        raw_client.media_previous().unwrap(),
        ControlReply::Unavailable
    );

    // Concurrent threads serialized safely through PipeMediaAdapter -> EventFabric
    let fabric = EventFabric::new();
    let adapter = Arc::new(PipeMediaAdapter::with_fabric(
        PipeConfig::for_pipe(&pipe_name).with_timeout_ms(5_000),
        fabric.clone(),
    ));

    const THREADS: usize = 8;
    const OPS_PER_THREAD: usize = 5;
    let barrier = Arc::new(Barrier::new(THREADS));
    let mut handles = Vec::new();

    for t in 0..THREADS {
        let a = Arc::clone(&adapter);
        let b = Arc::clone(&barrier);
        handles.push(thread::spawn(move || {
            b.wait();
            for step in 0..OPS_PER_THREAD {
                if (t + step) % 3 == 0 {
                    let out = a
                        .dispatch_control(ControlAction::Toggle)
                        .expect("serialized toggle succeeds");
                    assert!(out.accepted);
                    let snap = out.snapshot.expect("snapshot present");
                    assert_eq!(snap.artist, "Daft Punk");
                    assert_eq!(snap.album, "Discovery");
                } else {
                    let snap = a
                        .poll_snapshot()
                        .expect("serialized poll succeeds")
                        .expect("session present");
                    assert_eq!(snap.source_id, "Spotify");
                    assert_eq!(snap.artist, "Daft Punk");
                    assert_eq!(snap.album, "Discovery");
                }
            }
        }));
    }

    for h in handles {
        h.join().expect("concurrent pipe client thread join");
    }
    assert!(fabric.latest_snapshot().is_some());
    assert!(calls.load(Ordering::SeqCst) >= THREADS * OPS_PER_THREAD);

    server.shutdown();
}

#[test]
fn t5_windows_adapter_resyncs_epoch_when_fabric_epoch_advances_externally() {
    let fabric = EventFabric::new();
    let sim = SimSessionAdapter::new(fabric.clone());

    sim.upsert_session(mk_win_session(
        "spotify",
        "Spotify.exe",
        "Midnight City",
        PlaybackState::Playing,
        true,
    ));
    assert_eq!(fabric.active_epoch(), 1);

    // Another publisher advances fabric epoch externally to 5
    fabric.publish(
        EnvelopeBuilder::new(TOPIC_MUSIC_PLAYBACK_CHANGED)
            .source_id("External")
            .session_id("ext-sess")
            .session_epoch(5)
            .sequence(1)
            .priority(Priority::Control)
            .payload(Value::String("Playing".into()))
            .build_unassigned(),
    );
    assert_eq!(fabric.active_epoch(), 5);

    // Existing session updates state -> must NOT be silently dropped by Fabric as RejectedStaleEpoch
    let rejected_before = fabric.stats().rejected_stale_epoch_count;
    let snap = sim
        .set_playback_state("spotify", PlaybackState::Paused)
        .expect("snapshot returned");
    assert_eq!(
        fabric.stats().rejected_stale_epoch_count,
        rejected_before,
        "SimSessionAdapter emitted stale epoch {} < fabric epoch 5 and silently dropped update",
        snap.session_epoch
    );
    assert_eq!(
        fabric.latest_snapshot().unwrap().state,
        PlaybackState::Paused
    );
}

// ============================================================================
// 3. INTELLIGENCE CORE THRESHOLDS & ANTI-FABRICATION
// ============================================================================

#[test]
fn t5_intel_exact_5s_gap_30s_qualified_80pct_completed_30pct_skip_boundaries() {
    // 1. 4,999 ms vs 5,000 ms vs 5,001 ms monotonic gap boundary
    let mut tracker = PlaybackTracker::new();
    tracker.observe(mk_track_sample(
        "Song A",
        "Art",
        PlaybackState::Playing,
        0,
        100_000,
        1_000,
    ));

    // +4,999 ms -> included (no ObservationGap)
    let ev_4999 = tracker.observe(mk_track_sample(
        "Song A",
        "Art",
        PlaybackState::Playing,
        4_999,
        100_000,
        1_000 + MAX_MONOTONIC_GAP_MS - 1,
    ));
    assert!(!ev_4999
        .iter()
        .any(|e| e.event_type == ListeningEventType::ObservationGap));
    assert_eq!(tracker.current_session().unwrap().listened_ms, 4_999);

    // +5,000 ms (exact MAX_MONOTONIC_GAP_MS) -> included (no ObservationGap)
    let ev_5000 = tracker.observe(mk_track_sample(
        "Song A",
        "Art",
        PlaybackState::Playing,
        9_999,
        100_000,
        1_000 + MAX_MONOTONIC_GAP_MS - 1 + MAX_MONOTONIC_GAP_MS,
    ));
    assert!(!ev_5000
        .iter()
        .any(|e| e.event_type == ListeningEventType::ObservationGap));
    assert_eq!(tracker.current_session().unwrap().listened_ms, 9_999);

    // +5,001 ms -> excluded + ObservationGap emitted
    let mono_before_gap = 1_000 + MAX_MONOTONIC_GAP_MS - 1 + MAX_MONOTONIC_GAP_MS;
    let ev_5001 = tracker.observe(mk_track_sample(
        "Song A",
        "Art",
        PlaybackState::Playing,
        15_000,
        100_000,
        mono_before_gap + MAX_MONOTONIC_GAP_MS + 1,
    ));
    assert!(ev_5001
        .iter()
        .any(|e| e.event_type == ListeningEventType::ObservationGap));
    assert_eq!(tracker.current_session().unwrap().listened_ms, 9_999);

    // 2. 29,999 ms vs 30,000 ms qualification boundary
    let mut t2 = PlaybackTracker::new();
    let mut mono = 0u64;
    t2.observe(mk_track_sample(
        "Song Q",
        "Art",
        PlaybackState::Playing,
        0,
        100_000,
        mono,
    ));
    for _ in 0..5 {
        mono += 5_000;
        t2.observe(mk_track_sample(
            "Song Q",
            "Art",
            PlaybackState::Playing,
            mono,
            100_000,
            mono,
        ));
    }
    // Now at 25,000 ms; add 4,999 ms -> 29,999 ms (must NOT qualify!)
    mono += 4_999;
    let ev_29999 = t2.observe(mk_track_sample(
        "Song Q",
        "Art",
        PlaybackState::Playing,
        mono,
        100_000,
        mono,
    ));
    assert!(!ev_29999
        .iter()
        .any(|e| e.event_type == ListeningEventType::PlayQualified));
    assert_eq!(
        t2.current_session().unwrap().listened_ms,
        QUALIFIED_THRESHOLD_MS - 1
    );
    assert!(!t2.current_session().unwrap().qualified);

    let mut store = HistoryStore::new();
    assert_eq!(
        store.record_qualified_listen(t2.current_session().unwrap().clone()),
        RecordOutcome::RejectedNotQualified
    );

    // +1 ms -> 30,000 ms (MUST qualify!)
    mono += 1;
    let ev_30000 = t2.observe(mk_track_sample(
        "Song Q",
        "Art",
        PlaybackState::Playing,
        mono,
        100_000,
        mono,
    ));
    assert!(ev_30000
        .iter()
        .any(|e| e.event_type == ListeningEventType::PlayQualified));
    assert_eq!(
        t2.current_session().unwrap().listened_ms,
        QUALIFIED_THRESHOLD_MS
    );
    assert!(t2.current_session().unwrap().qualified);
    assert_eq!(
        store.record_qualified_listen(t2.current_session().unwrap().clone()),
        RecordOutcome::Recorded
    );

    // 3. 79.9% (79,900 ms) vs 80.0% (80,000 ms) completion boundary (duration=100,000 ms)
    while t2.current_session().unwrap().listened_ms < 75_000 {
        mono += 5_000;
        t2.observe(mk_track_sample(
            "Song Q",
            "Art",
            PlaybackState::Playing,
            mono,
            100_000,
            mono,
        ));
    }
    mono += 4_900; // 79,900 ms = 79.9%
    let ev_799 = t2.observe(mk_track_sample(
        "Song Q",
        "Art",
        PlaybackState::Playing,
        mono,
        100_000,
        mono,
    ));
    assert!(!ev_799
        .iter()
        .any(|e| e.event_type == ListeningEventType::PlayCompleted));
    let cur_799 = t2.current_session().unwrap();
    assert!(!cur_799.completed);
    assert!(((cur_799.listened_ms as f64) / (cur_799.duration_ms as f64)) < COMPLETED_RATIO);

    mono += 100; // 80,000 ms = 80.0%
    let ev_800 = t2.observe(mk_track_sample(
        "Song Q",
        "Art",
        PlaybackState::Playing,
        mono,
        100_000,
        mono,
    ));
    assert!(ev_800
        .iter()
        .any(|e| e.event_type == ListeningEventType::PlayCompleted));
    assert!(t2.current_session().unwrap().completed);

    // 4. < 30% (29,999 ms) vs >= 30% (30,000 ms) skip boundary (duration=100,000 ms)
    let mut t_skip = PlaybackTracker::new();
    let mut m = 0u64;
    t_skip.observe(mk_track_sample(
        "SkipMe",
        "Art",
        PlaybackState::Playing,
        0,
        100_000,
        m,
    ));
    for _ in 0..5 {
        m += 5_000;
        t_skip.observe(mk_track_sample(
            "SkipMe",
            "Art",
            PlaybackState::Playing,
            m,
            100_000,
            m,
        ));
    }
    m += 4_000; // 29,000 ms
    t_skip.observe(mk_track_sample(
        "SkipMe",
        "Art",
        PlaybackState::Playing,
        m,
        100_000,
        m,
    ));
    m += 999; // 29,999 ms on TrackChanged (< 30.0% of 100,000 ms)
    let skip_evs = t_skip.observe(mk_track_sample(
        "NextTrack",
        "Art",
        PlaybackState::Playing,
        0,
        100_000,
        m,
    ));
    assert!(skip_evs
        .iter()
        .any(|e| e.event_type == ListeningEventType::Skip));
    let skipped_sess = &t_skip.completed_sessions()[0];
    assert!(skipped_sess.skipped);
    assert!(
        ((skipped_sess.listened_ms as f64) / (skipped_sess.duration_ms as f64)) < SKIPPED_RATIO
    );

    // NextTrack reaches exactly 30,000 ms (>= 30.0%) on TrackChanged -> NOT skipped
    for _ in 0..6 {
        m += 5_000;
        t_skip.observe(mk_track_sample(
            "NextTrack",
            "Art",
            PlaybackState::Playing,
            m,
            100_000,
            m,
        ));
    }
    let no_skip_evs = t_skip.observe(mk_track_sample(
        "ThirdTrack",
        "Art",
        PlaybackState::Playing,
        0,
        100_000,
        m,
    ));
    assert!(!no_skip_evs
        .iter()
        .any(|e| e.event_type == ListeningEventType::Skip));
    assert!(!t_skip.completed_sessions()[1].skipped);
}

#[test]
fn t5_intel_track_changed_preserves_closing_track_duration_and_skip_classification() {
    let mut tracker = PlaybackTracker::new();
    let mut mono = 0u64;

    // Play Track A (100,000 ms) for 78,000 ms (78%)
    tracker.observe(mk_track_sample(
        "Short Song A",
        "Artist A",
        PlaybackState::Playing,
        0,
        100_000,
        mono,
    ));
    for step in 1..=19 {
        mono += 4_000;
        tracker.observe(mk_track_sample(
            "Short Song A",
            "Artist A",
            PlaybackState::Playing,
            step * 4_000,
            100_000,
            mono,
        ));
    }
    mono += 2_000;
    tracker.observe(mk_track_sample(
        "Short Song A",
        "Artist A",
        PlaybackState::Playing,
        78_000,
        100_000,
        mono,
    ));
    assert_eq!(tracker.current_session().unwrap().listened_ms, 78_000);

    // 3,000 ms later (81,000 ms total = 81% of Track A), switch to a 500,000 ms Track B
    mono += 3_000;
    let evs = tracker.observe(mk_track_sample(
        "Long Song B",
        "Artist B",
        PlaybackState::Playing,
        0,
        500_000,
        mono,
    ));

    let closed_a = &tracker.completed_sessions()[0];
    assert_eq!(
        closed_a.duration_ms, 100_000,
        "closing Track A must retain Track A's duration (100_000), not Track B's (500_000)"
    );
    assert_eq!(closed_a.listened_ms, 81_000);
    assert_eq!(closed_a.position_end_ms, 78_000);
    assert!(
        closed_a.completed,
        "Track A listened 81,000 / 100,000 (81%) must be marked completed"
    );
    assert!(
        !closed_a.skipped,
        "Track A listened 81% must NOT be marked skipped"
    );
    assert!(!evs.iter().any(|e| e.event_type == ListeningEventType::Skip));
}

#[test]
fn t5_intel_stopped_state_closes_session_with_end_reason_stopped() {
    let mut tracker = PlaybackTracker::new();
    let mut mono = 0u64;
    tracker.observe(mk_track_sample(
        "Song S",
        "Art",
        PlaybackState::Playing,
        0,
        200_000,
        mono,
    ));
    for _ in 0..7 {
        mono += 5_000;
        tracker.observe(mk_track_sample(
            "Song S",
            "Art",
            PlaybackState::Playing,
            mono,
            200_000,
            mono,
        ));
    }

    mono += 1_000;
    let stop_evs = tracker.observe(mk_track_sample(
        "Song S",
        "Art",
        PlaybackState::Stopped,
        36_000,
        200_000,
        mono,
    ));

    assert!(stop_evs
        .iter()
        .any(|e| e.event_type == ListeningEventType::Stop));
    assert!(
        stop_evs
            .iter()
            .any(|e| e.event_type == ListeningEventType::End),
        "Stopped state must emit End event"
    );
    assert!(
        tracker.current_session().is_none(),
        "Stopped state must close current_session"
    );
    assert_eq!(tracker.completed_sessions().len(), 1);
    assert_eq!(
        tracker.completed_sessions()[0].end_reason,
        Some(EndReason::Stopped)
    );
}

#[test]
fn t5_intel_possible_repeat_vs_restart_boundaries() {
    // 1. Qualified AND prev.position_ms >= 80% AND new pos < 3,000 AND drop > 10,000 -> PossibleRepeat
    let mut tracker = PlaybackTracker::new();
    let mut mono = 0u64;
    tracker.observe(mk_track_sample(
        "Track R",
        "Art",
        PlaybackState::Playing,
        0,
        100_000,
        mono,
    ));
    for step in 1..=8 {
        mono += 4_000;
        tracker.observe(mk_track_sample(
            "Track R",
            "Art",
            PlaybackState::Playing,
            step * 10_000, // reaches 80,000 ms (80%) while listened_ms = 32,000 ms (qualified)
            100_000,
            mono,
        ));
    }
    mono += 1_000;
    let rep_evs = tracker.observe(mk_track_sample(
        "Track R",
        "Art",
        PlaybackState::Playing,
        2_999, // exact < 3,000 boundary
        100_000,
        mono,
    ));
    assert!(rep_evs
        .iter()
        .any(|e| e.event_type == ListeningEventType::RepeatCandidate));
    assert_eq!(
        tracker.completed_sessions()[0].end_reason,
        Some(EndReason::PossibleRepeat)
    );
    assert!(tracker.current_session().unwrap().repeat_candidate);

    // 2. Qualified BUT prev.position_ms < 80% (79,999 ms) -> Restart (NOT PossibleRepeat)
    let mut t_restart = PlaybackTracker::new();
    let mut m2 = 0u64;
    t_restart.observe(mk_track_sample(
        "Track R2",
        "Art",
        PlaybackState::Playing,
        0,
        100_000,
        m2,
    ));
    for step in 1..=8 {
        m2 += 4_000;
        let pos = if step == 8 { 79_999 } else { step * 9_000 };
        t_restart.observe(mk_track_sample(
            "Track R2",
            "Art",
            PlaybackState::Playing,
            pos,
            100_000,
            m2,
        ));
    }
    m2 += 1_000;
    let restart_evs = t_restart.observe(mk_track_sample(
        "Track R2",
        "Art",
        PlaybackState::Playing,
        100,
        100_000,
        m2,
    ));
    assert!(!restart_evs
        .iter()
        .any(|e| e.event_type == ListeningEventType::RepeatCandidate));
    assert_eq!(
        t_restart.completed_sessions()[0].end_reason,
        Some(EndReason::Restart)
    );
    assert!(!t_restart.current_session().unwrap().repeat_candidate);

    // 3. New pos == 3,000 (not < 3,000) -> SeekOrTimelineCorrection, does NOT close session
    m2 += 1_000;
    t_restart.observe(mk_track_sample(
        "Track R2",
        "Art",
        PlaybackState::Playing,
        50_000,
        100_000,
        m2,
    ));
    m2 += 1_000;
    let seek_evs = t_restart.observe(mk_track_sample(
        "Track R2",
        "Art",
        PlaybackState::Playing,
        3_000,
        100_000,
        m2,
    ));
    assert!(seek_evs
        .iter()
        .any(|e| e.event_type == ListeningEventType::SeekOrTimelineCorrection));
    assert_eq!(t_restart.completed_sessions().len(), 1);
}

#[test]
fn t5_intel_listen_qualified_dedup_and_qualification_gate() {
    let fabric = EventFabric::with_config(FabricConfig {
        dedup_capacity: 64,
        default_max_queue_len: 64,
    });
    let (_, sub) = fabric
        .subscribe(SubscriptionConfig::new("intel").with_topics([TOPIC_MUSIC_LISTEN_QUALIFIED]));

    let track_id = compute_track_id("Nights", "Frank Ocean", "Blonde");
    let mk_listen_payload = |sid: &str, listened_ms: i64| {
        mk_record(
            "ListenRecord",
            vec![
                ("sessionId", Value::String(sid.into())),
                ("trackId", Value::String(track_id.clone())),
                ("title", Value::String("Nights".into())),
                ("artist", Value::String("Frank Ocean".into())),
                ("album", Value::String("Blonde".into())),
                ("sourceId", Value::String("Apple Music".into())),
                ("listenedMs", Value::Int(listened_ms)),
                ("durationMs", Value::Int(307_000)),
                ("completed", Value::Bool(false)),
            ],
        )
    };

    // Duplicate (session_id, track_id) without explicit idempotencyKey -> Fabric deduplicates
    let e1 = EnvelopeBuilder::new(TOPIC_MUSIC_LISTEN_QUALIFIED)
        .source_id("Apple Music")
        .session_id("sess-1")
        .session_epoch(1)
        .sequence(1)
        .occurred_at_unix_ms(1_700_000_000_000)
        .priority(Priority::Background)
        .payload(mk_listen_payload("sess-1", 45_000))
        .build_unassigned();
    assert!(fabric.publish(e1.clone()).is_accepted());

    let e1_dup = EnvelopeBuilder::new(TOPIC_MUSIC_LISTEN_QUALIFIED)
        .source_id("Apple Music")
        .session_id("sess-1")
        .session_epoch(1)
        .sequence(2)
        .occurred_at_unix_ms(1_700_000_010_000)
        .priority(Priority::Background)
        .payload(mk_listen_payload("sess-1", 55_000))
        .build_unassigned();
    assert_eq!(fabric.publish(e1_dup), PublishOutcome::Deduplicated);

    // Same track_id in a different session_id -> accepted
    let e2 = EnvelopeBuilder::new(TOPIC_MUSIC_LISTEN_QUALIFIED)
        .source_id("Apple Music")
        .session_id("sess-2")
        .session_epoch(1)
        .sequence(1)
        .occurred_at_unix_ms(1_700_000_100_000)
        .priority(Priority::Background)
        .payload(mk_listen_payload("sess-2", 60_000))
        .build_unassigned();
    assert!(fabric.publish(e2).is_accepted());

    let mut orch = IntelligenceOrchestrator::new();
    let all = CapabilitySet::all_intelligence();
    assert_eq!(orch.drain_fabric_subscription(&all, &sub).unwrap(), 2);
    // Re-ingesting e1 directly into orchestrator is deduplicated
    assert!(!orch.ingest_fabric_event(&all, &e1).unwrap());
    assert_eq!(orch.query_replay(&all).unwrap().data.total_plays, 2);

    // Adversarial unqualified listen (5,000 ms, completed=false) via ingest_fabric_event
    // must NOT bypass the >=30s / >=80% qualification gate!
    let bogus = EnvelopeBuilder::new(TOPIC_MUSIC_LISTEN_QUALIFIED)
        .source_id("Apple Music")
        .session_id("sess-bogus-5s")
        .session_epoch(1)
        .sequence(1)
        .occurred_at_unix_ms(1_700_000_200_000)
        .priority(Priority::Background)
        .payload(mk_listen_payload("sess-bogus-5s", 5_000))
        .build_unassigned();
    let bogus_ingested = orch.ingest_fabric_event(&all, &bogus).unwrap();
    assert!(
        !bogus_ingested,
        "ingest_fabric_event accepted an unqualified 5_000 ms listen by forcing session.qualified = true"
    );
}

#[test]
fn t5_intel_soft_delete_all_sessions_anti_fabrication_and_capability_denials() {
    let mut orch = IntelligenceOrchestrator::new();
    let all = CapabilitySet::all_intelligence();
    let none = CapabilitySet::empty();

    let s1 = ListeningSession::new(
        "s1",
        "Midnight City",
        "M83",
        "Hurry Up, We're Dreaming",
        "Spotify",
        1_700_000_000_000,
        243_000,
        60_000,
    );
    let s2 = ListeningSession::new(
        "s2",
        "Nights",
        "Frank Ocean",
        "Blonde",
        "Apple Music",
        1_700_000_500_000,
        307_000,
        90_000,
    );
    let tid1 = s1.track_id.clone();

    // Exhaustive capability denial checks on writes and reads
    assert_eq!(
        orch.record_listen(&none, s1.clone()).unwrap_err(),
        IntelligenceError::CapabilityDenied {
            required: Capability::HistoryWrite,
            context: "record_listen".into()
        }
    );
    assert_eq!(
        orch.record_qualified_listen(&none, s1.clone()).unwrap_err(),
        IntelligenceError::CapabilityDenied {
            required: Capability::HistoryWrite,
            context: "record_qualified_listen".into()
        }
    );
    assert_eq!(
        orch.exclude_session(&none, "s1").unwrap_err(),
        IntelligenceError::CapabilityDenied {
            required: Capability::HistoryWrite,
            context: "exclude_session".into()
        }
    );
    assert_eq!(
        orch.add_lyric_snippet(
            &none,
            LyricSnippet {
                track_id: tid1.clone(),
                title: "Midnight City".into(),
                artist: "M83".into(),
                time_ms: 1000,
                text: "line".into(),
            }
        )
        .unwrap_err(),
        IntelligenceError::CapabilityDenied {
            required: Capability::HistoryWrite,
            context: "add_lyric_snippet".into()
        }
    );
    assert_eq!(
        orch.add_undertone_note(
            &none,
            UndertoneNote {
                id: "n1".into(),
                track_key: "midnight city::m83".into(),
                track_id: tid1.clone(),
                time_sec: 10.0,
                end_sec: None,
                category: UndertoneNoteCategory::Mix,
                text: "synth".into(),
                created_at_unix_ms: 1_700_000_000_000,
            }
        )
        .unwrap_err(),
        IntelligenceError::CapabilityDenied {
            required: Capability::HistoryWrite,
            context: "add_undertone_note".into()
        }
    );
    assert_eq!(
        orch.add_journal_entry(
            &none,
            JournalEntry {
                id: "j1".into(),
                created_at_unix_ms: 1_700_000_000_000,
                declared_mood: Some(PulseMoodId::Calma),
                note: "calm".into(),
                music_summary: "calm".into(),
            }
        )
        .unwrap_err(),
        IntelligenceError::CapabilityDenied {
            required: Capability::HistoryWrite,
            context: "add_journal_entry".into()
        }
    );

    let read_only = CapabilitySet::from_caps([Capability::AnalysisRead]);
    let write_only = CapabilitySet::from_caps([Capability::HistoryWrite]);
    assert_eq!(
        orch.query_history(&write_only).unwrap_err(),
        IntelligenceError::CapabilityDenied {
            required: Capability::AnalysisRead,
            context: "query_history".into()
        }
    );
    assert_eq!(
        orch.query_replay(&write_only).unwrap_err(),
        IntelligenceError::CapabilityDenied {
            required: Capability::AnalysisRead,
            context: "query_replay".into()
        }
    );
    assert_eq!(
        orch.query_pulse(&write_only, 30, 1_700_001_000_000)
            .unwrap_err(),
        IntelligenceError::CapabilityDenied {
            required: Capability::AnalysisRead,
            context: "query_pulse".into()
        }
    );
    assert_eq!(
        orch.propose_mood_shift(
            &write_only,
            PulseMoodId::Euforia,
            MoodShiftStrategy::Continuar
        )
        .unwrap_err(),
        IntelligenceError::CapabilityDenied {
            required: Capability::AnalysisRead,
            context: "propose_mood_shift".into()
        }
    );
    assert_eq!(
        orch.query_memory(&write_only, "M83").unwrap_err(),
        IntelligenceError::CapabilityDenied {
            required: Capability::AnalysisRead,
            context: "query_memory".into()
        }
    );
    assert_eq!(
        orch.query_undertone(&write_only, &tid1).unwrap_err(),
        IntelligenceError::CapabilityDenied {
            required: Capability::AnalysisRead,
            context: "query_undertone".into()
        }
    );
    assert_eq!(
        orch.query_lyrics(&read_only, &tid1).unwrap_err(),
        IntelligenceError::CapabilityDenied {
            required: Capability::LyricsRead,
            context: "query_lyrics".into()
        }
    );

    // Record 2 verified sessions -> queries succeed with grounded provenance
    assert_eq!(
        orch.record_qualified_listen(&all, s1).unwrap(),
        RecordOutcome::Recorded
    );
    assert_eq!(
        orch.record_qualified_listen(&all, s2).unwrap(),
        RecordOutcome::Recorded
    );
    assert_eq!(orch.query_replay(&all).unwrap().data.total_plays, 2);
    assert_eq!(
        orch.query_pulse(&all, 30, 1_700_001_000_000)
            .unwrap()
            .data
            .disclaimer,
        PULSE_ETHICAL_DISCLAIMER
    );
    assert!(!orch
        .query_memory(&all, "M83")
        .unwrap()
        .data
        .matches
        .is_empty());

    // Exclude ALL sessions -> Replay, Pulse, Memory, History, MoodShift MUST all fail with InsufficientVerifiedData
    assert!(orch.exclude_session(&all, "s1").unwrap());
    assert!(orch.exclude_session(&all, "s2").unwrap());

    assert!(matches!(
        orch.query_history(&all),
        Err(IntelligenceError::InsufficientVerifiedData { .. })
    ));
    assert!(matches!(
        orch.query_replay(&all),
        Err(IntelligenceError::InsufficientVerifiedData { .. })
    ));
    assert!(matches!(
        orch.query_pulse(&all, 30, 1_700_001_000_000),
        Err(IntelligenceError::InsufficientVerifiedData { .. })
    ));
    assert!(matches!(
        orch.propose_mood_shift(&all, PulseMoodId::Euforia, MoodShiftStrategy::Continuar),
        Err(IntelligenceError::InsufficientVerifiedData { .. })
    ));
    assert!(matches!(
        orch.query_memory(&all, "M83"),
        Err(IntelligenceError::InsufficientVerifiedData { .. })
    ));
}

#[test]
fn t5_intel_undertone_v2_serialization_contains_zero_valence_field() {
    let ut = UndertoneAnalysis::new(
        "Midnight City",
        "M83",
        "Hurry Up, We're Dreaming",
        UndertoneSourceKind::VaultAudio,
        1_700_000_000_000,
        105.0,
        "Si menor",
        "menor",
        "10A",
        78.0,
        64.0,
        7.4,
        2450.0,
        -9.2,
    )
    .with_provenance("bpm", EstimateProvenance::Measured);

    assert_eq!(ut.schema_version, 2);
    let val = ut.to_value();
    assert!(val.get_field("valence").is_none());
    let json = val.to_json();
    let serialized = json.to_json_string();
    assert!(
        !serialized.to_ascii_lowercase().contains("valence"),
        "UndertoneAnalysis v2 serialization leaked forbidden `valence` field: {serialized}"
    );
    assert_eq!(json.get("bpm").and_then(|v| v.as_f64()), Some(105.0));
    assert_eq!(
        json.get("keyLabel").and_then(|v| v.as_str()),
        Some("Si menor")
    );
    assert_eq!(json.get("mode").and_then(|v| v.as_str()), Some("menor"));
    assert_eq!(json.get("energyPct").and_then(|v| v.as_f64()), Some(78.0));
    assert_eq!(
        json.get("brightnessPct").and_then(|v| v.as_f64()),
        Some(64.0)
    );

    let hint = ut.to_pulse_hint();
    assert_eq!(hint.bpm, Some(105.0));
    assert_eq!(hint.energy_pct, Some(78.0));
}
