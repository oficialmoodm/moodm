use std::collections::{BTreeMap, BTreeSet};

use mesh_core::Value;

use crate::history::ListeningSession;
use crate::pulse::PulseMoodId;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LyricSnippet {
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub time_ms: u64,
    pub text: String,
}

impl LyricSnippet {
    pub fn to_lyric_line_value(&self) -> Value {
        let mut fields = BTreeMap::new();
        fields.insert("timeMs".to_string(), Value::Int(self.time_ms as i64));
        fields.insert("text".to_string(), Value::String(self.text.clone()));
        Value::record("LyricLine", fields)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum UndertoneNoteCategory {
    Harmony,
    Mix,
    Structure,
    Practice,
    General,
}

impl UndertoneNoteCategory {
    pub fn as_str(&self) -> &'static str {
        match self {
            UndertoneNoteCategory::Harmony => "harmony",
            UndertoneNoteCategory::Mix => "mix",
            UndertoneNoteCategory::Structure => "structure",
            UndertoneNoteCategory::Practice => "practice",
            UndertoneNoteCategory::General => "general",
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct UndertoneNote {
    pub id: String,
    pub track_key: String,
    pub track_id: String,
    pub time_sec: f64,
    pub end_sec: Option<f64>,
    pub category: UndertoneNoteCategory,
    pub text: String,
    pub created_at_unix_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct JournalEntry {
    pub id: String,
    pub created_at_unix_ms: u64,
    pub declared_mood: Option<PulseMoodId>,
    pub note: String,
    pub music_summary: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MemoryKind {
    ListeningSession,
    LyricSnippet,
    UndertoneNote,
    JournalEntry,
}

#[derive(Debug, Clone, PartialEq)]
pub struct MemoryMatch {
    pub kind: MemoryKind,
    pub track_id: Option<String>,
    pub title: String,
    pub artist: String,
    pub snippet: String,
    pub score: u32,
    pub play_count: usize,
    pub total_ms: u64,
}

impl MemoryMatch {
    pub fn to_memory_entry_value(&self) -> Value {
        let mut fields = BTreeMap::new();
        fields.insert(
            "trackId".to_string(),
            Value::String(self.track_id.clone().unwrap_or_default()),
        );
        fields.insert("title".to_string(), Value::String(self.title.clone()));
        fields.insert("artist".to_string(), Value::String(self.artist.clone()));
        fields.insert("playCount".to_string(), Value::Int(self.play_count as i64));
        fields.insert("totalMs".to_string(), Value::Int(self.total_ms as i64));
        Value::record("MemoryEntry", fields)
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct MemoryQueryResult {
    pub query: String,
    pub matches: Vec<MemoryMatch>,
    pub has_verified_data: bool,
    pub verified_session_count: usize,
    pub verified_track_ids: Vec<String>,
    pub insufficient_data_reason: Option<String>,
}

/// Grounded local memory index unifying verified listening sessions, lyrics snippets,
/// timestamped UNDERTONE notes, and Pulse journal entries. Never fabricates missing data.
#[derive(Debug, Default, Clone)]
pub struct MemoryIndex {
    sessions_by_id: BTreeMap<String, ListeningSession>,
    lyrics_by_track: BTreeMap<String, Vec<LyricSnippet>>,
    undertone_notes: Vec<UndertoneNote>,
    journal_entries: Vec<JournalEntry>,
}

impl MemoryIndex {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn index_session(&mut self, session: ListeningSession) {
        self.sessions_by_id.insert(session.id.clone(), session);
    }

    pub fn mark_session_excluded(&mut self, session_id: &str) {
        if let Some(s) = self.sessions_by_id.get_mut(session_id) {
            s.excluded = true;
        }
    }

    pub fn index_lyric_snippet(&mut self, snippet: LyricSnippet) {
        let entry = self
            .lyrics_by_track
            .entry(snippet.track_id.clone())
            .or_default();
        if !entry
            .iter()
            .any(|l| l.time_ms == snippet.time_ms && l.text == snippet.text)
        {
            entry.push(snippet);
            entry.sort_by_key(|l| l.time_ms);
        }
    }

    pub fn index_undertone_note(&mut self, note: UndertoneNote) {
        if !self.undertone_notes.iter().any(|n| n.id == note.id) {
            self.undertone_notes.push(note);
        }
    }

    pub fn index_journal_entry(&mut self, entry: JournalEntry) {
        if !self.journal_entries.iter().any(|j| j.id == entry.id) {
            self.journal_entries.push(entry);
        }
    }

    pub fn verified_sessions(&self) -> Vec<&ListeningSession> {
        self.sessions_by_id
            .values()
            .filter(|s| !s.excluded && s.listened_ms > 0)
            .collect()
    }

    pub fn verified_track_ids(&self) -> Vec<String> {
        let mut ids = BTreeSet::new();
        for s in self.verified_sessions() {
            ids.insert(s.track_id.clone());
        }
        for tid in self.lyrics_by_track.keys() {
            ids.insert(tid.clone());
        }
        for n in &self.undertone_notes {
            if !n.track_id.is_empty() {
                ids.insert(n.track_id.clone());
            }
        }
        ids.into_iter().collect()
    }

    pub fn has_any_verified_records(&self) -> bool {
        !self.verified_sessions().is_empty()
            || !self.lyrics_by_track.is_empty()
            || !self.undertone_notes.is_empty()
            || !self.journal_entries.is_empty()
    }

    pub fn query_lyrics(&self, track_id: &str) -> Vec<LyricSnippet> {
        self.lyrics_by_track
            .get(track_id)
            .cloned()
            .unwrap_or_default()
    }

    /// Queries ONLY stored verified records. Returns an empty/insufficient-data response when no
    /// verified records exist or no records match, and never fabricates results.
    pub fn query_memory(&self, query: &str) -> MemoryQueryResult {
        let verified_sessions = self.verified_sessions();
        let verified_session_count = verified_sessions.len();
        let verified_track_ids = self.verified_track_ids();

        if !self.has_any_verified_records() {
            return MemoryQueryResult {
                query: query.to_string(),
                matches: Vec::new(),
                has_verified_data: false,
                verified_session_count: 0,
                verified_track_ids: Vec::new(),
                insufficient_data_reason: Some(
                    "no verified local listening, lyrics, undertone, or journal records exist"
                        .to_string(),
                ),
            };
        }

        let trimmed = query.trim();
        let terms: Vec<String> = trimmed
            .split_whitespace()
            .map(|t| t.to_ascii_lowercase())
            .filter(|t| !t.is_empty())
            .collect();

        if terms.is_empty() {
            return MemoryQueryResult {
                query: query.to_string(),
                matches: Vec::new(),
                has_verified_data: true,
                verified_session_count,
                verified_track_ids,
                insufficient_data_reason: Some("empty memory query".to_string()),
            };
        }

        let mut matches = Vec::new();

        // 1. Aggregate verified listening sessions by track_id
        let mut track_agg: BTreeMap<String, (&ListeningSession, usize, u64)> = BTreeMap::new();
        for s in &verified_sessions {
            let entry = track_agg.entry(s.track_id.clone()).or_insert((*s, 0, 0));
            entry.1 += 1;
            entry.2 = entry.2.saturating_add(s.listened_ms);
        }
        for (track_id, (rep, play_count, total_ms)) in track_agg {
            let haystack = format!(
                "{} {} {} {} {}",
                rep.title,
                rep.artist,
                rep.album,
                rep.source_id,
                rep.genres.join(" ")
            )
            .to_ascii_lowercase();
            let score = score_terms(&haystack, &terms);
            if score > 0 {
                matches.push(MemoryMatch {
                    kind: MemoryKind::ListeningSession,
                    track_id: Some(track_id),
                    title: rep.title.clone(),
                    artist: rep.artist.clone(),
                    snippet: format!(
                        "{} — {} ({}, {} plays, {} ms)",
                        rep.title, rep.artist, rep.source_id, play_count, total_ms
                    ),
                    score,
                    play_count,
                    total_ms,
                });
            }
        }

        // 2. Lyrics snippets
        for (track_id, lines) in &self.lyrics_by_track {
            for line in lines {
                let haystack =
                    format!("{} {} {}", line.title, line.artist, line.text).to_ascii_lowercase();
                let score = score_terms(&haystack, &terms);
                if score > 0 {
                    matches.push(MemoryMatch {
                        kind: MemoryKind::LyricSnippet,
                        track_id: Some(track_id.clone()),
                        title: line.title.clone(),
                        artist: line.artist.clone(),
                        snippet: format!("[{} ms] {}", line.time_ms, line.text),
                        score,
                        play_count: 0,
                        total_ms: 0,
                    });
                }
            }
        }

        // 3. Timestamped UNDERTONE notes
        for note in &self.undertone_notes {
            let haystack = format!(
                "{} {} {}",
                note.track_key,
                note.category.as_str(),
                note.text
            )
            .to_ascii_lowercase();
            let score = score_terms(&haystack, &terms);
            if score > 0 {
                matches.push(MemoryMatch {
                    kind: MemoryKind::UndertoneNote,
                    track_id: if note.track_id.is_empty() {
                        None
                    } else {
                        Some(note.track_id.clone())
                    },
                    title: note.track_key.clone(),
                    artist: note.category.as_str().to_string(),
                    snippet: format!("[{:.1}s] {}", note.time_sec, note.text),
                    score,
                    play_count: 0,
                    total_ms: 0,
                });
            }
        }

        // 4. Pulse journal entries
        for entry in &self.journal_entries {
            let mood_str = entry
                .declared_mood
                .map(|m| m.as_str())
                .unwrap_or("unspecified");
            let haystack =
                format!("{} {} {}", mood_str, entry.note, entry.music_summary).to_ascii_lowercase();
            let score = score_terms(&haystack, &terms);
            if score > 0 {
                matches.push(MemoryMatch {
                    kind: MemoryKind::JournalEntry,
                    track_id: None,
                    title: format!("Journal ({mood_str})"),
                    artist: "Pulse".to_string(),
                    snippet: entry.note.clone(),
                    score,
                    play_count: 0,
                    total_ms: 0,
                });
            }
        }

        matches.sort_by(|a, b| {
            b.score
                .cmp(&a.score)
                .then_with(|| b.total_ms.cmp(&a.total_ms))
                .then_with(|| a.title.cmp(&b.title))
        });

        let insufficient_data_reason = if matches.is_empty() {
            Some(format!("no grounded local records matched `{trimmed}`"))
        } else {
            None
        };

        MemoryQueryResult {
            query: query.to_string(),
            matches,
            has_verified_data: true,
            verified_session_count,
            verified_track_ids,
            insufficient_data_reason,
        }
    }
}

fn score_terms(haystack: &str, terms: &[String]) -> u32 {
    let mut hits = 0u32;
    for t in terms {
        if haystack.contains(t.as_str()) {
            hits += 1;
        }
    }
    if hits == terms.len() as u32 {
        hits * 10
    } else {
        hits
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_memory_index_returns_insufficient_data_and_never_fabricates() {
        let idx = MemoryIndex::new();
        let res = idx.query_memory("Midnight City");
        assert!(!res.has_verified_data);
        assert_eq!(res.verified_session_count, 0);
        assert!(res.matches.is_empty());
        assert!(res.insufficient_data_reason.is_some());
    }

    #[test]
    fn memory_index_serves_grounded_sessions_lyrics_notes_and_journal() {
        let mut idx = MemoryIndex::new();
        let sess = ListeningSession::new(
            "s1",
            "Midnight City",
            "M83",
            "Hurry Up, We're Dreaming",
            "Spotify",
            1_700_000_000_000,
            243_000,
            60_000,
        );
        let track_id = sess.track_id.clone();
        idx.index_session(sess);
        idx.index_lyric_snippet(LyricSnippet {
            track_id: track_id.clone(),
            title: "Midnight City".to_string(),
            artist: "M83".to_string(),
            time_ms: 15_000,
            text: "Waiting in a car waiting for a ride in the dark".to_string(),
        });
        idx.index_undertone_note(UndertoneNote {
            id: "n1".to_string(),
            track_key: "midnight city::m83".to_string(),
            track_id: track_id.clone(),
            time_sec: 120.5,
            end_sec: Some(150.0),
            category: UndertoneNoteCategory::Harmony,
            text: "Saxophone solo enters over Bm chorus".to_string(),
            created_at_unix_ms: 1_700_000_050_000,
        });
        idx.index_journal_entry(JournalEntry {
            id: "j1".to_string(),
            created_at_unix_ms: 1_700_000_060_000,
            declared_mood: Some(PulseMoodId::Euforia),
            note: "Late night drive listening to M83".to_string(),
            music_summary: "Predominio de euforia".to_string(),
        });

        let res = idx.query_memory("M83");
        assert!(res.has_verified_data);
        assert_eq!(res.verified_session_count, 1);
        assert!(res.matches.len() >= 3);

        let lyric_res = idx.query_memory("waiting in a car");
        assert!(lyric_res
            .matches
            .iter()
            .any(|m| m.kind == MemoryKind::LyricSnippet));

        let note_res = idx.query_memory("saxophone");
        assert!(note_res
            .matches
            .iter()
            .any(|m| m.kind == MemoryKind::UndertoneNote));

        let ungrounded = idx.query_memory("Nonexistent Track XYZ");
        assert!(ungrounded.matches.is_empty());
        assert!(ungrounded.insufficient_data_reason.is_some());
    }
}
