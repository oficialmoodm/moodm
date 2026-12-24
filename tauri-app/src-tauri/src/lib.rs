pub mod app;
pub mod engine;
pub mod db;

use app::state::AppState;
use std::sync::Arc;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Emitter, Manager, WindowEvent};
use tokio::sync::mpsc;
use engine::media_watcher::{MediaWatcher, WatcherEvent};
use engine::session::SessionEngine;
use db::{Database, TrackRecord, SessionRecord};

fn sanitize_id(s: &str) -> String {
    let clean: String = s
        .to_lowercase()
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { '_' })
        .collect();
    clean
        .split('_')
        .filter(|p| !p.is_empty())
        .collect::<Vec<_>>()
        .join("_")
}

use app::commands::*;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            get_live_state,
            get_current_playback,
            get_dashboard_stats,
            get_recent_sessions,
            toggle_favorite,
            get_favorites,
            toggle_follow_artist,
            get_artist_stats,
            toggle_playback,
            delete_all_data
        ]);

    builder
        .setup(|app_handle| {
            // Setup DB in user app directory
            let app_dir = app_handle
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::current_dir().unwrap());
            std::fs::create_dir_all(&app_dir).ok();
            let db_path = app_dir.join("moodm.db");
            
            let db = Arc::new(Database::init(db_path).expect("Failed to initialize SQLite database"));
            app_handle.manage(db.clone());

            // Setup App State
            let app_state = AppState::new();
            app_handle.manage(app_state);

            // Channel for Watcher -> Engine
            let (tx, mut rx) = mpsc::channel(100);

            // Start Watcher
            let watcher = MediaWatcher::new(tx);
            watcher.start();

            // Run Engine Loop in background
            let handle_clone = app_handle.handle().clone();
            let db_clone = db.clone();
            
            tauri::async_runtime::spawn(async move {
                let mut session_engine = SessionEngine::new();
                
                while let Some(event) = rx.recv().await {
                    match event {
                        WatcherEvent::TrackChanged { item, position_ms, is_playing } => {
                            let title = item.title.clone().unwrap_or_default();
                            let artist = item.artist.clone().unwrap_or_default();
                            let album = item.album.clone().unwrap_or_default();
                            let dur_ms = item.duration_ms.unwrap_or(0);
                            let source = item.source_app.clone();

                            // Upsert track into database
                            let track_id = format!("{}__{}", sanitize_id(&artist), sanitize_id(&title));
                            let track_rec = TrackRecord {
                                id: track_id.clone(),
                                title: title.clone(),
                                artist_name: artist.clone(),
                                album_title: album.clone(),
                                duration_ms: dur_ms as i64,
                                source: "WINDOWS_MEDIA".into(),
                                confidence: "OBSERVED".into(),
                            };
                            let _ = db_clone.upsert_track(&track_rec);

                            // Finalize previous session if applicable
                            if let Some(finished_session) = session_engine.handle_track_change(item.clone(), position_ms) {
                                let f_title = finished_session.track_title.clone();
                                let f_artist = finished_session.track_artist.clone();
                                let f_id = format!("{}__{}", sanitize_id(&f_artist), sanitize_id(&f_title));
                                let sess_rec = SessionRecord {
                                    id: format!("sess_{}_{}", f_id, chrono::Utc::now().timestamp_millis()),
                                    track_id: f_id,
                                    track_title: f_title,
                                    artist_name: f_artist,
                                    album_title: finished_session.track_album,
                                    app_id: finished_session.source_app,
                                    started_at: finished_session.started_at.to_rfc3339(),
                                    ended_at: finished_session.ended_at.map(|d| d.to_rfc3339()).unwrap_or_else(|| chrono::Utc::now().to_rfc3339()),
                                    listened_ms: finished_session.listened_ms as i64,
                                    duration_ms: finished_session.duration_ms as i64,
                                    qualified_play: finished_session.qualified_play,
                                    repeated: false,
                                };
                                let _ = db_clone.save_session(&sess_rec);
                                println!("Saved session to SQLite: {:?}", sess_rec.track_title);
                            }
                            session_engine.handle_playback_state(is_playing, position_ms);

                            let is_fav = db_clone.is_favorite(&title, &artist);

                            // Update Live State
                            let mut current_state_clone = None;
                            if let Ok(mut live) = handle_clone.state::<AppState>().live_state.lock() {
                                live.is_active = true;
                                live.is_playing = is_playing;
                                live.track_title = title;
                                live.track_artist = artist;
                                live.track_album = album;
                                live.source_app = source;
                                live.duration_ms = dur_ms;
                                live.base_position_ms = position_ms;
                                live.listened_ms = session_engine.clock.listened_ms;
                                live.updated_at = chrono::Utc::now().timestamp_millis();
                                live.is_favorite = is_fav;
                                current_state_clone = Some(live.clone());
                            }

                            // Emit event to frontend
                            if let Some(state) = current_state_clone {
                                let _ = handle_clone.emit("media-state-changed", state);
                            }
                        }
                        WatcherEvent::PlaybackStateChanged { is_playing, position_ms } => {
                            session_engine.handle_playback_state(is_playing, position_ms);
                            
                            let mut current_state_clone = None;
                            if let Ok(mut live) = handle_clone.state::<AppState>().live_state.lock() {
                                live.is_playing = is_playing;
                                live.base_position_ms = position_ms;
                                live.listened_ms = session_engine.clock.listened_ms;
                                live.updated_at = chrono::Utc::now().timestamp_millis();
                                current_state_clone = Some(live.clone());
                            }

                            if let Some(state) = current_state_clone {
                                let _ = handle_clone.emit("media-state-changed", state);
                            }
                        }
                        WatcherEvent::TimelineChanged { position_ms, is_playing } => {
                            let seek_detected = session_engine.handle_timeline_update(position_ms, is_playing);
                            
                            if seek_detected {
                                let mut current_state_clone = None;
                                if let Ok(mut live) = handle_clone.state::<AppState>().live_state.lock() {
                                    live.base_position_ms = position_ms;
                                    live.listened_ms = session_engine.clock.listened_ms;
                                    live.updated_at = chrono::Utc::now().timestamp_millis();
                                    current_state_clone = Some(live.clone());
                                }
                                if let Some(state) = current_state_clone {
                                    let _ = handle_clone.emit("media-state-changed", state);
                                }
                            }
                        }
                    }
                }
            });

            // Build Tray Menu
            let quit_i = MenuItem::with_id(app_handle, "quit", "Salir de Moodm", true, None::<&str>)?;
            let show_i = MenuItem::with_id(app_handle, "show", "Abrir Moodm", true, None::<&str>)?;
            let tray_menu = Menu::with_items(app_handle, &[&show_i, &quit_i])?;

            let _tray = TrayIconBuilder::new()
                .icon(app_handle.default_window_icon().unwrap().clone())
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "quit" => {
                        app.exit(0);
                    }
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                    _ => {}
                })
                .build(app_handle)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
