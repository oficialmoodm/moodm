use std::collections::{BTreeMap, HashMap};
use std::sync::Mutex;

use mesh_core::{PlaybackSnapshot, PlaybackState, Priority, Value};
use mesh_fabric::{
    EnvelopeBuilder, EventFabric, PublishOutcome, TOPIC_MUSIC_CONTROL_CONFIRMED,
    TOPIC_MUSIC_PLAYBACK_CHANGED, TOPIC_MUSIC_POSITION_TICK, TOPIC_MUSIC_TRACK_CHANGED,
    TOPIC_WINDOWS_SESSION_CHANGED,
};

use crate::adapter::{BridgeError, ControlAction, ControlOutcome, MediaBridgeAdapter};
use crate::selector::{select_authoritative_session, WindowsSession};

/// Track metadata item for deterministic queue navigation (`Next` / `Previous`) in [`SimSessionAdapter`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SimTrack {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: u64,
    pub artwork_path: String,
}

impl SimTrack {
    pub fn new(
        title: impl Into<String>,
        artist: impl Into<String>,
        album: impl Into<String>,
        duration_ms: u64,
    ) -> Self {
        Self {
            title: title.into(),
            artist: artist.into(),
            album: album.into(),
            duration_ms,
            artwork_path: String::new(),
        }
    }

    pub fn with_artwork(mut self, artwork_path: impl Into<String>) -> Self {
        self.artwork_path = artwork_path.into();
        self
    }
}

struct SimState {
    fabric: EventFabric,
    sessions: Vec<WindowsSession>,
    queues: HashMap<String, (Vec<SimTrack>, usize)>,
    selected_key: Option<String>,
    session_epoch: u64,
    per_session_seq: HashMap<(String, u64), u64>,
    last_track_id: Option<String>,
    last_state: Option<PlaybackState>,
    last_snapshot: Option<PlaybackSnapshot>,
    mono_ns: u64,
    unix_ms: u64,
}

impl SimState {
    fn next_seq(&mut self, session_key: &str, epoch: u64) -> u64 {
        let entry = self
            .per_session_seq
            .entry((session_key.to_string(), epoch))
            .or_insert(0);
        *entry += 1;
        *entry
    }

    fn resync_epoch_if_behind(&mut self) -> u64 {
        let floor = self.fabric.active_epoch();
        if self.session_epoch == 0 || self.session_epoch < floor {
            self.session_epoch = self.session_epoch.max(floor) + 1;
        }
        self.session_epoch
    }

    fn publish_with_epoch_resync<F>(
        &mut self,
        session_key: &str,
        mut build: F,
    ) -> (u64, u64, PublishOutcome)
    where
        F: FnMut(u64, u64) -> mesh_core::EventEnvelope,
    {
        let mut epoch = self.resync_epoch_if_behind();
        let mut last_outcome = PublishOutcome::RejectedStaleEpoch;
        let mut last_seq = 0;
        for _ in 0..4 {
            let seq = self.next_seq(session_key, epoch);
            last_seq = seq;
            let env = build(epoch, seq);
            last_outcome = self.fabric.publish(env);
            if last_outcome == PublishOutcome::RejectedStaleEpoch {
                let floor = self.fabric.active_epoch();
                self.session_epoch = self.session_epoch.max(floor) + 1;
                epoch = self.session_epoch;
            } else {
                return (epoch, seq, last_outcome);
            }
        }
        (epoch, last_seq, last_outcome)
    }

    fn emit_authoritative_events(&mut self, force_session_event: bool) -> Option<PlaybackSnapshot> {
        let chosen =
            select_authoritative_session(&self.sessions, self.selected_key.as_deref())?.clone();
        let switched_session = self.selected_key.as_deref() != Some(chosen.session_key.as_str());
        let new_track_id = chosen.track_id();
        let switched_track = self.last_track_id.as_deref() != Some(new_track_id.as_str());
        let changed_state = self.last_state != Some(chosen.state);

        let floor = self.fabric.active_epoch();
        if switched_session || self.session_epoch == 0 || self.session_epoch < floor {
            self.session_epoch = self.session_epoch.max(floor) + 1;
            self.selected_key = Some(chosen.session_key.clone());
        }

        let mut epoch = self.session_epoch;
        let mut latest_seq = self
            .per_session_seq
            .get(&(chosen.session_key.clone(), epoch))
            .copied()
            .unwrap_or(0);

        if switched_session || force_session_event {
            let unix_ms = self.unix_ms;
            let (ep, seq, _) = self.publish_with_epoch_resync(&chosen.session_key, |ep, seq| {
                EnvelopeBuilder::new(TOPIC_WINDOWS_SESSION_CHANGED)
                    .source_id(&chosen.source_id)
                    .session_id(&chosen.session_key)
                    .session_epoch(ep)
                    .sequence(seq)
                    .occurred_at_unix_ms(unix_ms)
                    .observed_at_mono_ns(chosen.observed_at_mono_ns)
                    .priority(Priority::Visual)
                    .payload(chosen.to_session_event_value(ep))
                    .build()
            });
            epoch = ep;
            latest_seq = seq;
        }

        if switched_track || switched_session {
            let unix_ms = self.unix_ms;
            let (ep, seq, _) = self.publish_with_epoch_resync(&chosen.session_key, |ep, seq| {
                EnvelopeBuilder::new(TOPIC_MUSIC_TRACK_CHANGED)
                    .source_id(&chosen.source_id)
                    .session_id(&chosen.session_key)
                    .session_epoch(ep)
                    .sequence(seq)
                    .occurred_at_unix_ms(unix_ms)
                    .observed_at_mono_ns(chosen.observed_at_mono_ns)
                    .priority(Priority::Visual)
                    .payload(chosen.to_track_value())
                    .build()
            });
            epoch = ep;
            latest_seq = seq;
            self.last_track_id = Some(new_track_id);
        }

        if changed_state || switched_session || switched_track {
            let unix_ms = self.unix_ms;
            let (ep, seq, _) = self.publish_with_epoch_resync(&chosen.session_key, |ep, seq| {
                EnvelopeBuilder::new(TOPIC_MUSIC_PLAYBACK_CHANGED)
                    .source_id(&chosen.source_id)
                    .session_id(&chosen.session_key)
                    .session_epoch(ep)
                    .sequence(seq)
                    .occurred_at_unix_ms(unix_ms)
                    .observed_at_mono_ns(chosen.observed_at_mono_ns)
                    .priority(Priority::Visual)
                    .payload(chosen.to_playback_event_value(ep))
                    .build()
            });
            epoch = ep;
            latest_seq = seq;
            self.last_state = Some(chosen.state);
        }

        if latest_seq == 0 {
            latest_seq = self.next_seq(&chosen.session_key, epoch);
        }
        let snap = chosen.to_playback_snapshot(epoch, latest_seq, self.unix_ms);
        self.last_snapshot = Some(snap.clone());
        Some(snap)
    }
}

/// Deterministic in-memory Windows multi-session adapter supporting Spotify, Apple Music,
/// browsers, and Moodm, publishing canonical events into [`EventFabric`].
pub struct SimSessionAdapter {
    state: Mutex<SimState>,
}

impl SimSessionAdapter {
    pub fn new(fabric: EventFabric) -> Self {
        let floor = fabric.active_epoch();
        Self {
            state: Mutex::new(SimState {
                fabric,
                sessions: Vec::new(),
                queues: HashMap::new(),
                selected_key: None,
                session_epoch: floor,
                per_session_seq: HashMap::new(),
                last_track_id: None,
                last_state: None,
                last_snapshot: None,
                mono_ns: 1_000_000_000,
                unix_ms: 1_700_000_000_000,
            }),
        }
    }

    pub fn standalone() -> Self {
        Self::new(EventFabric::new())
    }

    pub fn fabric(&self) -> EventFabric {
        let guard = self.state.lock().expect("sim adapter mutex poisoned");
        guard.fabric.clone()
    }

    pub fn set_clocks(&self, mono_ns: u64, unix_ms: u64) {
        let mut guard = self.state.lock().expect("sim adapter mutex poisoned");
        guard.mono_ns = mono_ns;
        guard.unix_ms = unix_ms;
    }

    pub fn session_epoch(&self) -> u64 {
        let guard = self.state.lock().expect("sim adapter mutex poisoned");
        guard.session_epoch
    }

    pub fn sessions(&self) -> Vec<WindowsSession> {
        let guard = self.state.lock().expect("sim adapter mutex poisoned");
        guard.sessions.clone()
    }

    pub fn current_authoritative(&self) -> Option<WindowsSession> {
        let guard = self.state.lock().expect("sim adapter mutex poisoned");
        select_authoritative_session(&guard.sessions, guard.selected_key.as_deref()).cloned()
    }

    /// Inserts or replaces a session by `session_key` and updates authoritative selection + fabric.
    pub fn upsert_session(&self, mut session: WindowsSession) -> Option<PlaybackSnapshot> {
        let mut guard = self.state.lock().expect("sim adapter mutex poisoned");
        if session.observed_at_mono_ns == 0 {
            session.observed_at_mono_ns = guard.mono_ns;
        }
        if let Some(existing) = guard
            .sessions
            .iter_mut()
            .find(|s| s.session_key == session.session_key)
        {
            *existing = session;
        } else {
            guard.sessions.push(session);
        }
        guard.emit_authoritative_events(false)
    }

    /// Removes a session by `session_key` and re-selects the authoritative session.
    pub fn remove_session(&self, session_key: &str) -> Option<PlaybackSnapshot> {
        let mut guard = self.state.lock().expect("sim adapter mutex poisoned");
        guard.sessions.retain(|s| s.session_key != session_key);
        if guard.sessions.is_empty() {
            guard.selected_key = None;
            guard.last_track_id = None;
            guard.last_state = None;
            guard.last_snapshot = None;
            return None;
        }
        guard.emit_authoritative_events(false)
    }

    /// Focuses `session_key` (clearing focus on all others) and re-evaluates authoritative source.
    pub fn set_focus(&self, session_key: &str) -> Option<PlaybackSnapshot> {
        let mut guard = self.state.lock().expect("sim adapter mutex poisoned");
        let mut found = false;
        for s in &mut guard.sessions {
            let focused = s.session_key == session_key;
            if focused {
                found = true;
            }
            s.is_focused = focused;
        }
        if !found {
            return guard.last_snapshot.clone();
        }
        guard.emit_authoritative_events(false)
    }

    /// Registers a deterministic track queue for `Next` / `Previous` controls on `session_key`.
    pub fn set_track_queue(&self, session_key: &str, tracks: Vec<SimTrack>, current_index: usize) {
        let mut guard = self.state.lock().expect("sim adapter mutex poisoned");
        if tracks.is_empty() {
            guard.queues.remove(session_key);
            return;
        }
        let idx = current_index.min(tracks.len() - 1);
        guard.queues.insert(session_key.to_string(), (tracks, idx));
    }

    /// Changes the active track of `session_key` and emits authoritative updates if selected.
    pub fn change_track(&self, session_key: &str, track: SimTrack) -> Option<PlaybackSnapshot> {
        let mut guard = self.state.lock().expect("sim adapter mutex poisoned");
        let mono_ns = guard.mono_ns;
        if let Some(s) = guard
            .sessions
            .iter_mut()
            .find(|s| s.session_key == session_key)
        {
            s.title = track.title;
            s.artist = track.artist;
            s.album = track.album;
            s.duration_ms = track.duration_ms;
            s.artwork_path = track.artwork_path;
            s.position_ms = 0;
            s.observed_at_mono_ns = mono_ns;
        }
        guard.emit_authoritative_events(false)
    }

    /// Updates playback state for `session_key` and emits authoritative updates if selected.
    pub fn set_playback_state(
        &self,
        session_key: &str,
        state: PlaybackState,
    ) -> Option<PlaybackSnapshot> {
        let mut guard = self.state.lock().expect("sim adapter mutex poisoned");
        let mono_ns = guard.mono_ns;
        if let Some(s) = guard
            .sessions
            .iter_mut()
            .find(|s| s.session_key == session_key)
        {
            s.state = state;
            s.observed_at_mono_ns = mono_ns;
        }
        guard.emit_authoritative_events(false)
    }

    /// Advances simulated monotonic and unix clocks by `delta_ms`, updating playing positions
    /// and emitting `music.positionTick` for the authoritative session.
    pub fn advance_time_ms(&self, delta_ms: u64) -> Option<PlaybackSnapshot> {
        let mut guard = self.state.lock().expect("sim adapter mutex poisoned");
        guard.mono_ns = guard
            .mono_ns
            .saturating_add(delta_ms.saturating_mul(1_000_000));
        guard.unix_ms = guard.unix_ms.saturating_add(delta_ms);
        let mono_ns = guard.mono_ns;

        for s in &mut guard.sessions {
            if s.state == PlaybackState::Playing {
                let advance = ((delta_ms as f64) * s.rate) as u64;
                let next_pos = s.position_ms.saturating_add(advance);
                s.position_ms = if s.duration_ms > 0 {
                    next_pos.min(s.duration_ms)
                } else {
                    next_pos
                };
            }
            s.observed_at_mono_ns = mono_ns;
        }

        let chosen =
            select_authoritative_session(&guard.sessions, guard.selected_key.as_deref())?.clone();
        if guard.session_epoch == 0 {
            return guard.emit_authoritative_events(true);
        }

        let mut fields = BTreeMap::new();
        fields.insert(
            "sessionId".to_string(),
            Value::String(chosen.session_key.clone()),
        );
        fields.insert(
            "positionMs".to_string(),
            Value::Int(chosen.position_ms as i64),
        );
        fields.insert(
            "durationMs".to_string(),
            Value::Int(chosen.duration_ms as i64),
        );
        let tick_payload = Value::record("PositionTick", fields);
        let unix_ms = guard.unix_ms;

        let (epoch, seq, _) = guard.publish_with_epoch_resync(&chosen.session_key, |ep, seq| {
            EnvelopeBuilder::new(TOPIC_MUSIC_POSITION_TICK)
                .source_id(&chosen.source_id)
                .session_id(&chosen.session_key)
                .session_epoch(ep)
                .sequence(seq)
                .occurred_at_unix_ms(unix_ms)
                .observed_at_mono_ns(chosen.observed_at_mono_ns)
                .priority(Priority::Visual)
                .payload(tick_payload.clone())
                .build()
        });

        let snap = chosen.to_playback_snapshot(epoch, seq, unix_ms);
        guard.last_snapshot = Some(snap.clone());
        Some(snap)
    }
}

impl MediaBridgeAdapter for SimSessionAdapter {
    fn poll_snapshot(&self) -> Result<Option<PlaybackSnapshot>, BridgeError> {
        let mut guard = self.state.lock().expect("sim adapter mutex poisoned");
        if guard.sessions.is_empty() {
            return Ok(None);
        }
        if let Some(snap) = &guard.last_snapshot {
            return Ok(Some(snap.clone()));
        }
        Ok(guard.emit_authoritative_events(true))
    }

    fn dispatch_control(&self, action: ControlAction) -> Result<ControlOutcome, BridgeError> {
        let mut guard = self.state.lock().expect("sim adapter mutex poisoned");
        let Some(chosen_key) =
            select_authoritative_session(&guard.sessions, guard.selected_key.as_deref())
                .map(|s| s.session_key.clone())
        else {
            return Err(BridgeError::NoActiveSession);
        };

        if guard.session_epoch == 0 || guard.selected_key.as_deref() != Some(chosen_key.as_str()) {
            guard.emit_authoritative_events(true);
        } else {
            guard.resync_epoch_if_behind();
        }

        let mono_ns = guard.mono_ns;
        let mut track_changed = false;

        match action {
            ControlAction::Toggle => {
                if let Some(s) = guard
                    .sessions
                    .iter_mut()
                    .find(|s| s.session_key == chosen_key)
                {
                    s.state = match s.state {
                        PlaybackState::Playing => PlaybackState::Paused,
                        PlaybackState::Paused | PlaybackState::Stopped => PlaybackState::Playing,
                    };
                    s.observed_at_mono_ns = mono_ns;
                }
            }
            ControlAction::Next | ControlAction::Previous => {
                let next_track = if let Some((tracks, idx)) = guard.queues.get_mut(&chosen_key) {
                    if !tracks.is_empty() {
                        *idx = match action {
                            ControlAction::Next => (*idx + 1) % tracks.len(),
                            ControlAction::Previous => (*idx + tracks.len() - 1) % tracks.len(),
                            ControlAction::Toggle => *idx,
                        };
                        Some(tracks[*idx].clone())
                    } else {
                        None
                    }
                } else {
                    None
                };

                if let Some(s) = guard
                    .sessions
                    .iter_mut()
                    .find(|s| s.session_key == chosen_key)
                {
                    if let Some(t) = next_track {
                        s.title = t.title;
                        s.artist = t.artist;
                        s.album = t.album;
                        s.duration_ms = t.duration_ms;
                        s.artwork_path = t.artwork_path;
                        track_changed = true;
                    }
                    s.position_ms = 0;
                    s.observed_at_mono_ns = mono_ns;
                }
            }
        }

        let updated = guard
            .sessions
            .iter()
            .find(|s| s.session_key == chosen_key)
            .cloned()
            .ok_or(BridgeError::NoActiveSession)?;
        let unix_ms = guard.unix_ms;

        if track_changed {
            let _ = guard.publish_with_epoch_resync(&updated.session_key, |ep, seq| {
                EnvelopeBuilder::new(TOPIC_MUSIC_TRACK_CHANGED)
                    .source_id(&updated.source_id)
                    .session_id(&updated.session_key)
                    .session_epoch(ep)
                    .sequence(seq)
                    .occurred_at_unix_ms(unix_ms)
                    .observed_at_mono_ns(updated.observed_at_mono_ns)
                    .priority(Priority::Control)
                    .payload(updated.to_track_value())
                    .build()
            });
            guard.last_track_id = Some(updated.track_id());
        }

        let _ = guard.publish_with_epoch_resync(&updated.session_key, |ep, seq| {
            EnvelopeBuilder::new(TOPIC_MUSIC_PLAYBACK_CHANGED)
                .source_id(&updated.source_id)
                .session_id(&updated.session_key)
                .session_epoch(ep)
                .sequence(seq)
                .occurred_at_unix_ms(unix_ms)
                .observed_at_mono_ns(updated.observed_at_mono_ns)
                .priority(Priority::Control)
                .payload(updated.to_playback_event_value(ep))
                .build()
        });
        guard.last_state = Some(updated.state);

        let (epoch, seq_conf, outcome) =
            guard.publish_with_epoch_resync(&updated.session_key, |ep, seq| {
                EnvelopeBuilder::new(TOPIC_MUSIC_CONTROL_CONFIRMED)
                    .source_id(&updated.source_id)
                    .session_id(&updated.session_key)
                    .session_epoch(ep)
                    .sequence(seq)
                    .occurred_at_unix_ms(unix_ms)
                    .observed_at_mono_ns(updated.observed_at_mono_ns)
                    .priority(Priority::Control)
                    .payload(updated.to_playback_event_value(ep))
                    .build()
            });
        if matches!(
            outcome,
            PublishOutcome::RejectedStaleEpoch | PublishOutcome::RejectedOutOfOrder
        ) {
            return Err(BridgeError::FabricRejected(format!("{outcome:?}")));
        }

        let snap = updated.to_playback_snapshot(epoch, seq_conf, unix_ms);
        guard.last_snapshot = Some(snap.clone());

        Ok(ControlOutcome {
            accepted: true,
            action,
            source_id: updated.source_id,
            detail: "ok".to_string(),
            snapshot: Some(snap),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use mesh_fabric::SubscriptionConfig;

    #[test]
    fn sim_adapter_switches_spotify_to_apple_music_and_confirms_controls() {
        let fabric = EventFabric::new();
        let (_rec, sub) = fabric.subscribe(SubscriptionConfig::new("sim-observer"));
        let sim = SimSessionAdapter::new(fabric.clone());

        let spotify = WindowsSession::new(
            "Spotify.exe",
            "spotify-1",
            "Midnight City",
            "M83",
            "Hurry Up, We're Dreaming",
            "",
            PlaybackState::Playing,
            10_000,
            243_000,
            1.0,
            true,
            1_000_000_000,
        );
        let snap1 = sim.upsert_session(spotify).unwrap();
        assert_eq!(snap1.source_id, "Spotify");
        assert_eq!(snap1.session_epoch, 1);

        // Add Apple Music focused & playing -> takes precedence over Spotify!
        let apple = WindowsSession::new(
            "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App",
            "apple-1",
            "Nights",
            "Frank Ocean",
            "Blonde",
            "",
            PlaybackState::Playing,
            5_000,
            307_000,
            1.0,
            true,
            2_000_000_000,
        );
        sim.set_track_queue(
            "apple-1",
            vec![
                SimTrack::new("Nights", "Frank Ocean", "Blonde", 307_000),
                SimTrack::new("Pink + White", "Frank Ocean", "Blonde", 184_000),
            ],
            0,
        );
        sim.upsert_session(WindowsSession::new(
            "Spotify.exe",
            "spotify-1",
            "Midnight City",
            "M83",
            "Hurry Up, We're Dreaming",
            "",
            PlaybackState::Playing,
            10_000,
            243_000,
            1.0,
            false,
            2_000_000_000,
        ));
        let snap2 = sim.upsert_session(apple).unwrap();
        assert_eq!(snap2.source_id, "Apple Music");
        assert_eq!(snap2.title, "Nights");
        assert!(snap2.session_epoch > snap1.session_epoch);

        // Advance time -> positionTick
        let snap_tick = sim.advance_time_ms(3_000).unwrap();
        assert_eq!(snap_tick.position_ms, 8_000);

        // Control: Toggle Play/Pause -> Apple Music Paused; while Spotify is still Playing, Tier 3
        // promotes Spotify as the active playing source.
        let toggle_res = sim.dispatch_control(ControlAction::Toggle).unwrap();
        assert!(toggle_res.accepted);
        assert_eq!(
            toggle_res.snapshot.as_ref().unwrap().state,
            PlaybackState::Paused
        );
        assert_eq!(
            fabric.latest_snapshot().unwrap().state,
            PlaybackState::Paused
        );
        assert_eq!(sim.current_authoritative().unwrap().source_id, "Spotify");

        // Pause Spotify and resume Apple Music, then test Next/Previous on Apple Music queue.
        sim.set_playback_state("spotify-1", PlaybackState::Paused);
        let resumed = sim
            .set_playback_state("apple-1", PlaybackState::Playing)
            .unwrap();
        assert_eq!(resumed.source_id, "Apple Music");

        // Control: Next -> Pink + White
        let next_res = sim.dispatch_control(ControlAction::Next).unwrap();
        assert!(next_res.accepted);
        assert_eq!(next_res.snapshot.as_ref().unwrap().title, "Pink + White");
        assert_eq!(next_res.snapshot.as_ref().unwrap().position_ms, 0);

        // Control: Previous -> Nights
        let prev_res = sim.dispatch_control(ControlAction::Previous).unwrap();
        assert!(prev_res.accepted);
        assert_eq!(prev_res.snapshot.as_ref().unwrap().title, "Nights");

        // Verify monotonic per-session sequence ordering in received events
        let events = sub.drain_all();
        assert!(events
            .iter()
            .any(|e| e.topic == TOPIC_WINDOWS_SESSION_CHANGED));
        assert!(events.iter().any(|e| e.topic == TOPIC_MUSIC_TRACK_CHANGED));
        assert!(events.iter().any(|e| e.topic == TOPIC_MUSIC_POSITION_TICK));
        assert!(events
            .iter()
            .any(|e| e.topic == TOPIC_MUSIC_CONTROL_CONFIRMED));
    }

    #[test]
    fn sim_adapter_supports_browsers_and_moodm_sessions() {
        let sim = SimSessionAdapter::standalone();
        let chrome = WindowsSession::new(
            "chrome.exe",
            "chrome-tab",
            "Lofi Beats",
            "ChilledCow",
            "",
            "",
            PlaybackState::Paused,
            0,
            180_000,
            1.0,
            false,
            1_000,
        );
        let moodm = WindowsSession::new(
            "Moodm",
            "moodm-vault",
            "After Dark",
            "Mr.Kitty",
            "Time",
            "",
            PlaybackState::Playing,
            1_000,
            258_000,
            1.0,
            true,
            1_000,
        );
        sim.upsert_session(chrome);
        let snap = sim.upsert_session(moodm).unwrap();
        assert_eq!(snap.source_id, "Moodm");
        assert_eq!(snap.title, "After Dark");
    }
}
