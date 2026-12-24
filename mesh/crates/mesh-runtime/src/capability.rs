use std::collections::{BTreeMap, BTreeSet};
use std::sync::Mutex;

use mesh_core::{compute_track_id, is_authoritative_host_only_topic, Capability, Value};

use crate::error::RuntimeError;

/// Runtime capability grant policy assigned to a module instance.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct CapabilityPolicy {
    granted: BTreeSet<Capability>,
}

/// Alias matching runtime grant terminology.
pub type GrantedCapabilities = CapabilityPolicy;

impl CapabilityPolicy {
    pub fn empty() -> Self {
        Self {
            granted: BTreeSet::new(),
        }
    }

    pub fn none() -> Self {
        Self::empty()
    }

    pub fn all() -> Self {
        Self {
            granted: Capability::ALL.into_iter().collect(),
        }
    }

    pub fn from_caps<I>(caps: I) -> Self
    where
        I: IntoIterator<Item = Capability>,
    {
        Self {
            granted: caps.into_iter().collect(),
        }
    }

    pub fn with_capability(mut self, cap: Capability) -> Self {
        self.granted.insert(cap);
        self
    }

    pub fn grant(&mut self, cap: Capability) {
        self.granted.insert(cap);
    }

    pub fn revoke(&mut self, cap: Capability) -> bool {
        self.granted.remove(&cap)
    }

    pub fn is_granted(&self, cap: Capability) -> bool {
        self.granted.contains(&cap)
    }

    pub fn granted(&self) -> &BTreeSet<Capability> {
        &self.granted
    }
}

/// Returns the canonical capability required by a built-in host intrinsic `(module, func)`,
/// providing defense-in-depth even if a tampered `.meshb` omits `cap` in `CallCapability`.
pub fn canonical_intrinsic_capability(module: &str, func: &str) -> Option<Capability> {
    match (module, func) {
        ("music", "togglePlayback")
        | ("music", "nextTrack")
        | ("music", "previousTrack")
        | ("windows", "sendMediaCommand") => Some(Capability::MediaControl),
        ("music", "currentSnapshot")
        | ("windows", "observeSessions")
        | ("windows", "activeSession") => Some(Capability::MediaObserve),
        ("widgets", "render") | ("widgets", "setVisible") => Some(Capability::UiOverlay),
        ("intelligence", "recordListen") => Some(Capability::HistoryWrite),
        ("intelligence", "queryPulse")
        | ("intelligence", "queryMemory")
        | ("intelligence", "queryUndertone") => Some(Capability::AnalysisRead),
        ("intelligence", "queryLyrics") => Some(Capability::LyricsRead),
        ("security", "notifyTrustedDevices") | ("mesh.security", "notifyTrustedDevices") => {
            Some(Capability::NotificationsSend)
        }
        ("security", "recordDeniedAttempt")
        | ("mesh.security", "recordDeniedAttempt")
        | ("security", "recordAuditSignal")
        | ("mesh.security", "recordAuditSignal") => Some(Capability::SecurityAuditWrite),
        _ => None,
    }
}

/// Returns the canonical capability required to subscribe to / handle `topic`,
/// providing defense-in-depth even if a tampered `.meshb` omits `required_capabilities`.
pub fn canonical_topic_capability(topic: &str) -> Option<Capability> {
    canonical_topic_allowed_capabilities(topic).and_then(|caps| caps.first().copied())
}

/// Returns the allowed capability set for subscribing (`on`) to `topic`.
/// Holding ANY capability in the returned slice (in both manifest and runtime policy) authorizes access.
pub fn canonical_topic_allowed_capabilities(topic: &str) -> Option<&'static [Capability]> {
    if is_authoritative_host_only_topic(topic) {
        Some(&[Capability::IdentityObserve])
    } else if topic == "*"
        || topic == "*.*"
        || topic == "windows.sessionChanged"
        || topic == "windows.sourceSelected"
        || topic.starts_with("windows.")
        || topic == "music.snapshot"
        || topic == "playback.snapshot"
    {
        Some(&[Capability::MediaObserve])
    } else if topic == "music.controlRequested" {
        Some(&[Capability::MediaControl])
    } else if topic == "music.listenQualified" {
        Some(&[Capability::MediaObserve, Capability::HistoryWrite])
    } else if topic.starts_with("ui.") {
        Some(&[Capability::UiOverlay])
    } else if topic == "intelligence.listenRecorded" {
        Some(&[Capability::HistoryWrite])
    } else if topic.starts_with("intelligence.") {
        Some(&[Capability::AnalysisRead])
    } else {
        None
    }
}

/// Enforces defense-in-depth capability security:
/// (a) `req` must be declared in the compiled module's capability manifest, AND
/// (b) `req` must be granted in the module's runtime `CapabilityPolicy`.
pub fn enforce_capability(
    manifest: &[Capability],
    policy: &CapabilityPolicy,
    req: Capability,
    context: &str,
) -> Result<(), RuntimeError> {
    if !manifest.contains(&req) {
        return Err(RuntimeError::CapabilityDenied {
            capability: req,
            reason: format!("capability `{req}` is not declared in module manifest ({context})"),
        });
    }
    if !policy.is_granted(req) {
        return Err(RuntimeError::CapabilityDenied {
            capability: req,
            reason: format!("capability `{req}` is not granted by runtime policy ({context})"),
        });
    }
    Ok(())
}

/// Enforces that AT LEAST ONE capability in `allowed` is both declared in `manifest` and granted in `policy`.
pub fn enforce_any_capability(
    manifest: &[Capability],
    policy: &CapabilityPolicy,
    allowed: &[Capability],
    context: &str,
) -> Result<(), RuntimeError> {
    if allowed.is_empty() {
        return Ok(());
    }
    if allowed
        .iter()
        .any(|&cap| manifest.contains(&cap) && policy.is_granted(cap))
    {
        return Ok(());
    }
    let primary = allowed[0];
    if !allowed.iter().any(|c| manifest.contains(c)) {
        return Err(RuntimeError::CapabilityDenied {
            capability: primary,
            reason: format!(
                "capability `{primary}` is not declared in module manifest ({context})"
            ),
        });
    }
    Err(RuntimeError::CapabilityDenied {
        capability: primary,
        reason: format!("capability `{primary}` is not granted by runtime policy ({context})"),
    })
}

/// Host capability router interface invoked by the VM for `CallCapability`.
pub trait HostCapabilityRouter: Send + Sync {
    fn call(
        &self,
        cap: Option<Capability>,
        module: &str,
        func: &str,
        args: &[Value],
    ) -> Result<Value, RuntimeError>;
}

/// Pure default router suitable for headless unit testing and pure intrinsics.
#[derive(Debug, Default)]
pub struct NoopHostRouter;

impl NoopHostRouter {
    pub fn new() -> Self {
        Self
    }
}

impl HostCapabilityRouter for NoopHostRouter {
    fn call(
        &self,
        _cap: Option<Capability>,
        module: &str,
        func: &str,
        args: &[Value],
    ) -> Result<Value, RuntimeError> {
        default_host_response(module, func, args)
    }
}

/// Recorded host invocation captured by [`MockHostRouter`].
#[derive(Debug, Clone, PartialEq)]
pub struct HostCallRecord {
    pub cap: Option<Capability>,
    pub module: String,
    pub func: String,
    pub args: Vec<Value>,
}

#[derive(Debug, Default)]
struct MockHostState {
    calls: Vec<HostCallRecord>,
    responses: BTreeMap<(String, String), Result<Value, String>>,
}

/// Configurable, thread-safe mock [`HostCapabilityRouter`] for unit & integration tests.
#[derive(Debug, Default)]
pub struct MockHostRouter {
    state: Mutex<MockHostState>,
}

impl MockHostRouter {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn set_response(&self, module: impl Into<String>, func: impl Into<String>, value: Value) {
        let mut st = self.state.lock().expect("mock host router mutex poisoned");
        st.responses.insert((module.into(), func.into()), Ok(value));
    }

    pub fn set_error(
        &self,
        module: impl Into<String>,
        func: impl Into<String>,
        message: impl Into<String>,
    ) {
        let mut st = self.state.lock().expect("mock host router mutex poisoned");
        st.responses
            .insert((module.into(), func.into()), Err(message.into()));
    }

    pub fn calls(&self) -> Vec<HostCallRecord> {
        let st = self.state.lock().expect("mock host router mutex poisoned");
        st.calls.clone()
    }

    pub fn clear_calls(&self) {
        let mut st = self.state.lock().expect("mock host router mutex poisoned");
        st.calls.clear();
    }
}

impl HostCapabilityRouter for MockHostRouter {
    fn call(
        &self,
        cap: Option<Capability>,
        module: &str,
        func: &str,
        args: &[Value],
    ) -> Result<Value, RuntimeError> {
        let mut st = self.state.lock().expect("mock host router mutex poisoned");
        st.calls.push(HostCallRecord {
            cap,
            module: module.to_string(),
            func: func.to_string(),
            args: args.to_vec(),
        });
        if let Some(res) = st.responses.get(&(module.to_string(), func.to_string())) {
            return match res {
                Ok(val) => Ok(val.clone()),
                Err(msg) => Err(RuntimeError::HostCallFailed {
                    module: module.to_string(),
                    func: func.to_string(),
                    message: msg.clone(),
                }),
            };
        }
        default_host_response(module, func, args)
    }
}

pub(crate) fn default_host_response(
    module: &str,
    func: &str,
    args: &[Value],
) -> Result<Value, RuntimeError> {
    match (module, func) {
        ("music", "computeTrackId") => {
            if args.len() != 3 {
                return Err(RuntimeError::InvalidArgumentCount {
                    callee: "music.computeTrackId".to_string(),
                    expected: 3,
                    got: args.len(),
                });
            }
            let title = args[0].as_str().ok_or_else(|| RuntimeError::TypeMismatch {
                expected: "String".to_string(),
                found: args[0].type_label().to_string(),
                op: "music.computeTrackId(title)".to_string(),
            })?;
            let artist = args[1].as_str().ok_or_else(|| RuntimeError::TypeMismatch {
                expected: "String".to_string(),
                found: args[1].type_label().to_string(),
                op: "music.computeTrackId(artist)".to_string(),
            })?;
            let album = args[2].as_str().ok_or_else(|| RuntimeError::TypeMismatch {
                expected: "String".to_string(),
                found: args[2].type_label().to_string(),
                op: "music.computeTrackId(album)".to_string(),
            })?;
            Ok(Value::String(compute_track_id(title, artist, album)))
        }
        ("music", "togglePlayback") | ("music", "nextTrack") | ("music", "previousTrack") => {
            Ok(Value::Bool(true))
        }
        ("music", "currentSnapshot") | ("windows", "activeSession") => Ok(Value::none()),
        ("windows", "observeSessions") => Ok(Value::List(Vec::new())),
        ("windows", "sendMediaCommand") => {
            let mut fields = BTreeMap::new();
            fields.insert("ok".to_string(), Value::Bool(true));
            fields.insert("sourceId".to_string(), Value::String("Mock".to_string()));
            fields.insert("detail".to_string(), Value::String("ok".to_string()));
            Ok(Value::record("WindowControlResult", fields))
        }
        ("widgets", "render") | ("widgets", "setVisible") => Ok(Value::Unit),
        ("intelligence", "recordListen") => Ok(Value::Bool(true)),
        ("intelligence", "queryPulse") => {
            let mut fields = BTreeMap::new();
            fields.insert(
                "dominantMood".to_string(),
                Value::String("Calm".to_string()),
            );
            fields.insert("confidence".to_string(), Value::Float(0.0));
            fields.insert("totalHours".to_string(), Value::Float(0.0));
            fields.insert("nightRatioPct".to_string(), Value::Float(0.0));
            fields.insert(
                "disclaimer".to_string(),
                Value::String("Non-diagnostic listening mood summary.".to_string()),
            );
            Ok(Value::record("PulseSummary", fields))
        }
        ("intelligence", "queryMemory") | ("intelligence", "queryLyrics") => {
            Ok(Value::List(Vec::new()))
        }
        ("intelligence", "queryUndertone") => Ok(Value::none()),
        ("security", "notifyTrustedDevices")
        | ("mesh.security", "notifyTrustedDevices")
        | ("security", "recordDeniedAttempt")
        | ("mesh.security", "recordDeniedAttempt")
        | ("security", "recordAuditSignal")
        | ("mesh.security", "recordAuditSignal") => Ok(Value::Bool(true)),
        _ => Err(RuntimeError::UnsupportedHostCall {
            module: module.to_string(),
            func: func.to_string(),
        }),
    }
}
