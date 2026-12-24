use crate::db::{Database, SessionRecord, TrackRecord};
use crate::media::windows::RawMediaSnapshot;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex};
use std::time::Instant;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LivePlaybackState {
    pub is_active: bool,
    pub is_playing: bool,
    pub status: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub app_id: String,
    pub position_ms: i64,
    pub duration_ms: i64,
    pub listened_ms: i64,
}

impl Default for LivePlaybackState {
    fn default() -> Self {
        LivePlaybackState {
            is_active: false,
            is_playing: false,
            status: "Nada reproduciéndose".to_string(),
            title: "".to_string(),
            artist: "".to_string(),
            album: "".to_string(),
            app_id: "".to_string(),
            position_ms: 0,
            duration_ms: 0,
            listened_ms: 0,
        }
    }
}

pub struct ActiveSession {
    pub id: String,
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub app_id: String,
    pub started_at: String,
    pub duration_ms: i64,
    pub listened_ms: i64,
    pub last_position_ms: i64,
    pub last_tick: Instant,
    pub is_playing: bool,
}

pub struct MediaTracker {
    db: Arc<Database>,
    active_session: Option<ActiveSession>,
    last_finished_track_id: Option<String>,
    pub current_state: LivePlaybackState,
}

impl MediaTracker {
    pub fn new(db: Arc<Database>) -> Self {
        MediaTracker {
            db,
            active_session: None,
            last_finished_track_id: None,
            current_state: LivePlaybackState::default(),
        }
    }

    pub fn compute_track_id(title: &str, artist: &str) -> String {
        let norm_t = title.trim().to_lowercase().replace(' ', "_");
        let norm_a = artist.trim().to_lowercase().replace(' ', "_");
        format!("{}__{}", norm_a, norm_t)
    }

    pub fn process_snapshot(&mut self, snapshot_opt: Option<RawMediaSnapshot>) -> LivePlaybackState {
        let now = Instant::now();
        let now_utc = Utc::now().to_rfc3339();

        match snapshot_opt {
            Some(snap) => {
                let track_id = Self::compute_track_id(&snap.title, &snap.artist);
                let is_same_track = self
                    .active_session
                    .as_ref()
                    .map(|s| s.track_id == track_id)
                    .unwrap_or(false);

                if !is_same_track {
                    // Finalize old session if any
                    self.finalize_active_session(&now_utc);

                    // Register track in DB
                    let track_rec = TrackRecord {
                        id: track_id.clone(),
                        title: snap.title.clone(),
                        artist_name: snap.artist.clone(),
                        album_title: snap.album.clone(),
                        duration_ms: snap.duration_ms,
                        source: "WINDOWS_MEDIA".to_string(),
                        confidence: "OBSERVED".to_string(),
                    };
                    let _ = self.db.upsert_track(&track_rec);

                    // Start new session
                    let session_id = format!("sess_{}_{}", track_id, Utc::now().timestamp_millis());
                    self.active_session = Some(ActiveSession {
                        id: session_id,
                        track_id: track_id.clone(),
                        title: snap.title.clone(),
                        artist: snap.artist.clone(),
                        album: snap.album.clone(),
                        app_id: snap.app_id.clone(),
                        started_at: now_utc.clone(),
                        duration_ms: snap.duration_ms,
                        listened_ms: 0,
                        last_position_ms: snap.position_ms,
                        last_tick: now,
                        is_playing: snap.is_playing,
                    });
                } else if let Some(ref mut session) = self.active_session {
                    // Compute accurate delta time if currently playing
                    let elapsed_real_ms = now.duration_since(session.last_tick).as_millis() as i64;
                    let pos_delta = snap.position_ms - session.last_position_ms;

                    if session.is_playing && snap.is_playing {
                        // Check for seek jump
                        let seek_difference = (pos_delta - elapsed_real_ms).abs();
                        if seek_difference > 3500 {
                            // User performed a seek: credit strictly real elapsed time (capped)
                            session.listened_ms += elapsed_real_ms.min(2000);
                        } else {
                            session.listened_ms += elapsed_real_ms;
                        }
                    }

                    session.is_playing = snap.is_playing;
                    session.last_position_ms = snap.position_ms;
                    session.last_tick = now;
                    if snap.duration_ms > 0 && session.duration_ms == 0 {
                        session.duration_ms = snap.duration_ms;
                    }
                }

                let (listened_ms, pos) = self
                    .active_session
                    .as_ref()
                    .map(|s| (s.listened_ms, s.last_position_ms))
                    .unwrap_or((0, snap.position_ms));

                self.current_state = LivePlaybackState {
                    is_active: true,
                    is_playing: snap.is_playing,
                    status: snap.status,
                    title: snap.title,
                    artist: snap.artist,
                    album: snap.album,
                    app_id: snap.app_id,
                    position_ms: pos,
                    duration_ms: snap.duration_ms,
                    listened_ms,
                };
            }
            None => {
                // No media playing on Windows
                if self.active_session.is_some() {
                    self.finalize_active_session(&now_utc);
                }
                self.current_state = LivePlaybackState::default();
            }
        }

        self.current_state.clone()
    }

    pub fn finalize_active_session(&mut self, ended_at: &str) {
        if let Some(session) = self.active_session.take() {
            // A session is recorded if listened at least 5 seconds
            if session.listened_ms >= 5000 {
                let qualified_play = session.listened_ms >= 30_000
                    || (session.duration_ms > 0 && session.listened_ms >= session.duration_ms / 2);

                let repeated = self
                    .last_finished_track_id
                    .as_ref()
                    .map(|prev| prev == &session.track_id)
                    .unwrap_or(false);

                let rec = SessionRecord {
                    id: session.id,
                    track_id: session.track_id.clone(),
                    track_title: session.title,
                    artist_name: session.artist,
                    album_title: session.album,
                    app_id: session.app_id,
                    started_at: session.started_at,
                    ended_at: ended_at.to_string(),
                    listened_ms: session.listened_ms,
                    duration_ms: session.duration_ms,
                    qualified_play,
                    repeated,
                };
                let _ = self.db.save_session(&rec);
                self.last_finished_track_id = Some(session.track_id);
            }
        }
    }
}

pub type SafeTracker = Arc<Mutex<MediaTracker>>;
