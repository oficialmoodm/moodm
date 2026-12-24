use tauri::State;
use std::sync::Arc;
use super::state::{AppState, LivePlaybackState};
use crate::db::{Database, DashboardStats, SessionRecord, FavoriteTrack, ArtistStats};

#[tauri::command]
pub fn get_live_state(state: State<'_, AppState>) -> Result<LivePlaybackState, String> {
    let s = state.live_state.lock().map_err(|e| e.to_string())?;
    Ok(s.clone())
}

#[tauri::command]
pub fn get_current_playback(state: State<'_, AppState>) -> Result<LivePlaybackState, String> {
    get_live_state(state)
}

#[tauri::command]
pub fn get_dashboard_stats(db: State<'_, Arc<Database>>) -> Result<DashboardStats, String> {
    db.get_dashboard_stats().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_recent_sessions(
    db: State<'_, Arc<Database>>,
    limit: Option<usize>,
) -> Result<Vec<SessionRecord>, String> {
    db.get_recent_sessions(limit.unwrap_or(50))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn toggle_favorite(
    db: State<'_, Arc<Database>>,
    state: State<'_, AppState>,
    title: String,
    artist: String,
    album: Option<String>,
    duration_ms: Option<i64>,
) -> Result<bool, String> {
    let alb = album.unwrap_or_default();
    let dur = duration_ms.unwrap_or(0);
    let is_fav = db.toggle_favorite(&title, &artist, &alb, dur).map_err(|e| e.to_string())?;

    // Update live state if it matches the current playing track
    if let Ok(mut live) = state.live_state.lock() {
        if live.track_title.eq_ignore_ascii_case(&title) && live.track_artist.eq_ignore_ascii_case(&artist) {
            live.is_favorite = is_fav;
        }
    }

    Ok(is_fav)
}

#[tauri::command]
pub fn get_favorites(db: State<'_, Arc<Database>>) -> Result<Vec<FavoriteTrack>, String> {
    db.get_favorites().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn toggle_follow_artist(
    db: State<'_, Arc<Database>>,
    artist: String,
) -> Result<bool, String> {
    db.toggle_follow_artist(&artist).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_artist_stats(
    db: State<'_, Arc<Database>>,
    artist: String,
) -> Result<ArtistStats, String> {
    db.get_artist_stats(&artist).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn toggle_playback() -> Result<bool, String> {
    #[cfg(windows)]
    {
        use windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager;
        if let Ok(op) = GlobalSystemMediaTransportControlsSessionManager::RequestAsync() {
            if let Ok(manager) = op.get() {
                if let Ok(session) = manager.GetCurrentSession() {
                    let _ = session.TryTogglePlayPauseAsync();
                    return Ok(true);
                }
            }
        }
    }
    Ok(false)
}

#[tauri::command]
pub fn delete_all_data(db: State<'_, Arc<Database>>) -> Result<(), String> {
    db.delete_all_data().map_err(|e| e.to_string())
}
