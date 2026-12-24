use serde::{Deserialize, Serialize};

use chrono::{DateTime, Utc};
use super::playback_clock::PlaybackClock;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RawMediaItem {
    pub source_app: String,
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub duration_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ListeningSession {
    pub track_title: String,
    pub track_artist: String,
    pub track_album: String,
    pub source_app: String,
    pub started_at: DateTime<Utc>,
    pub ended_at: Option<DateTime<Utc>>,
    pub duration_ms: u64,
    pub listened_ms: u64,
    pub start_position_ms: u64,
    pub end_position_ms: u64,
    pub qualified_play: bool,
    pub skip_detected: bool,
}

pub struct SessionEngine {
    pub active_item: Option<RawMediaItem>,
    pub clock: PlaybackClock,
    pub current_session: Option<ListeningSession>,
}

impl SessionEngine {
    pub fn new() -> Self {
        Self {
            active_item: None,
            clock: PlaybackClock::new(),
            current_session: None,
        }
    }

    pub fn handle_track_change(&mut self, item: RawMediaItem, position_ms: u64) -> Option<ListeningSession> {
        // Finalize current session if exists
        let completed_session = self.finalize_current_session(position_ms);

        self.clock = PlaybackClock::new();
        self.active_item = Some(item.clone());

        let title = item.title.unwrap_or_else(|| "Unknown".to_string());
        let artist = item.artist.unwrap_or_else(|| "Unknown".to_string());
        let album = item.album.unwrap_or_default();
        let duration = item.duration_ms.unwrap_or(0);

        self.current_session = Some(ListeningSession {
            track_title: title,
            track_artist: artist,
            track_album: album,
            source_app: item.source_app,
            started_at: Utc::now(),
            ended_at: None,
            duration_ms: duration,
            listened_ms: 0,
            start_position_ms: position_ms,
            end_position_ms: position_ms,
            qualified_play: false,
            skip_detected: false,
        });

        completed_session
    }

    pub fn handle_playback_state(&mut self, is_playing: bool, position_ms: u64) {
        if is_playing {
            self.clock.play(position_ms);
        } else {
            self.clock.pause(position_ms);
        }
    }

    pub fn handle_timeline_update(&mut self, position_ms: u64, is_playing: bool) -> bool {
        self.clock.update_timeline(position_ms, is_playing)
    }

    pub fn finalize_current_session(&mut self, final_position_ms: u64) -> Option<ListeningSession> {
        if let Some(mut session) = self.current_session.take() {
            // Update final listened time from clock
            // Ensure we pause to commit any running time
            self.clock.pause(final_position_ms);
            
            session.listened_ms = self.clock.listened_ms;
            session.end_position_ms = final_position_ms;
            session.ended_at = Some(Utc::now());

            // A play is "qualified" if listened for more than 30 seconds
            if session.listened_ms >= 30_000 {
                session.qualified_play = true;
            }

            // A skip is detected if they listened less than 20% of duration and less than 30s
            if session.duration_ms > 0 {
                let ratio = session.listened_ms as f64 / session.duration_ms as f64;
                if ratio < 0.2 && !session.qualified_play {
                    session.skip_detected = true;
                }
            }

            Some(session)
        } else {
            None
        }
    }
}
