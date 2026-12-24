//! MESH Intelligence Core (History/Replay, Pulse, Memory, UNDERTONE v2 contracts,
//! and capability-gated anti-fabrication orchestrator).

pub mod history;
pub mod memory;
pub mod orchestrator;
pub mod pulse;
pub mod undertone;

pub use history::{
    civil_from_unix_ms, CivilDateTime, EndReason, HistoryStore, ListeningEvent, ListeningEventType,
    ListeningSession, PlaybackTracker, RankedAlbum, RankedArtist, RankedTrack, RecordOutcome,
    ReplaySummary, TrackSample, COMPLETED_RATIO, MAX_MONOTONIC_GAP_MS, QUALIFIED_THRESHOLD_MS,
    SKIPPED_RATIO,
};
pub use memory::{
    JournalEntry, LyricSnippet, MemoryIndex, MemoryKind, MemoryMatch, MemoryQueryResult,
    UndertoneNote, UndertoneNoteCategory,
};
pub use orchestrator::{
    CapabilitySet, IntelligenceError, IntelligenceOrchestrator, ProvenanceReport, VerifiedResponse,
};
pub use pulse::{
    build_emotional_timeline, build_mood_shift, classify_track_emotions,
    compute_consecutive_day_streak, compute_pulse_summary, Daypart, EmotionSourceMethod,
    MoodShiftPick, MoodShiftStrategy, PulseMoodId, PulseSummary, PulseUndertoneHint,
    TimelineBucket, TimelineGranularity, TrackEmotionResult, PULSE_ETHICAL_DISCLAIMER,
};
pub use undertone::{
    ChordSegment, EstimateProvenance, StructureSection, UndertoneAnalysis, UndertoneSourceKind,
};
