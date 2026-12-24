use std::collections::HashMap;
use std::fmt;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use mesh_core::{PlaybackSnapshot, Priority};
use mesh_fabric::{
    EnvelopeBuilder, EventFabric, PublishOutcome, TOPIC_MUSIC_CONTROL_CONFIRMED,
    TOPIC_MUSIC_PLAYBACK_CHANGED, TOPIC_MUSIC_TRACK_CHANGED, TOPIC_WINDOWS_SESSION_CHANGED,
};

use crate::pipe::{ControlReply, DashboardSnapshot, MoodmPipeClient, PipeConfig, PipeError};
use crate::selector::WindowsSession;

/// Media transport control actions supported by `Moodm.Agent` and MESH Windows adapters.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ControlAction {
    Toggle,
    Next,
    Previous,
}

impl ControlAction {
    pub fn as_pipe_command(&self) -> &'static str {
        match self {
            ControlAction::Toggle => "media:toggle",
            ControlAction::Next => "media:next",
            ControlAction::Previous => "media:previous",
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            ControlAction::Toggle => "toggle",
            ControlAction::Next => "next",
            ControlAction::Previous => "previous",
        }
    }

    #[allow(clippy::should_implement_trait)]
    pub fn from_str(s: &str) -> Option<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "toggle" | "playpause" | "play_pause" | "media:toggle" => Some(ControlAction::Toggle),
            "next" | "skipnext" | "media:next" => Some(ControlAction::Next),
            "previous" | "prev" | "skipprevious" | "media:previous" => {
                Some(ControlAction::Previous)
            }
            _ => None,
        }
    }
}

impl fmt::Display for ControlAction {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// Result of dispatching a [`ControlAction`] through a [`MediaBridgeAdapter`].
#[derive(Debug, Clone, PartialEq)]
pub struct ControlOutcome {
    pub accepted: bool,
    pub action: ControlAction,
    pub source_id: String,
    pub detail: String,
    pub snapshot: Option<PlaybackSnapshot>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BridgeError {
    Pipe(PipeError),
    Unavailable(String),
    NoActiveSession,
    FabricRejected(String),
}

impl fmt::Display for BridgeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            BridgeError::Pipe(e) => write!(f, "{e}"),
            BridgeError::Unavailable(msg) => write!(f, "media control unavailable: {msg}"),
            BridgeError::NoActiveSession => write!(f, "no active Windows media session"),
            BridgeError::FabricRejected(msg) => write!(f, "Event Fabric rejected event: {msg}"),
        }
    }
}

impl std::error::Error for BridgeError {}

impl From<PipeError> for BridgeError {
    fn from(value: PipeError) -> Self {
        BridgeError::Pipe(value)
    }
}

/// Shared trait implemented by both [`PipeMediaAdapter`] and [`crate::sim::SimSessionAdapter`].
pub trait MediaBridgeAdapter: Send + Sync {
    fn poll_snapshot(&self) -> Result<Option<PlaybackSnapshot>, BridgeError>;
    fn dispatch_control(&self, action: ControlAction) -> Result<ControlOutcome, BridgeError>;
}

struct PipeAdapterState {
    client: MoodmPipeClient,
    session_epoch: u64,
    active_session_key: Option<String>,
    last_track_id: Option<String>,
    per_session_seq: HashMap<(String, u64), u64>,
    last_snapshot: Option<PlaybackSnapshot>,
    fabric: Option<EventFabric>,
    start_instant: std::time::Instant,
}

impl PipeAdapterState {
    fn next_sequence(&mut self, session_id: &str, epoch: u64) -> u64 {
        let entry = self
            .per_session_seq
            .entry((session_id.to_string(), epoch))
            .or_insert(0);
        *entry += 1;
        *entry
    }

    fn mono_ns(&self) -> u64 {
        self.start_instant.elapsed().as_nanos() as u64
    }
}

/// Mutex-serialized adapter wrapping [`MoodmPipeClient`] (safely serializing around
/// `Moodm.Agent`'s `maxNumberOfServerInstances = 1` constraint) with optional [`EventFabric`] publishing.
pub struct PipeMediaAdapter {
    state: Mutex<PipeAdapterState>,
}

impl PipeMediaAdapter {
    pub fn new(config: PipeConfig) -> Self {
        Self {
            state: Mutex::new(PipeAdapterState {
                client: MoodmPipeClient::new(config),
                session_epoch: 0,
                active_session_key: None,
                last_track_id: None,
                per_session_seq: HashMap::new(),
                last_snapshot: None,
                fabric: None,
                start_instant: std::time::Instant::now(),
            }),
        }
    }

    pub fn with_fabric(config: PipeConfig, fabric: EventFabric) -> Self {
        Self {
            state: Mutex::new(PipeAdapterState {
                client: MoodmPipeClient::new(config),
                session_epoch: fabric.active_epoch(),
                active_session_key: None,
                last_track_id: None,
                per_session_seq: HashMap::new(),
                last_snapshot: None,
                fabric: Some(fabric),
                start_instant: std::time::Instant::now(),
            }),
        }
    }

    pub fn last_snapshot(&self) -> Option<PlaybackSnapshot> {
        let guard = self.state.lock().expect("pipe adapter mutex poisoned");
        guard.last_snapshot.clone()
    }

    pub fn poll_dashboard(&self) -> Result<DashboardSnapshot, BridgeError> {
        let mut guard = self.state.lock().expect("pipe adapter mutex poisoned");
        let dash = guard.client.status()?;
        let mono_ns = guard.mono_ns();
        let unix_ms = current_unix_ms();
        if let Some(ws) = dash.to_windows_session(mono_ns) {
            let _ = publish_session_update(&mut guard, &ws, unix_ms);
        }
        Ok(dash)
    }

    pub fn pause_tracking(&self) -> Result<DashboardSnapshot, BridgeError> {
        let guard = self.state.lock().expect("pipe adapter mutex poisoned");
        Ok(guard.client.pause_tracking()?)
    }

    pub fn resume_tracking(&self) -> Result<DashboardSnapshot, BridgeError> {
        let guard = self.state.lock().expect("pipe adapter mutex poisoned");
        Ok(guard.client.resume_tracking()?)
    }
}

impl MediaBridgeAdapter for PipeMediaAdapter {
    fn poll_snapshot(&self) -> Result<Option<PlaybackSnapshot>, BridgeError> {
        let mut guard = self.state.lock().expect("pipe adapter mutex poisoned");
        let dash = guard.client.status()?;
        let mono_ns = guard.mono_ns();
        let unix_ms = current_unix_ms();
        let Some(ws) = dash.to_windows_session(mono_ns) else {
            return Ok(None);
        };
        let snap = publish_session_update(&mut guard, &ws, unix_ms)?;
        Ok(Some(snap))
    }

    fn dispatch_control(&self, action: ControlAction) -> Result<ControlOutcome, BridgeError> {
        let mut guard = self.state.lock().expect("pipe adapter mutex poisoned");
        let reply = match action {
            ControlAction::Toggle => guard.client.media_toggle()?,
            ControlAction::Next => guard.client.media_next()?,
            ControlAction::Previous => guard.client.media_previous()?,
        };
        if reply == ControlReply::Unavailable {
            return Ok(ControlOutcome {
                accepted: false,
                action,
                source_id: guard
                    .last_snapshot
                    .as_ref()
                    .map(|s| s.source_id.clone())
                    .unwrap_or_default(),
                detail: "unavailable".to_string(),
                snapshot: guard.last_snapshot.clone(),
            });
        }

        // Poll refreshed status so callers and EventFabric receive confirmed authoritative state.
        let dash = guard.client.status()?;
        let mono_ns = guard.mono_ns();
        let unix_ms = current_unix_ms();
        let snap = if let Some(ws) = dash.to_windows_session(mono_ns) {
            let snap = publish_session_update(&mut guard, &ws, unix_ms)?;
            if let Some(fabric) = guard.fabric.clone() {
                let floor = fabric.active_epoch();
                if guard.session_epoch == 0 || guard.session_epoch < floor {
                    guard.session_epoch = guard.session_epoch.max(floor) + 1;
                }
                let mut outcome = PublishOutcome::RejectedStaleEpoch;
                for _ in 0..4 {
                    let epoch = guard.session_epoch;
                    let seq = guard.next_sequence(&ws.session_key, epoch);
                    let env = EnvelopeBuilder::new(TOPIC_MUSIC_CONTROL_CONFIRMED)
                        .source_id(&ws.source_id)
                        .session_id(&ws.session_key)
                        .session_epoch(epoch)
                        .sequence(seq)
                        .occurred_at_unix_ms(unix_ms)
                        .observed_at_mono_ns(ws.observed_at_mono_ns)
                        .priority(Priority::Control)
                        .payload(ws.to_playback_event_value(epoch))
                        .build();
                    outcome = fabric.publish(env);
                    if outcome == PublishOutcome::RejectedStaleEpoch {
                        let floor = fabric.active_epoch();
                        guard.session_epoch = guard.session_epoch.max(floor) + 1;
                    } else {
                        break;
                    }
                }
                if let PublishOutcome::RejectedStaleEpoch | PublishOutcome::RejectedOutOfOrder =
                    outcome
                {
                    return Err(BridgeError::FabricRejected(format!("{outcome:?}")));
                }
            }
            Some(snap)
        } else {
            guard.last_snapshot.clone()
        };

        Ok(ControlOutcome {
            accepted: true,
            action,
            source_id: snap
                .as_ref()
                .map(|s| s.source_id.clone())
                .unwrap_or_default(),
            detail: "ok".to_string(),
            snapshot: snap,
        })
    }
}

fn publish_with_epoch_resync<F>(
    guard: &mut PipeAdapterState,
    fabric: &EventFabric,
    session_key: &str,
    mut build: F,
) -> (u64, u64)
where
    F: FnMut(u64, u64) -> mesh_core::EventEnvelope,
{
    let floor = fabric.active_epoch();
    if guard.session_epoch == 0 || guard.session_epoch < floor {
        guard.session_epoch = guard.session_epoch.max(floor) + 1;
    }
    let mut epoch = guard.session_epoch;
    for _ in 0..4 {
        let seq = guard.next_sequence(session_key, epoch);
        let env = build(epoch, seq);
        match fabric.publish(env) {
            PublishOutcome::RejectedStaleEpoch => {
                let floor = fabric.active_epoch();
                guard.session_epoch = guard.session_epoch.max(floor) + 1;
                epoch = guard.session_epoch;
            }
            _ => return (epoch, seq),
        }
    }
    let seq = guard.next_sequence(session_key, epoch);
    (epoch, seq)
}

fn publish_session_update(
    guard: &mut PipeAdapterState,
    ws: &WindowsSession,
    unix_ms: u64,
) -> Result<PlaybackSnapshot, BridgeError> {
    let session_switched = guard.active_session_key.as_deref() != Some(ws.session_key.as_str());
    let track_id = ws.track_id();
    let track_switched = guard.last_track_id.as_deref() != Some(track_id.as_str());

    let floor = guard
        .fabric
        .as_ref()
        .map(EventFabric::active_epoch)
        .unwrap_or(0);
    if session_switched || guard.session_epoch == 0 || guard.session_epoch < floor {
        guard.session_epoch = guard.session_epoch.max(floor) + 1;
        guard.active_session_key = Some(ws.session_key.clone());
    }
    guard.last_track_id = Some(track_id);

    let epoch;
    let last_seq;

    if let Some(fabric) = guard.fabric.clone() {
        if session_switched {
            let _ = publish_with_epoch_resync(guard, &fabric, &ws.session_key, |ep, seq| {
                EnvelopeBuilder::new(TOPIC_WINDOWS_SESSION_CHANGED)
                    .source_id(&ws.source_id)
                    .session_id(&ws.session_key)
                    .session_epoch(ep)
                    .sequence(seq)
                    .occurred_at_unix_ms(unix_ms)
                    .observed_at_mono_ns(ws.observed_at_mono_ns)
                    .priority(Priority::Visual)
                    .payload(ws.to_session_event_value(ep))
                    .build()
            });
        }

        if track_switched || session_switched {
            let _ = publish_with_epoch_resync(guard, &fabric, &ws.session_key, |ep, seq| {
                EnvelopeBuilder::new(TOPIC_MUSIC_TRACK_CHANGED)
                    .source_id(&ws.source_id)
                    .session_id(&ws.session_key)
                    .session_epoch(ep)
                    .sequence(seq)
                    .occurred_at_unix_ms(unix_ms)
                    .observed_at_mono_ns(ws.observed_at_mono_ns)
                    .priority(Priority::Visual)
                    .payload(ws.to_track_value())
                    .build()
            });
        }

        let (ep, seq) = publish_with_epoch_resync(guard, &fabric, &ws.session_key, |ep, seq| {
            EnvelopeBuilder::new(TOPIC_MUSIC_PLAYBACK_CHANGED)
                .source_id(&ws.source_id)
                .session_id(&ws.session_key)
                .session_epoch(ep)
                .sequence(seq)
                .occurred_at_unix_ms(unix_ms)
                .observed_at_mono_ns(ws.observed_at_mono_ns)
                .priority(Priority::Visual)
                .payload(ws.to_playback_event_value(ep))
                .build()
        });
        epoch = ep;
        last_seq = seq;
    } else {
        epoch = guard.session_epoch;
        last_seq = guard.next_sequence(&ws.session_key, epoch);
    }

    let snap = ws.to_playback_snapshot(epoch, last_seq, unix_ms);
    guard.last_snapshot = Some(snap.clone());
    Ok(snap)
}

pub(crate) fn current_unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pipe::{next_isolated_test_pipe_name, ObservedMediaSample};
    use mesh_core::{compute_track_id, PlaybackState};
    use mesh_fabric::SubscriptionConfig;

    #[cfg(windows)]
    #[test]
    fn pipe_media_adapter_bridges_isolated_pipe_to_event_fabric() {
        use crate::pipe::IsolatedTestPipeServer;
        use std::sync::{Arc, Mutex as StdMutex};

        let pipe_name = next_isolated_test_pipe_name();
        let playing = Arc::new(StdMutex::new(true));
        let playing_srv = Arc::clone(&playing);

        let mut server = IsolatedTestPipeServer::spawn(pipe_name.clone(), move |cmd| {
            let mut is_playing = playing_srv.lock().unwrap();
            match cmd {
                "media:toggle" => {
                    *is_playing = !*is_playing;
                    "ok".to_string()
                }
                "status" => {
                    let st = if *is_playing {
                        PlaybackState::Playing
                    } else {
                        PlaybackState::Paused
                    };
                    let snap = DashboardSnapshot {
                        tracking: true,
                        status: "Detectando · guardado local".to_string(),
                        playback: st.as_str().to_string(),
                        playback_state: st,
                        current: None,
                        history: vec![],
                        total_listened_ms: 42_000,
                        qualified_plays: 1,
                        pending_sync: 0,
                        database_path: r"C:\isolated\pipe_test.db".to_string(),
                        observed: Some(ObservedMediaSample {
                            source: "Spotify".to_string(),
                            raw_source: "Spotify.exe".to_string(),
                            session_key: "Spotify.exe".to_string(),
                            title: "Veridis Quo".to_string(),
                            artist: "Daft Punk".to_string(),
                            album: "Discovery".to_string(),
                            state: st,
                            position_ms: 12_000,
                            duration_ms: 345_000,
                            utc: "2026-11-23T20:00:00Z".to_string(),
                            clock_ms: 500.0,
                            artwork_path: None,
                            genres: vec!["Electronic".to_string()],
                            track_id: compute_track_id("Veridis Quo", "Daft Punk", "Discovery"),
                        }),
                    };
                    snap.to_json().to_json_string()
                }
                _ => "unavailable".to_string(),
            }
        })
        .expect("pipe server starts");

        let fabric = EventFabric::new();
        let (_rec, sub) = fabric.subscribe(SubscriptionConfig::new("pipe-watcher"));
        let adapter =
            PipeMediaAdapter::with_fabric(PipeConfig::for_pipe(&pipe_name), fabric.clone());

        let snap1 = adapter.poll_snapshot().unwrap().unwrap();
        assert_eq!(snap1.source_id, "Spotify");
        assert_eq!(snap1.state, PlaybackState::Playing);

        let control = adapter.dispatch_control(ControlAction::Toggle).unwrap();
        assert!(control.accepted);
        assert_eq!(
            control.snapshot.as_ref().unwrap().state,
            PlaybackState::Paused
        );
        assert_eq!(
            fabric.latest_snapshot().unwrap().state,
            PlaybackState::Paused
        );

        let events = sub.drain_all();
        assert!(events
            .iter()
            .any(|e| e.topic == TOPIC_WINDOWS_SESSION_CHANGED));
        assert!(events
            .iter()
            .any(|e| e.topic == TOPIC_MUSIC_CONTROL_CONFIRMED));

        server.shutdown();
    }

    #[cfg(windows)]
    #[test]
    fn pipe_media_adapter_serializes_concurrent_threads_safely() {
        use crate::pipe::IsolatedTestPipeServer;
        use std::sync::Arc;

        let pipe_name = next_isolated_test_pipe_name();
        let mut server = IsolatedTestPipeServer::spawn(pipe_name.clone(), |cmd| {
            if cmd == "status" {
                r#"{"Tracking":true,"Status":"ok","Playback":"Playing","Observed":{"Source":"Spotify.exe","SessionKey":"Spotify.exe","Title":"One More Time","Artist":"Daft Punk","Album":"Discovery","State":2,"PositionMs":1000,"DurationMs":320000}}"#.to_string()
            } else {
                "ok".to_string()
            }
        })
        .expect("pipe server starts");

        let adapter = Arc::new(PipeMediaAdapter::new(PipeConfig::for_pipe(&pipe_name)));
        let mut handles = Vec::new();
        for _ in 0..4 {
            let a = Arc::clone(&adapter);
            handles.push(std::thread::spawn(move || {
                for _ in 0..3 {
                    let snap = a
                        .poll_snapshot()
                        .expect("poll succeeds")
                        .expect("session present");
                    assert_eq!(snap.title, "One More Time");
                }
            }));
        }
        for h in handles {
            h.join().expect("thread completes cleanly");
        }
        server.shutdown();
    }
}
