use std::sync::Mutex;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LivePlaybackState {
    pub is_active: bool,
    pub is_playing: bool,
    pub track_title: String,
    pub track_artist: String,
    pub track_album: String,
    pub source_app: String,
    pub duration_ms: u64,
    pub base_position_ms: u64,
    pub listened_ms: u64,
    pub updated_at: i64,
    pub is_favorite: bool,
}

impl Default for LivePlaybackState {
    fn default() -> Self {
        Self {
            is_active: false,
            is_playing: false,
            track_title: "Sin reproducir".into(),
            track_artist: "".into(),
            track_album: "".into(),
            source_app: "".into(),
            duration_ms: 0,
            base_position_ms: 0,
            listened_ms: 0,
            updated_at: 0,
            is_favorite: false,
        }
    }
}

pub struct AppState {
    pub live_state: Mutex<LivePlaybackState>,
}

impl AppState {
    pub fn new() -> Self {
        Self {
            live_state: Mutex::new(LivePlaybackState::default()),
        }
    }
}
