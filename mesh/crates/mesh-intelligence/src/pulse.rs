use std::collections::{BTreeMap, BTreeSet};
use std::fmt;

use mesh_core::Value;

use crate::history::{civil_from_unix_ms, ListeningSession};

/// Explicit non-diagnostic Moodm Pulse ethical disclaimer.
pub const PULSE_ETHICAL_DISCLAIMER: &str =
    "Pulse analiza patrones musicales locales como referencia reflectiva; no diagnostica ni afirma cómo te sientes.";

const BASELINE_SCORE: f64 = 0.14;
const SECONDARY_THRESHOLD: f64 = 0.48;

/// The 6 canonical Moodm Pulse mood dimensions.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum PulseMoodId {
    Melancolia,
    Euforia,
    Calma,
    Tension,
    Alegria,
    Enfoque,
}

impl PulseMoodId {
    pub const ALL: [PulseMoodId; 6] = [
        PulseMoodId::Melancolia,
        PulseMoodId::Euforia,
        PulseMoodId::Calma,
        PulseMoodId::Tension,
        PulseMoodId::Alegria,
        PulseMoodId::Enfoque,
    ];

    pub fn as_str(&self) -> &'static str {
        match self {
            PulseMoodId::Melancolia => "melancolia",
            PulseMoodId::Euforia => "euforia",
            PulseMoodId::Calma => "calma",
            PulseMoodId::Tension => "tension",
            PulseMoodId::Alegria => "alegria",
            PulseMoodId::Enfoque => "enfoque",
        }
    }

    #[allow(clippy::should_implement_trait)]
    pub fn from_str(s: &str) -> Option<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "melancolia" | "melancolía" => Some(PulseMoodId::Melancolia),
            "euforia" => Some(PulseMoodId::Euforia),
            "calma" => Some(PulseMoodId::Calma),
            "tension" | "tensión" => Some(PulseMoodId::Tension),
            "alegria" | "alegría" => Some(PulseMoodId::Alegria),
            "enfoque" => Some(PulseMoodId::Enfoque),
            _ => None,
        }
    }
}

impl fmt::Display for PulseMoodId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// Acoustic hint passed from UNDERTONE DSP into Pulse without fabricating numeric valence.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct PulseUndertoneHint {
    pub bpm: Option<f64>,
    pub key_label: Option<String>,
    pub mode: Option<String>,
    pub energy_pct: Option<f64>,
    pub dynamic_range_db: Option<f64>,
    pub spectral_centroid_hz: Option<f64>,
    pub brightness_pct: Option<f64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EmotionSourceMethod {
    UndertoneDsp,
    AudioPlusMetadata,
    Metadata,
    NeutralFallback,
}

impl EmotionSourceMethod {
    pub fn as_str(&self) -> &'static str {
        match self {
            EmotionSourceMethod::UndertoneDsp => "undertone-dsp",
            EmotionSourceMethod::AudioPlusMetadata => "audio+metadata",
            EmotionSourceMethod::Metadata => "metadata",
            EmotionSourceMethod::NeutralFallback => "neutral-fallback",
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct TrackEmotionResult {
    pub scores: BTreeMap<PulseMoodId, f64>,
    pub dominant_mood: PulseMoodId,
    pub secondary_moods: Vec<PulseMoodId>,
    pub confidence_pct: f64,
    pub source_method: EmotionSourceMethod,
    pub reasons: Vec<String>,
}

/// Classifies a track across the 6 Moodm mood dimensions using metadata priors and optional
/// UNDERTONE acoustic features (never using playback hour to alter track emotion).
pub fn classify_track_emotions(
    title: &str,
    artist: &str,
    album: &str,
    genres: &[String],
    hint: Option<&PulseUndertoneHint>,
) -> TrackEmotionResult {
    let mut scores = BTreeMap::new();
    for mood in PulseMoodId::ALL {
        scores.insert(mood, BASELINE_SCORE);
    }
    let mut reasons: Vec<String> = Vec::new();
    let mut metadata_matched = false;

    let mut combined = String::new();
    combined.push_str(title);
    combined.push(' ');
    combined.push_str(artist);
    combined.push(' ');
    combined.push_str(album);
    for g in genres {
        combined.push(' ');
        combined.push_str(g);
    }
    let lower = combined.to_ascii_lowercase();

    let priors: [(&[&str], PulseMoodId, f64, &str); 6] = [
        (
            &[
                "sad",
                "melancol",
                "nocturne",
                "blue",
                "lonely",
                "rain",
                "tears",
                "ballad",
                "sorrow",
                "nights",
                "after dark",
            ],
            PulseMoodId::Melancolia,
            0.34,
            "metadata:melancolia-prior",
        ),
        (
            &[
                "euphor",
                "club",
                "dance",
                "edm",
                "rave",
                "electro",
                "synthpop",
                "festival",
                "anthem",
                "hyper",
                "midnight city",
            ],
            PulseMoodId::Euforia,
            0.34,
            "metadata:euforia-prior",
        ),
        (
            &[
                "calm", "ambient", "chill", "acoustic", "piano", "sleep", "soft", "lofi", "lo-fi",
                "dream", "peace",
            ],
            PulseMoodId::Calma,
            0.34,
            "metadata:calma-prior",
        ),
        (
            &[
                "metal",
                "industrial",
                "punk",
                "dark",
                "hard",
                "tension",
                "rage",
                "trap",
                "drill",
                "distort",
            ],
            PulseMoodId::Tension,
            0.34,
            "metadata:tension-prior",
        ),
        (
            &[
                "happy", "sun", "summer", "funk", "disco", "pop", "joy", "bright", "groove",
                "smile", "alegria",
            ],
            PulseMoodId::Alegria,
            0.34,
            "metadata:alegria-prior",
        ),
        (
            &[
                "focus",
                "study",
                "instrumental",
                "classical",
                "minimal",
                "techno",
                "deep",
                "soundtrack",
                "score",
                "coding",
            ],
            PulseMoodId::Enfoque,
            0.34,
            "metadata:enfoque-prior",
        ),
    ];

    for (keywords, mood, boost, reason) in priors {
        if keywords.iter().any(|kw| lower.contains(kw)) {
            metadata_matched = true;
            if let Some(s) = scores.get_mut(&mood) {
                *s = (*s + boost).min(1.0);
            }
            if reasons.len() < 3 {
                reasons.push(reason.to_string());
            }
        }
    }

    let mut dsp_matched = false;
    if let Some(h) = hint {
        let energy = h.energy_pct.unwrap_or(50.0);
        let bpm = h.bpm.unwrap_or(110.0);
        let brightness = h.brightness_pct.unwrap_or(50.0);
        let is_minor = h.mode.as_deref().is_some_and(|m| {
            m.to_ascii_lowercase().contains("menor") || m.to_ascii_lowercase().contains("minor")
        });
        let is_major = h.mode.as_deref().is_some_and(|m| {
            m.to_ascii_lowercase().contains("mayor") || m.to_ascii_lowercase().contains("major")
        });

        if h.energy_pct.is_some()
            || h.bpm.is_some()
            || h.mode.is_some()
            || h.brightness_pct.is_some()
        {
            dsp_matched = true;
        }

        if energy >= 68.0 && bpm >= 115.0 {
            add_score(&mut scores, PulseMoodId::Euforia, 0.32);
            if is_minor {
                add_score(&mut scores, PulseMoodId::Tension, 0.18);
            } else {
                add_score(&mut scores, PulseMoodId::Alegria, 0.18);
            }
            push_reason(&mut reasons, "dsp:high-energy-tempo");
        } else if energy <= 42.0 && bpm <= 95.0 {
            add_score(&mut scores, PulseMoodId::Calma, 0.28);
            if is_minor {
                add_score(&mut scores, PulseMoodId::Melancolia, 0.26);
                push_reason(&mut reasons, "dsp:low-energy-minor");
            } else {
                add_score(&mut scores, PulseMoodId::Enfoque, 0.20);
                push_reason(&mut reasons, "dsp:low-energy-steady");
            }
        } else {
            add_score(&mut scores, PulseMoodId::Enfoque, 0.18);
            if is_minor {
                add_score(&mut scores, PulseMoodId::Melancolia, 0.18);
            } else if is_major && brightness >= 55.0 {
                add_score(&mut scores, PulseMoodId::Alegria, 0.22);
            }
            push_reason(&mut reasons, "dsp:balanced-profile");
        }

        if let Some(dr) = h.dynamic_range_db {
            if dr <= 5.5 && energy >= 65.0 {
                add_score(&mut scores, PulseMoodId::Tension, 0.16);
            } else if dr >= 10.0 {
                add_score(&mut scores, PulseMoodId::Calma, 0.12);
            }
        }
    }

    let dominant_mood = scores
        .iter()
        .max_by(|(m1, v1), (m2, v2)| {
            v1.partial_cmp(v2)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| m2.cmp(m1))
        })
        .map(|(m, _)| *m)
        .unwrap_or(PulseMoodId::Enfoque);

    let mut secondary_moods: Vec<PulseMoodId> = scores
        .iter()
        .filter(|(&m, &v)| m != dominant_mood && v >= SECONDARY_THRESHOLD)
        .map(|(&m, _)| m)
        .collect();
    secondary_moods.sort();

    let (source_method, confidence_pct) = match (dsp_matched, metadata_matched) {
        (true, true) => (EmotionSourceMethod::AudioPlusMetadata, 88.0),
        (true, false) => (EmotionSourceMethod::UndertoneDsp, 78.0),
        (false, true) => (EmotionSourceMethod::Metadata, 58.0),
        (false, false) => (EmotionSourceMethod::NeutralFallback, 22.0),
    };

    TrackEmotionResult {
        scores,
        dominant_mood,
        secondary_moods,
        confidence_pct,
        source_method,
        reasons,
    }
}

fn add_score(scores: &mut BTreeMap<PulseMoodId, f64>, mood: PulseMoodId, delta: f64) {
    if let Some(s) = scores.get_mut(&mood) {
        *s = (*s + delta).clamp(0.0, 1.0);
    }
}

fn push_reason(reasons: &mut Vec<String>, reason: &str) {
    if reasons.len() < 3 && !reasons.iter().any(|r| r == reason) {
        reasons.push(reason.to_string());
    }
}

/// Time-weighted Moodm Pulse distribution summary.
#[derive(Debug, Clone, PartialEq)]
pub struct PulseSummary {
    pub raw_scores: BTreeMap<PulseMoodId, f64>,
    pub normalized_pct: BTreeMap<PulseMoodId, f64>,
    pub dominant_mood: Option<PulseMoodId>,
    pub confidence_pct: f64,
    pub total_hours: f64,
    pub weighted_minutes: f64,
    pub track_count: usize,
    pub night_ratio_pct: f64,
    pub consecutive_day_streak: usize,
    pub observation: String,
    pub disclaimer: String,
}

impl PulseSummary {
    /// Converts into MESH stdlib `intelligence::PulseSummary` record [`Value`].
    pub fn to_value(&self) -> Value {
        let mut fields = BTreeMap::new();
        fields.insert(
            "dominantMood".to_string(),
            Value::String(
                self.dominant_mood
                    .map(|m| m.as_str().to_string())
                    .unwrap_or_else(|| "neutral".to_string()),
            ),
        );
        fields.insert("confidence".to_string(), Value::Float(self.confidence_pct));
        fields.insert("totalHours".to_string(), Value::Float(self.total_hours));
        fields.insert(
            "nightRatioPct".to_string(),
            Value::Float(self.night_ratio_pct),
        );
        fields.insert(
            "disclaimer".to_string(),
            Value::String(self.disclaimer.clone()),
        );
        Value::record("PulseSummary", fields)
    }
}

/// Computes time-weighted Pulse distribution `S_m = sum(t_i * p_{i,m}) / sum(t_i)` across the 6
/// mood dimensions. `window_days == 0` includes all history; returns `None` if no verified
/// non-excluded sessions exist in the window.
pub fn compute_pulse_summary(
    sessions: &[ListeningSession],
    hints: &BTreeMap<String, PulseUndertoneHint>,
    window_days: u32,
    now_unix_ms: u64,
    tz_offset_minutes: i32,
) -> Option<PulseSummary> {
    let cutoff_ms = if window_days == 0 {
        0
    } else {
        now_unix_ms.saturating_sub((window_days as u64) * 86_400_000)
    };

    let filtered: Vec<&ListeningSession> = sessions
        .iter()
        .filter(|s| {
            !s.excluded
                && s.listened_ms > 0
                && (window_days == 0 || s.started_at_unix_ms >= cutoff_ms)
        })
        .collect();

    if filtered.is_empty() {
        return None;
    }

    let mut weighted_sums: BTreeMap<PulseMoodId, f64> = BTreeMap::new();
    for mood in PulseMoodId::ALL {
        weighted_sums.insert(mood, 0.0);
    }

    let mut total_weight_sec = 0.0;
    let mut night_sec = 0.0;
    let mut conf_weighted_sum = 0.0;
    let mut unique_tracks = BTreeSet::new();

    for s in &filtered {
        let t_i = (s.listened_ms as f64) / 1_000.0;
        if t_i <= 0.0 {
            continue;
        }
        unique_tracks.insert(s.track_id.clone());

        let hint = hints.get(&s.track_id).or_else(|| {
            let key = format!(
                "{}::{}",
                s.title.to_ascii_lowercase(),
                s.artist.to_ascii_lowercase()
            );
            hints.get(&key)
        });
        let emo = classify_track_emotions(&s.title, &s.artist, &s.album, &s.genres, hint);

        for mood in PulseMoodId::ALL {
            let p = emo.scores.get(&mood).copied().unwrap_or(BASELINE_SCORE);
            if let Some(acc) = weighted_sums.get_mut(&mood) {
                *acc += t_i * p;
            }
        }
        total_weight_sec += t_i;
        conf_weighted_sum += t_i * emo.confidence_pct;

        let civil = civil_from_unix_ms(s.started_at_unix_ms, tz_offset_minutes);
        if civil.hour >= 21 || civil.hour < 5 {
            night_sec += t_i;
        }
    }

    if total_weight_sec <= 0.0 {
        return None;
    }

    let mut raw_scores = BTreeMap::new();
    let mut raw_total = 0.0;
    for mood in PulseMoodId::ALL {
        let s_m = weighted_sums.get(&mood).copied().unwrap_or(0.0) / total_weight_sec;
        raw_scores.insert(mood, s_m);
        raw_total += s_m;
    }

    let mut normalized_pct = BTreeMap::new();
    if raw_total > 0.0 {
        let mut running = 0.0;
        for (idx, mood) in PulseMoodId::ALL.iter().enumerate() {
            if idx == PulseMoodId::ALL.len() - 1 {
                normalized_pct.insert(*mood, (100.0_f64 - running).max(0.0));
            } else {
                let pct = (raw_scores[mood] / raw_total) * 100.0;
                normalized_pct.insert(*mood, pct);
                running += pct;
            }
        }
    } else {
        for mood in PulseMoodId::ALL {
            normalized_pct.insert(mood, 100.0 / 6.0);
        }
    }

    let dominant_mood = raw_scores
        .iter()
        .max_by(|(m1, v1), (m2, v2)| {
            v1.partial_cmp(v2)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| m2.cmp(m1))
        })
        .map(|(m, _)| *m);

    let total_hours = total_weight_sec / 3_600.0;
    let weighted_minutes = total_weight_sec / 60.0;
    let confidence_pct = conf_weighted_sum / total_weight_sec;
    let night_ratio_pct = (night_sec / total_weight_sec) * 100.0;
    let active_sessions: Vec<ListeningSession> = filtered.iter().copied().cloned().collect();
    let consecutive_day_streak =
        compute_consecutive_day_streak(&active_sessions, tz_offset_minutes);

    let dom_label = dominant_mood.map(|m| m.as_str()).unwrap_or("neutral");
    let observation = format!(
        "Predominio de {dom_label} sobre {} pistas locales ({:.1} min).",
        unique_tracks.len(),
        weighted_minutes
    );

    Some(PulseSummary {
        raw_scores,
        normalized_pct,
        dominant_mood,
        confidence_pct,
        total_hours,
        weighted_minutes,
        track_count: unique_tracks.len(),
        night_ratio_pct,
        consecutive_day_streak,
        observation,
        disclaimer: PULSE_ETHICAL_DISCLAIMER.to_string(),
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TimelineGranularity {
    Day,
    Week,
    Month,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Daypart {
    All,
    Morning,
    Afternoon,
    Night,
}

impl Daypart {
    pub fn matches_hour(&self, hour: u8) -> bool {
        match self {
            Daypart::All => true,
            Daypart::Morning => (5..12).contains(&hour),
            Daypart::Afternoon => (12..21).contains(&hour),
            Daypart::Night => !(5..21).contains(&hour),
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct TimelineBucket {
    pub bucket_key: String,
    pub dominant_mood: PulseMoodId,
    pub normalized_pct: BTreeMap<PulseMoodId, f64>,
    pub total_ms: u64,
    pub session_count: usize,
}

/// Builds an emotional timeline grouped by `day | week | month` and optional `daypart`.
pub fn build_emotional_timeline(
    sessions: &[ListeningSession],
    hints: &BTreeMap<String, PulseUndertoneHint>,
    granularity: TimelineGranularity,
    daypart: Daypart,
    tz_offset_minutes: i32,
) -> Vec<TimelineBucket> {
    let mut grouped: BTreeMap<String, Vec<ListeningSession>> = BTreeMap::new();
    for s in sessions {
        if s.excluded || s.listened_ms == 0 {
            continue;
        }
        let c = civil_from_unix_ms(s.started_at_unix_ms, tz_offset_minutes);
        if !daypart.matches_hour(c.hour) {
            continue;
        }
        let key = match granularity {
            TimelineGranularity::Day => format!("{:04}-{:02}-{:02}", c.year, c.month, c.day),
            TimelineGranularity::Week => {
                let week_idx = c.epoch_day.div_euclid(7);
                format!("W{week_idx}")
            }
            TimelineGranularity::Month => format!("{:04}-{:02}", c.year, c.month),
        };
        grouped.entry(key).or_default().push(s.clone());
    }

    let mut out = Vec::new();
    for (bucket_key, items) in grouped {
        if let Some(summary) = compute_pulse_summary(&items, hints, 0, u64::MAX, tz_offset_minutes)
        {
            let total_ms: u64 = items.iter().map(|s| s.listened_ms).sum();
            out.push(TimelineBucket {
                bucket_key,
                dominant_mood: summary.dominant_mood.unwrap_or(PulseMoodId::Enfoque),
                normalized_pct: summary.normalized_pct,
                total_ms,
                session_count: items.len(),
            });
        }
    }
    out
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MoodShiftStrategy {
    Continuar,
    Transicion,
}

#[derive(Debug, Clone, PartialEq)]
pub struct MoodShiftPick {
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub score: f64,
    pub dominant_mood: PulseMoodId,
}

/// Proposes up to 6 grounded tracks from verified listening history for a mood shift (`continuar` / `transicion`).
pub fn build_mood_shift(
    sessions: &[ListeningSession],
    hints: &BTreeMap<String, PulseUndertoneHint>,
    target_mood: PulseMoodId,
    strategy: MoodShiftStrategy,
) -> Vec<MoodShiftPick> {
    let mut per_track: BTreeMap<String, (ListeningSession, u64)> = BTreeMap::new();
    for s in sessions {
        if s.excluded || s.listened_ms == 0 {
            continue;
        }
        let entry = per_track
            .entry(s.track_id.clone())
            .or_insert_with(|| (s.clone(), 0));
        entry.1 = entry.1.saturating_add(s.listened_ms);
    }

    if per_track.is_empty() {
        return Vec::new();
    }

    let mut scored: Vec<(MoodShiftPick, f64)> = per_track
        .into_values()
        .map(|(s, total_ms)| {
            let hint = hints.get(&s.track_id).or_else(|| {
                let key = format!(
                    "{}::{}",
                    s.title.to_ascii_lowercase(),
                    s.artist.to_ascii_lowercase()
                );
                hints.get(&key)
            });
            let emo = classify_track_emotions(&s.title, &s.artist, &s.album, &s.genres, hint);
            let target_score = emo
                .scores
                .get(&target_mood)
                .copied()
                .unwrap_or(BASELINE_SCORE);
            let dom_score = emo
                .scores
                .get(&emo.dominant_mood)
                .copied()
                .unwrap_or(BASELINE_SCORE);
            let affinity = ((total_ms as f64) / 7_200_000.0).min(0.25);
            let cont_score = target_score * 1.3 + affinity;
            let pick = MoodShiftPick {
                track_id: s.track_id,
                title: s.title,
                artist: s.artist,
                album: s.album,
                score: cont_score,
                dominant_mood: emo.dominant_mood,
            };
            (pick, dom_score)
        })
        .collect();

    match strategy {
        MoodShiftStrategy::Continuar => {
            scored.sort_by(|(a, _), (b, _)| {
                b.score
                    .partial_cmp(&a.score)
                    .unwrap_or(std::cmp::Ordering::Equal)
                    .then_with(|| a.title.cmp(&b.title))
            });
            scored.into_iter().take(6).map(|(p, _)| p).collect()
        }
        MoodShiftStrategy::Transicion => {
            // 2 anchor (highest general affinity/dom) + 2 bridge (balanced) + 2 target
            let mut by_target = scored.clone();
            by_target.sort_by(|(a, _), (b, _)| {
                b.score
                    .partial_cmp(&a.score)
                    .unwrap_or(std::cmp::Ordering::Equal)
            });
            let mut by_anchor = scored;
            by_anchor.sort_by(|(_, da), (_, db)| {
                db.partial_cmp(da).unwrap_or(std::cmp::Ordering::Equal)
            });

            let mut out = Vec::with_capacity(6);
            let mut used = BTreeSet::new();

            for (p, _) in by_anchor.iter().take(2) {
                if used.insert(p.track_id.clone()) {
                    out.push(p.clone());
                }
            }
            for (p, _) in &by_target {
                if out.len() >= 4 {
                    break;
                }
                if p.dominant_mood != target_mood && used.insert(p.track_id.clone()) {
                    out.push(p.clone());
                }
            }
            for (p, _) in &by_target {
                if out.len() >= 6 {
                    break;
                }
                if used.insert(p.track_id.clone()) {
                    out.push(p.clone());
                }
            }
            out
        }
    }
}

/// Computes the longest run of consecutive local calendar days across non-excluded sessions.
pub fn compute_consecutive_day_streak(
    sessions: &[ListeningSession],
    tz_offset_minutes: i32,
) -> usize {
    let mut days = BTreeSet::new();
    for s in sessions {
        if !s.excluded && s.listened_ms > 0 {
            let c = civil_from_unix_ms(s.started_at_unix_ms, tz_offset_minutes);
            days.insert(c.epoch_day);
        }
    }
    if days.is_empty() {
        return 0;
    }

    let mut best = 0usize;
    let mut cur = 0usize;
    let mut prev: Option<i64> = None;
    for d in days {
        if let Some(p) = prev {
            if d == p + 1 {
                cur += 1;
            } else {
                cur = 1;
            }
        } else {
            cur = 1;
        }
        best = best.max(cur);
        prev = Some(d);
    }
    best
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pulse_summary_weights_by_duration_sums_to_100_and_includes_disclaimer() {
        let s1 = ListeningSession::new(
            "s1",
            "Midnight City",
            "M83",
            "Hurry Up",
            "Spotify",
            1_700_000_000_000,
            243_000,
            180_000,
        )
        .with_genres(vec!["Synthpop".to_string()]);
        let s2 = ListeningSession::new(
            "s2",
            "Ambient Rain",
            "Chill",
            "Sleep",
            "Apple Music",
            1_700_086_400_000,
            200_000,
            60_000,
        );
        let mut hints = BTreeMap::new();
        hints.insert(
            s1.track_id.clone(),
            PulseUndertoneHint {
                bpm: Some(122.0),
                mode: Some("Mayor".to_string()),
                energy_pct: Some(82.0),
                brightness_pct: Some(70.0),
                ..Default::default()
            },
        );

        let summary = compute_pulse_summary(&[s1, s2], &hints, 0, 1_700_100_000_000, 0).unwrap();
        let pct_sum: f64 = summary.normalized_pct.values().sum();
        assert!((pct_sum - 100.0).abs() < 1e-6);
        assert_eq!(summary.dominant_mood, Some(PulseMoodId::Euforia));
        assert_eq!(summary.consecutive_day_streak, 2);
        assert_eq!(summary.disclaimer, PULSE_ETHICAL_DISCLAIMER);
    }

    #[test]
    fn pulse_timeline_and_mood_shift_work_without_fabricating_when_empty() {
        assert!(compute_pulse_summary(&[], &BTreeMap::new(), 7, 1_700_000_000_000, 0).is_none());
        assert!(build_mood_shift(
            &[],
            &BTreeMap::new(),
            PulseMoodId::Calma,
            MoodShiftStrategy::Continuar
        )
        .is_empty());

        let s1 = ListeningSession::new(
            "s1",
            "Nocturne in E",
            "Chopin",
            "Nocturnes",
            "Moodm",
            1_700_000_000_000, // 2023-11-14T22:13:20Z -> night
            240_000,
            120_000,
        );
        let timeline = build_emotional_timeline(
            std::slice::from_ref(&s1),
            &BTreeMap::new(),
            TimelineGranularity::Day,
            Daypart::Night,
            0,
        );
        assert_eq!(timeline.len(), 1);
        assert_eq!(timeline[0].session_count, 1);

        let picks = build_mood_shift(
            &[s1],
            &BTreeMap::new(),
            PulseMoodId::Melancolia,
            MoodShiftStrategy::Transicion,
        );
        assert_eq!(picks.len(), 1);
    }
}
