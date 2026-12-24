use std::collections::BTreeMap;

use mesh_core::{is_authoritative_host_only_topic, Capability, Diagnostic, Type};

use crate::ast::ModuleAst;
use crate::lexer::tokenize;
use crate::parser::parse;

#[derive(Debug, Clone)]
pub struct BuiltinFnSig {
    pub module: String,
    pub name: String,
    pub params: Vec<(String, Type)>,
    pub return_type: Type,
    pub required_capability: Option<Capability>,
}

#[derive(Debug, Clone)]
pub struct ModuleSig {
    pub name: String,
    pub records: BTreeMap<String, Vec<(String, Type)>>,
    pub functions: BTreeMap<String, BuiltinFnSig>,
    pub topics: BTreeMap<String, Type>,
}

#[derive(Debug, Clone)]
pub struct StdlibRegistry {
    pub modules: BTreeMap<String, ModuleSig>,
    pub global_topics: BTreeMap<String, Type>,
    pub topic_caps: BTreeMap<String, Capability>,
    pub topic_any_caps: BTreeMap<String, Vec<Capability>>,
}

impl Default for StdlibRegistry {
    fn default() -> Self {
        Self::with_builtins()
    }
}

impl StdlibRegistry {
    pub fn with_builtins() -> Self {
        let mut reg = Self {
            modules: BTreeMap::new(),
            global_topics: BTreeMap::new(),
            topic_caps: BTreeMap::new(),
            topic_any_caps: BTreeMap::new(),
        };
        reg.install_music();
        reg.install_windows();
        reg.install_widgets();
        reg.install_intelligence();
        reg.install_identity_and_security();
        reg
    }

    pub fn has_module(&self, name: &str) -> bool {
        self.modules.contains_key(name)
    }

    pub fn get_module(&self, name: &str) -> Option<&ModuleSig> {
        self.modules.get(name)
    }

    pub fn topic_payload_type(&self, topic: &str) -> Option<&Type> {
        self.global_topics.get(topic)
    }

    pub fn topic_required_capability(&self, topic: &str) -> Option<Capability> {
        self.topic_caps.get(topic).copied()
    }

    /// Returns the set of capabilities where holding ANY one of them authorizes `on` / `emit` on `topic`.
    pub fn topic_allowed_capabilities(&self, topic: &str) -> Option<Vec<Capability>> {
        if is_authoritative_host_only_topic(topic) {
            return Some(vec![Capability::IdentityObserve]);
        }
        if let Some(any) = self.topic_any_caps.get(topic) {
            return Some(any.clone());
        }
        if let Some(&cap) = self.topic_caps.get(topic) {
            return Some(vec![cap]);
        }
        if topic.starts_with("windows.")
            || topic == "music.snapshot"
            || topic == "playback.snapshot"
        {
            Some(vec![Capability::MediaObserve])
        } else if topic.starts_with("ui.") {
            Some(vec![Capability::UiOverlay])
        } else if topic == "intelligence.listenRecorded" {
            Some(vec![Capability::HistoryWrite])
        } else if topic.starts_with("intelligence.") {
            Some(vec![Capability::AnalysisRead])
        } else {
            None
        }
    }

    /// Registers declarations from a `.mesh` stdlib file (records, functions, topics).
    pub fn register_mesh_source(
        &mut self,
        source: &str,
        file: &str,
    ) -> Result<(), Vec<Diagnostic>> {
        let tokens = tokenize(source, file)?;
        let ast = parse(&tokens, file)?;
        self.register_mesh_ast(&ast)
    }

    pub fn register_mesh_ast(&mut self, ast: &ModuleAst) -> Result<(), Vec<Diagnostic>> {
        let mod_name = match &ast.module_decl {
            Some(m) => m.name.joined(),
            None => {
                return Err(vec![Diagnostic::error(
                    "E2000",
                    "stdlib `.mesh` module is missing a `module <name>` declaration",
                    mesh_core::Span::synthetic(&ast.file),
                )]);
            }
        };

        let entry = self
            .modules
            .entry(mod_name.clone())
            .or_insert_with(|| ModuleSig {
                name: mod_name.clone(),
                records: BTreeMap::new(),
                functions: BTreeMap::new(),
                topics: BTreeMap::new(),
            });

        for rec in &ast.records {
            let mut fields = Vec::new();
            for f in &rec.fields {
                let ty = resolve_stdlib_type(&f.ty, &entry.records);
                fields.push((f.name.clone(), ty));
            }
            entry.records.insert(rec.name.clone(), fields);
        }

        Ok(())
    }

    fn install_music(&mut self) {
        let track_fields = vec![
            ("id".to_string(), Type::String),
            ("title".to_string(), Type::String),
            ("artist".to_string(), Type::String),
            ("album".to_string(), Type::String),
            ("durationMs".to_string(), Type::Int),
        ];
        let track_ty = Type::Record("Track".to_string(), track_fields.clone());

        let playback_event_fields = vec![
            ("sourceId".to_string(), Type::String),
            ("sessionId".to_string(), Type::String),
            ("sessionEpoch".to_string(), Type::Int),
            ("track".to_string(), track_ty.clone()),
            ("state".to_string(), Type::String),
            ("positionMs".to_string(), Type::Int),
            ("durationMs".to_string(), Type::Int),
            ("rate".to_string(), Type::Float),
        ];
        let playback_event_ty =
            Type::Record("PlaybackEvent".to_string(), playback_event_fields.clone());

        let control_cmd_fields = vec![
            ("action".to_string(), Type::String),
            ("sourceId".to_string(), Type::String),
        ];
        let control_cmd_ty = Type::Record("ControlCommand".to_string(), control_cmd_fields.clone());

        let listen_record_fields = vec![
            ("sessionId".to_string(), Type::String),
            ("trackId".to_string(), Type::String),
            ("title".to_string(), Type::String),
            ("artist".to_string(), Type::String),
            ("album".to_string(), Type::String),
            ("sourceId".to_string(), Type::String),
            ("listenedMs".to_string(), Type::Int),
            ("durationMs".to_string(), Type::Int),
            ("completed".to_string(), Type::Bool),
        ];
        let listen_record_ty =
            Type::Record("ListenRecord".to_string(), listen_record_fields.clone());

        let position_tick_fields = vec![
            ("sessionId".to_string(), Type::String),
            ("positionMs".to_string(), Type::Int),
            ("durationMs".to_string(), Type::Int),
        ];
        let position_tick_ty =
            Type::Record("PositionTick".to_string(), position_tick_fields.clone());

        let mut records = BTreeMap::new();
        records.insert("Track".to_string(), track_fields);
        records.insert("PlaybackEvent".to_string(), playback_event_fields);
        records.insert("ControlCommand".to_string(), control_cmd_fields);
        records.insert("ListenRecord".to_string(), listen_record_fields);
        records.insert("PositionTick".to_string(), position_tick_fields);

        let mut functions = BTreeMap::new();
        insert_fn(
            &mut functions,
            "music",
            "togglePlayback",
            vec![],
            Type::Bool,
            Some(Capability::MediaControl),
        );
        insert_fn(
            &mut functions,
            "music",
            "nextTrack",
            vec![],
            Type::Bool,
            Some(Capability::MediaControl),
        );
        insert_fn(
            &mut functions,
            "music",
            "previousTrack",
            vec![],
            Type::Bool,
            Some(Capability::MediaControl),
        );
        insert_fn(
            &mut functions,
            "music",
            "currentSnapshot",
            vec![],
            Type::Option(Box::new(playback_event_ty.clone())),
            Some(Capability::MediaObserve),
        );
        insert_fn(
            &mut functions,
            "music",
            "computeTrackId",
            vec![
                ("title".to_string(), Type::String),
                ("artist".to_string(), Type::String),
                ("album".to_string(), Type::String),
            ],
            Type::String,
            None,
        );

        let mut topics = BTreeMap::new();
        topics.insert("music.trackChanged".to_string(), track_ty);
        topics.insert(
            "music.playbackChanged".to_string(),
            playback_event_ty.clone(),
        );
        topics.insert("music.positionTick".to_string(), position_tick_ty);
        topics.insert("music.listenQualified".to_string(), listen_record_ty);
        topics.insert("music.controlRequested".to_string(), control_cmd_ty);
        topics.insert("music.controlConfirmed".to_string(), playback_event_ty);

        for (k, v) in &topics {
            self.global_topics.insert(k.clone(), v.clone());
        }
        self.topic_caps.insert(
            "music.controlRequested".to_string(),
            Capability::MediaControl,
        );
        self.topic_any_caps.insert(
            "music.listenQualified".to_string(),
            vec![Capability::MediaObserve, Capability::HistoryWrite],
        );

        self.modules.insert(
            "music".to_string(),
            ModuleSig {
                name: "music".to_string(),
                records,
                functions,
                topics,
            },
        );
    }

    fn install_windows(&mut self) {
        let session_event_fields = vec![
            ("sourceId".to_string(), Type::String),
            ("sessionId".to_string(), Type::String),
            ("sessionEpoch".to_string(), Type::Int),
            ("title".to_string(), Type::String),
            ("artist".to_string(), Type::String),
            ("album".to_string(), Type::String),
            ("state".to_string(), Type::String),
            ("positionMs".to_string(), Type::Int),
            ("durationMs".to_string(), Type::Int),
            ("artworkPath".to_string(), Type::String),
        ];
        let session_event_ty =
            Type::Record("SessionEvent".to_string(), session_event_fields.clone());

        let control_result_fields = vec![
            ("ok".to_string(), Type::Bool),
            ("sourceId".to_string(), Type::String),
            ("detail".to_string(), Type::String),
        ];
        let control_result_ty = Type::Record(
            "WindowControlResult".to_string(),
            control_result_fields.clone(),
        );

        let mut records = BTreeMap::new();
        records.insert("SessionEvent".to_string(), session_event_fields);
        records.insert("WindowControlResult".to_string(), control_result_fields);

        let mut functions = BTreeMap::new();
        insert_fn(
            &mut functions,
            "windows",
            "observeSessions",
            vec![],
            Type::List(Box::new(session_event_ty.clone())),
            Some(Capability::MediaObserve),
        );
        insert_fn(
            &mut functions,
            "windows",
            "activeSession",
            vec![],
            Type::Option(Box::new(session_event_ty.clone())),
            Some(Capability::MediaObserve),
        );
        insert_fn(
            &mut functions,
            "windows",
            "sendMediaCommand",
            vec![("action".to_string(), Type::String)],
            control_result_ty,
            Some(Capability::MediaControl),
        );

        let mut topics = BTreeMap::new();
        topics.insert(
            "windows.sessionChanged".to_string(),
            session_event_ty.clone(),
        );
        topics.insert("windows.sourceSelected".to_string(), session_event_ty);

        for (k, v) in &topics {
            self.global_topics.insert(k.clone(), v.clone());
            self.topic_caps.insert(k.clone(), Capability::MediaObserve);
        }

        self.modules.insert(
            "windows".to_string(),
            ModuleSig {
                name: "windows".to_string(),
                records,
                functions,
                topics,
            },
        );
    }

    fn install_widgets(&mut self) {
        let snapshot_fields = vec![
            ("name".to_string(), Type::String),
            ("title".to_string(), Type::String),
            ("artist".to_string(), Type::String),
            ("playing".to_string(), Type::Bool),
        ];
        let snapshot_ty = Type::Record("WidgetSnapshot".to_string(), snapshot_fields.clone());

        let mut records = BTreeMap::new();
        records.insert("WidgetSnapshot".to_string(), snapshot_fields);

        let mut functions = BTreeMap::new();
        insert_fn(
            &mut functions,
            "widgets",
            "render",
            vec![("name".to_string(), Type::String)],
            Type::Unit,
            Some(Capability::UiOverlay),
        );
        insert_fn(
            &mut functions,
            "widgets",
            "setVisible",
            vec![
                ("name".to_string(), Type::String),
                ("visible".to_string(), Type::Bool),
            ],
            Type::Unit,
            Some(Capability::UiOverlay),
        );

        let mut topics = BTreeMap::new();
        topics.insert("ui.widgetSnapshot".to_string(), snapshot_ty);
        for (k, v) in &topics {
            self.global_topics.insert(k.clone(), v.clone());
            self.topic_caps.insert(k.clone(), Capability::UiOverlay);
        }

        self.modules.insert(
            "widgets".to_string(),
            ModuleSig {
                name: "widgets".to_string(),
                records,
                functions,
                topics,
            },
        );
    }

    fn install_intelligence(&mut self) {
        let pulse_fields = vec![
            ("dominantMood".to_string(), Type::String),
            ("confidence".to_string(), Type::Float),
            ("totalHours".to_string(), Type::Float),
            ("nightRatioPct".to_string(), Type::Float),
            ("disclaimer".to_string(), Type::String),
        ];
        let pulse_ty = Type::Record("PulseSummary".to_string(), pulse_fields.clone());

        let memory_fields = vec![
            ("trackId".to_string(), Type::String),
            ("title".to_string(), Type::String),
            ("artist".to_string(), Type::String),
            ("playCount".to_string(), Type::Int),
            ("totalMs".to_string(), Type::Int),
        ];
        let memory_ty = Type::Record("MemoryEntry".to_string(), memory_fields.clone());

        let undertone_fields = vec![
            ("trackId".to_string(), Type::String),
            ("bpm".to_string(), Type::Float),
            ("keyLabel".to_string(), Type::String),
            ("mode".to_string(), Type::String),
            ("energyPct".to_string(), Type::Float),
            ("brightnessPct".to_string(), Type::Float),
        ];
        let undertone_ty = Type::Record("UndertoneProfile".to_string(), undertone_fields.clone());

        let lyric_fields = vec![
            ("timeMs".to_string(), Type::Int),
            ("text".to_string(), Type::String),
        ];
        let lyric_ty = Type::Record("LyricLine".to_string(), lyric_fields.clone());

        let listen_record_ty = self
            .modules
            .get("music")
            .and_then(|m| m.records.get("ListenRecord"))
            .map(|f| Type::Record("ListenRecord".to_string(), f.clone()))
            .unwrap_or_else(|| Type::Named("ListenRecord".to_string()));

        let mut records = BTreeMap::new();
        records.insert("PulseSummary".to_string(), pulse_fields);
        records.insert("MemoryEntry".to_string(), memory_fields);
        records.insert("UndertoneProfile".to_string(), undertone_fields);
        records.insert("LyricLine".to_string(), lyric_fields);

        let mut functions = BTreeMap::new();
        insert_fn(
            &mut functions,
            "intelligence",
            "recordListen",
            vec![("record".to_string(), listen_record_ty.clone())],
            Type::Bool,
            Some(Capability::HistoryWrite),
        );
        insert_fn(
            &mut functions,
            "intelligence",
            "queryPulse",
            vec![("windowDays".to_string(), Type::Int)],
            pulse_ty.clone(),
            Some(Capability::AnalysisRead),
        );
        insert_fn(
            &mut functions,
            "intelligence",
            "queryMemory",
            vec![("query".to_string(), Type::String)],
            Type::List(Box::new(memory_ty)),
            Some(Capability::AnalysisRead),
        );
        insert_fn(
            &mut functions,
            "intelligence",
            "queryUndertone",
            vec![("trackId".to_string(), Type::String)],
            Type::Option(Box::new(undertone_ty)),
            Some(Capability::AnalysisRead),
        );
        insert_fn(
            &mut functions,
            "intelligence",
            "queryLyrics",
            vec![("trackId".to_string(), Type::String)],
            Type::List(Box::new(lyric_ty)),
            Some(Capability::LyricsRead),
        );

        let mut topics = BTreeMap::new();
        topics.insert("intelligence.pulseUpdated".to_string(), pulse_ty);
        topics.insert("intelligence.listenRecorded".to_string(), listen_record_ty);
        for (k, v) in &topics {
            self.global_topics.insert(k.clone(), v.clone());
        }
        self.topic_caps.insert(
            "intelligence.pulseUpdated".to_string(),
            Capability::AnalysisRead,
        );
        self.topic_caps.insert(
            "intelligence.listenRecorded".to_string(),
            Capability::HistoryWrite,
        );

        self.modules.insert(
            "intelligence".to_string(),
            ModuleSig {
                name: "intelligence".to_string(),
                records,
                functions,
                topics,
            },
        );
    }

    fn install_identity_and_security(&mut self) {
        let challenge_fields = vec![
            ("requestId".to_string(), Type::String),
            ("accountId".to_string(), Type::String),
            ("deviceName".to_string(), Type::String),
            ("platform".to_string(), Type::String),
            ("locationHint".to_string(), Type::String),
            ("matchCode".to_string(), Type::String),
            ("requiresApproval".to_string(), Type::Bool),
            ("expiresAtUnixMs".to_string(), Type::Int),
        ];
        let challenge_ty = Type::Record("IdentityChallenge".to_string(), challenge_fields.clone());

        let resolution_fields = vec![
            ("requestId".to_string(), Type::String),
            ("accountId".to_string(), Type::String),
            ("deviceId".to_string(), Type::String),
            ("reason".to_string(), Type::String),
        ];
        let resolution_ty = Type::Record(
            "IdentityResolutionEvent".to_string(),
            resolution_fields.clone(),
        );

        let device_fields = vec![
            ("deviceId".to_string(), Type::String),
            ("accountId".to_string(), Type::String),
            ("deviceName".to_string(), Type::String),
            ("platform".to_string(), Type::String),
        ];
        let device_ty = Type::Record("DeviceEvent".to_string(), device_fields.clone());

        let account_sec_fields = vec![
            ("accountId".to_string(), Type::String),
            ("referenceId".to_string(), Type::String),
            ("method".to_string(), Type::String),
        ];
        let account_sec_ty = Type::Record(
            "AccountSecurityEvent".to_string(),
            account_sec_fields.clone(),
        );

        let signal_fields = vec![
            ("accountId".to_string(), Type::String),
            ("sessionId".to_string(), Type::String),
            ("riskLevel".to_string(), Type::String),
            ("reason".to_string(), Type::String),
        ];
        let signal_ty = Type::Record("SecuritySignalEvent".to_string(), signal_fields.clone());

        let mut id_records = BTreeMap::new();
        id_records.insert("IdentityChallenge".to_string(), challenge_fields);
        id_records.insert("IdentityResolutionEvent".to_string(), resolution_fields);
        id_records.insert("DeviceEvent".to_string(), device_fields);
        id_records.insert("AccountSecurityEvent".to_string(), account_sec_fields);

        let mut id_topics = BTreeMap::new();
        id_topics.insert("identity.loginRequested".to_string(), challenge_ty.clone());
        id_topics.insert("identity.challengeCreated".to_string(), challenge_ty);
        id_topics.insert(
            "identity.challengeApproved".to_string(),
            resolution_ty.clone(),
        );
        id_topics.insert("identity.challengeDenied".to_string(), resolution_ty);
        id_topics.insert("device.enrollmentRequested".to_string(), device_ty.clone());
        id_topics.insert("device.enrollmentCompleted".to_string(), device_ty.clone());
        id_topics.insert("device.revoked".to_string(), device_ty);
        id_topics.insert(
            "account.passwordChangeRequested".to_string(),
            account_sec_ty.clone(),
        );
        id_topics.insert(
            "account.passwordChanged".to_string(),
            account_sec_ty.clone(),
        );
        id_topics.insert(
            "account.recoveryStarted".to_string(),
            account_sec_ty.clone(),
        );
        id_topics.insert("account.recoveryCompleted".to_string(), account_sec_ty);

        for (k, v) in &id_topics {
            self.global_topics.insert(k.clone(), v.clone());
            self.topic_caps
                .insert(k.clone(), Capability::IdentityObserve);
        }

        for mod_name in ["identity", "mesh.identity"] {
            self.modules.insert(
                mod_name.to_string(),
                ModuleSig {
                    name: mod_name.to_string(),
                    records: id_records.clone(),
                    functions: BTreeMap::new(),
                    topics: id_topics.clone(),
                },
            );
        }

        let mut sec_records = BTreeMap::new();
        sec_records.insert("SecuritySignalEvent".to_string(), signal_fields);

        let mut sec_topics = BTreeMap::new();
        sec_topics.insert("security.sessionRevoked".to_string(), signal_ty.clone());
        sec_topics.insert("security.suspiciousActivityDetected".to_string(), signal_ty);

        for (k, v) in &sec_topics {
            self.global_topics.insert(k.clone(), v.clone());
            self.topic_caps
                .insert(k.clone(), Capability::IdentityObserve);
        }

        for mod_name in ["security", "mesh.security"] {
            let mut sec_functions = BTreeMap::new();
            insert_fn(
                &mut sec_functions,
                "security",
                "notifyTrustedDevices",
                vec![
                    ("account".to_string(), Type::String),
                    ("request".to_string(), Type::String),
                ],
                Type::Bool,
                Some(Capability::NotificationsSend),
            );
            insert_fn(
                &mut sec_functions,
                "security",
                "recordDeniedAttempt",
                vec![("request".to_string(), Type::String)],
                Type::Bool,
                Some(Capability::SecurityAuditWrite),
            );
            insert_fn(
                &mut sec_functions,
                "security",
                "recordAuditSignal",
                vec![
                    ("kind".to_string(), Type::String),
                    ("referenceId".to_string(), Type::String),
                ],
                Type::Bool,
                Some(Capability::SecurityAuditWrite),
            );
            self.modules.insert(
                mod_name.to_string(),
                ModuleSig {
                    name: mod_name.to_string(),
                    records: sec_records.clone(),
                    functions: sec_functions,
                    topics: sec_topics.clone(),
                },
            );
        }
    }
}

fn insert_fn(
    map: &mut BTreeMap<String, BuiltinFnSig>,
    module: &str,
    name: &str,
    params: Vec<(String, Type)>,
    return_type: Type,
    required_capability: Option<Capability>,
) {
    map.insert(
        name.to_string(),
        BuiltinFnSig {
            module: module.to_string(),
            name: name.to_string(),
            params,
            return_type,
            required_capability,
        },
    );
}

fn resolve_stdlib_type(
    ty: &crate::ast::TypeExpr,
    records: &BTreeMap<String, Vec<(String, Type)>>,
) -> Type {
    match ty {
        crate::ast::TypeExpr::Unit(_) => Type::Unit,
        crate::ast::TypeExpr::Fn { params, ret, .. } => Type::Function(
            params
                .iter()
                .map(|p| resolve_stdlib_type(p, records))
                .collect(),
            Box::new(resolve_stdlib_type(ret, records)),
        ),
        crate::ast::TypeExpr::Named { path, generics, .. } => {
            let name = path.last().map(String::as_str).unwrap_or("");
            match name {
                "Int" => Type::Int,
                "Float" => Type::Float,
                "Bool" => Type::Bool,
                "String" => Type::String,
                "Unit" => Type::Unit,
                "Option" => {
                    let inner = generics
                        .first()
                        .map(|g| resolve_stdlib_type(g, records))
                        .unwrap_or(Type::Unit);
                    Type::Option(Box::new(inner))
                }
                "List" => {
                    let inner = generics
                        .first()
                        .map(|g| resolve_stdlib_type(g, records))
                        .unwrap_or(Type::Unit);
                    Type::List(Box::new(inner))
                }
                "Stream" => {
                    let inner = generics
                        .first()
                        .map(|g| resolve_stdlib_type(g, records))
                        .unwrap_or(Type::Unit);
                    Type::Stream(Box::new(inner))
                }
                other => {
                    if let Some(fields) = records.get(other) {
                        Type::Record(other.to_string(), fields.clone())
                    } else {
                        Type::Named(other.to_string())
                    }
                }
            }
        }
    }
}
