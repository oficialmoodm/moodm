use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::fmt;

use mesh_core::{compute_track_id, PlaybackState, Value};

pub const MAX_MONOTONIC_GAP_MS: u64 = 5_000;
pub const QUALIFIED_THRESHOLD_MS: u64 = 30_000;
pub const COMPLETED_RATIO: f64 = 0.8;
pub const SKIPPED_RATIO: f64 = 0.3;
pub const RESTART_POSITION_MAX_MS: u64 = 3_000;
pub const RESTART_DELTA_MIN_MS: u64 = 10_000;
pub const SEEK_DRIFT_THRESHOLD_MS: i64 = 4_000;

/// Pure-`std` UTC/local-offset civil calendar breakdown from Unix epoch milliseconds.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CivilDateTime {
    pub year: i32,
    pub month: u8,
    pub day: u8,
    pub hour: u8,
    pub minute: u8,
    pub second: u8,
    pub epoch_day: i64,
}

/// Converts `unix_ms` with `tz_offset_minutes` into civil calendar fields using Howard Hinnant's algorithm.
pub fn civil_from_unix_ms(unix_ms: u64, tz_offset_minutes: i32) -> CivilDateTime {
    let total_secs = (unix_ms / 1_000) as i64 + (tz_offset_minutes as i64) * 60;
    let epoch_day = total_secs.div_euclid(86_400);
    let secs_of_day = total_secs.rem_euclid(86_400);

    let hour = (secs_of_day / 3_600) as u8;
    let minute = ((secs_of_day % 3_600) / 60) as u8;
    let second = (secs_of_day % 60) as u8;

    let z = epoch_day + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = (y + if m <= 2 { 1 } else { 0 }) as i32;

    CivilDateTime {
        year,
        month: m as u8,
        day: d as u8,
        hour,
        minute,
        second,
        epoch_day,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum EndReason {
    TrackChanged,
    PossibleRepeat,
    Restart,
    Stopped,
    SourceClosed,
    TrackingPaused,
    ReadError,
    AgentStopped,
    Interrupted,
}

impl EndReason {
    pub fn as_str(&self) -> &'static str {
        match self {
            EndReason::TrackChanged => "TrackChanged",
            EndReason::PossibleRepeat => "PossibleRepeat",
            EndReason::Restart => "Restart",
            EndReason::Stopped => "Stopped",
            EndReason::SourceClosed => "SourceClosed",
            EndReason::TrackingPaused => "TrackingPaused",
            EndReason::ReadError => "ReadError",
            EndReason::AgentStopped => "AgentStopped",
            EndReason::Interrupted => "Interrupted",
        }
    }
}

impl fmt::Display for EndReason {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ListeningEventType {
    PlayStart,
    RepeatCandidate,
    Resume,
    Pause,
    Stop,
    SeekOrTimelineCorrection,
    ObservationGap,
    PlayQualified,
    PlayCompleted,
    Skip,
    End,
    Recovered,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ListeningEvent {
    pub session_id: String,
    pub event_type: ListeningEventType,
    pub at_unix_ms: u64,
    pub position_ms: u64,
    pub detail: Option<String>,
}

/// Authoritative Moodm listening session record.
#[derive(Debug, Clone, PartialEq)]
pub struct ListeningSession {
    pub id: String,
    pub idempotency_key: String,
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub source_id: String,
    pub started_at_unix_ms: u64,
    pub last_observed_at_unix_ms: u64,
    pub ended_at_unix_ms: Option<u64>,
    pub duration_ms: u64,
    pub listened_ms: u64,
    pub position_start_ms: u64,
    pub position_end_ms: u64,
    pub qualified: bool,
    pub completed: bool,
    pub skipped: bool,
    pub repeat_candidate: bool,
    pub excluded: bool,
    pub end_reason: Option<EndReason>,
    pub genres: Vec<String>,
}

impl ListeningSession {
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        id: impl Into<String>,
        title: impl Into<String>,
        artist: impl Into<String>,
        album: impl Into<String>,
        source_id: impl Into<String>,
        started_at_unix_ms: u64,
        duration_ms: u64,
        listened_ms: u64,
    ) -> Self {
        let id = id.into();
        let title = title.into().trim().to_string();
        let artist = artist.into().trim().to_string();
        let album = album.into().trim().to_string();
        let track_id = compute_track_id(&title, &artist, &album);
        let qualified = listened_ms >= QUALIFIED_THRESHOLD_MS;
        let completed =
            duration_ms > 0 && (listened_ms as f64) >= (duration_ms as f64) * COMPLETED_RATIO;
        let idempotency_key = format!("{id}:{track_id}");

        Self {
            id,
            idempotency_key,
            track_id,
            title,
            artist,
            album,
            source_id: source_id.into(),
            started_at_unix_ms,
            last_observed_at_unix_ms: started_at_unix_ms.saturating_add(listened_ms),
            ended_at_unix_ms: Some(started_at_unix_ms.saturating_add(listened_ms)),
            duration_ms,
            listened_ms,
            position_start_ms: 0,
            position_end_ms: listened_ms.min(duration_ms.max(listened_ms)),
            qualified,
            completed,
            skipped: false,
            repeat_candidate: false,
            excluded: false,
            end_reason: None,
            genres: Vec::new(),
        }
    }

    pub fn with_idempotency_key(mut self, key: impl Into<String>) -> Self {
        self.idempotency_key = key.into();
        self
    }

    pub fn with_genres(mut self, genres: Vec<String>) -> Self {
        self.genres = genres;
        self
    }

    pub fn is_qualified_effective(&self) -> bool {
        !self.excluded
            && (self.qualified || self.completed || self.listened_ms >= QUALIFIED_THRESHOLD_MS)
    }

    pub fn to_listen_record_value(&self) -> Value {
        let mut fields = BTreeMap::new();
        fields.insert("sessionId".to_string(), Value::String(self.id.clone()));
        fields.insert("trackId".to_string(), Value::String(self.track_id.clone()));
        fields.insert("title".to_string(), Value::String(self.title.clone()));
        fields.insert("artist".to_string(), Value::String(self.artist.clone()));
        fields.insert("album".to_string(), Value::String(self.album.clone()));
        fields.insert(
            "sourceId".to_string(),
            Value::String(self.source_id.clone()),
        );
        fields.insert(
            "listenedMs".to_string(),
            Value::Int(self.listened_ms as i64),
        );
        fields.insert(
            "durationMs".to_string(),
            Value::Int(self.duration_ms as i64),
        );
        fields.insert("completed".to_string(), Value::Bool(self.completed));
        fields.insert(
            "idempotencyKey".to_string(),
            Value::String(self.idempotency_key.clone()),
        );
        Value::record("ListenRecord", fields)
    }
}

/// Input observation sample fed into [`PlaybackTracker`].
#[derive(Debug, Clone, PartialEq)]
pub struct TrackSample {
    pub source_id: String,
    pub session_key: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub state: PlaybackState,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub unix_ms: u64,
    pub mono_ms: u64,
    pub genres: Vec<String>,
}

impl TrackSample {
    pub fn track_id(&self) -> String {
        compute_track_id(&self.title, &self.artist, &self.album)
    }
}

#[derive(Debug, Clone)]
struct PrevSample {
    track_id: String,
    source_id: String,
    state: PlaybackState,
    position_ms: u64,
    mono_ms: u64,
}

/// Pure-`std` implementation of Moodm's `PlaybackTracker` (`PlaybackTracker.cs:5-98`).
#[derive(Debug, Default)]
pub struct PlaybackTracker {
    previous: Option<PrevSample>,
    current: Option<ListeningSession>,
    completed_sessions: Vec<ListeningSession>,
    next_session_seq: u64,
}

impl PlaybackTracker {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn current_session(&self) -> Option<&ListeningSession> {
        self.current.as_ref()
    }

    pub fn completed_sessions(&self) -> &[ListeningSession] {
        &self.completed_sessions
    }

    /// Processes an incoming [`TrackSample`], returning emitted [`ListeningEvent`]s.
    pub fn observe(&mut self, sample: TrackSample) -> Vec<ListeningEvent> {
        let mut emitted = Vec::new();
        let track_id = sample.track_id();

        if sample.title.trim().is_empty() {
            if self.current.is_some() {
                self.close_current_internal(
                    EndReason::SourceClosed,
                    sample.unix_ms,
                    false,
                    &mut emitted,
                );
            }
            self.previous = None;
            return emitted;
        }

        let mut repeat_candidate = false;

        if let Some(prev) = self.previous.clone() {
            let track_changed = prev.track_id != track_id || prev.source_id != sample.source_id;

            // 1. Accumulate monotonic playing delta <= 5,000 ms (without overwriting
            // closing track's duration_ms or position_end_ms before TrackChanged/Restart).
            if prev.state == PlaybackState::Playing && sample.mono_ms >= prev.mono_ms {
                let elapsed = sample.mono_ms - prev.mono_ms;
                if elapsed <= MAX_MONOTONIC_GAP_MS {
                    if let Some(cur) = self.current.as_mut() {
                        cur.listened_ms = cur.listened_ms.saturating_add(elapsed);
                        cur.last_observed_at_unix_ms = sample.unix_ms;
                    }
                } else if let Some(cur) = self.current.as_ref() {
                    emitted.push(ListeningEvent {
                        session_id: cur.id.clone(),
                        event_type: ListeningEventType::ObservationGap,
                        at_unix_ms: sample.unix_ms,
                        position_ms: sample.position_ms,
                        detail: Some(format!("gap_ms={elapsed}")),
                    });
                }
            }

            self.qualify_current(&mut emitted, sample.unix_ms, sample.position_ms);

            if track_changed {
                if self.current.is_some() {
                    self.close_current_internal(
                        EndReason::TrackChanged,
                        sample.unix_ms,
                        true,
                        &mut emitted,
                    );
                }
            } else {
                // Same track & source: detect restart / possible repeat
                let pos_drop = prev.position_ms.saturating_sub(sample.position_ms);
                if sample.position_ms < RESTART_POSITION_MAX_MS
                    && pos_drop > RESTART_DELTA_MIN_MS
                    && sample.state == PlaybackState::Playing
                {
                    let is_possible_repeat = self.current.as_ref().is_some_and(|cur| {
                        cur.qualified
                            && cur.duration_ms > 0
                            && (prev.position_ms as f64)
                                >= (cur.duration_ms as f64) * COMPLETED_RATIO
                    });
                    repeat_candidate = is_possible_repeat;
                    let reason = if is_possible_repeat {
                        EndReason::PossibleRepeat
                    } else {
                        EndReason::Restart
                    };
                    if self.current.is_some() {
                        self.close_current_internal(reason, sample.unix_ms, false, &mut emitted);
                    }
                } else {
                    if let Some(cur) = self.current.as_mut() {
                        // Check timeline seek/drift
                        let expected_delta = if prev.state == PlaybackState::Playing
                            && sample.mono_ms >= prev.mono_ms
                        {
                            (sample.mono_ms - prev.mono_ms) as i64
                        } else {
                            0
                        };
                        let pos_delta = (sample.position_ms as i64) - (prev.position_ms as i64);
                        if sample.position_ms != prev.position_ms
                            && (pos_delta - expected_delta).abs() > SEEK_DRIFT_THRESHOLD_MS
                        {
                            emitted.push(ListeningEvent {
                                session_id: cur.id.clone(),
                                event_type: ListeningEventType::SeekOrTimelineCorrection,
                                at_unix_ms: sample.unix_ms,
                                position_ms: sample.position_ms,
                                detail: Some(format!("pos_delta={pos_delta}")),
                            });
                        }

                        if prev.state != sample.state {
                            let ev_type = match sample.state {
                                PlaybackState::Playing => ListeningEventType::Resume,
                                PlaybackState::Paused => ListeningEventType::Pause,
                                PlaybackState::Stopped => ListeningEventType::Stop,
                            };
                            emitted.push(ListeningEvent {
                                session_id: cur.id.clone(),
                                event_type: ev_type,
                                at_unix_ms: sample.unix_ms,
                                position_ms: sample.position_ms,
                                detail: None,
                            });
                        }
                        cur.last_observed_at_unix_ms = sample.unix_ms;
                        cur.position_end_ms = sample.position_ms;
                        if sample.duration_ms > 0 {
                            cur.duration_ms = sample.duration_ms;
                        }
                    }
                    self.qualify_current(&mut emitted, sample.unix_ms, sample.position_ms);
                    if sample.state == PlaybackState::Stopped && self.current.is_some() {
                        self.close_current_internal(
                            EndReason::Stopped,
                            sample.unix_ms,
                            false,
                            &mut emitted,
                        );
                    }
                }
            }
        }

        // Paused metadata guard: never start a new session unless Playing.
        if self.current.is_none() && sample.state == PlaybackState::Playing {
            self.next_session_seq += 1;
            let session_id = format!("sess-{:08x}", self.next_session_seq);
            let idempotency_key = format!("{session_id}:{track_id}");
            let session = ListeningSession {
                id: session_id.clone(),
                idempotency_key,
                track_id: track_id.clone(),
                title: sample.title.trim().to_string(),
                artist: sample.artist.trim().to_string(),
                album: sample.album.trim().to_string(),
                source_id: sample.source_id.clone(),
                started_at_unix_ms: sample.unix_ms,
                last_observed_at_unix_ms: sample.unix_ms,
                ended_at_unix_ms: None,
                duration_ms: sample.duration_ms,
                listened_ms: 0,
                position_start_ms: sample.position_ms,
                position_end_ms: sample.position_ms,
                qualified: false,
                completed: false,
                skipped: false,
                repeat_candidate,
                excluded: false,
                end_reason: None,
                genres: sample.genres.clone(),
            };
            self.current = Some(session);
            emitted.push(ListeningEvent {
                session_id: session_id.clone(),
                event_type: ListeningEventType::PlayStart,
                at_unix_ms: sample.unix_ms,
                position_ms: sample.position_ms,
                detail: None,
            });
            if repeat_candidate {
                emitted.push(ListeningEvent {
                    session_id,
                    event_type: ListeningEventType::RepeatCandidate,
                    at_unix_ms: sample.unix_ms,
                    position_ms: sample.position_ms,
                    detail: None,
                });
            }
        }

        self.previous = Some(PrevSample {
            track_id,
            source_id: sample.source_id,
            state: sample.state,
            position_ms: sample.position_ms,
            mono_ms: sample.mono_ms,
        });

        emitted
    }

    pub fn close_current(
        &mut self,
        reason: EndReason,
        at_unix_ms: u64,
    ) -> Option<ListeningSession> {
        let mut emitted = Vec::new();
        self.close_current_internal(reason, at_unix_ms, false, &mut emitted)
    }

    pub fn exclude_session(&mut self, session_id: &str) -> bool {
        if let Some(cur) = self.current.as_mut() {
            if cur.id == session_id {
                cur.excluded = true;
                return true;
            }
        }
        for s in &mut self.completed_sessions {
            if s.id == session_id {
                s.excluded = true;
                return true;
            }
        }
        false
    }

    fn qualify_current(
        &mut self,
        emitted: &mut Vec<ListeningEvent>,
        at_unix_ms: u64,
        position_ms: u64,
    ) {
        let Some(cur) = self.current.as_mut() else {
            return;
        };
        if !cur.qualified && cur.listened_ms >= QUALIFIED_THRESHOLD_MS {
            cur.qualified = true;
            emitted.push(ListeningEvent {
                session_id: cur.id.clone(),
                event_type: ListeningEventType::PlayQualified,
                at_unix_ms,
                position_ms,
                detail: Some(format!("listened_ms={}", cur.listened_ms)),
            });
        }
        if !cur.completed
            && cur.duration_ms > 0
            && (cur.listened_ms as f64) >= (cur.duration_ms as f64) * COMPLETED_RATIO
        {
            cur.completed = true;
            emitted.push(ListeningEvent {
                session_id: cur.id.clone(),
                event_type: ListeningEventType::PlayCompleted,
                at_unix_ms,
                position_ms,
                detail: Some(format!("duration_ms={}", cur.duration_ms)),
            });
        }
    }

    fn close_current_internal(
        &mut self,
        reason: EndReason,
        at_unix_ms: u64,
        track_changed: bool,
        emitted: &mut Vec<ListeningEvent>,
    ) -> Option<ListeningSession> {
        let mut cur = self.current.take()?;
        if track_changed
            && cur.duration_ms > 0
            && (cur.listened_ms as f64) < (cur.duration_ms as f64) * SKIPPED_RATIO
        {
            cur.skipped = true;
            emitted.push(ListeningEvent {
                session_id: cur.id.clone(),
                event_type: ListeningEventType::Skip,
                at_unix_ms,
                position_ms: cur.position_end_ms,
                detail: None,
            });
        }
        cur.ended_at_unix_ms = Some(at_unix_ms);
        cur.end_reason = Some(reason);
        emitted.push(ListeningEvent {
            session_id: cur.id.clone(),
            event_type: ListeningEventType::End,
            at_unix_ms,
            position_ms: cur.position_end_ms,
            detail: Some(reason.as_str().to_string()),
        });
        self.completed_sessions.push(cur.clone());
        Some(cur)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RecordOutcome {
    Recorded,
    Deduplicated,
    RejectedNotQualified,
    IgnoredExcluded,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RankedTrack {
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub total_ms: u64,
    pub play_count: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RankedArtist {
    pub artist: String,
    pub total_ms: u64,
    pub play_count: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RankedAlbum {
    pub album: String,
    pub artist: String,
    pub total_ms: u64,
    pub play_count: usize,
}

/// Aggregated Moodm Replay summary computed strictly from non-excluded local sessions.
#[derive(Debug, Clone, PartialEq)]
pub struct ReplaySummary {
    pub total_ms: u64,
    pub total_plays: usize,
    pub qualified_plays: usize,
    pub active_days: usize,
    pub night_ratio: f64,
    pub peak_hour: Option<u8>,
    pub top_tracks: Vec<RankedTrack>,
    pub top_artists: Vec<RankedArtist>,
    pub top_albums: Vec<RankedAlbum>,
}

/// Deduplicating local listening history store with Replay aggregation and soft-delete (`Excluded`).
#[derive(Debug, Default, Clone)]
pub struct HistoryStore {
    sessions: Vec<ListeningSession>,
    dedup_keys: HashSet<String>,
}

impl HistoryStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn all_sessions(&self) -> &[ListeningSession] {
        &self.sessions
    }

    pub fn active_sessions(&self) -> Vec<ListeningSession> {
        self.sessions
            .iter()
            .filter(|s| !s.excluded)
            .cloned()
            .collect()
    }

    pub fn verified_track_ids(&self) -> Vec<String> {
        let mut set = BTreeSet::new();
        for s in &self.sessions {
            if !s.excluded && s.listened_ms > 0 {
                set.insert(s.track_id.clone());
            }
        }
        set.into_iter().collect()
    }

    pub fn verified_session_count(&self) -> usize {
        self.sessions
            .iter()
            .filter(|s| !s.excluded && s.listened_ms > 0)
            .count()
    }

    /// Records a listening session (any non-excluded session with `listened_ms > 0`),
    /// deduplicating by `idempotency_key` and `(session_id, track_id)`.
    pub fn record_session(&mut self, session: ListeningSession) -> RecordOutcome {
        if session.excluded {
            return RecordOutcome::IgnoredExcluded;
        }
        let st_key = format!("st:{}:{}", session.id, session.track_id);
        let ik_key = format!("ik:{}", session.idempotency_key);
        if self.dedup_keys.contains(&st_key)
            || (!session.idempotency_key.is_empty() && self.dedup_keys.contains(&ik_key))
        {
            return RecordOutcome::Deduplicated;
        }
        self.dedup_keys.insert(st_key);
        if !session.idempotency_key.is_empty() {
            self.dedup_keys.insert(ik_key);
        }
        self.sessions.push(session);
        RecordOutcome::Recorded
    }

    /// Records a qualified listen (`>= 30_000 ms` or `qualified == true` or `completed == true`),
    /// deduplicating idempotently by `(session_id, track_id)` and `idempotency_key`.
    pub fn record_qualified_listen(&mut self, mut session: ListeningSession) -> RecordOutcome {
        if session.excluded {
            return RecordOutcome::IgnoredExcluded;
        }
        if !session.is_qualified_effective() {
            return RecordOutcome::RejectedNotQualified;
        }
        session.qualified = true;
        self.record_session(session)
    }

    /// Soft-deletes a session (`Excluded = true`). Excluded sessions remain stored but are omitted
    /// from totals, Replay aggregation, and intelligence provenance.
    pub fn exclude(&mut self, session_id: &str) -> bool {
        let mut found = false;
        for s in &mut self.sessions {
            if s.id == session_id {
                s.excluded = true;
                found = true;
            }
        }
        found
    }

    pub fn replay_summary(&self, tz_offset_minutes: i32) -> Option<ReplaySummary> {
        let active: Vec<&ListeningSession> = self
            .sessions
            .iter()
            .filter(|s| !s.excluded && s.listened_ms > 0)
            .collect();
        if active.is_empty() {
            return None;
        }

        let mut total_ms: u64 = 0;
        let mut qualified_plays: usize = 0;
        let mut days = BTreeSet::new();
        let mut hour_ms = [0u64; 24];
        let mut night_ms: u64 = 0;

        let mut tracks: BTreeMap<String, RankedTrack> = BTreeMap::new();
        let mut artists: BTreeMap<String, RankedArtist> = BTreeMap::new();
        let mut albums: BTreeMap<(String, String), RankedAlbum> = BTreeMap::new();

        for s in &active {
            total_ms = total_ms.saturating_add(s.listened_ms);
            if s.is_qualified_effective() {
                qualified_plays += 1;
            }

            let civil = civil_from_unix_ms(s.started_at_unix_ms, tz_offset_minutes);
            days.insert(civil.epoch_day);
            hour_ms[civil.hour as usize] =
                hour_ms[civil.hour as usize].saturating_add(s.listened_ms);
            if civil.hour >= 22 || civil.hour < 6 {
                night_ms = night_ms.saturating_add(s.listened_ms);
            }

            let t_entry = tracks
                .entry(s.track_id.clone())
                .or_insert_with(|| RankedTrack {
                    track_id: s.track_id.clone(),
                    title: s.title.clone(),
                    artist: s.artist.clone(),
                    album: s.album.clone(),
                    total_ms: 0,
                    play_count: 0,
                });
            t_entry.total_ms = t_entry.total_ms.saturating_add(s.listened_ms);
            t_entry.play_count += 1;

            if !s.artist.trim().is_empty() {
                let artist_key = s.artist.trim().to_ascii_lowercase();
                let a_entry = artists.entry(artist_key).or_insert_with(|| RankedArtist {
                    artist: s.artist.trim().to_string(),
                    total_ms: 0,
                    play_count: 0,
                });
                a_entry.total_ms = a_entry.total_ms.saturating_add(s.listened_ms);
                a_entry.play_count += 1;
            }

            if !s.album.trim().is_empty() {
                let album_key = (
                    s.album.trim().to_ascii_lowercase(),
                    s.artist.trim().to_ascii_lowercase(),
                );
                let al_entry = albums.entry(album_key).or_insert_with(|| RankedAlbum {
                    album: s.album.trim().to_string(),
                    artist: s.artist.trim().to_string(),
                    total_ms: 0,
                    play_count: 0,
                });
                al_entry.total_ms = al_entry.total_ms.saturating_add(s.listened_ms);
                al_entry.play_count += 1;
            }
        }

        let peak_hour = hour_ms
            .iter()
            .enumerate()
            .filter(|(_, &ms)| ms > 0)
            .max_by_key(|(hr, &ms)| (ms, std::cmp::Reverse(*hr)))
            .map(|(hr, _)| hr as u8);

        let night_ratio = if total_ms > 0 {
            (night_ms as f64) / (total_ms as f64)
        } else {
            0.0
        };

        let mut top_tracks: Vec<RankedTrack> = tracks.into_values().collect();
        top_tracks.sort_by(|a, b| {
            b.total_ms
                .cmp(&a.total_ms)
                .then_with(|| a.title.cmp(&b.title))
        });

        let mut top_artists: Vec<RankedArtist> = artists.into_values().collect();
        top_artists.sort_by(|a, b| {
            b.total_ms
                .cmp(&a.total_ms)
                .then_with(|| a.artist.cmp(&b.artist))
        });

        let mut top_albums: Vec<RankedAlbum> = albums.into_values().collect();
        top_albums.sort_by(|a, b| {
            b.total_ms
                .cmp(&a.total_ms)
                .then_with(|| a.album.cmp(&b.album))
        });

        Some(ReplaySummary {
            total_ms,
            total_plays: active.len(),
            qualified_plays,
            active_days: days.len(),
            night_ratio,
            peak_hour,
            top_tracks,
            top_artists,
            top_albums,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_sample(
        title: &str,
        state: PlaybackState,
        pos_ms: u64,
        dur_ms: u64,
        mono_ms: u64,
    ) -> TrackSample {
        TrackSample {
            source_id: "Spotify".to_string(),
            session_key: "spotify-1".to_string(),
            title: title.to_string(),
            artist: "M83".to_string(),
            album: "Hurry Up".to_string(),
            state,
            position_ms: pos_ms,
            duration_ms: dur_ms,
            unix_ms: 1_700_000_000_000 + mono_ms,
            mono_ms,
            genres: vec!["Synthpop".to_string()],
        }
    }

    #[test]
    fn tracker_enforces_5s_gap_30s_qualified_80pct_completed_and_30pct_skipped() {
        let mut tracker = PlaybackTracker::new();

        // Paused metadata should not start a session
        let ev0 = tracker.observe(mk_sample(
            "Midnight City",
            PlaybackState::Paused,
            0,
            100_000,
            0,
        ));
        assert!(ev0.is_empty());
        assert!(tracker.current_session().is_none());

        // Start playing at mono=1000
        let ev1 = tracker.observe(mk_sample(
            "Midnight City",
            PlaybackState::Playing,
            0,
            100_000,
            1_000,
        ));
        assert!(ev1
            .iter()
            .any(|e| e.event_type == ListeningEventType::PlayStart));

        // 8 monotonic steps of 4,000 ms each = 32,000 ms (qualifies at >= 30,000 ms)
        let mut qualified_seen = false;
        for i in 1..=8 {
            let mono = 1_000 + i * 4_000;
            let evs = tracker.observe(mk_sample(
                "Midnight City",
                PlaybackState::Playing,
                i * 4_000,
                100_000,
                mono,
            ));
            if evs
                .iter()
                .any(|e| e.event_type == ListeningEventType::PlayQualified)
            {
                qualified_seen = true;
            }
        }
        assert!(qualified_seen);
        assert!(tracker.current_session().unwrap().qualified);
        assert_eq!(tracker.current_session().unwrap().listened_ms, 32_000);

        // Gap > 5,000 ms (e.g. 12,000 ms) must emit ObservationGap and NOT add 12,000 ms!
        let gap_evs = tracker.observe(mk_sample(
            "Midnight City",
            PlaybackState::Playing,
            44_000,
            100_000,
            45_000,
        ));
        assert!(gap_evs
            .iter()
            .any(|e| e.event_type == ListeningEventType::ObservationGap));
        assert_eq!(tracker.current_session().unwrap().listened_ms, 32_000);

        // Accumulate 12 more steps of 4,000 ms = +48,000 ms -> total 80,000 ms (>= 80% of 100,000 ms)
        let mut completed_seen = false;
        for i in 1..=12 {
            let mono = 45_000 + i * 4_000;
            let evs = tracker.observe(mk_sample(
                "Midnight City",
                PlaybackState::Playing,
                44_000 + i * 4_000,
                100_000,
                mono,
            ));
            if evs
                .iter()
                .any(|e| e.event_type == ListeningEventType::PlayCompleted)
            {
                completed_seen = true;
            }
        }
        assert!(completed_seen);
        assert!(tracker.current_session().unwrap().completed);

        // Switch track -> closes Midnight City; play Intro for 10s (< 30% of 100s) then switch -> Skipped!
        tracker.observe(mk_sample(
            "Intro",
            PlaybackState::Playing,
            0,
            100_000,
            94_000,
        ));
        tracker.observe(mk_sample(
            "Intro",
            PlaybackState::Playing,
            5_000,
            100_000,
            99_000,
        ));
        tracker.observe(mk_sample(
            "Intro",
            PlaybackState::Playing,
            10_000,
            100_000,
            104_000,
        ));
        let skip_evs = tracker.observe(mk_sample(
            "Wait",
            PlaybackState::Playing,
            0,
            200_000,
            105_000,
        ));
        assert!(skip_evs
            .iter()
            .any(|e| e.event_type == ListeningEventType::Skip));

        let finished = tracker.completed_sessions();
        assert_eq!(finished.len(), 2);
        assert!(finished[0].qualified);
        assert!(finished[0].completed);
        assert!(!finished[0].skipped);
        assert!(finished[1].skipped);
    }

    #[test]
    fn tracker_detects_possible_repeat_and_history_store_dedup_and_soft_delete() {
        let mut tracker = PlaybackTracker::new();
        tracker.observe(mk_sample("Nights", PlaybackState::Playing, 0, 100_000, 0));
        for step in 1..=20 {
            tracker.observe(mk_sample(
                "Nights",
                PlaybackState::Playing,
                step * 4_200,
                100_000,
                step * 4_200,
            ));
        }
        // Jump back to start (< 3,000 ms, delta > 10,000 ms) while Playing -> PossibleRepeat
        let evs = tracker.observe(mk_sample(
            "Nights",
            PlaybackState::Playing,
            500,
            100_000,
            86_000,
        ));
        assert!(evs
            .iter()
            .any(|e| e.event_type == ListeningEventType::RepeatCandidate));
        assert!(tracker.current_session().unwrap().repeat_candidate);

        let first = tracker.completed_sessions()[0].clone();
        let mut store = HistoryStore::new();
        assert_eq!(
            store.record_qualified_listen(first.clone()),
            RecordOutcome::Recorded
        );
        assert_eq!(
            store.record_qualified_listen(first.clone()),
            RecordOutcome::Deduplicated
        );

        let mut second = ListeningSession::new(
            "sess-0002",
            "Pink + White",
            "Frank Ocean",
            "Blonde",
            "Apple Music",
            1_700_090_000_000,
            184_000,
            60_000,
        );
        second.started_at_unix_ms = 1_700_090_000_000;
        assert_eq!(
            store.record_qualified_listen(second),
            RecordOutcome::Recorded
        );

        let summary = store.replay_summary(0).unwrap();
        assert_eq!(summary.total_plays, 2);
        assert_eq!(summary.qualified_plays, 2);

        // Soft-delete first session
        assert!(store.exclude(&first.id));
        let summary_after = store.replay_summary(0).unwrap();
        assert_eq!(summary_after.total_plays, 1);
        assert_eq!(summary_after.total_ms, 60_000);
    }
}
