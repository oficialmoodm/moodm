use std::collections::BTreeMap;
use std::fmt;

use crate::json::JsonValue;
use crate::types::Value;

/// Event / message delivery priority (lower discriminant = higher priority).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[repr(u8)]
pub enum Priority {
    Control = 0,
    Visual = 1,
    Background = 2,
}

impl Priority {
    pub fn as_str(&self) -> &'static str {
        match self {
            Priority::Control => "control",
            Priority::Visual => "visual",
            Priority::Background => "background",
        }
    }

    #[allow(clippy::should_implement_trait)]
    pub fn from_str(s: &str) -> Option<Self> {
        match s {
            "control" | "Control" => Some(Priority::Control),
            "visual" | "Visual" => Some(Priority::Visual),
            "background" | "Background" => Some(Priority::Background),
            _ => None,
        }
    }

    pub fn from_u8(v: u8) -> Option<Self> {
        match v {
            0 => Some(Priority::Control),
            1 => Some(Priority::Visual),
            2 => Some(Priority::Background),
            _ => None,
        }
    }
}

impl fmt::Display for Priority {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// Canonical playback state shared across Windows bridge, Event Fabric, Runtime, and Widgets.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default)]
pub enum PlaybackState {
    #[default]
    Stopped,
    Paused,
    Playing,
}

impl PlaybackState {
    pub fn as_str(&self) -> &'static str {
        match self {
            PlaybackState::Stopped => "Stopped",
            PlaybackState::Paused => "Paused",
            PlaybackState::Playing => "Playing",
        }
    }

    #[allow(clippy::should_implement_trait)]
    pub fn from_str(s: &str) -> Option<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "stopped" => Some(PlaybackState::Stopped),
            "paused" => Some(PlaybackState::Paused),
            "playing" => Some(PlaybackState::Playing),
            _ => None,
        }
    }
}

impl fmt::Display for PlaybackState {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// Canonical authoritative playback state snapshot for instant subscriber recovery.
#[derive(Debug, Clone, PartialEq)]
pub struct PlaybackSnapshot {
    pub source_id: String,
    pub session_id: String,
    pub session_epoch: u64,
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub artwork_path: String,
    pub state: PlaybackState,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub rate: f64,
    pub observed_at_mono_ns: u64,
    pub updated_at_unix_ms: u64,
    pub sequence: u64,
}

impl Default for PlaybackSnapshot {
    fn default() -> Self {
        Self::empty()
    }
}

impl PlaybackSnapshot {
    pub fn empty() -> Self {
        Self {
            source_id: String::new(),
            session_id: String::new(),
            session_epoch: 0,
            track_id: String::new(),
            title: String::new(),
            artist: String::new(),
            album: String::new(),
            artwork_path: String::new(),
            state: PlaybackState::Stopped,
            position_ms: 0,
            duration_ms: 0,
            rate: 1.0,
            observed_at_mono_ns: 0,
            updated_at_unix_ms: 0,
            sequence: 0,
        }
    }

    pub fn is_playing(&self) -> bool {
        self.state == PlaybackState::Playing
    }

    /// Estimate playback position at `now_mono_ns` using monotonic clock delta.
    pub fn estimated_position_ms(&self, now_mono_ns: u64) -> u64 {
        if self.state != PlaybackState::Playing
            || self.rate <= 0.0
            || now_mono_ns <= self.observed_at_mono_ns
        {
            return if self.duration_ms > 0 {
                self.position_ms.min(self.duration_ms)
            } else {
                self.position_ms
            };
        }
        let elapsed_ns = now_mono_ns - self.observed_at_mono_ns;
        let advance_ms = ((elapsed_ns as f64 / 1_000_000.0) * self.rate) as u64;
        let est = self.position_ms.saturating_add(advance_ms);
        if self.duration_ms > 0 {
            est.min(self.duration_ms)
        } else {
            est
        }
    }

    pub fn to_value(&self) -> Value {
        let mut fields = BTreeMap::new();
        fields.insert(
            "sourceId".to_string(),
            Value::String(self.source_id.clone()),
        );
        fields.insert(
            "sessionId".to_string(),
            Value::String(self.session_id.clone()),
        );
        fields.insert(
            "sessionEpoch".to_string(),
            Value::Int(self.session_epoch as i64),
        );
        fields.insert("trackId".to_string(), Value::String(self.track_id.clone()));
        fields.insert("title".to_string(), Value::String(self.title.clone()));
        fields.insert("artist".to_string(), Value::String(self.artist.clone()));
        fields.insert("album".to_string(), Value::String(self.album.clone()));
        fields.insert(
            "artworkPath".to_string(),
            Value::String(self.artwork_path.clone()),
        );
        fields.insert(
            "state".to_string(),
            Value::String(self.state.as_str().to_string()),
        );
        fields.insert(
            "positionMs".to_string(),
            Value::Int(self.position_ms as i64),
        );
        fields.insert(
            "durationMs".to_string(),
            Value::Int(self.duration_ms as i64),
        );
        fields.insert("rate".to_string(), Value::Float(self.rate));
        fields.insert(
            "observedAtMonoNs".to_string(),
            Value::Int(self.observed_at_mono_ns as i64),
        );
        fields.insert(
            "updatedAtUnixMs".to_string(),
            Value::Int(self.updated_at_unix_ms as i64),
        );
        fields.insert("sequence".to_string(), Value::Int(self.sequence as i64));
        Value::Record {
            type_name: "PlaybackSnapshot".to_string(),
            fields,
        }
    }

    pub fn to_json(&self) -> JsonValue {
        let mut obj = BTreeMap::new();
        obj.insert(
            "sourceId".to_string(),
            JsonValue::String(self.source_id.clone()),
        );
        obj.insert(
            "sessionId".to_string(),
            JsonValue::String(self.session_id.clone()),
        );
        obj.insert(
            "sessionEpoch".to_string(),
            JsonValue::Number(self.session_epoch as f64),
        );
        obj.insert(
            "trackId".to_string(),
            JsonValue::String(self.track_id.clone()),
        );
        obj.insert("title".to_string(), JsonValue::String(self.title.clone()));
        obj.insert("artist".to_string(), JsonValue::String(self.artist.clone()));
        obj.insert("album".to_string(), JsonValue::String(self.album.clone()));
        obj.insert(
            "artworkPath".to_string(),
            JsonValue::String(self.artwork_path.clone()),
        );
        obj.insert(
            "state".to_string(),
            JsonValue::String(self.state.as_str().to_string()),
        );
        obj.insert(
            "positionMs".to_string(),
            JsonValue::Number(self.position_ms as f64),
        );
        obj.insert(
            "durationMs".to_string(),
            JsonValue::Number(self.duration_ms as f64),
        );
        obj.insert("rate".to_string(), JsonValue::Number(self.rate));
        obj.insert(
            "observedAtMonoNs".to_string(),
            JsonValue::Number(self.observed_at_mono_ns as f64),
        );
        obj.insert(
            "updatedAtUnixMs".to_string(),
            JsonValue::Number(self.updated_at_unix_ms as f64),
        );
        obj.insert(
            "sequence".to_string(),
            JsonValue::Number(self.sequence as f64),
        );
        JsonValue::Object(obj)
    }
}

/// Standardized Event Fabric envelope.
#[derive(Debug, Clone, PartialEq)]
pub struct EventEnvelope {
    pub event_id: u64,
    pub schema_version: u32,
    pub topic: String,
    pub source_id: String,
    pub session_id: String,
    pub session_epoch: u64,
    pub sequence: u64,
    pub occurred_at_unix_ms: u64,
    pub observed_at_mono_ns: u64,
    pub priority: Priority,
    pub payload: Value,
}

impl EventEnvelope {
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        event_id: u64,
        topic: impl Into<String>,
        source_id: impl Into<String>,
        session_id: impl Into<String>,
        session_epoch: u64,
        sequence: u64,
        occurred_at_unix_ms: u64,
        observed_at_mono_ns: u64,
        priority: Priority,
        payload: Value,
    ) -> Self {
        Self {
            event_id,
            schema_version: 1,
            topic: topic.into(),
            source_id: source_id.into(),
            session_id: session_id.into(),
            session_epoch,
            sequence,
            occurred_at_unix_ms,
            observed_at_mono_ns,
            priority,
            payload,
        }
    }

    pub fn to_json(&self) -> JsonValue {
        let mut obj = BTreeMap::new();
        obj.insert(
            "eventId".to_string(),
            JsonValue::Number(self.event_id as f64),
        );
        obj.insert(
            "schemaVersion".to_string(),
            JsonValue::Number(self.schema_version as f64),
        );
        obj.insert("topic".to_string(), JsonValue::String(self.topic.clone()));
        obj.insert(
            "sourceId".to_string(),
            JsonValue::String(self.source_id.clone()),
        );
        obj.insert(
            "sessionId".to_string(),
            JsonValue::String(self.session_id.clone()),
        );
        obj.insert(
            "sessionEpoch".to_string(),
            JsonValue::Number(self.session_epoch as f64),
        );
        obj.insert(
            "sequence".to_string(),
            JsonValue::Number(self.sequence as f64),
        );
        obj.insert(
            "occurredAtUnixMs".to_string(),
            JsonValue::Number(self.occurred_at_unix_ms as f64),
        );
        obj.insert(
            "observedAtMonoNs".to_string(),
            JsonValue::Number(self.observed_at_mono_ns as f64),
        );
        obj.insert(
            "priority".to_string(),
            JsonValue::String(self.priority.as_str().to_string()),
        );
        obj.insert("payload".to_string(), self.payload.to_json());
        JsonValue::Object(obj)
    }
}

/// Authoritative MESH Identity & Security canonical topics (host/authority publish ONLY).
pub const AUTHORITATIVE_IDENTITY_TOPICS: [&str; 13] = [
    "identity.loginRequested",
    "identity.challengeCreated",
    "identity.challengeApproved",
    "identity.challengeDenied",
    "device.enrollmentRequested",
    "device.enrollmentCompleted",
    "device.revoked",
    "account.passwordChangeRequested",
    "account.passwordChanged",
    "account.recoveryStarted",
    "account.recoveryCompleted",
    "security.sessionRevoked",
    "security.suspiciousActivityDetected",
];

/// Returns `true` if `topic` belongs to an authoritative security or identity namespace
/// (`identity.*`, `device.*`, `account.*`, `security.*`, `auth.*`, `system.*`, `mesh.*`),
/// including mixed-case, `mesh.<ns>.*` aliases, or malformed whitespace/control-char topics.
///
/// Events in these namespaces may ONLY be published by the trusted host/authority after
/// cryptographic verification and MUST NEVER be forged by `emit` inside MESH VM scripts.
pub fn is_authoritative_host_only_topic(topic: &str) -> bool {
    let trimmed = topic.trim();
    if trimmed.is_empty() || trimmed != topic || topic.bytes().any(|b| b < 0x20 || b == 0x7f) {
        return true;
    }
    let lower = trimmed.to_ascii_lowercase();
    let mut parts = lower.split('.');
    let first = parts.next().unwrap_or("");
    let effective = if first == "mesh" {
        parts.next().unwrap_or("mesh")
    } else {
        first
    };
    matches!(
        effective,
        "identity" | "device" | "account" | "security" | "auth" | "system" | "mesh"
    )
}
