use std::collections::{BTreeMap, BTreeSet};
use std::fmt;

use mesh_core::{compute_track_id, Capability, EventEnvelope, Value};
use mesh_fabric::{Subscription, TOPIC_MUSIC_LISTEN_QUALIFIED};

use crate::history::{HistoryStore, ListeningSession, RecordOutcome, ReplaySummary};
use crate::memory::{JournalEntry, LyricSnippet, MemoryIndex, MemoryQueryResult, UndertoneNote};
use crate::pulse::{
    build_mood_shift, compute_pulse_summary, MoodShiftPick, MoodShiftStrategy, PulseMoodId,
    PulseSummary, PulseUndertoneHint,
};
use crate::undertone::UndertoneAnalysis;

/// Explicit set of granted MESH capabilities verified before any intelligence mutation or query.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct CapabilitySet {
    granted: BTreeSet<Capability>,
}

impl CapabilitySet {
    pub fn empty() -> Self {
        Self::default()
    }

    pub fn from_caps<I: IntoIterator<Item = Capability>>(caps: I) -> Self {
        Self {
            granted: caps.into_iter().collect(),
        }
    }

    pub fn all_intelligence() -> Self {
        Self::from_caps([
            Capability::HistoryWrite,
            Capability::AnalysisRead,
            Capability::LyricsRead,
        ])
    }

    pub fn grant(&mut self, cap: Capability) {
        self.granted.insert(cap);
    }

    pub fn with(mut self, cap: Capability) -> Self {
        self.granted.insert(cap);
        self
    }

    pub fn contains(&self, cap: Capability) -> bool {
        self.granted.contains(&cap)
    }

    pub fn require(&self, cap: Capability, context: &str) -> Result<(), IntelligenceError> {
        if self.contains(cap) {
            Ok(())
        } else {
            Err(IntelligenceError::CapabilityDenied {
                required: cap,
                context: context.to_string(),
            })
        }
    }
}

impl FromIterator<Capability> for CapabilitySet {
    fn from_iter<T: IntoIterator<Item = Capability>>(iter: T) -> Self {
        Self {
            granted: iter.into_iter().collect(),
        }
    }
}

/// Anti-fabrication & capability error returned by [`IntelligenceOrchestrator`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum IntelligenceError {
    CapabilityDenied {
        required: Capability,
        context: String,
    },
    InsufficientVerifiedData {
        operation: String,
        reason: String,
    },
    InvalidInput(String),
}

impl fmt::Display for IntelligenceError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            IntelligenceError::CapabilityDenied { required, context } => {
                write!(f, "capability `{required}` denied for `{context}`")
            }
            IntelligenceError::InsufficientVerifiedData { operation, reason } => {
                write!(f, "insufficient verified data for `{operation}`: {reason}")
            }
            IntelligenceError::InvalidInput(msg) => write!(f, "invalid intelligence input: {msg}"),
        }
    }
}

impl std::error::Error for IntelligenceError {}

/// Explicit provenance metadata attached to verified intelligence query responses.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProvenanceReport {
    pub verified_session_count: usize,
    pub verified_track_ids: Vec<String>,
    pub has_verified_data: bool,
}

/// Wrapper guaranteeing every intelligence answer carries verified provenance.
#[derive(Debug, Clone, PartialEq)]
pub struct VerifiedResponse<T> {
    pub data: T,
    pub provenance: ProvenanceReport,
}

/// Capability-gated, anti-fabrication Intelligence Orchestrator uniting History/Replay,
/// Pulse, Memory, and UNDERTONE over verified local data and [`mesh_fabric::EventFabric`].
#[derive(Debug, Default)]
pub struct IntelligenceOrchestrator {
    history: HistoryStore,
    memory: MemoryIndex,
    undertone_by_track_id: BTreeMap<String, UndertoneAnalysis>,
    tz_offset_minutes: i32,
}

impl IntelligenceOrchestrator {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn with_tz_offset_minutes(mut self, tz_offset_minutes: i32) -> Self {
        self.tz_offset_minutes = tz_offset_minutes;
        self
    }

    fn current_provenance(&self) -> ProvenanceReport {
        let count = self.history.verified_session_count();
        let track_ids = self.history.verified_track_ids();
        ProvenanceReport {
            verified_session_count: count,
            has_verified_data: count > 0,
            verified_track_ids: track_ids,
        }
    }

    fn pulse_hints(&self) -> BTreeMap<String, PulseUndertoneHint> {
        let mut hints = BTreeMap::new();
        for (tid, analysis) in &self.undertone_by_track_id {
            let hint = analysis.to_pulse_hint();
            hints.insert(tid.clone(), hint.clone());
            hints.insert(analysis.track_key.clone(), hint);
        }
        hints
    }

    pub fn record_listen(
        &mut self,
        caps: &CapabilitySet,
        session: ListeningSession,
    ) -> Result<RecordOutcome, IntelligenceError> {
        caps.require(Capability::HistoryWrite, "record_listen")?;
        let outcome = self.history.record_session(session.clone());
        if outcome == RecordOutcome::Recorded {
            self.memory.index_session(session);
        }
        Ok(outcome)
    }

    pub fn record_qualified_listen(
        &mut self,
        caps: &CapabilitySet,
        session: ListeningSession,
    ) -> Result<RecordOutcome, IntelligenceError> {
        caps.require(Capability::HistoryWrite, "record_qualified_listen")?;
        let outcome = self.history.record_qualified_listen(session.clone());
        if outcome == RecordOutcome::Recorded {
            self.memory.index_session(session);
        }
        Ok(outcome)
    }

    pub fn exclude_session(
        &mut self,
        caps: &CapabilitySet,
        session_id: &str,
    ) -> Result<bool, IntelligenceError> {
        caps.require(Capability::HistoryWrite, "exclude_session")?;
        let excluded = self.history.exclude(session_id);
        if excluded {
            self.memory.mark_session_excluded(session_id);
        }
        Ok(excluded)
    }

    pub fn register_undertone(
        &mut self,
        caps: &CapabilitySet,
        analysis: UndertoneAnalysis,
    ) -> Result<(), IntelligenceError> {
        caps.require(Capability::HistoryWrite, "register_undertone")?;
        self.undertone_by_track_id
            .insert(analysis.track_id.clone(), analysis);
        Ok(())
    }

    pub fn add_lyric_snippet(
        &mut self,
        caps: &CapabilitySet,
        snippet: LyricSnippet,
    ) -> Result<(), IntelligenceError> {
        caps.require(Capability::HistoryWrite, "add_lyric_snippet")?;
        self.memory.index_lyric_snippet(snippet);
        Ok(())
    }

    pub fn add_undertone_note(
        &mut self,
        caps: &CapabilitySet,
        note: UndertoneNote,
    ) -> Result<(), IntelligenceError> {
        caps.require(Capability::HistoryWrite, "add_undertone_note")?;
        self.memory.index_undertone_note(note);
        Ok(())
    }

    pub fn add_journal_entry(
        &mut self,
        caps: &CapabilitySet,
        entry: JournalEntry,
    ) -> Result<(), IntelligenceError> {
        caps.require(Capability::HistoryWrite, "add_journal_entry")?;
        self.memory.index_journal_entry(entry);
        Ok(())
    }

    pub fn query_history(
        &self,
        caps: &CapabilitySet,
    ) -> Result<VerifiedResponse<Vec<ListeningSession>>, IntelligenceError> {
        caps.require(Capability::AnalysisRead, "query_history")?;
        let provenance = self.current_provenance();
        if !provenance.has_verified_data {
            return Err(IntelligenceError::InsufficientVerifiedData {
                operation: "query_history".to_string(),
                reason: "no verified listening sessions recorded".to_string(),
            });
        }
        Ok(VerifiedResponse {
            data: self.history.active_sessions(),
            provenance,
        })
    }

    pub fn query_replay(
        &self,
        caps: &CapabilitySet,
    ) -> Result<VerifiedResponse<ReplaySummary>, IntelligenceError> {
        caps.require(Capability::AnalysisRead, "query_replay")?;
        let provenance = self.current_provenance();
        let summary = self
            .history
            .replay_summary(self.tz_offset_minutes)
            .ok_or_else(|| IntelligenceError::InsufficientVerifiedData {
                operation: "query_replay".to_string(),
                reason: "no verified non-excluded sessions available for Replay".to_string(),
            })?;
        Ok(VerifiedResponse {
            data: summary,
            provenance,
        })
    }

    pub fn query_pulse(
        &self,
        caps: &CapabilitySet,
        window_days: u32,
        now_unix_ms: u64,
    ) -> Result<VerifiedResponse<PulseSummary>, IntelligenceError> {
        caps.require(Capability::AnalysisRead, "query_pulse")?;
        let provenance = self.current_provenance();
        let sessions = self.history.active_sessions();
        let hints = self.pulse_hints();
        let summary = compute_pulse_summary(
            &sessions,
            &hints,
            window_days,
            now_unix_ms,
            self.tz_offset_minutes,
        )
        .ok_or_else(|| IntelligenceError::InsufficientVerifiedData {
            operation: "query_pulse".to_string(),
            reason: "no verified listening sessions in requested Pulse window".to_string(),
        })?;
        Ok(VerifiedResponse {
            data: summary,
            provenance,
        })
    }

    pub fn propose_mood_shift(
        &self,
        caps: &CapabilitySet,
        target_mood: PulseMoodId,
        strategy: MoodShiftStrategy,
    ) -> Result<VerifiedResponse<Vec<MoodShiftPick>>, IntelligenceError> {
        caps.require(Capability::AnalysisRead, "propose_mood_shift")?;
        let provenance = self.current_provenance();
        let sessions = self.history.active_sessions();
        let hints = self.pulse_hints();
        let picks = build_mood_shift(&sessions, &hints, target_mood, strategy);
        if picks.is_empty() {
            return Err(IntelligenceError::InsufficientVerifiedData {
                operation: "propose_mood_shift".to_string(),
                reason: "cannot propose mood shift without verified listening history".to_string(),
            });
        }
        Ok(VerifiedResponse {
            data: picks,
            provenance,
        })
    }

    pub fn query_memory(
        &self,
        caps: &CapabilitySet,
        query: &str,
    ) -> Result<VerifiedResponse<MemoryQueryResult>, IntelligenceError> {
        caps.require(Capability::AnalysisRead, "query_memory")?;
        let res = self.memory.query_memory(query);
        if !res.has_verified_data {
            return Err(IntelligenceError::InsufficientVerifiedData {
                operation: "query_memory".to_string(),
                reason: res
                    .insufficient_data_reason
                    .unwrap_or_else(|| "no verified local records".to_string()),
            });
        }
        let provenance = ProvenanceReport {
            verified_session_count: res.verified_session_count,
            verified_track_ids: res.verified_track_ids.clone(),
            has_verified_data: res.has_verified_data,
        };
        Ok(VerifiedResponse {
            data: res,
            provenance,
        })
    }

    pub fn query_undertone(
        &self,
        caps: &CapabilitySet,
        track_id: &str,
    ) -> Result<VerifiedResponse<UndertoneAnalysis>, IntelligenceError> {
        caps.require(Capability::AnalysisRead, "query_undertone")?;
        let analysis = self
            .undertone_by_track_id
            .get(track_id)
            .cloned()
            .ok_or_else(|| IntelligenceError::InsufficientVerifiedData {
                operation: "query_undertone".to_string(),
                reason: format!("no verified UNDERTONE analysis for track `{track_id}`"),
            })?;
        let mut prov = self.current_provenance();
        if !prov.verified_track_ids.contains(&analysis.track_id) {
            prov.verified_track_ids.push(analysis.track_id.clone());
        }
        prov.has_verified_data = true;
        Ok(VerifiedResponse {
            data: analysis,
            provenance: prov,
        })
    }

    pub fn query_lyrics(
        &self,
        caps: &CapabilitySet,
        track_id: &str,
    ) -> Result<VerifiedResponse<Vec<LyricSnippet>>, IntelligenceError> {
        caps.require(Capability::LyricsRead, "query_lyrics")?;
        let lines = self.memory.query_lyrics(track_id);
        if lines.is_empty() {
            return Err(IntelligenceError::InsufficientVerifiedData {
                operation: "query_lyrics".to_string(),
                reason: format!("no verified lyrics cached for track `{track_id}`"),
            });
        }
        let mut prov = self.current_provenance();
        if !prov.verified_track_ids.contains(&track_id.to_string()) {
            prov.verified_track_ids.push(track_id.to_string());
        }
        prov.has_verified_data = true;
        Ok(VerifiedResponse {
            data: lines,
            provenance: prov,
        })
    }

    /// Ingests a `music.listenQualified` [`EventEnvelope`] from [`mesh_fabric::EventFabric`]
    /// under `Capability::HistoryWrite`, deduplicating idempotently.
    pub fn ingest_fabric_event(
        &mut self,
        caps: &CapabilitySet,
        envelope: &EventEnvelope,
    ) -> Result<bool, IntelligenceError> {
        caps.require(Capability::HistoryWrite, "ingest_fabric_event")?;
        if envelope.topic != TOPIC_MUSIC_LISTEN_QUALIFIED {
            return Ok(false);
        }

        let Value::Record { fields, .. } = &envelope.payload else {
            return Err(IntelligenceError::InvalidInput(
                "music.listenQualified payload must be a Record".to_string(),
            ));
        };

        let session_id = get_str(fields, &["sessionId", "session_id"])
            .filter(|s| !s.is_empty())
            .unwrap_or(&envelope.session_id)
            .to_string();
        if session_id.is_empty() {
            return Err(IntelligenceError::InvalidInput(
                "music.listenQualified missing sessionId".to_string(),
            ));
        }

        let title = get_str(fields, &["title"]).unwrap_or("").trim().to_string();
        let artist = get_str(fields, &["artist"])
            .unwrap_or("")
            .trim()
            .to_string();
        let album = get_str(fields, &["album"]).unwrap_or("").trim().to_string();
        let source_id = get_str(fields, &["sourceId", "source_id"])
            .filter(|s| !s.is_empty())
            .unwrap_or(&envelope.source_id)
            .to_string();

        let track_id = get_str(fields, &["trackId", "track_id"])
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
            .unwrap_or_else(|| compute_track_id(&title, &artist, &album));

        let listened_ms = get_u64(fields, &["listenedMs", "listened_ms"]).unwrap_or(0);
        let duration_ms = get_u64(fields, &["durationMs", "duration_ms"]).unwrap_or(0);
        let completed = get_bool(fields, &["completed"]).unwrap_or(false);
        let idempotency_key = get_str(fields, &["idempotencyKey", "idempotency_key"])
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
            .unwrap_or_else(|| format!("{session_id}:{track_id}"));

        let mut session = ListeningSession::new(
            session_id,
            title,
            artist,
            album,
            source_id,
            envelope.occurred_at_unix_ms,
            duration_ms,
            listened_ms,
        )
        .with_idempotency_key(idempotency_key);
        session.track_id = track_id;
        session.completed = completed || session.completed;

        let outcome = self.record_qualified_listen(caps, session)?;
        Ok(outcome == RecordOutcome::Recorded)
    }

    /// Drains all queued envelopes from a [`Subscription`] and ingests `music.listenQualified` events.
    pub fn drain_fabric_subscription(
        &mut self,
        caps: &CapabilitySet,
        sub: &Subscription,
    ) -> Result<usize, IntelligenceError> {
        caps.require(Capability::HistoryWrite, "drain_fabric_subscription")?;
        let mut ingested = 0usize;
        for env in sub.drain_all() {
            if self.ingest_fabric_event(caps, &env)? {
                ingested += 1;
            }
        }
        Ok(ingested)
    }
}

fn get_str<'a>(fields: &'a BTreeMap<String, Value>, keys: &[&str]) -> Option<&'a str> {
    for k in keys {
        if let Some(v) = fields.get(*k) {
            if let Some(s) = v.as_str() {
                return Some(s);
            }
        }
    }
    None
}

fn get_u64(fields: &BTreeMap<String, Value>, keys: &[&str]) -> Option<u64> {
    for k in keys {
        if let Some(Value::Int(i)) = fields.get(*k) {
            if *i >= 0 {
                return Some(*i as u64);
            }
        }
    }
    None
}

fn get_bool(fields: &BTreeMap<String, Value>, keys: &[&str]) -> Option<bool> {
    for k in keys {
        if let Some(Value::Bool(b)) = fields.get(*k) {
            return Some(*b);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pulse::PULSE_ETHICAL_DISCLAIMER;
    use crate::undertone::{EstimateProvenance, UndertoneSourceKind};
    use mesh_core::Priority;
    use mesh_fabric::{EnvelopeBuilder, EventFabric, SubscriptionConfig};

    #[test]
    fn capability_checks_block_unauthorized_writes_and_reads() {
        let mut orch = IntelligenceOrchestrator::new();
        let read_only = CapabilitySet::from_iter([Capability::AnalysisRead]);
        let write_only = CapabilitySet::from_iter([Capability::HistoryWrite]);

        let sess = ListeningSession::new(
            "s1",
            "Midnight City",
            "M83",
            "Hurry Up",
            "Spotify",
            1_700_000_000_000,
            243_000,
            45_000,
        );

        let err_write = orch
            .record_qualified_listen(&read_only, sess.clone())
            .unwrap_err();
        assert_eq!(
            err_write,
            IntelligenceError::CapabilityDenied {
                required: Capability::HistoryWrite,
                context: "record_qualified_listen".to_string()
            }
        );

        assert_eq!(
            orch.record_qualified_listen(&write_only, sess.clone())
                .unwrap(),
            RecordOutcome::Recorded
        );

        let err_read = orch
            .query_pulse(&write_only, 30, 1_700_000_100_000)
            .unwrap_err();
        assert_eq!(
            err_read,
            IntelligenceError::CapabilityDenied {
                required: Capability::AnalysisRead,
                context: "query_pulse".to_string()
            }
        );

        let err_lyrics = orch.query_lyrics(&read_only, &sess.track_id).unwrap_err();
        assert_eq!(
            err_lyrics,
            IntelligenceError::CapabilityDenied {
                required: Capability::LyricsRead,
                context: "query_lyrics".to_string()
            }
        );
    }

    #[test]
    fn anti_fabrication_refuses_queries_without_verified_data() {
        let orch = IntelligenceOrchestrator::new();
        let all = CapabilitySet::all_intelligence();

        assert!(matches!(
            orch.query_replay(&all),
            Err(IntelligenceError::InsufficientVerifiedData { .. })
        ));
        assert!(matches!(
            orch.query_pulse(&all, 7, 1_700_000_000_000),
            Err(IntelligenceError::InsufficientVerifiedData { .. })
        ));
        assert!(matches!(
            orch.query_memory(&all, "anything"),
            Err(IntelligenceError::InsufficientVerifiedData { .. })
        ));
        assert!(matches!(
            orch.propose_mood_shift(&all, PulseMoodId::Calma, MoodShiftStrategy::Continuar),
            Err(IntelligenceError::InsufficientVerifiedData { .. })
        ));
        assert!(matches!(
            orch.query_undertone(&all, "MISSING_TRACK_ID"),
            Err(IntelligenceError::InsufficientVerifiedData { .. })
        ));
        assert!(matches!(
            orch.query_lyrics(&all, "MISSING_TRACK_ID"),
            Err(IntelligenceError::InsufficientVerifiedData { .. })
        ));
    }

    #[test]
    fn fabric_listen_qualified_end_to_end_dedup_and_verified_intelligence() {
        let fabric = EventFabric::new();
        let (_rec, sub) = fabric.subscribe(
            SubscriptionConfig::new("intel").with_topics([TOPIC_MUSIC_LISTEN_QUALIFIED]),
        );

        let session = ListeningSession::new(
            "sess-am-1",
            "Nights",
            "Frank Ocean",
            "Blonde",
            "Apple Music",
            1_700_000_000_000,
            307_000,
            260_000,
        );

        // Publish twice into EventFabric -> second is deduplicated at Fabric level
        let env1 = EnvelopeBuilder::new(TOPIC_MUSIC_LISTEN_QUALIFIED)
            .source_id("Apple Music")
            .session_id("sess-am-1")
            .session_epoch(1)
            .sequence(1)
            .occurred_at_unix_ms(1_700_000_260_000)
            .priority(Priority::Background)
            .payload(session.to_listen_record_value())
            .build();
        assert!(fabric.publish(env1.clone()).is_accepted());

        let mut env2 = env1.clone();
        env2.sequence = 2;
        assert_eq!(
            fabric.publish(env2),
            mesh_fabric::PublishOutcome::Deduplicated
        );

        let mut orch = IntelligenceOrchestrator::new();
        let all = CapabilitySet::all_intelligence();
        let ingested = orch.drain_fabric_subscription(&all, &sub).unwrap();
        assert_eq!(ingested, 1);

        // Re-ingesting the same envelope into orchestrator is also idempotently deduplicated
        assert!(!orch.ingest_fabric_event(&all, &env1).unwrap());

        let undertone = UndertoneAnalysis::new(
            "Nights",
            "Frank Ocean",
            "Blonde",
            UndertoneSourceKind::VaultAudio,
            1_700_000_300_000,
            90.0,
            "Fa menor",
            "menor",
            "4A",
            38.0,
            45.0,
            9.5,
            1800.0,
            -11.0,
        )
        .with_provenance("bpm", EstimateProvenance::Measured);
        orch.register_undertone(&all, undertone).unwrap();

        orch.add_lyric_snippet(
            &all,
            LyricSnippet {
                track_id: session.track_id.clone(),
                title: "Nights".to_string(),
                artist: "Frank Ocean".to_string(),
                time_ms: 12_000,
                text: "Round your city round the clock".to_string(),
            },
        )
        .unwrap();

        let replay = orch.query_replay(&all).unwrap();
        assert!(replay.provenance.has_verified_data);
        assert_eq!(replay.provenance.verified_session_count, 1);
        assert_eq!(replay.data.total_plays, 1);
        assert_eq!(replay.data.total_ms, 260_000);

        let pulse = orch.query_pulse(&all, 30, 1_700_000_500_000).unwrap();
        assert_eq!(pulse.data.disclaimer, PULSE_ETHICAL_DISCLAIMER);
        assert_eq!(pulse.data.dominant_mood, Some(PulseMoodId::Melancolia));

        let mem = orch.query_memory(&all, "Frank Ocean").unwrap();
        assert!(!mem.data.matches.is_empty());

        let ut = orch.query_undertone(&all, &session.track_id).unwrap();
        assert_eq!(ut.data.camelot, "4A");

        let lyrics = orch.query_lyrics(&all, &session.track_id).unwrap();
        assert_eq!(lyrics.data.len(), 1);
    }

    #[test]
    fn soft_deleting_all_sessions_prevents_stale_replay_or_pulse_fabrication() {
        let mut orch = IntelligenceOrchestrator::new();
        let all = CapabilitySet::all_intelligence();
        let sess = ListeningSession::new(
            "s-excl",
            "After Dark",
            "Mr.Kitty",
            "Time",
            "Moodm",
            1_700_000_000_000,
            258_000,
            90_000,
        );
        orch.record_qualified_listen(&all, sess).unwrap();
        assert_eq!(orch.query_replay(&all).unwrap().data.total_plays, 1);

        assert!(orch.exclude_session(&all, "s-excl").unwrap());
        assert!(matches!(
            orch.query_replay(&all),
            Err(IntelligenceError::InsufficientVerifiedData { .. })
        ));
        assert!(matches!(
            orch.query_pulse(&all, 7, 1_700_000_100_000),
            Err(IntelligenceError::InsufficientVerifiedData { .. })
        ));
    }
}
