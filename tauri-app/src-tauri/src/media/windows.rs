use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RawMediaSnapshot {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub app_id: String,
    pub is_playing: bool,
    pub status: String,
    pub position_ms: i64,
    pub duration_ms: i64,
}

#[cfg(target_os = "windows")]
pub fn query_windows_media_session() -> Option<RawMediaSnapshot> {
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };

    let manager_op = GlobalSystemMediaTransportControlsSessionManager::RequestAsync().ok()?;
    let manager = manager_op.get().ok()?;
    let session = manager.GetCurrentSession().ok()?;

    let app_id = session
        .SourceAppUserModelId()
        .map(|s| s.to_string())
        .unwrap_or_else(|_| "Windows Media".to_string());

    let playback_info = session.GetPlaybackInfo().ok()?;
    let status_enum = playback_info.PlaybackStatus().ok()?;

    let (is_playing, status_str) = match status_enum {
        GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing => (true, "Playing"),
        GlobalSystemMediaTransportControlsSessionPlaybackStatus::Paused => (false, "Paused"),
        GlobalSystemMediaTransportControlsSessionPlaybackStatus::Stopped => (false, "Stopped"),
        GlobalSystemMediaTransportControlsSessionPlaybackStatus::Changing => (false, "Changing"),
        GlobalSystemMediaTransportControlsSessionPlaybackStatus::Closed => (false, "Closed"),
        GlobalSystemMediaTransportControlsSessionPlaybackStatus::Opened => (false, "Opened"),
        _ => (false, "Unknown"),
    };

    let media_prop_op = session.TryGetMediaPropertiesAsync().ok()?;
    let media_prop = media_prop_op.get().ok()?;

    let title = media_prop.Title().map(|s| s.to_string()).unwrap_or_default();
    let artist = media_prop.Artist().map(|s| s.to_string()).unwrap_or_default();
    let album = media_prop.AlbumTitle().map(|s| s.to_string()).unwrap_or_default();

    if title.trim().is_empty() && artist.trim().is_empty() {
        return None;
    }

    let timeline = session.GetTimelineProperties().ok();
    let (position_ms, duration_ms) = if let Some(t) = timeline {
        let pos = t.Position().map(|p| p.Duration / 10_000).unwrap_or(0); // 100-nanosecond units to ms
        let end = t.EndTime().map(|e| e.Duration / 10_000).unwrap_or(0);
        (pos, end)
    } else {
        (0, 0)
    };

    Some(RawMediaSnapshot {
        title,
        artist,
        album,
        app_id,
        is_playing,
        status: status_str.to_string(),
        position_ms,
        duration_ms,
    })
}

#[cfg(not(target_os = "windows"))]
pub fn query_windows_media_session() -> Option<RawMediaSnapshot> {
    None
}
