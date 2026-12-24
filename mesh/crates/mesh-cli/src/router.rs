use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use mesh_core::{compute_track_id, Capability, PlaybackSnapshot, PlaybackState, Value};
use mesh_fabric::EventFabric;
use mesh_intelligence::{
    CapabilitySet, IntelligenceError, IntelligenceOrchestrator, ListeningSession, LyricSnippet,
    MemoryMatch, PULSE_ETHICAL_DISCLAIMER, QUALIFIED_THRESHOLD_MS,
};
use mesh_runtime::{
    canonical_intrinsic_capability, CapabilityPolicy, HostCapabilityRouter, RuntimeError,
};
use mesh_windows::{
    ControlAction, MediaBridgeAdapter, PipeConfig, PipeMediaAdapter, SimSessionAdapter,
    WindowsSession,
};

/// Backend media bridge wired into [`MoodmHostRouter`].
pub enum MediaBridgeBackend {
    Sim(Arc<SimSessionAdapter>),
    Pipe(Arc<PipeMediaAdapter>),
}

/// Genuine MOODM host capability router wiring `mesh-windows`, `mesh-fabric`,
/// `mesh-intelligence`, and `mesh-runtime` widget projection.
pub struct MoodmHostRouter {
    fabric: EventFabric,
    media: MediaBridgeBackend,
    orchestrator: Arc<Mutex<IntelligenceOrchestrator>>,
    widget_visibility: Mutex<BTreeMap<String, bool>>,
    widget_renders: Mutex<BTreeMap<String, u64>>,
    allowed_caps: CapabilityPolicy,
}

impl MoodmHostRouter {
    /// Creates a router backed by [`SimSessionAdapter`] and an empty (cold-start) [`IntelligenceOrchestrator`].
    pub fn new_sim(fabric: EventFabric, allowed_caps: CapabilityPolicy) -> Self {
        let sim = Arc::new(SimSessionAdapter::new(fabric.clone()));
        Self {
            fabric,
            media: MediaBridgeBackend::Sim(sim),
            orchestrator: Arc::new(Mutex::new(IntelligenceOrchestrator::new())),
            widget_visibility: Mutex::new(BTreeMap::new()),
            widget_renders: Mutex::new(BTreeMap::new()),
            allowed_caps,
        }
    }

    /// Creates a router backed by [`PipeMediaAdapter`] connected to `pipe_path`.
    pub fn new_pipe(
        fabric: EventFabric,
        pipe_path: impl Into<String>,
        allowed_caps: CapabilityPolicy,
    ) -> Self {
        let cfg = PipeConfig::for_pipe(pipe_path);
        let pipe = Arc::new(PipeMediaAdapter::with_fabric(cfg, fabric.clone()));
        Self {
            fabric,
            media: MediaBridgeBackend::Pipe(pipe),
            orchestrator: Arc::new(Mutex::new(IntelligenceOrchestrator::new())),
            widget_visibility: Mutex::new(BTreeMap::new()),
            widget_renders: Mutex::new(BTreeMap::new()),
            allowed_caps,
        }
    }

    pub fn with_orchestrator(mut self, orchestrator: Arc<Mutex<IntelligenceOrchestrator>>) -> Self {
        self.orchestrator = orchestrator;
        self
    }

    pub fn fabric(&self) -> &EventFabric {
        &self.fabric
    }

    pub fn sim_adapter(&self) -> Option<&Arc<SimSessionAdapter>> {
        match &self.media {
            MediaBridgeBackend::Sim(sim) => Some(sim),
            MediaBridgeBackend::Pipe(_) => None,
        }
    }

    pub fn pipe_adapter(&self) -> Option<&Arc<PipeMediaAdapter>> {
        match &self.media {
            MediaBridgeBackend::Sim(_) => None,
            MediaBridgeBackend::Pipe(pipe) => Some(pipe),
        }
    }

    pub fn orchestrator(&self) -> &Arc<Mutex<IntelligenceOrchestrator>> {
        &self.orchestrator
    }

    pub fn widget_render_count(&self, name: &str) -> u64 {
        self.widget_renders
            .lock()
            .expect("widget renders lock")
            .get(name)
            .copied()
            .unwrap_or(0)
    }

    pub fn is_widget_visible(&self, name: &str) -> bool {
        self.widget_visibility
            .lock()
            .expect("widget visibility lock")
            .get(name)
            .copied()
            .unwrap_or(true)
    }

    fn require_policy_cap(
        &self,
        cap: Option<Capability>,
        module: &str,
        func: &str,
    ) -> Result<(), RuntimeError> {
        let effective = cap.or_else(|| canonical_intrinsic_capability(module, func));
        if let Some(req) = effective {
            if !self.allowed_caps.is_granted(req) {
                return Err(RuntimeError::CapabilityDenied {
                    capability: req,
                    reason: format!(
                        "capability `{req}` is not granted to host router ({module}.{func})"
                    ),
                });
            }
        }
        Ok(())
    }

    fn ensure_sim_default_session(&self, sim: &SimSessionAdapter) {
        if sim.sessions().is_empty() {
            sim.upsert_session(WindowsSession::new(
                "Spotify.exe",
                "sim-spotify-1",
                "Midnight City",
                "M83",
                "Hurry Up, We're Dreaming",
                "",
                PlaybackState::Playing,
                45_000,
                243_000,
                1.0,
                true,
                1_000_000_000,
            ));
        }
    }

    fn observe_sessions_value(&self) -> Result<Value, RuntimeError> {
        match &self.media {
            MediaBridgeBackend::Sim(sim) => {
                self.ensure_sim_default_session(sim);
                let epoch = sim.session_epoch().max(1);
                let list = sim
                    .sessions()
                    .into_iter()
                    .map(|s| s.to_session_event_value(epoch))
                    .collect();
                Ok(Value::List(list))
            }
            MediaBridgeBackend::Pipe(pipe) => {
                let dash = pipe
                    .poll_dashboard()
                    .map_err(|e| RuntimeError::HostCallFailed {
                        module: "windows".to_string(),
                        func: "observeSessions".to_string(),
                        message: e.to_string(),
                    })?;
                let epoch = self.fabric.active_epoch().max(1);
                if let Some(ws) = dash.to_windows_session(0) {
                    Ok(Value::List(vec![ws.to_session_event_value(epoch)]))
                } else {
                    Ok(Value::List(Vec::new()))
                }
            }
        }
    }

    fn active_session_value(&self) -> Result<Value, RuntimeError> {
        match &self.media {
            MediaBridgeBackend::Sim(sim) => {
                self.ensure_sim_default_session(sim);
                let epoch = sim.session_epoch().max(1);
                Ok(match sim.current_authoritative() {
                    Some(ws) => Value::some(ws.to_session_event_value(epoch)),
                    None => Value::none(),
                })
            }
            MediaBridgeBackend::Pipe(pipe) => {
                let dash = pipe
                    .poll_dashboard()
                    .map_err(|e| RuntimeError::HostCallFailed {
                        module: "windows".to_string(),
                        func: "activeSession".to_string(),
                        message: e.to_string(),
                    })?;
                let epoch = self.fabric.active_epoch().max(1);
                Ok(match dash.to_windows_session(0) {
                    Some(ws) => Value::some(ws.to_session_event_value(epoch)),
                    None => Value::none(),
                })
            }
        }
    }

    fn dispatch_media_action(
        &self,
        action: ControlAction,
        module: &str,
        func: &str,
    ) -> Result<(bool, String, String), RuntimeError> {
        match &self.media {
            MediaBridgeBackend::Sim(sim) => {
                self.ensure_sim_default_session(sim);
                let outcome =
                    sim.dispatch_control(action)
                        .map_err(|e| RuntimeError::HostCallFailed {
                            module: module.to_string(),
                            func: func.to_string(),
                            message: e.to_string(),
                        })?;
                Ok((outcome.accepted, outcome.source_id, outcome.detail))
            }
            MediaBridgeBackend::Pipe(pipe) => {
                let outcome =
                    pipe.dispatch_control(action)
                        .map_err(|e| RuntimeError::HostCallFailed {
                            module: module.to_string(),
                            func: func.to_string(),
                            message: e.to_string(),
                        })?;
                Ok((outcome.accepted, outcome.source_id, outcome.detail))
            }
        }
    }
}

impl HostCapabilityRouter for MoodmHostRouter {
    fn call(
        &self,
        cap: Option<Capability>,
        module: &str,
        func: &str,
        args: &[Value],
    ) -> Result<Value, RuntimeError> {
        self.require_policy_cap(cap, module, func)?;

        match (module, func) {
            ("music", "computeTrackId") => {
                expect_arity("music.computeTrackId", args, 3)?;
                let title = expect_str(&args[0], "music.computeTrackId(title)")?;
                let artist = expect_str(&args[1], "music.computeTrackId(artist)")?;
                let album = expect_str(&args[2], "music.computeTrackId(album)")?;
                Ok(Value::String(compute_track_id(title, artist, album)))
            }
            ("music", "togglePlayback") => {
                expect_arity("music.togglePlayback", args, 0)?;
                let (accepted, _, _) =
                    self.dispatch_media_action(ControlAction::Toggle, "music", "togglePlayback")?;
                Ok(Value::Bool(accepted))
            }
            ("music", "nextTrack") => {
                expect_arity("music.nextTrack", args, 0)?;
                let (accepted, _, _) =
                    self.dispatch_media_action(ControlAction::Next, "music", "nextTrack")?;
                Ok(Value::Bool(accepted))
            }
            ("music", "previousTrack") => {
                expect_arity("music.previousTrack", args, 0)?;
                let (accepted, _, _) =
                    self.dispatch_media_action(ControlAction::Previous, "music", "previousTrack")?;
                Ok(Value::Bool(accepted))
            }
            ("music", "currentSnapshot") => {
                expect_arity("music.currentSnapshot", args, 0)?;
                Ok(match self.fabric.latest_snapshot() {
                    Some(snap) => Value::some(snapshot_to_playback_event(&snap)),
                    None => Value::none(),
                })
            }
            ("windows", "observeSessions") => {
                expect_arity("windows.observeSessions", args, 0)?;
                self.observe_sessions_value()
            }
            ("windows", "activeSession") => {
                expect_arity("windows.activeSession", args, 0)?;
                self.active_session_value()
            }
            ("windows", "sendMediaCommand") => {
                expect_arity("windows.sendMediaCommand", args, 1)?;
                let action_str = expect_str(&args[0], "windows.sendMediaCommand(action)")?;
                let Some(action) = ControlAction::from_str(action_str) else {
                    return Ok(window_control_result(
                        false,
                        "",
                        &format!("unsupported action: {action_str}"),
                    ));
                };
                let (accepted, source_id, detail) =
                    self.dispatch_media_action(action, "windows", "sendMediaCommand")?;
                Ok(window_control_result(accepted, &source_id, &detail))
            }
            ("widgets", "render") => {
                expect_arity("widgets.render", args, 1)?;
                let name = expect_str(&args[0], "widgets.render(name)")?;
                let mut renders = self.widget_renders.lock().expect("widget renders lock");
                *renders.entry(name.to_string()).or_insert(0) += 1;
                Ok(Value::Unit)
            }
            ("widgets", "setVisible") => {
                expect_arity("widgets.setVisible", args, 2)?;
                let name = expect_str(&args[0], "widgets.setVisible(name)")?;
                let visible = expect_bool(&args[1], "widgets.setVisible(visible)")?;
                self.widget_visibility
                    .lock()
                    .expect("widget visibility lock")
                    .insert(name.to_string(), visible);
                Ok(Value::Unit)
            }
            ("intelligence", "recordListen") => {
                expect_arity("intelligence.recordListen", args, 1)?;
                let fields = expect_record(&args[0], "intelligence.recordListen(record)")?;
                let session_id = rec_str(fields, "sessionId").unwrap_or_default().to_string();
                let title = rec_str(fields, "title").unwrap_or_default().to_string();
                let artist = rec_str(fields, "artist").unwrap_or_default().to_string();
                let album = rec_str(fields, "album").unwrap_or_default().to_string();
                let source_id = rec_str(fields, "sourceId").unwrap_or_default().to_string();
                let track_id = rec_str(fields, "trackId")
                    .filter(|s| !s.is_empty())
                    .map(ToString::to_string)
                    .unwrap_or_else(|| compute_track_id(&title, &artist, &album));
                let listened_i = rec_int(fields, "listenedMs").unwrap_or(0);
                let duration_i = rec_int(fields, "durationMs").unwrap_or(0);
                let completed = rec_bool(fields, "completed").unwrap_or(false);

                if listened_i <= 0 || duration_i < 0 || session_id.trim().is_empty() {
                    return Ok(Value::Bool(false));
                }

                let listened_ms = listened_i as u64;
                let duration_ms = duration_i as u64;
                if listened_ms < QUALIFIED_THRESHOLD_MS && !completed {
                    return Ok(Value::Bool(false));
                }

                let now_ms = current_unix_ms();
                let mut sess = ListeningSession::new(
                    session_id,
                    title,
                    artist,
                    album,
                    source_id,
                    now_ms,
                    duration_ms,
                    listened_ms,
                );
                sess.track_id = track_id;
                sess.completed = completed || sess.completed;
                sess.qualified = true;

                let caps = CapabilitySet::from_caps([Capability::HistoryWrite]);
                let mut orch = self
                    .orchestrator
                    .lock()
                    .expect("orchestrator mutex poisoned");
                match orch.record_qualified_listen(&caps, sess) {
                    Ok(mesh_intelligence::RecordOutcome::Recorded) => Ok(Value::Bool(true)),
                    Ok(_) => Ok(Value::Bool(false)),
                    Err(IntelligenceError::CapabilityDenied { required, context }) => {
                        Err(RuntimeError::CapabilityDenied {
                            capability: required,
                            reason: context,
                        })
                    }
                    Err(err) => Err(RuntimeError::HostCallFailed {
                        module: "intelligence".to_string(),
                        func: "recordListen".to_string(),
                        message: err.to_string(),
                    }),
                }
            }
            ("intelligence", "queryPulse") => {
                expect_arity("intelligence.queryPulse", args, 1)?;
                let window_i = expect_int(&args[0], "intelligence.queryPulse(windowDays)")?;
                let window_days = if window_i <= 0 {
                    0u32
                } else {
                    (window_i as u64).min(u32::MAX as u64) as u32
                };
                let caps = CapabilitySet::from_caps([Capability::AnalysisRead]);
                let orch = self
                    .orchestrator
                    .lock()
                    .expect("orchestrator mutex poisoned");
                match orch.query_pulse(&caps, window_days, current_unix_ms()) {
                    Ok(resp) => Ok(resp.data.to_value()),
                    Err(IntelligenceError::InsufficientVerifiedData { .. }) => {
                        Ok(cold_start_pulse_value())
                    }
                    Err(IntelligenceError::CapabilityDenied { required, context }) => {
                        Err(RuntimeError::CapabilityDenied {
                            capability: required,
                            reason: context,
                        })
                    }
                    Err(err) => Err(RuntimeError::HostCallFailed {
                        module: "intelligence".to_string(),
                        func: "queryPulse".to_string(),
                        message: err.to_string(),
                    }),
                }
            }
            ("intelligence", "queryMemory") => {
                expect_arity("intelligence.queryMemory", args, 1)?;
                let query = expect_str(&args[0], "intelligence.queryMemory(query)")?;
                let caps = CapabilitySet::from_caps([Capability::AnalysisRead]);
                let orch = self
                    .orchestrator
                    .lock()
                    .expect("orchestrator mutex poisoned");
                match orch.query_memory(&caps, query) {
                    Ok(resp) => Ok(Value::List(
                        resp.data
                            .matches
                            .iter()
                            .map(MemoryMatch::to_memory_entry_value)
                            .collect(),
                    )),
                    Err(IntelligenceError::InsufficientVerifiedData { .. }) => {
                        Ok(Value::List(Vec::new()))
                    }
                    Err(IntelligenceError::CapabilityDenied { required, context }) => {
                        Err(RuntimeError::CapabilityDenied {
                            capability: required,
                            reason: context,
                        })
                    }
                    Err(err) => Err(RuntimeError::HostCallFailed {
                        module: "intelligence".to_string(),
                        func: "queryMemory".to_string(),
                        message: err.to_string(),
                    }),
                }
            }
            ("intelligence", "queryUndertone") => {
                expect_arity("intelligence.queryUndertone", args, 1)?;
                let track_id = expect_str(&args[0], "intelligence.queryUndertone(trackId)")?;
                let caps = CapabilitySet::from_caps([Capability::AnalysisRead]);
                let orch = self
                    .orchestrator
                    .lock()
                    .expect("orchestrator mutex poisoned");
                match orch.query_undertone(&caps, track_id) {
                    Ok(resp) => Ok(Value::some(resp.data.to_value())),
                    Err(IntelligenceError::InsufficientVerifiedData { .. }) => Ok(Value::none()),
                    Err(IntelligenceError::CapabilityDenied { required, context }) => {
                        Err(RuntimeError::CapabilityDenied {
                            capability: required,
                            reason: context,
                        })
                    }
                    Err(err) => Err(RuntimeError::HostCallFailed {
                        module: "intelligence".to_string(),
                        func: "queryUndertone".to_string(),
                        message: err.to_string(),
                    }),
                }
            }
            ("intelligence", "queryLyrics") => {
                expect_arity("intelligence.queryLyrics", args, 1)?;
                let track_id = expect_str(&args[0], "intelligence.queryLyrics(trackId)")?;
                let caps = CapabilitySet::from_caps([Capability::LyricsRead]);
                let orch = self
                    .orchestrator
                    .lock()
                    .expect("orchestrator mutex poisoned");
                match orch.query_lyrics(&caps, track_id) {
                    Ok(resp) => Ok(Value::List(
                        resp.data
                            .iter()
                            .map(LyricSnippet::to_lyric_line_value)
                            .collect(),
                    )),
                    Err(IntelligenceError::InsufficientVerifiedData { .. }) => {
                        Ok(Value::List(Vec::new()))
                    }
                    Err(IntelligenceError::CapabilityDenied { required, context }) => {
                        Err(RuntimeError::CapabilityDenied {
                            capability: required,
                            reason: context,
                        })
                    }
                    Err(err) => Err(RuntimeError::HostCallFailed {
                        module: "intelligence".to_string(),
                        func: "queryLyrics".to_string(),
                        message: err.to_string(),
                    }),
                }
            }
            _ => Err(RuntimeError::UnsupportedHostCall {
                module: module.to_string(),
                func: func.to_string(),
            }),
        }
    }
}

fn snapshot_to_playback_event(snap: &PlaybackSnapshot) -> Value {
    let mut track = BTreeMap::new();
    track.insert("id".to_string(), Value::String(snap.track_id.clone()));
    track.insert("title".to_string(), Value::String(snap.title.clone()));
    track.insert("artist".to_string(), Value::String(snap.artist.clone()));
    track.insert("album".to_string(), Value::String(snap.album.clone()));
    track.insert(
        "durationMs".to_string(),
        Value::Int(snap.duration_ms as i64),
    );
    let track_val = Value::record("Track", track);

    let mut ev = BTreeMap::new();
    ev.insert(
        "sourceId".to_string(),
        Value::String(snap.source_id.clone()),
    );
    ev.insert(
        "sessionId".to_string(),
        Value::String(snap.session_id.clone()),
    );
    ev.insert(
        "sessionEpoch".to_string(),
        Value::Int(snap.session_epoch as i64),
    );
    ev.insert("track".to_string(), track_val);
    ev.insert(
        "state".to_string(),
        Value::String(snap.state.as_str().to_string()),
    );
    ev.insert(
        "positionMs".to_string(),
        Value::Int(snap.position_ms as i64),
    );
    ev.insert(
        "durationMs".to_string(),
        Value::Int(snap.duration_ms as i64),
    );
    ev.insert("rate".to_string(), Value::Float(snap.rate));
    Value::record("PlaybackEvent", ev)
}

fn window_control_result(ok: bool, source_id: &str, detail: &str) -> Value {
    let mut fields = BTreeMap::new();
    fields.insert("ok".to_string(), Value::Bool(ok));
    fields.insert("sourceId".to_string(), Value::String(source_id.to_string()));
    fields.insert("detail".to_string(), Value::String(detail.to_string()));
    Value::record("WindowControlResult", fields)
}

fn cold_start_pulse_value() -> Value {
    let mut fields = BTreeMap::new();
    fields.insert(
        "dominantMood".to_string(),
        Value::String("insufficient_data".to_string()),
    );
    fields.insert("confidence".to_string(), Value::Float(0.0));
    fields.insert("totalHours".to_string(), Value::Float(0.0));
    fields.insert("nightRatioPct".to_string(), Value::Float(0.0));
    fields.insert(
        "disclaimer".to_string(),
        Value::String(PULSE_ETHICAL_DISCLAIMER.to_string()),
    );
    Value::record("PulseSummary", fields)
}

fn expect_arity(callee: &str, args: &[Value], expected: usize) -> Result<(), RuntimeError> {
    if args.len() != expected {
        return Err(RuntimeError::InvalidArgumentCount {
            callee: callee.to_string(),
            expected,
            got: args.len(),
        });
    }
    Ok(())
}

fn expect_str<'a>(val: &'a Value, op: &str) -> Result<&'a str, RuntimeError> {
    val.as_str().ok_or_else(|| RuntimeError::TypeMismatch {
        expected: "String".to_string(),
        found: val.type_label().to_string(),
        op: op.to_string(),
    })
}

fn expect_int(val: &Value, op: &str) -> Result<i64, RuntimeError> {
    val.as_int().ok_or_else(|| RuntimeError::TypeMismatch {
        expected: "Int".to_string(),
        found: val.type_label().to_string(),
        op: op.to_string(),
    })
}

fn expect_bool(val: &Value, op: &str) -> Result<bool, RuntimeError> {
    val.as_bool().ok_or_else(|| RuntimeError::TypeMismatch {
        expected: "Bool".to_string(),
        found: val.type_label().to_string(),
        op: op.to_string(),
    })
}

fn expect_record<'a>(
    val: &'a Value,
    op: &str,
) -> Result<&'a BTreeMap<String, Value>, RuntimeError> {
    val.as_record()
        .map(|(_, fields)| fields)
        .ok_or_else(|| RuntimeError::TypeMismatch {
            expected: "Record".to_string(),
            found: val.type_label().to_string(),
            op: op.to_string(),
        })
}

fn rec_str<'a>(fields: &'a BTreeMap<String, Value>, key: &str) -> Option<&'a str> {
    fields.get(key).and_then(Value::as_str)
}

fn rec_int(fields: &BTreeMap<String, Value>, key: &str) -> Option<i64> {
    fields.get(key).and_then(Value::as_int)
}

fn rec_bool(fields: &BTreeMap<String, Value>, key: &str) -> Option<bool> {
    fields.get(key).and_then(Value::as_bool)
}

pub(crate) fn current_unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}
