use std::sync::atomic::{AtomicU64, Ordering};

use mesh_core::{EventEnvelope, Priority, Value};

static GLOBAL_EVENT_ID: AtomicU64 = AtomicU64::new(1);

pub const TOPIC_WINDOWS_SESSION_CHANGED: &str = "windows.sessionChanged";
pub const TOPIC_MUSIC_SESSION_CHANGED: &str = "music.sessionChanged";
pub const TOPIC_MUSIC_TRACK_CHANGED: &str = "music.trackChanged";
pub const TOPIC_MUSIC_PLAYBACK_CHANGED: &str = "music.playbackChanged";
pub const TOPIC_MUSIC_PLAYBACK_STATE: &str = "music.playbackState";
pub const TOPIC_MUSIC_POSITION_TICK: &str = "music.positionTick";
pub const TOPIC_MUSIC_LISTEN_QUALIFIED: &str = "music.listenQualified";
pub const TOPIC_MUSIC_CONTROL_REQUESTED: &str = "music.controlRequested";
pub const TOPIC_MUSIC_CONTROL_CONFIRMED: &str = "music.controlConfirmed";
pub const TOPIC_UI_WIDGET_SNAPSHOT: &str = "ui.widgetSnapshot";

/// Allocates the next globally unique, monotonically increasing event ID (`>= 1`).
pub fn next_event_id() -> u64 {
    GLOBAL_EVENT_ID.fetch_add(1, Ordering::Relaxed)
}

/// Ensures `envelope.event_id` is populated with a globally unique monotonic ID if `0`/unset.
pub fn ensure_event_id(envelope: &mut EventEnvelope) -> u64 {
    if envelope.event_id == 0 {
        envelope.event_id = next_event_id();
    }
    envelope.event_id
}

/// Fluent builder for standardized [`EventEnvelope`] values.
#[derive(Debug, Clone)]
pub struct EnvelopeBuilder {
    event_id: u64,
    schema_version: u32,
    topic: String,
    source_id: String,
    session_id: String,
    session_epoch: u64,
    sequence: u64,
    occurred_at_unix_ms: u64,
    observed_at_mono_ns: u64,
    priority: Priority,
    payload: Value,
}

impl EnvelopeBuilder {
    pub fn new(topic: impl Into<String>) -> Self {
        Self {
            event_id: 0,
            schema_version: 1,
            topic: topic.into(),
            source_id: String::new(),
            session_id: String::new(),
            session_epoch: 0,
            sequence: 0,
            occurred_at_unix_ms: 0,
            observed_at_mono_ns: 0,
            priority: Priority::Background,
            payload: Value::Unit,
        }
    }

    pub fn event_id(mut self, event_id: u64) -> Self {
        self.event_id = event_id;
        self
    }

    pub fn schema_version(mut self, schema_version: u32) -> Self {
        self.schema_version = schema_version;
        self
    }

    pub fn source_id(mut self, source_id: impl Into<String>) -> Self {
        self.source_id = source_id.into();
        self
    }

    pub fn session_id(mut self, session_id: impl Into<String>) -> Self {
        self.session_id = session_id.into();
        self
    }

    pub fn session_epoch(mut self, session_epoch: u64) -> Self {
        self.session_epoch = session_epoch;
        self
    }

    pub fn sequence(mut self, sequence: u64) -> Self {
        self.sequence = sequence;
        self
    }

    pub fn occurred_at_unix_ms(mut self, occurred_at_unix_ms: u64) -> Self {
        self.occurred_at_unix_ms = occurred_at_unix_ms;
        self
    }

    pub fn observed_at_mono_ns(mut self, observed_at_mono_ns: u64) -> Self {
        self.observed_at_mono_ns = observed_at_mono_ns;
        self
    }

    pub fn priority(mut self, priority: Priority) -> Self {
        self.priority = priority;
        self
    }

    pub fn payload(mut self, payload: Value) -> Self {
        self.payload = payload;
        self
    }

    /// Builds the [`EventEnvelope`], assigning a globally unique monotonic `event_id` if unset (`0`).
    pub fn build(self) -> EventEnvelope {
        let mut env = self.build_unassigned();
        ensure_event_id(&mut env);
        env
    }

    /// Builds the [`EventEnvelope`] without assigning an ID if `event_id == 0`.
    pub fn build_unassigned(self) -> EventEnvelope {
        EventEnvelope {
            event_id: self.event_id,
            schema_version: self.schema_version,
            topic: self.topic,
            source_id: self.source_id,
            session_id: self.session_id,
            session_epoch: self.session_epoch,
            sequence: self.sequence,
            occurred_at_unix_ms: self.occurred_at_unix_ms,
            observed_at_mono_ns: self.observed_at_mono_ns,
            priority: self.priority,
            payload: self.payload,
        }
    }
}

/// Matches exact topic names, `"*"`, or `"prefix.*"` topic patterns.
pub fn topic_matches(pattern: &str, topic: &str) -> bool {
    if pattern == "*" {
        return true;
    }
    if let Some(prefix) = pattern.strip_suffix(".*") {
        return topic == prefix
            || (topic.starts_with(prefix) && topic.as_bytes().get(prefix.len()) == Some(&b'.'));
    }
    pattern == topic
}

/// Derives the visual coalescing key `(topic, coalesce_key)` for an envelope.
pub fn extract_coalesce_key(envelope: &EventEnvelope) -> (String, String) {
    let key = match &envelope.payload {
        Value::Record { fields, .. } => fields
            .get("coalesceKey")
            .or_else(|| fields.get("coalesce_key"))
            .or_else(|| fields.get("widgetId"))
            .or_else(|| fields.get("widget_id"))
            .or_else(|| fields.get("widgetName"))
            .or_else(|| fields.get("widget"))
            .and_then(|v| v.as_str())
            .map(ToString::to_string)
            .unwrap_or_else(|| envelope.session_id.clone()),
        _ => envelope.session_id.clone(),
    };
    (envelope.topic.clone(), key)
}
