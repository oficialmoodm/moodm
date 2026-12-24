use std::collections::{HashMap, HashSet, VecDeque};
use std::fmt;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

use mesh_core::{
    compute_track_id, is_authoritative_host_only_topic, EventEnvelope, PlaybackSnapshot, Priority,
    Value,
};

use crate::breaker::{CircuitBreaker, CircuitBreakerConfig, CircuitState};
use crate::envelope::{
    ensure_event_id, extract_coalesce_key, topic_matches, EnvelopeBuilder,
    TOPIC_MUSIC_LISTEN_QUALIFIED,
};
use crate::snapshot::apply_event_to_snapshot;

/// Opaque unique identifier for a subscriber registered with [`EventFabric`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct SubscriberId(pub u64);

impl fmt::Display for SubscriberId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "sub-{}", self.0)
    }
}

/// Outcome of publishing an [`EventEnvelope`] into [`EventFabric`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PublishOutcome {
    Accepted { event_id: u64, delivered_to: usize },
    RejectedStaleEpoch,
    RejectedOutOfOrder,
    RejectedUnauthorizedTopic,
    Deduplicated,
}

impl PublishOutcome {
    pub fn is_accepted(&self) -> bool {
        matches!(self, PublishOutcome::Accepted { .. })
    }

    pub fn event_id(&self) -> Option<u64> {
        match self {
            PublishOutcome::Accepted { event_id, .. } => Some(*event_id),
            _ => None,
        }
    }

    pub fn delivered_to(&self) -> usize {
        match self {
            PublishOutcome::Accepted { delivered_to, .. } => *delivered_to,
            _ => 0,
        }
    }
}

/// Fabric-wide configuration.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FabricConfig {
    pub dedup_capacity: usize,
    pub default_max_queue_len: usize,
}

impl Default for FabricConfig {
    fn default() -> Self {
        Self {
            dedup_capacity: 65_536,
            default_max_queue_len: 256,
        }
    }
}

/// Per-subscriber configuration.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SubscriptionConfig {
    pub name: String,
    /// Topic filter patterns (exact match, `"*"`, or `"prefix.*"`). Empty = subscribe to all topics.
    pub topics: Vec<String>,
    /// Bounded queue capacity across all three priority lanes.
    pub max_queue_len: usize,
    /// When true, `Priority::Visual` events with the same `(topic, coalesce_key)` coalesce in-place.
    pub coalesce_visual: bool,
    /// Circuit breaker configuration for this subscriber.
    pub breaker: CircuitBreakerConfig,
    /// When false, authoritative host-only topics (`identity.*`, `device.*`, `account.*`, `security.*`)
    /// are strictly filtered out even if `topics` contains `"*"` or `"*.*"`.
    pub allow_authoritative_topics: bool,
}

impl Default for SubscriptionConfig {
    fn default() -> Self {
        Self {
            name: "subscriber".to_string(),
            topics: Vec::new(),
            max_queue_len: 256,
            coalesce_visual: true,
            breaker: CircuitBreakerConfig::default(),
            allow_authoritative_topics: true,
        }
    }
}

impl SubscriptionConfig {
    pub fn new(name: impl Into<String>) -> Self {
        Self {
            name: name.into(),
            ..Self::default()
        }
    }

    pub fn with_topics<I, S>(mut self, topics: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: Into<String>,
    {
        self.topics = topics.into_iter().map(Into::into).collect();
        self
    }

    pub fn with_max_queue_len(mut self, max_queue_len: usize) -> Self {
        self.max_queue_len = max_queue_len;
        self
    }

    pub fn with_coalesce_visual(mut self, coalesce_visual: bool) -> Self {
        self.coalesce_visual = coalesce_visual;
        self
    }

    pub fn with_breaker(mut self, breaker: CircuitBreakerConfig) -> Self {
        self.breaker = breaker;
        self
    }

    pub fn with_allow_authoritative_topics(mut self, allow: bool) -> Self {
        self.allow_authoritative_topics = allow;
        self
    }
}

/// Aggregate Event Fabric metrics.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct FabricStats {
    pub published_count: u64,
    pub delivered_count: u64,
    pub dropped_count: u64,
    pub coalesced_count: u64,
    pub deduplicated_count: u64,
    pub rejected_stale_epoch_count: u64,
    pub rejected_out_of_order_count: u64,
    pub breaker_trips: u64,
}

/// Per-subscriber queue and circuit breaker metrics.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct SubscriberStats {
    pub delivered_count: u64,
    pub dropped_count: u64,
    pub coalesced_count: u64,
    pub breaker_trips: u64,
    pub breaker_rejected_count: u64,
    pub consecutive_failures: u32,
    pub queued_len: usize,
}

struct SubscriberQueue {
    control: VecDeque<EventEnvelope>,
    visual_order: VecDeque<(String, String)>,
    visual_map: HashMap<(String, String), EventEnvelope>,
    visual_fifo: VecDeque<EventEnvelope>,
    background: VecDeque<EventEnvelope>,
    breaker: CircuitBreaker,
    delivered_count: u64,
    dropped_count: u64,
    coalesced_count: u64,
    breaker_rejected_count: u64,
    closed: bool,
}

impl SubscriberQueue {
    fn new(breaker: CircuitBreakerConfig) -> Self {
        Self {
            control: VecDeque::new(),
            visual_order: VecDeque::new(),
            visual_map: HashMap::new(),
            visual_fifo: VecDeque::new(),
            background: VecDeque::new(),
            breaker: CircuitBreaker::new(breaker),
            delivered_count: 0,
            dropped_count: 0,
            coalesced_count: 0,
            breaker_rejected_count: 0,
            closed: false,
        }
    }

    fn total_len(&self) -> usize {
        self.control.len() + self.visual_len() + self.background.len()
    }

    fn visual_len(&self) -> usize {
        self.visual_order.len() + self.visual_fifo.len()
    }

    fn pop_oldest_visual(&mut self) -> Option<EventEnvelope> {
        if let Some(key) = self.visual_order.pop_front() {
            self.visual_map.remove(&key)
        } else {
            self.visual_fifo.pop_front()
        }
    }

    fn pop_next(&mut self) -> Option<EventEnvelope> {
        if let Some(env) = self.control.pop_front() {
            return Some(env);
        }
        if let Some(env) = self.pop_oldest_visual() {
            return Some(env);
        }
        self.background.pop_front()
    }

    fn push_visual(&mut self, env: EventEnvelope, coalesce: bool) {
        if coalesce {
            let key = extract_coalesce_key(&env);
            self.visual_order.push_back(key.clone());
            self.visual_map.insert(key, env);
        } else {
            self.visual_fifo.push_back(env);
        }
    }
}

struct SubscriberShared {
    id: SubscriberId,
    config: SubscriptionConfig,
    queue: Mutex<SubscriberQueue>,
    cv: Condvar,
}

impl SubscriberShared {
    fn matches_topic(&self, topic: &str) -> bool {
        if !self.config.allow_authoritative_topics && is_authoritative_host_only_topic(topic) {
            return false;
        }
        if self.config.topics.is_empty() {
            return true;
        }
        self.config
            .topics
            .iter()
            .any(|pat| topic_matches(pat, topic))
    }

    fn enqueue(
        &self,
        env: EventEnvelope,
        now: Instant,
        fabric_counters: &FabricCounters,
    ) -> EnqueueResult {
        let mut q = self.queue.lock().expect("subscriber queue mutex poisoned");
        if q.closed {
            return EnqueueResult::Closed;
        }

        if !q.breaker.allow_delivery(now) {
            q.breaker_rejected_count += 1;
            q.dropped_count += 1;
            fabric_counters.dropped.fetch_add(1, Ordering::Relaxed);
            return EnqueueResult::BreakerOpen;
        }

        if self.config.max_queue_len == 0 {
            q.dropped_count += 1;
            fabric_counters.dropped.fetch_add(1, Ordering::Relaxed);
            if q.breaker.config().trip_on_overflow && q.breaker.record_failure(now) {
                fabric_counters
                    .breaker_trips
                    .fetch_add(1, Ordering::Relaxed);
            }
            return EnqueueResult::DroppedOverflow;
        }

        if env.priority == Priority::Visual && self.config.coalesce_visual {
            let key = extract_coalesce_key(&env);
            if let Some(slot) = q.visual_map.get_mut(&key) {
                *slot = env;
                q.coalesced_count += 1;
                fabric_counters.coalesced.fetch_add(1, Ordering::Relaxed);
                self.cv.notify_one();
                return EnqueueResult::Coalesced;
            }
        }

        if q.total_len() >= self.config.max_queue_len {
            let mut overflowed = true;
            match env.priority {
                Priority::Control => {
                    if q.background.pop_front().is_some()
                        || q.pop_oldest_visual().is_some()
                        || q.control.pop_front().is_some()
                    {
                        q.control.push_back(env);
                        q.delivered_count += 1;
                        fabric_counters.delivered.fetch_add(1, Ordering::Relaxed);
                    } else {
                        overflowed = false;
                    }
                    q.dropped_count += 1;
                    fabric_counters.dropped.fetch_add(1, Ordering::Relaxed);
                    if overflowed
                        && q.breaker.config().trip_on_overflow
                        && q.breaker.record_failure(now)
                    {
                        fabric_counters
                            .breaker_trips
                            .fetch_add(1, Ordering::Relaxed);
                    }
                    self.cv.notify_one();
                    return EnqueueResult::Delivered;
                }
                Priority::Visual => {
                    if q.background.pop_front().is_some() || q.pop_oldest_visual().is_some() {
                        q.push_visual(env, self.config.coalesce_visual);
                        q.delivered_count += 1;
                        q.dropped_count += 1;
                        fabric_counters.delivered.fetch_add(1, Ordering::Relaxed);
                        fabric_counters.dropped.fetch_add(1, Ordering::Relaxed);
                        if q.breaker.config().trip_on_overflow && q.breaker.record_failure(now) {
                            fabric_counters
                                .breaker_trips
                                .fetch_add(1, Ordering::Relaxed);
                        }
                        self.cv.notify_one();
                        return EnqueueResult::Delivered;
                    } else {
                        // Queue is completely full of Control events: never evict Control for Visual.
                        q.dropped_count += 1;
                        fabric_counters.dropped.fetch_add(1, Ordering::Relaxed);
                        if q.breaker.config().trip_on_overflow && q.breaker.record_failure(now) {
                            fabric_counters
                                .breaker_trips
                                .fetch_add(1, Ordering::Relaxed);
                        }
                        return EnqueueResult::DroppedOverflow;
                    }
                }
                Priority::Background => {
                    if q.background.pop_front().is_some() {
                        q.background.push_back(env);
                        q.delivered_count += 1;
                        q.dropped_count += 1;
                        fabric_counters.delivered.fetch_add(1, Ordering::Relaxed);
                        fabric_counters.dropped.fetch_add(1, Ordering::Relaxed);
                        if q.breaker.config().trip_on_overflow && q.breaker.record_failure(now) {
                            fabric_counters
                                .breaker_trips
                                .fetch_add(1, Ordering::Relaxed);
                        }
                        self.cv.notify_one();
                        return EnqueueResult::Delivered;
                    } else {
                        // Never evict Control or Visual for Background.
                        q.dropped_count += 1;
                        fabric_counters.dropped.fetch_add(1, Ordering::Relaxed);
                        if q.breaker.config().trip_on_overflow && q.breaker.record_failure(now) {
                            fabric_counters
                                .breaker_trips
                                .fetch_add(1, Ordering::Relaxed);
                        }
                        return EnqueueResult::DroppedOverflow;
                    }
                }
            }
        }

        match env.priority {
            Priority::Control => q.control.push_back(env),
            Priority::Visual => q.push_visual(env, self.config.coalesce_visual),
            Priority::Background => q.background.push_back(env),
        }
        q.delivered_count += 1;
        fabric_counters.delivered.fetch_add(1, Ordering::Relaxed);
        self.cv.notify_one();
        EnqueueResult::Delivered
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum EnqueueResult {
    Delivered,
    Coalesced,
    DroppedOverflow,
    BreakerOpen,
    Closed,
}

struct FabricCounters {
    published: AtomicU64,
    delivered: AtomicU64,
    dropped: AtomicU64,
    coalesced: AtomicU64,
    deduplicated: AtomicU64,
    rejected_stale_epoch: AtomicU64,
    rejected_out_of_order: AtomicU64,
    breaker_trips: AtomicU64,
}

impl FabricCounters {
    fn new() -> Self {
        Self {
            published: AtomicU64::new(0),
            delivered: AtomicU64::new(0),
            dropped: AtomicU64::new(0),
            coalesced: AtomicU64::new(0),
            deduplicated: AtomicU64::new(0),
            rejected_stale_epoch: AtomicU64::new(0),
            rejected_out_of_order: AtomicU64::new(0),
            breaker_trips: AtomicU64::new(0),
        }
    }
}

struct FabricState {
    active_epoch: u64,
    last_sequences: HashMap<(String, u64), u64>,
    dedup_set: HashSet<String>,
    dedup_order: VecDeque<String>,
    dedup_capacity: usize,
    default_max_queue_len: usize,
    snapshot: PlaybackSnapshot,
    has_snapshot: bool,
    next_sub_id: u64,
    subscribers: Vec<Arc<SubscriberShared>>,
}

struct FabricInner {
    state: Mutex<FabricState>,
    counters: FabricCounters,
}

/// Thread-safe, pure-`std`, low-latency in-process Event Fabric for MOODM MESH.
#[derive(Clone)]
pub struct EventFabric {
    inner: Arc<FabricInner>,
}

impl Default for EventFabric {
    fn default() -> Self {
        Self::new()
    }
}

impl EventFabric {
    pub fn new() -> Self {
        Self::with_config(FabricConfig::default())
    }

    pub fn with_config(config: FabricConfig) -> Self {
        let dedup_capacity = config.dedup_capacity.max(1);
        let default_max_queue_len = config.default_max_queue_len.max(1);
        Self {
            inner: Arc::new(FabricInner {
                state: Mutex::new(FabricState {
                    active_epoch: 0,
                    last_sequences: HashMap::new(),
                    dedup_set: HashSet::new(),
                    dedup_order: VecDeque::new(),
                    dedup_capacity,
                    default_max_queue_len,
                    snapshot: PlaybackSnapshot::empty(),
                    has_snapshot: false,
                    next_sub_id: 1,
                    subscribers: Vec::new(),
                }),
                counters: FabricCounters::new(),
            }),
        }
    }

    /// Subscribes to the fabric and atomically returns `(Option<PlaybackSnapshot>, Subscription)`
    /// for instant state recovery on initial connect or reconnect.
    pub fn subscribe(
        &self,
        mut config: SubscriptionConfig,
    ) -> (Option<PlaybackSnapshot>, Subscription) {
        let mut state = self
            .inner
            .state
            .lock()
            .expect("fabric state mutex poisoned");
        if config.max_queue_len == 0 {
            config.max_queue_len = state.default_max_queue_len;
        }
        let sub_id = SubscriberId(state.next_sub_id);
        state.next_sub_id += 1;

        let shared = Arc::new(SubscriberShared {
            id: sub_id,
            config: config.clone(),
            queue: Mutex::new(SubscriberQueue::new(config.breaker)),
            cv: Condvar::new(),
        });
        state.subscribers.push(Arc::clone(&shared));

        let recovery = if state.has_snapshot {
            Some(state.snapshot.clone())
        } else {
            None
        };

        let sub = Subscription {
            fabric: self.clone(),
            shared,
        };
        (recovery, sub)
    }

    /// Removes a subscriber by ID and closes its queue. Returns `true` if found.
    pub fn unsubscribe(&self, sub_id: SubscriberId) -> bool {
        let removed = {
            let mut state = self
                .inner
                .state
                .lock()
                .expect("fabric state mutex poisoned");
            state
                .subscribers
                .iter()
                .position(|s| s.id == sub_id)
                .map(|pos| state.subscribers.remove(pos))
        };
        if let Some(sub) = removed {
            let mut q = sub.queue.lock().expect("subscriber queue mutex poisoned");
            q.closed = true;
            sub.cv.notify_all();
            true
        } else {
            false
        }
    }

    /// Publishes an [`EventEnvelope`] from the trusted host, enforcing epoch/sequence guards,
    /// idempotent deduplication, authoritative playback snapshot updates, priority delivery,
    /// coalescing, backpressure, and per-subscriber circuit breakers.
    pub fn publish(&self, envelope: EventEnvelope) -> PublishOutcome {
        self.publish_internal(envelope, true, true)
    }

    /// Publishes an [`EventEnvelope`] originating from a sandboxed MESH VM module.
    ///
    /// Defense-in-depth (`MESH-SEC-008` / `MESH-SEC-009`):
    /// - Unconditionally rejects authoritative host-only namespaces (`identity.*`, `device.*`,
    ///   `account.*`, `security.*`, `auth.*`, `system.*`).
    /// - Only mutates the fabric's authoritative [`PlaybackSnapshot`] if `can_mutate_playback_snapshot`
    ///   is `true` (granted `media.observe`).
    pub fn publish_from_vm(
        &self,
        envelope: EventEnvelope,
        can_mutate_playback_snapshot: bool,
    ) -> PublishOutcome {
        self.publish_internal(envelope, false, can_mutate_playback_snapshot)
    }

    fn publish_internal(
        &self,
        mut envelope: EventEnvelope,
        is_trusted_host: bool,
        can_mutate_playback_snapshot: bool,
    ) -> PublishOutcome {
        if !is_trusted_host && is_authoritative_host_only_topic(&envelope.topic) {
            return PublishOutcome::RejectedUnauthorizedTopic;
        }

        let now = Instant::now();
        let mut state = self
            .inner
            .state
            .lock()
            .expect("fabric state mutex poisoned");

        // 1. Stale sessionEpoch guard
        if envelope.session_epoch < state.active_epoch {
            self.inner
                .counters
                .rejected_stale_epoch
                .fetch_add(1, Ordering::Relaxed);
            return PublishOutcome::RejectedStaleEpoch;
        }

        // 2. Per-(session_id, session_epoch) sequence ordering guard (when sequence > 0)
        let track_seq = envelope.sequence > 0;
        if track_seq {
            let seq_key = (envelope.session_id.clone(), envelope.session_epoch);
            if let Some(&last_seq) = state.last_sequences.get(&seq_key) {
                if envelope.sequence <= last_seq {
                    self.inner
                        .counters
                        .rejected_out_of_order
                        .fetch_add(1, Ordering::Relaxed);
                    return PublishOutcome::RejectedOutOfOrder;
                }
            }
        }

        // 3. Idempotency / deduplication for music.listenQualified
        if envelope.topic == TOPIC_MUSIC_LISTEN_QUALIFIED {
            let idem_key = extract_listen_idempotency_key(&envelope);
            if state.dedup_set.contains(&idem_key) {
                if envelope.session_epoch > state.active_epoch {
                    state.active_epoch = envelope.session_epoch;
                }
                if track_seq {
                    state.last_sequences.insert(
                        (envelope.session_id.clone(), envelope.session_epoch),
                        envelope.sequence,
                    );
                }
                self.inner
                    .counters
                    .deduplicated
                    .fetch_add(1, Ordering::Relaxed);
                return PublishOutcome::Deduplicated;
            }
            if state.dedup_order.len() >= state.dedup_capacity {
                if let Some(evicted) = state.dedup_order.pop_front() {
                    state.dedup_set.remove(&evicted);
                }
            }
            state.dedup_order.push_back(idem_key.clone());
            state.dedup_set.insert(idem_key);
        }

        // 4. Assign globally unique monotonic event_id if unset (0)
        let event_id = ensure_event_id(&mut envelope);

        // 5. Advance active epoch & sequence tracking
        if envelope.session_epoch > state.active_epoch {
            state.active_epoch = envelope.session_epoch;
        }
        if track_seq {
            state.last_sequences.insert(
                (envelope.session_id.clone(), envelope.session_epoch),
                envelope.sequence,
            );
        }

        // 6. Update authoritative PlaybackSnapshot ONLY when authorized
        if can_mutate_playback_snapshot {
            let mut has_snap = state.has_snapshot;
            apply_event_to_snapshot(&mut state.snapshot, &mut has_snap, &envelope);
            state.has_snapshot = has_snap;
        }

        self.inner
            .counters
            .published
            .fetch_add(1, Ordering::Relaxed);

        // 7. Dispatch to matching subscribers (lock order: state -> single subscriber queue)
        let mut delivered_to = 0usize;
        for sub in &state.subscribers {
            if sub.matches_topic(&envelope.topic) {
                let res = sub.enqueue(envelope.clone(), now, &self.inner.counters);
                if matches!(res, EnqueueResult::Delivered | EnqueueResult::Coalesced) {
                    delivered_to += 1;
                }
            }
        }

        PublishOutcome::Accepted {
            event_id,
            delivered_to,
        }
    }

    pub fn publish_builder(&self, builder: EnvelopeBuilder) -> PublishOutcome {
        self.publish(builder.build_unassigned())
    }

    /// Returns the current authoritative [`PlaybackSnapshot`] (empty if no playback event seen yet).
    pub fn snapshot(&self) -> PlaybackSnapshot {
        let state = self
            .inner
            .state
            .lock()
            .expect("fabric state mutex poisoned");
        state.snapshot.clone()
    }

    /// Returns `Some(PlaybackSnapshot)` once at least one playback/session event has been observed.
    pub fn latest_snapshot(&self) -> Option<PlaybackSnapshot> {
        let state = self
            .inner
            .state
            .lock()
            .expect("fabric state mutex poisoned");
        if state.has_snapshot {
            Some(state.snapshot.clone())
        } else {
            None
        }
    }

    /// Estimates current playback position in milliseconds at `now_mono_ns` using monotonic clock delta.
    pub fn estimated_position_ms(&self, now_mono_ns: u64) -> u64 {
        let state = self
            .inner
            .state
            .lock()
            .expect("fabric state mutex poisoned");
        state.snapshot.estimated_position_ms(now_mono_ns)
    }

    pub fn active_epoch(&self) -> u64 {
        let state = self
            .inner
            .state
            .lock()
            .expect("fabric state mutex poisoned");
        state.active_epoch
    }

    pub fn set_active_epoch(&self, epoch: u64) {
        let mut state = self
            .inner
            .state
            .lock()
            .expect("fabric state mutex poisoned");
        state.active_epoch = epoch;
    }

    pub fn last_sequence(&self, session_id: &str, session_epoch: u64) -> Option<u64> {
        let state = self
            .inner
            .state
            .lock()
            .expect("fabric state mutex poisoned");
        state
            .last_sequences
            .get(&(session_id.to_string(), session_epoch))
            .copied()
    }

    pub fn subscriber_count(&self) -> usize {
        let state = self
            .inner
            .state
            .lock()
            .expect("fabric state mutex poisoned");
        state.subscribers.len()
    }

    pub fn circuit_state(&self, sub_id: SubscriberId) -> Option<CircuitState> {
        let sub = self.find_subscriber(sub_id)?;
        let mut q = sub.queue.lock().expect("subscriber queue mutex poisoned");
        Some(q.breaker.effective_state(Instant::now()))
    }

    pub fn record_subscriber_failure(&self, sub_id: SubscriberId) -> Option<CircuitState> {
        let sub = self.find_subscriber(sub_id)?;
        let now = Instant::now();
        let mut q = sub.queue.lock().expect("subscriber queue mutex poisoned");
        let tripped = q.breaker.record_failure(now);
        if tripped {
            self.inner
                .counters
                .breaker_trips
                .fetch_add(1, Ordering::Relaxed);
        }
        Some(q.breaker.effective_state(now))
    }

    pub fn record_subscriber_success(&self, sub_id: SubscriberId) -> Option<CircuitState> {
        let sub = self.find_subscriber(sub_id)?;
        let mut q = sub.queue.lock().expect("subscriber queue mutex poisoned");
        q.breaker.record_success();
        Some(q.breaker.effective_state(Instant::now()))
    }

    pub fn subscriber_stats(&self, sub_id: SubscriberId) -> Option<SubscriberStats> {
        let sub = self.find_subscriber(sub_id)?;
        let q = sub.queue.lock().expect("subscriber queue mutex poisoned");
        Some(SubscriberStats {
            delivered_count: q.delivered_count,
            dropped_count: q.dropped_count,
            coalesced_count: q.coalesced_count,
            breaker_trips: q.breaker.trips(),
            breaker_rejected_count: q.breaker_rejected_count,
            consecutive_failures: q.breaker.consecutive_failures(),
            queued_len: q.total_len(),
        })
    }

    pub fn stats(&self) -> FabricStats {
        FabricStats {
            published_count: self.inner.counters.published.load(Ordering::Relaxed),
            delivered_count: self.inner.counters.delivered.load(Ordering::Relaxed),
            dropped_count: self.inner.counters.dropped.load(Ordering::Relaxed),
            coalesced_count: self.inner.counters.coalesced.load(Ordering::Relaxed),
            deduplicated_count: self.inner.counters.deduplicated.load(Ordering::Relaxed),
            rejected_stale_epoch_count: self
                .inner
                .counters
                .rejected_stale_epoch
                .load(Ordering::Relaxed),
            rejected_out_of_order_count: self
                .inner
                .counters
                .rejected_out_of_order
                .load(Ordering::Relaxed),
            breaker_trips: self.inner.counters.breaker_trips.load(Ordering::Relaxed),
        }
    }

    fn find_subscriber(&self, sub_id: SubscriberId) -> Option<Arc<SubscriberShared>> {
        let state = self
            .inner
            .state
            .lock()
            .expect("fabric state mutex poisoned");
        state
            .subscribers
            .iter()
            .find(|s| s.id == sub_id)
            .map(Arc::clone)
    }
}

/// Handle for receiving prioritized events from [`EventFabric`].
pub struct Subscription {
    fabric: EventFabric,
    shared: Arc<SubscriberShared>,
}

impl Drop for Subscription {
    fn drop(&mut self) {
        let _ = self.fabric.unsubscribe(self.shared.id);
    }
}

impl Subscription {
    pub fn id(&self) -> SubscriberId {
        self.shared.id
    }

    pub fn name(&self) -> &str {
        &self.shared.config.name
    }

    /// Non-blocking pop respecting strict priority order (`Control > Visual > Background`).
    pub fn try_recv(&self) -> Option<EventEnvelope> {
        let mut q = self
            .shared
            .queue
            .lock()
            .expect("subscriber queue mutex poisoned");
        q.pop_next()
    }

    /// Waits up to `timeout` for an event, popping in strict priority order (`Control > Visual > Background`).
    pub fn recv_timeout(&self, timeout: Duration) -> Option<EventEnvelope> {
        let deadline = Instant::now() + timeout;
        let mut q = self
            .shared
            .queue
            .lock()
            .expect("subscriber queue mutex poisoned");
        loop {
            if let Some(env) = q.pop_next() {
                return Some(env);
            }
            if q.closed {
                return None;
            }
            let now = Instant::now();
            if now >= deadline {
                return None;
            }
            let remaining = deadline.saturating_duration_since(now);
            let (guard, wait_res) = self
                .shared
                .cv
                .wait_timeout(q, remaining)
                .expect("subscriber condvar wait poisoned");
            q = guard;
            if wait_res.timed_out() {
                return q.pop_next();
            }
        }
    }

    /// Drains up to `max` events in strict priority order (`Control > Visual > Background`).
    pub fn drain(&self, max: usize) -> Vec<EventEnvelope> {
        let mut q = self
            .shared
            .queue
            .lock()
            .expect("subscriber queue mutex poisoned");
        let count = max.min(q.total_len());
        let mut out = Vec::with_capacity(count);
        for _ in 0..count {
            if let Some(env) = q.pop_next() {
                out.push(env);
            } else {
                break;
            }
        }
        out
    }

    /// Drains all currently queued events in strict priority order.
    pub fn drain_all(&self) -> Vec<EventEnvelope> {
        self.drain(usize::MAX)
    }

    pub fn len(&self) -> usize {
        let q = self
            .shared
            .queue
            .lock()
            .expect("subscriber queue mutex poisoned");
        q.total_len()
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }

    pub fn circuit_state(&self) -> CircuitState {
        let mut q = self
            .shared
            .queue
            .lock()
            .expect("subscriber queue mutex poisoned");
        q.breaker.effective_state(Instant::now())
    }

    pub fn record_failure(&self) -> CircuitState {
        let now = Instant::now();
        let mut q = self
            .shared
            .queue
            .lock()
            .expect("subscriber queue mutex poisoned");
        let tripped = q.breaker.record_failure(now);
        if tripped {
            self.fabric
                .inner
                .counters
                .breaker_trips
                .fetch_add(1, Ordering::Relaxed);
        }
        q.breaker.effective_state(now)
    }

    pub fn record_success(&self) -> CircuitState {
        let mut q = self
            .shared
            .queue
            .lock()
            .expect("subscriber queue mutex poisoned");
        q.breaker.record_success();
        q.breaker.effective_state(Instant::now())
    }

    pub fn stats(&self) -> SubscriberStats {
        let q = self
            .shared
            .queue
            .lock()
            .expect("subscriber queue mutex poisoned");
        SubscriberStats {
            delivered_count: q.delivered_count,
            dropped_count: q.dropped_count,
            coalesced_count: q.coalesced_count,
            breaker_trips: q.breaker.trips(),
            breaker_rejected_count: q.breaker_rejected_count,
            consecutive_failures: q.breaker.consecutive_failures(),
            queued_len: q.total_len(),
        }
    }

    pub fn unsubscribe(self) {
        self.fabric.unsubscribe(self.shared.id);
    }
}

fn extract_listen_idempotency_key(envelope: &EventEnvelope) -> String {
    if let Value::Record { fields, .. } = &envelope.payload {
        if let Some(k) = fields
            .get("idempotencyKey")
            .or_else(|| fields.get("idempotency_key"))
            .and_then(|v| v.as_str())
        {
            if !k.is_empty() {
                return format!("ik:{k}");
            }
        }

        if let Some(tid) = fields
            .get("trackId")
            .or_else(|| fields.get("track_id"))
            .and_then(|v| v.as_str())
        {
            if !tid.is_empty() {
                return format!("st:{}:{tid}", envelope.session_id);
            }
        }

        if let Some(title) = fields.get("title").and_then(|v| v.as_str()) {
            if !title.is_empty() {
                let artist = fields.get("artist").and_then(|v| v.as_str()).unwrap_or("");
                let album = fields.get("album").and_then(|v| v.as_str()).unwrap_or("");
                let tid = compute_track_id(title, artist, album);
                return format!("st:{}:{tid}", envelope.session_id);
            }
        }
    }

    if envelope.event_id != 0 {
        return format!("eid:{}", envelope.event_id);
    }

    format!(
        "seq:{}:{}:{}",
        envelope.session_id, envelope.session_epoch, envelope.sequence
    )
}
