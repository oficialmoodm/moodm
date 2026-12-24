//! MESH typed Event Fabric, epoch/sequence guard, snapshots, priority queues, backpressure,
//! visual coalescing, idempotent deduplication, monotonic clock estimation, and circuit breakers.

pub mod breaker;
pub mod envelope;
pub mod fabric;
pub mod snapshot;

pub use breaker::{CircuitBreaker, CircuitBreakerConfig, CircuitState};
pub use envelope::{
    ensure_event_id, extract_coalesce_key, next_event_id, topic_matches, EnvelopeBuilder,
    TOPIC_MUSIC_CONTROL_CONFIRMED, TOPIC_MUSIC_CONTROL_REQUESTED, TOPIC_MUSIC_LISTEN_QUALIFIED,
    TOPIC_MUSIC_PLAYBACK_CHANGED, TOPIC_MUSIC_PLAYBACK_STATE, TOPIC_MUSIC_POSITION_TICK,
    TOPIC_MUSIC_SESSION_CHANGED, TOPIC_MUSIC_TRACK_CHANGED, TOPIC_UI_WIDGET_SNAPSHOT,
    TOPIC_WINDOWS_SESSION_CHANGED,
};
pub use fabric::{
    EventFabric, FabricConfig, FabricStats, PublishOutcome, SubscriberId, SubscriberStats,
    Subscription, SubscriptionConfig,
};
pub use mesh_core::{EventEnvelope, PlaybackSnapshot, PlaybackState, Priority};
pub use snapshot::{apply_event_to_snapshot, is_playback_topic};
