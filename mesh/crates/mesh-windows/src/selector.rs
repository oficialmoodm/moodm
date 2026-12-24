use std::collections::BTreeMap;

use mesh_core::{compute_track_id, PlaybackSnapshot, PlaybackState, Value};

/// Normalizes a Windows GSMTC `SourceAppUserModelId` or process name into a canonical Moodm source label.
pub fn normalize_source_id(raw_aumid: &str) -> String {
    let trimmed = raw_aumid.trim();
    if trimmed.is_empty() {
        return "Unknown".to_string();
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.contains("applemusic") || lower.contains("appleinc") {
        return "Apple Music".to_string();
    }
    if lower.contains("spotify") {
        return "Spotify".to_string();
    }
    if lower.contains("tidal") {
        return "Tidal".to_string();
    }
    if lower.contains("deezer") {
        return "Deezer".to_string();
    }
    if lower.contains("amazonmusic") {
        return "Amazon Music".to_string();
    }
    if lower.contains("youtube") {
        return "YouTube Music".to_string();
    }
    if lower.contains("chrome") {
        return "Chrome".to_string();
    }
    if lower.contains("msedge") || lower.contains("edge") {
        return "Edge".to_string();
    }
    if lower.contains("brave") {
        return "Brave".to_string();
    }
    if lower.contains("firefox") || lower.contains("308046b0af4a39cb") {
        return "Firefox".to_string();
    }
    if lower.contains("moodm") {
        return "Moodm".to_string();
    }

    let without_app = trimmed.split('!').next().unwrap_or(trimmed);
    let without_pkg = without_app.split('_').next().unwrap_or(without_app);
    let base = if without_pkg.len() >= 4
        && without_pkg[without_pkg.len() - 4..].eq_ignore_ascii_case(".exe")
    {
        &without_pkg[..without_pkg.len() - 4]
    } else {
        without_pkg
    };
    let clean = base.trim();
    if clean.is_empty() {
        "Unknown".to_string()
    } else {
        clean.to_string()
    }
}

/// Cleans packed SMTC `"Artist — Album"` or `"Artist – Album"` strings when `album` is empty.
pub fn clean_artist_and_album(artist: &str, album: &str) -> (String, String) {
    let clean_artist = artist.trim();
    let clean_album = album.trim();
    if !clean_album.is_empty() {
        return (clean_artist.to_string(), clean_album.to_string());
    }
    for sep in [" \u{2014} ", " \u{2013} ", " — ", " – "] {
        if let Some((left, right)) = clean_artist.split_once(sep) {
            let l = left.trim();
            let r = right.trim();
            if !l.is_empty() && !r.is_empty() {
                return (l.to_string(), r.to_string());
            }
        }
    }
    (clean_artist.to_string(), String::new())
}

/// Returns `true` for transient GSMTC buffering placeholder titles.
pub fn is_transient_buffering_title(title: &str) -> bool {
    let normalized = title
        .trim()
        .trim_end_matches(|c: char| c == '…' || c == '.' || c.is_whitespace())
        .to_ascii_lowercase();
    matches!(
        normalized.as_str(),
        "conectando" | "connecting" | "cargando" | "loading" | "buffering"
    )
}

/// Normalized Windows GSMTC media session representation.
#[derive(Debug, Clone, PartialEq)]
pub struct WindowsSession {
    pub source_id: String,
    pub raw_aumid: String,
    pub session_key: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub artwork_path: String,
    pub state: PlaybackState,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub rate: f64,
    pub is_focused: bool,
    pub observed_at_mono_ns: u64,
}

impl WindowsSession {
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        raw_aumid: impl Into<String>,
        session_key: impl Into<String>,
        title: impl Into<String>,
        artist: impl Into<String>,
        album: impl Into<String>,
        artwork_path: impl Into<String>,
        state: PlaybackState,
        position_ms: u64,
        duration_ms: u64,
        rate: f64,
        is_focused: bool,
        observed_at_mono_ns: u64,
    ) -> Self {
        let raw_aumid = raw_aumid.into();
        let source_id = normalize_source_id(&raw_aumid);
        let title_str = title.into().trim().to_string();
        let (clean_artist, clean_album) = clean_artist_and_album(&artist.into(), &album.into());
        let clamped_pos = if duration_ms > 0 {
            position_ms.min(duration_ms)
        } else {
            position_ms
        };
        Self {
            source_id,
            raw_aumid,
            session_key: session_key.into(),
            title: title_str,
            artist: clean_artist,
            album: clean_album,
            artwork_path: artwork_path.into(),
            state,
            position_ms: clamped_pos,
            duration_ms,
            rate: if rate.is_finite() && rate >= 0.0 {
                rate
            } else {
                1.0
            },
            is_focused,
            observed_at_mono_ns,
        }
    }

    pub fn track_id(&self) -> String {
        compute_track_id(&self.title, &self.artist, &self.album)
    }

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

    pub fn to_playback_snapshot(
        &self,
        session_epoch: u64,
        sequence: u64,
        updated_at_unix_ms: u64,
    ) -> PlaybackSnapshot {
        PlaybackSnapshot {
            source_id: self.source_id.clone(),
            session_id: self.session_key.clone(),
            session_epoch,
            track_id: self.track_id(),
            title: self.title.clone(),
            artist: self.artist.clone(),
            album: self.album.clone(),
            artwork_path: self.artwork_path.clone(),
            state: self.state,
            position_ms: self.position_ms,
            duration_ms: self.duration_ms,
            rate: self.rate,
            observed_at_mono_ns: self.observed_at_mono_ns,
            updated_at_unix_ms,
            sequence,
        }
    }

    pub fn to_track_value(&self) -> Value {
        let mut fields = BTreeMap::new();
        fields.insert("id".to_string(), Value::String(self.track_id()));
        fields.insert("title".to_string(), Value::String(self.title.clone()));
        fields.insert("artist".to_string(), Value::String(self.artist.clone()));
        fields.insert("album".to_string(), Value::String(self.album.clone()));
        fields.insert(
            "durationMs".to_string(),
            Value::Int(self.duration_ms as i64),
        );
        Value::record("Track", fields)
    }

    pub fn to_session_event_value(&self, session_epoch: u64) -> Value {
        let mut fields = BTreeMap::new();
        fields.insert(
            "sourceId".to_string(),
            Value::String(self.source_id.clone()),
        );
        fields.insert(
            "sessionId".to_string(),
            Value::String(self.session_key.clone()),
        );
        fields.insert("sessionEpoch".to_string(), Value::Int(session_epoch as i64));
        fields.insert("title".to_string(), Value::String(self.title.clone()));
        fields.insert("artist".to_string(), Value::String(self.artist.clone()));
        fields.insert("album".to_string(), Value::String(self.album.clone()));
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
        fields.insert(
            "artworkPath".to_string(),
            Value::String(self.artwork_path.clone()),
        );
        Value::record("SessionEvent", fields)
    }

    pub fn to_playback_event_value(&self, session_epoch: u64) -> Value {
        let mut fields = BTreeMap::new();
        fields.insert(
            "sourceId".to_string(),
            Value::String(self.source_id.clone()),
        );
        fields.insert(
            "sessionId".to_string(),
            Value::String(self.session_key.clone()),
        );
        fields.insert("sessionEpoch".to_string(), Value::Int(session_epoch as i64));
        fields.insert("track".to_string(), self.to_track_value());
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
        Value::record("PlaybackEvent", fields)
    }
}

/// Selects the single authoritative Windows media session following Moodm's exact 5-tier precedence
/// (`MediaWatcher.cs:53-57`):
/// 1. `Playing` + `is_focused`
/// 2. `Playing` + matches `prev_selected_key`
/// 3. First `Playing`
/// 4. Matches `prev_selected_key` (Paused/Stopped)
/// 5. First available
pub fn select_authoritative_session<'a>(
    sessions: &'a [WindowsSession],
    prev_selected_key: Option<&str>,
) -> Option<&'a WindowsSession> {
    if sessions.is_empty() {
        return None;
    }

    if let Some(s) = sessions
        .iter()
        .find(|s| s.state == PlaybackState::Playing && s.is_focused)
    {
        return Some(s);
    }

    if let Some(prev) = prev_selected_key {
        if let Some(s) = sessions
            .iter()
            .find(|s| s.state == PlaybackState::Playing && s.session_key == prev)
        {
            return Some(s);
        }
    }

    if let Some(s) = sessions.iter().find(|s| s.state == PlaybackState::Playing) {
        return Some(s);
    }

    if let Some(prev) = prev_selected_key {
        if let Some(s) = sessions.iter().find(|s| s.session_key == prev) {
            return Some(s);
        }
    }

    sessions.first()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_session(key: &str, aumid: &str, state: PlaybackState, focused: bool) -> WindowsSession {
        WindowsSession::new(
            aumid,
            key,
            "Midnight City",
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

    #[test]
    fn source_normalization_matches_moodm_aumids() {
        assert_eq!(normalize_source_id("Spotify.exe"), "Spotify");
        assert_eq!(
            normalize_source_id("AppleInc.AppleMusicWin_nzyj5cx40ttqa!App"),
            "Apple Music"
        );
        assert_eq!(normalize_source_id("chrome.exe"), "Chrome");
        assert_eq!(normalize_source_id("msedge.exe"), "Edge");
        assert_eq!(normalize_source_id("brave.exe"), "Brave");
        assert_eq!(normalize_source_id("firefox.exe"), "Firefox");
        assert_eq!(normalize_source_id("308046B0AF4A39CB"), "Firefox");
        assert_eq!(normalize_source_id("Moodm"), "Moodm");
        assert_eq!(normalize_source_id("YouTubeMusic"), "YouTube Music");
        assert_eq!(normalize_source_id("vlc.exe"), "vlc");
        assert_eq!(normalize_source_id(""), "Unknown");
    }

    #[test]
    fn artist_album_cleaning_and_buffering_detection() {
        assert_eq!(
            clean_artist_and_album("M83 — Hurry Up, We're Dreaming", ""),
            ("M83".to_string(), "Hurry Up, We're Dreaming".to_string())
        );
        assert_eq!(
            clean_artist_and_album("Daft Punk – Discovery", ""),
            ("Daft Punk".to_string(), "Discovery".to_string())
        );
        assert_eq!(
            clean_artist_and_album("M83 — Live", "Before the Dawn"),
            ("M83 — Live".to_string(), "Before the Dawn".to_string())
        );
        assert!(is_transient_buffering_title("Conectando…"));
        assert!(is_transient_buffering_title("Buffering..."));
        assert!(!is_transient_buffering_title("Midnight City"));
    }

    #[test]
    fn authoritative_session_selection_5_tier_precedence() {
        let s1 = mk_session("spotify", "Spotify.exe", PlaybackState::Playing, false);
        let s2 = mk_session(
            "apple",
            "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App",
            PlaybackState::Playing,
            true,
        );
        let s3 = mk_session("chrome", "chrome.exe", PlaybackState::Paused, true);

        // Tier 1: Playing + focused wins over Playing + prev_selected
        let t1 = [s1.clone(), s2.clone(), s3.clone()];
        let chosen = select_authoritative_session(&t1, Some("spotify"));
        assert_eq!(chosen.map(|s| s.session_key.as_str()), Some("apple"));

        // Tier 2: Playing + prev_selected wins over other Playing when focused is Paused
        let t2 = [
            mk_session("edge", "msedge.exe", PlaybackState::Playing, false),
            s1.clone(),
            s3.clone(),
        ];
        let chosen = select_authoritative_session(&t2, Some("spotify"));
        assert_eq!(chosen.map(|s| s.session_key.as_str()), Some("spotify"));

        // Tier 3: First Playing when prev_selected is Paused
        let t3 = [s3.clone(), s1.clone()];
        let chosen = select_authoritative_session(&t3, Some("chrome"));
        assert_eq!(chosen.map(|s| s.session_key.as_str()), Some("spotify"));

        // Tier 4: Prev selected when nothing is Playing
        let t4 = [
            mk_session("brave", "brave.exe", PlaybackState::Stopped, true),
            s3.clone(),
        ];
        let chosen = select_authoritative_session(&t4, Some("chrome"));
        assert_eq!(chosen.map(|s| s.session_key.as_str()), Some("chrome"));

        // Tier 5: First available when nothing Playing and no prev match
        let t5 = [
            mk_session("brave", "brave.exe", PlaybackState::Stopped, false),
            s3,
        ];
        let chosen = select_authoritative_session(&t5, Some("missing"));
        assert_eq!(chosen.map(|s| s.session_key.as_str()), Some("brave"));

        // Empty slice -> None
        assert!(select_authoritative_session(&[], None).is_none());
    }
}
