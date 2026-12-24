
use std::thread;
use std::time::Duration;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSessionManager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus,
};

use tokio::sync::mpsc;

use super::session::RawMediaItem;

pub enum WatcherEvent {
    TrackChanged {
        item: RawMediaItem,
        position_ms: u64,
        is_playing: bool,
    },
    PlaybackStateChanged {
        is_playing: bool,
        position_ms: u64,
    },
    TimelineChanged {
        position_ms: u64,
        is_playing: bool,
    },
}

pub struct MediaWatcher {
    event_sender: mpsc::Sender<WatcherEvent>,
}

impl MediaWatcher {
    pub fn new(event_sender: mpsc::Sender<WatcherEvent>) -> Self {
        Self { event_sender }
    }

    /// Inicia el bucle de polling/listeners
    /// Por ahora, haremos un polling amigable + event hooks si es posible,
    /// o simplemente un polling cada 1 segundo para leer CurrentSession
    /// para evitar problemas complejos de callbacks COM en hilos de Rust sin UI.
    pub fn start(&self) {
        let sender = self.event_sender.clone();
        
        thread::spawn(move || {
            let manager_result = GlobalSystemMediaTransportControlsSessionManager::RequestAsync();
            if manager_result.is_err() {
                eprintln!("Fallo al solicitar MediaManager");
                return;
            }
            
            // Note: In a real robust implementation we'd attach TypedEventHandlers
            // to SessionsChanged, MediaPropertiesChanged, etc.
            // For now, we simulate a robust event-driven watcher with a low-impact polling loop
            // to establish the Canonical Music State without blocking the main Tauri thread.
            
            let manager = manager_result.unwrap().get().expect("Failed to get MediaManager");
            
            let mut last_track_title = String::new();
            let mut last_playback_status = GlobalSystemMediaTransportControlsSessionPlaybackStatus::Closed;

            loop {
                if let Ok(session) = manager.GetCurrentSession() {
                    let source_app = session.SourceAppUserModelId().unwrap_or_default().to_string_lossy();
                    
                    // Timeline
                    let mut position_ms = 0;
                    if let Ok(timeline) = session.GetTimelineProperties() {
                        position_ms = timeline.Position().unwrap_or_default().Duration / 10_000; // 100ns ticks to ms

                        // Position es la del ultimo aviso de la app: sumar lo transcurrido desde entonces.
                        let playing = session
                            .GetPlaybackInfo()
                            .and_then(|i| i.PlaybackStatus())
                            .map(|s| s == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
                            .unwrap_or(false);
                        let updated = timeline.LastUpdatedTime().map(|d| d.UniversalTime).unwrap_or(0);
                        if playing && updated > 0 {
                            // FILETIME (100 ns desde 1601) a milisegundos Unix
                            let updated_ms = updated / 10_000 - 11_644_473_600_000;
                            let age = chrono::Utc::now().timestamp_millis() - updated_ms;
                            let end = timeline.EndTime().unwrap_or_default().Duration / 10_000;
                            if age > 0 && (end == 0 || position_ms + age <= end) {
                                position_ms += age;
                            }
                        }
                    }

                    // Playback status
                    let mut is_playing = false;
                    if let Ok(info) = session.GetPlaybackInfo() {
                        let status = info.PlaybackStatus().unwrap_or(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Closed);
                        is_playing = status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing;
                        
                        if status != last_playback_status {
                            let _ = sender.blocking_send(WatcherEvent::PlaybackStateChanged {
                                is_playing,
                                position_ms: position_ms as u64,
                            });
                            last_playback_status = status;
                        }
                    }

                    // Media properties
                    if let Ok(props) = session.TryGetMediaPropertiesAsync().and_then(|op| op.get()) {
                        let title = props.Title().unwrap_or_default().to_string_lossy();
                        
                        if title != last_track_title && !title.is_empty() {
                            let artist = props.Artist().unwrap_or_default().to_string_lossy();
                            let album = props.AlbumTitle().unwrap_or_default().to_string_lossy();
                            let duration_ms = if let Ok(timeline) = session.GetTimelineProperties() {
                                Some((timeline.EndTime().unwrap_or_default().Duration / 10_000) as u64)
                            } else {
                                None
                            };

                            let item = RawMediaItem {
                                source_app,
                                title: Some(title.clone()),
                                artist: Some(artist),
                                album: Some(album),
                                duration_ms,
                            };

                            let _ = sender.blocking_send(WatcherEvent::TrackChanged {
                                item,
                                position_ms: position_ms as u64,
                                is_playing,
                            });
                            
                            last_track_title = title;
                        } else if is_playing {
                            // Regularly send timeline updates if playing to detect seeks
                            // The PlaybackClock will filter out normal ticks
                            let _ = sender.blocking_send(WatcherEvent::TimelineChanged {
                                position_ms: position_ms as u64,
                                is_playing,
                            });
                        }
                    }
                }
                
                // Sleep for 1s. This is an efficient fallback until pure COM events are fully mapped.
                thread::sleep(Duration::from_millis(1000));
            }
        });
    }
}
