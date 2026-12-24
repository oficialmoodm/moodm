pub mod tracker;
pub mod windows;

use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tracker::SafeTracker;

pub fn start_media_monitoring_loop(app_handle: AppHandle, tracker: SafeTracker) {
    std::thread::spawn(move || {
        loop {
            let snap = windows::query_windows_media_session();
            let new_state = {
                let mut tr = tracker.lock().unwrap();
                tr.process_snapshot(snap)
            };

            // Emit state to frontend webview
            let _ = app_handle.emit("media-state-changed", &new_state);

            std::thread::sleep(Duration::from_millis(1000));
        }
    });
}
