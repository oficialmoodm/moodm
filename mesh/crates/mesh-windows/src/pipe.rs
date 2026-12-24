use std::collections::BTreeMap;
use std::fmt;
use std::sync::atomic::{AtomicU64, Ordering};

use mesh_core::{compute_track_id, JsonValue, PlaybackSnapshot, PlaybackState};

use crate::selector::{clean_artist_and_album, normalize_source_id, WindowsSession};

static TEST_PIPE_COUNTER: AtomicU64 = AtomicU64::new(1);

/// Default `Moodm.Agent` named pipe path: `\\.\pipe\Moodm-WinUI-MVP-<USERNAME>-v1`.
pub fn default_moodm_pipe_name() -> String {
    let user = std::env::var("USERNAME")
        .or_else(|_| std::env::var("USER"))
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "user".to_string());
    format!(r"\\.\pipe\Moodm-WinUI-MVP-{user}-v1")
}

/// Generates a unique isolated test pipe path (`\\.\pipe\Moodm-Mesh-Test-<pid>-<n>`).
pub fn next_isolated_test_pipe_name() -> String {
    let n = TEST_PIPE_COUNTER.fetch_add(1, Ordering::Relaxed);
    format!(r"\\.\pipe\Moodm-Mesh-Test-{}-{n}", std::process::id())
}

/// Strips trailing `\r\n` and `\n` from a named pipe response line (mitigates Moodm `WIN-001`).
pub fn strip_crlf(line: &str) -> &str {
    line.trim_end_matches(&['\r', '\n'][..])
}

/// Configuration for [`MoodmPipeClient`] and [`NamedPipeClient`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PipeConfig {
    pub pipe_path: String,
    pub timeout_ms: u32,
    pub max_command_len: usize,
}

impl Default for PipeConfig {
    fn default() -> Self {
        Self {
            pipe_path: default_moodm_pipe_name(),
            timeout_ms: 8_000,
            max_command_len: 256,
        }
    }
}

impl PipeConfig {
    pub fn for_pipe(pipe_path: impl Into<String>) -> Self {
        Self {
            pipe_path: pipe_path.into(),
            ..Self::default()
        }
    }

    pub fn with_timeout_ms(mut self, timeout_ms: u32) -> Self {
        self.timeout_ms = timeout_ms;
        self
    }

    pub fn with_max_command_len(mut self, max_command_len: usize) -> Self {
        self.max_command_len = max_command_len;
        self
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PipeError {
    CommandTooLong { len: usize, max: usize },
    EmptyCommand,
    InvalidCommand(String),
    InvalidPipePath(String),
    PipeNotFound(String),
    PipeBusyTimeout(String),
    Io(String),
    Protocol(String),
    RemoteError(String),
    Json(String),
    UnsupportedPlatform,
}

impl fmt::Display for PipeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            PipeError::CommandTooLong { len, max } => {
                write!(f, "pipe command length {len} exceeds maximum {max} chars")
            }
            PipeError::EmptyCommand => write!(f, "pipe command cannot be empty"),
            PipeError::InvalidCommand(msg) => write!(f, "invalid pipe command: {msg}"),
            PipeError::InvalidPipePath(msg) => write!(f, "invalid pipe path: {msg}"),
            PipeError::PipeNotFound(path) => write!(f, "named pipe not found: {path}"),
            PipeError::PipeBusyTimeout(path) => write!(f, "named pipe busy timeout: {path}"),
            PipeError::Io(msg) => write!(f, "pipe I/O error: {msg}"),
            PipeError::Protocol(msg) => write!(f, "pipe protocol error: {msg}"),
            PipeError::RemoteError(msg) => write!(f, "remote Moodm.Agent error: {msg}"),
            PipeError::Json(msg) => write!(f, "pipe JSON parse error: {msg}"),
            PipeError::UnsupportedPlatform => {
                write!(
                    f,
                    "Windows named pipes are only supported on Windows targets"
                )
            }
        }
    }
}

impl std::error::Error for PipeError {}

/// Validates and normalizes an outgoing command before touching the named pipe (fixes `WIN-008`).
pub fn validate_command(command: &str, max_command_len: usize) -> Result<String, PipeError> {
    let trimmed = command.trim_end_matches(&['\r', '\n'][..]);
    if trimmed.trim().is_empty() {
        return Err(PipeError::EmptyCommand);
    }
    if trimmed.contains('\n') || trimmed.contains('\r') {
        return Err(PipeError::InvalidCommand(
            "command must be single-line without embedded CR/LF".to_string(),
        ));
    }
    let char_len = trimmed.encode_utf16().count();
    if char_len > max_command_len {
        return Err(PipeError::CommandTooLong {
            len: char_len,
            max: max_command_len,
        });
    }
    Ok(trimmed.to_string())
}

/// Reply returned by `media:toggle`, `media:next`, and `media:previous`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ControlReply {
    Ok,
    Unavailable,
}

impl ControlReply {
    pub fn parse(raw: &str) -> Result<Self, PipeError> {
        let clean = strip_crlf(raw).trim();
        if clean.eq_ignore_ascii_case("ok") {
            return Ok(ControlReply::Ok);
        }
        if clean.eq_ignore_ascii_case("unavailable") {
            return Ok(ControlReply::Unavailable);
        }
        if let Ok(json) = JsonValue::parse(clean) {
            if let Some(err) = json.get("error").and_then(|v| v.as_str()) {
                return Err(PipeError::RemoteError(err.to_string()));
            }
        }
        Err(PipeError::Protocol(format!(
            "expected `ok` or `unavailable`, got `{clean}`"
        )))
    }
}

/// Wire representation of `Moodm.Core.MediaSample` (`DashboardSnapshot.Observed`).
#[derive(Debug, Clone, PartialEq)]
pub struct ObservedMediaSample {
    pub source: String,
    pub raw_source: String,
    pub session_key: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub state: PlaybackState,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub utc: String,
    pub clock_ms: f64,
    pub artwork_path: Option<String>,
    pub genres: Vec<String>,
    pub track_id: String,
}

impl ObservedMediaSample {
    pub fn from_json(json: &JsonValue, playback_hint: Option<&str>) -> Result<Self, PipeError> {
        if json.as_object().is_none() {
            return Err(PipeError::Json(
                "Observed must be a JSON object".to_string(),
            ));
        }
        let raw_source = json_str(json, "Source").unwrap_or_default();
        let source = normalize_source_id(&raw_source);
        let session_key = json_str(json, "SessionKey")
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| raw_source.clone());
        let title = json_str(json, "Title")
            .unwrap_or_default()
            .trim()
            .to_string();
        let raw_artist = json_str(json, "Artist").unwrap_or_default();
        let raw_album = json_str(json, "Album").unwrap_or_default();
        let (artist, album) = clean_artist_and_album(&raw_artist, &raw_album);

        let state = parse_wire_playback_state(json.get("State"), playback_hint);
        let position_ms = json_u64(json, "PositionMs").unwrap_or(0);
        let duration_ms = json_u64(json, "DurationMs").unwrap_or(0);
        let utc = json_str(json, "Utc").unwrap_or_default();
        let clock_ms = json_f64(json, "ClockMs").unwrap_or(0.0);
        let artwork_path = json_opt_str(json, "ArtworkPath");
        let genres = json_string_array(json, "Genres");
        let track_id = json_str(json, "TrackId")
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| compute_track_id(&title, &artist, &album));

        Ok(Self {
            source,
            raw_source,
            session_key,
            title,
            artist,
            album,
            state,
            position_ms,
            duration_ms,
            utc,
            clock_ms,
            artwork_path,
            genres,
            track_id,
        })
    }

    pub fn to_json(&self) -> JsonValue {
        let mut obj = BTreeMap::new();
        obj.insert(
            "Source".to_string(),
            JsonValue::String(self.raw_source.clone()),
        );
        obj.insert(
            "SessionKey".to_string(),
            JsonValue::String(self.session_key.clone()),
        );
        obj.insert("Title".to_string(), JsonValue::String(self.title.clone()));
        obj.insert("Artist".to_string(), JsonValue::String(self.artist.clone()));
        obj.insert("Album".to_string(), JsonValue::String(self.album.clone()));
        obj.insert(
            "State".to_string(),
            JsonValue::Number(playback_state_to_wire_int(self.state) as f64),
        );
        obj.insert(
            "PositionMs".to_string(),
            JsonValue::Number(self.position_ms as f64),
        );
        obj.insert(
            "DurationMs".to_string(),
            JsonValue::Number(self.duration_ms as f64),
        );
        obj.insert("Utc".to_string(), JsonValue::String(self.utc.clone()));
        obj.insert("ClockMs".to_string(), JsonValue::Number(self.clock_ms));
        obj.insert(
            "ArtworkPath".to_string(),
            match &self.artwork_path {
                Some(p) => JsonValue::String(p.clone()),
                None => JsonValue::Null,
            },
        );
        obj.insert(
            "Genres".to_string(),
            JsonValue::Array(self.genres.iter().cloned().map(JsonValue::String).collect()),
        );
        obj.insert(
            "TrackId".to_string(),
            JsonValue::String(self.track_id.clone()),
        );
        JsonValue::Object(obj)
    }

    pub fn to_windows_session(&self, observed_at_mono_ns: u64) -> WindowsSession {
        WindowsSession::new(
            if self.raw_source.is_empty() {
                &self.source
            } else {
                &self.raw_source
            },
            &self.session_key,
            &self.title,
            &self.artist,
            &self.album,
            self.artwork_path.as_deref().unwrap_or(""),
            self.state,
            self.position_ms,
            self.duration_ms,
            1.0,
            true,
            observed_at_mono_ns,
        )
    }
}

/// Wire representation of `Moodm.Core.ListeningSession`.
#[derive(Debug, Clone, PartialEq)]
pub struct WireListeningSession {
    pub id: String,
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub source: String,
    pub raw_source: String,
    pub started_at: String,
    pub last_observed_at: String,
    pub ended_at: Option<String>,
    pub duration_ms: u64,
    pub listened_ms: f64,
    pub position_start_ms: u64,
    pub position_end_ms: u64,
    pub qualified: bool,
    pub completed: bool,
    pub skipped: bool,
    pub repeat_candidate: bool,
    pub excluded: bool,
    pub end_reason: Option<String>,
    pub artwork_path: Option<String>,
    pub genres: Vec<String>,
}

impl WireListeningSession {
    pub fn from_json(json: &JsonValue) -> Result<Self, PipeError> {
        if json.as_object().is_none() {
            return Err(PipeError::Json(
                "ListeningSession must be a JSON object".to_string(),
            ));
        }
        let raw_source = json_str(json, "Source").unwrap_or_default();
        let source = normalize_source_id(&raw_source);
        let title = json_str(json, "Title")
            .unwrap_or_default()
            .trim()
            .to_string();
        let raw_artist = json_str(json, "Artist").unwrap_or_default();
        let raw_album = json_str(json, "Album").unwrap_or_default();
        let (artist, album) = clean_artist_and_album(&raw_artist, &raw_album);
        let track_id = json_str(json, "TrackId")
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| compute_track_id(&title, &artist, &album));

        Ok(Self {
            id: json_str(json, "Id").unwrap_or_default(),
            track_id,
            title,
            artist,
            album,
            source,
            raw_source,
            started_at: json_str(json, "StartedAt").unwrap_or_default(),
            last_observed_at: json_str(json, "LastObservedAt").unwrap_or_default(),
            ended_at: json_opt_str(json, "EndedAt"),
            duration_ms: json_u64(json, "DurationMs").unwrap_or(0),
            listened_ms: json_f64(json, "ListenedMs").unwrap_or(0.0),
            position_start_ms: json_u64(json, "PositionStartMs").unwrap_or(0),
            position_end_ms: json_u64(json, "PositionEndMs").unwrap_or(0),
            qualified: json_bool(json, "Qualified").unwrap_or(false),
            completed: json_bool(json, "Completed").unwrap_or(false),
            skipped: json_bool(json, "Skipped").unwrap_or(false),
            repeat_candidate: json_bool(json, "RepeatCandidate").unwrap_or(false),
            excluded: json_bool(json, "Excluded").unwrap_or(false),
            end_reason: json_opt_str(json, "EndReason"),
            artwork_path: json_opt_str(json, "ArtworkPath"),
            genres: json_string_array(json, "Genres"),
        })
    }

    pub fn to_json(&self) -> JsonValue {
        let mut obj = BTreeMap::new();
        obj.insert("Id".to_string(), JsonValue::String(self.id.clone()));
        obj.insert(
            "TrackId".to_string(),
            JsonValue::String(self.track_id.clone()),
        );
        obj.insert("Title".to_string(), JsonValue::String(self.title.clone()));
        obj.insert("Artist".to_string(), JsonValue::String(self.artist.clone()));
        obj.insert("Album".to_string(), JsonValue::String(self.album.clone()));
        obj.insert(
            "Source".to_string(),
            JsonValue::String(self.raw_source.clone()),
        );
        obj.insert(
            "StartedAt".to_string(),
            JsonValue::String(self.started_at.clone()),
        );
        obj.insert(
            "LastObservedAt".to_string(),
            JsonValue::String(self.last_observed_at.clone()),
        );
        obj.insert(
            "EndedAt".to_string(),
            match &self.ended_at {
                Some(v) => JsonValue::String(v.clone()),
                None => JsonValue::Null,
            },
        );
        obj.insert(
            "DurationMs".to_string(),
            JsonValue::Number(self.duration_ms as f64),
        );
        obj.insert(
            "ListenedMs".to_string(),
            JsonValue::Number(self.listened_ms),
        );
        obj.insert(
            "PositionStartMs".to_string(),
            JsonValue::Number(self.position_start_ms as f64),
        );
        obj.insert(
            "PositionEndMs".to_string(),
            JsonValue::Number(self.position_end_ms as f64),
        );
        obj.insert("Qualified".to_string(), JsonValue::Bool(self.qualified));
        obj.insert("Completed".to_string(), JsonValue::Bool(self.completed));
        obj.insert("Skipped".to_string(), JsonValue::Bool(self.skipped));
        obj.insert(
            "RepeatCandidate".to_string(),
            JsonValue::Bool(self.repeat_candidate),
        );
        obj.insert("Excluded".to_string(), JsonValue::Bool(self.excluded));
        obj.insert(
            "EndReason".to_string(),
            match &self.end_reason {
                Some(v) => JsonValue::String(v.clone()),
                None => JsonValue::Null,
            },
        );
        obj.insert(
            "ArtworkPath".to_string(),
            match &self.artwork_path {
                Some(v) => JsonValue::String(v.clone()),
                None => JsonValue::Null,
            },
        );
        obj.insert(
            "Genres".to_string(),
            JsonValue::Array(self.genres.iter().cloned().map(JsonValue::String).collect()),
        );
        JsonValue::Object(obj)
    }
}

/// Strongly-typed `Moodm.Core.DashboardSnapshot` parsed from PascalCase JSON.
#[derive(Debug, Clone, PartialEq)]
pub struct DashboardSnapshot {
    pub tracking: bool,
    pub status: String,
    pub playback: String,
    pub playback_state: PlaybackState,
    pub current: Option<WireListeningSession>,
    pub history: Vec<WireListeningSession>,
    pub total_listened_ms: u64,
    pub qualified_plays: u32,
    pub pending_sync: u32,
    pub database_path: String,
    pub observed: Option<ObservedMediaSample>,
}

impl DashboardSnapshot {
    pub fn from_json_str(raw: &str) -> Result<Self, PipeError> {
        let clean = strip_crlf(raw).trim();
        let json = JsonValue::parse(clean).map_err(|e| PipeError::Json(e.to_string()))?;
        if let Some(err) = json.get("error").and_then(|v| v.as_str()) {
            return Err(PipeError::RemoteError(err.to_string()));
        }
        Self::from_json(&json)
    }

    pub fn from_json(json: &JsonValue) -> Result<Self, PipeError> {
        if json.as_object().is_none() {
            return Err(PipeError::Json(
                "DashboardSnapshot must be a JSON object".to_string(),
            ));
        }

        let tracking = json_bool(json, "Tracking").unwrap_or(false);
        let status = json_str(json, "Status").unwrap_or_default();
        let playback = json_str(json, "Playback").unwrap_or_else(|| "Sin sesión".to_string());

        let observed = match json.get("Observed") {
            Some(v) if !v.is_null() => Some(ObservedMediaSample::from_json(v, Some(&playback))?),
            _ => None,
        };

        let playback_state = observed
            .as_ref()
            .map(|o| o.state)
            .or_else(|| PlaybackState::from_str(&playback))
            .unwrap_or(PlaybackState::Stopped);

        let current = match json.get("Current") {
            Some(v) if !v.is_null() => Some(WireListeningSession::from_json(v)?),
            _ => None,
        };

        let mut history = Vec::new();
        if let Some(arr) = json.get("History").and_then(|v| v.as_array()) {
            for item in arr {
                history.push(WireListeningSession::from_json(item)?);
            }
        }

        let total_listened_ms = json_u64(json, "TotalListenedMs").unwrap_or(0);
        let qualified_plays = json_u64(json, "QualifiedPlays").unwrap_or(0) as u32;
        let pending_sync = json_u64(json, "PendingSync").unwrap_or(0) as u32;
        let database_path = json_str(json, "DatabasePath").unwrap_or_default();

        Ok(Self {
            tracking,
            status,
            playback,
            playback_state,
            current,
            history,
            total_listened_ms,
            qualified_plays,
            pending_sync,
            database_path,
            observed,
        })
    }

    pub fn to_json(&self) -> JsonValue {
        let mut obj = BTreeMap::new();
        obj.insert("Tracking".to_string(), JsonValue::Bool(self.tracking));
        obj.insert("Status".to_string(), JsonValue::String(self.status.clone()));
        obj.insert(
            "Playback".to_string(),
            JsonValue::String(self.playback.clone()),
        );
        obj.insert(
            "Current".to_string(),
            match &self.current {
                Some(c) => c.to_json(),
                None => JsonValue::Null,
            },
        );
        obj.insert(
            "History".to_string(),
            JsonValue::Array(
                self.history
                    .iter()
                    .map(WireListeningSession::to_json)
                    .collect(),
            ),
        );
        obj.insert(
            "TotalListenedMs".to_string(),
            JsonValue::Number(self.total_listened_ms as f64),
        );
        obj.insert(
            "QualifiedPlays".to_string(),
            JsonValue::Number(self.qualified_plays as f64),
        );
        obj.insert(
            "PendingSync".to_string(),
            JsonValue::Number(self.pending_sync as f64),
        );
        obj.insert(
            "DatabasePath".to_string(),
            JsonValue::String(self.database_path.clone()),
        );
        obj.insert(
            "Observed".to_string(),
            match &self.observed {
                Some(o) => o.to_json(),
                None => JsonValue::Null,
            },
        );
        JsonValue::Object(obj)
    }

    pub fn to_windows_session(&self, observed_at_mono_ns: u64) -> Option<WindowsSession> {
        if let Some(obs) = &self.observed {
            return Some(obs.to_windows_session(observed_at_mono_ns));
        }
        self.current.as_ref().map(|cur| {
            WindowsSession::new(
                if cur.raw_source.is_empty() {
                    &cur.source
                } else {
                    &cur.raw_source
                },
                &cur.id,
                &cur.title,
                &cur.artist,
                &cur.album,
                cur.artwork_path.as_deref().unwrap_or(""),
                self.playback_state,
                cur.position_end_ms,
                cur.duration_ms,
                1.0,
                true,
                observed_at_mono_ns,
            )
        })
    }

    pub fn to_playback_snapshot(
        &self,
        session_epoch: u64,
        sequence: u64,
        observed_at_mono_ns: u64,
        updated_at_unix_ms: u64,
    ) -> Option<PlaybackSnapshot> {
        self.to_windows_session(observed_at_mono_ns)
            .map(|ws| ws.to_playback_snapshot(session_epoch, sequence, updated_at_unix_ms))
    }
}

fn playback_state_to_wire_int(state: PlaybackState) -> i64 {
    match state {
        PlaybackState::Stopped => 0,
        PlaybackState::Paused => 1,
        PlaybackState::Playing => 2,
    }
}

fn parse_wire_playback_state(
    state_val: Option<&JsonValue>,
    playback_hint: Option<&str>,
) -> PlaybackState {
    if let Some(v) = state_val {
        if let Some(n) = v.as_i64() {
            match n {
                0 => return PlaybackState::Stopped,
                1 => return PlaybackState::Paused,
                2 => return PlaybackState::Playing,
                _ => {}
            }
        }
        if let Some(s) = v.as_str() {
            if let Some(st) = PlaybackState::from_str(s) {
                return st;
            }
        }
    }
    if let Some(hint) = playback_hint {
        if let Some(st) = PlaybackState::from_str(hint) {
            return st;
        }
    }
    PlaybackState::Stopped
}

fn json_str(v: &JsonValue, key: &str) -> Option<String> {
    v.get(key)
        .and_then(|val| val.as_str())
        .map(ToString::to_string)
}

fn json_opt_str(v: &JsonValue, key: &str) -> Option<String> {
    v.get(key).and_then(|val| {
        if val.is_null() {
            None
        } else {
            val.as_str()
                .map(ToString::to_string)
                .filter(|s| !s.is_empty())
        }
    })
}

fn json_bool(v: &JsonValue, key: &str) -> Option<bool> {
    v.get(key).and_then(|val| val.as_bool())
}

fn json_u64(v: &JsonValue, key: &str) -> Option<u64> {
    v.get(key).and_then(|val| val.as_u64())
}

fn json_f64(v: &JsonValue, key: &str) -> Option<f64> {
    v.get(key).and_then(|val| val.as_f64())
}

fn json_string_array(v: &JsonValue, key: &str) -> Vec<String> {
    v.get(key)
        .and_then(|val| val.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| item.as_str().map(ToString::to_string))
                .collect()
        })
        .unwrap_or_default()
}

#[cfg(windows)]
mod win32 {
    use std::ffi::c_void;

    pub type Handle = *mut c_void;
    pub const INVALID_HANDLE_VALUE: Handle = -1isize as Handle;

    pub const GENERIC_READ: u32 = 0x8000_0000;
    pub const GENERIC_WRITE: u32 = 0x4000_0000;
    pub const OPEN_EXISTING: u32 = 3;
    pub const FILE_ATTRIBUTE_NORMAL: u32 = 0x0000_0080;
    pub const FILE_FLAG_FIRST_PIPE_INSTANCE: u32 = 0x0008_0000;
    pub const SECURITY_SQOS_PRESENT: u32 = 0x0010_0000;
    pub const SECURITY_ANONYMOUS: u32 = 0x0000_0000;

    pub const PIPE_ACCESS_DUPLEX: u32 = 0x0000_0003;
    pub const PIPE_TYPE_BYTE: u32 = 0x0000_0000;
    pub const PIPE_READMODE_BYTE: u32 = 0x0000_0000;
    pub const PIPE_WAIT: u32 = 0x0000_0000;
    pub const PIPE_REJECT_REMOTE_CLIENTS: u32 = 0x0000_0008;

    pub const ERROR_FILE_NOT_FOUND: u32 = 2;
    pub const ERROR_BROKEN_PIPE: u32 = 109;
    pub const ERROR_SEM_TIMEOUT: u32 = 121;
    pub const ERROR_PIPE_BUSY: u32 = 231;
    pub const ERROR_NO_DATA: u32 = 232;
    pub const ERROR_PIPE_CONNECTED: u32 = 535;

    #[link(name = "kernel32")]
    extern "system" {
        pub fn CreateFileW(
            lpFileName: *const u16,
            dwDesiredAccess: u32,
            dwShareMode: u32,
            lpSecurityAttributes: *mut c_void,
            dwCreationDisposition: u32,
            dwFlagsAndAttributes: u32,
            hTemplateFile: Handle,
        ) -> Handle;

        pub fn WaitNamedPipeW(lpNamedPipeName: *const u16, nTimeOut: u32) -> i32;

        pub fn CreateNamedPipeW(
            lpName: *const u16,
            dwOpenMode: u32,
            dwPipeMode: u32,
            nMaxInstances: u32,
            nOutBufferSize: u32,
            nInBufferSize: u32,
            nDefaultTimeOut: u32,
            lpSecurityAttributes: *mut c_void,
        ) -> Handle;

        pub fn ConnectNamedPipe(hNamedPipe: Handle, lpOverlapped: *mut c_void) -> i32;
        pub fn DisconnectNamedPipe(hNamedPipe: Handle) -> i32;

        pub fn ReadFile(
            hFile: Handle,
            lpBuffer: *mut u8,
            nNumberOfBytesToRead: u32,
            lpNumberOfBytesRead: *mut u32,
            lpOverlapped: *mut c_void,
        ) -> i32;

        pub fn WriteFile(
            hFile: Handle,
            lpBuffer: *const u8,
            nNumberOfBytesToWrite: u32,
            lpNumberOfBytesWritten: *mut u32,
            lpOverlapped: *mut c_void,
        ) -> i32;

        pub fn PeekNamedPipe(
            hNamedPipe: Handle,
            lpBuffer: *mut u8,
            nBufferSize: u32,
            lpBytesRead: *mut u32,
            lpTotalBytesAvail: *mut u32,
            lpBytesLeftThisMessage: *mut u32,
        ) -> i32;

        pub fn FlushFileBuffers(hFile: Handle) -> i32;
        pub fn CloseHandle(hObject: Handle) -> i32;
        pub fn GetLastError() -> u32;
    }

    pub fn to_wide_nul(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    pub struct OwnedHandle(pub Handle);

    // SAFETY: Windows kernel pipe handles are safe to send across threads.
    unsafe impl Send for OwnedHandle {}

    impl Drop for OwnedHandle {
        fn drop(&mut self) {
            if !self.0.is_null() && self.0 != INVALID_HANDLE_VALUE {
                // SAFETY: `self.0` is an owned Win32 HANDLE opened via CreateFileW/CreateNamedPipeW.
                unsafe {
                    CloseHandle(self.0);
                }
            }
        }
    }
}

/// Low-level Windows named-pipe client using `CreateFileW`, `WaitNamedPipeW`, `ReadFile`, and `WriteFile`.
#[derive(Debug, Clone)]
pub struct NamedPipeClient {
    config: PipeConfig,
}

impl NamedPipeClient {
    pub fn new(config: PipeConfig) -> Self {
        Self { config }
    }

    pub fn config(&self) -> &PipeConfig {
        &self.config
    }

    /// Sends one UTF-8 line (`<command>\n`) and returns the response line with trailing `\r\n` / `\n` stripped.
    pub fn roundtrip_line(&self, command: &str) -> Result<String, PipeError> {
        let valid_cmd = validate_command(command, self.config.max_command_len)?;
        self.roundtrip_line_platform(&valid_cmd)
    }

    #[cfg(not(windows))]
    fn roundtrip_line_platform(&self, _valid_cmd: &str) -> Result<String, PipeError> {
        Err(PipeError::UnsupportedPlatform)
    }

    #[cfg(windows)]
    fn roundtrip_line_platform(&self, valid_cmd: &str) -> Result<String, PipeError> {
        use std::time::{Duration, Instant};
        use win32::*;

        if !self.config.pipe_path.starts_with(r"\\.\pipe\") {
            return Err(PipeError::InvalidPipePath(self.config.pipe_path.clone()));
        }

        let wide_path = to_wide_nul(&self.config.pipe_path);
        let timeout = Duration::from_millis(self.config.timeout_ms as u64);
        let start = Instant::now();

        let handle = loop {
            // SAFETY: `wide_path` is NUL-terminated UTF-16 and valid for the call duration.
            let h = unsafe {
                CreateFileW(
                    wide_path.as_ptr(),
                    GENERIC_READ | GENERIC_WRITE,
                    0,
                    std::ptr::null_mut(),
                    OPEN_EXISTING,
                    FILE_ATTRIBUTE_NORMAL | SECURITY_SQOS_PRESENT | SECURITY_ANONYMOUS,
                    std::ptr::null_mut(),
                )
            };
            if h != INVALID_HANDLE_VALUE {
                break OwnedHandle(h);
            }

            // SAFETY: Thread-local Win32 last-error code.
            let err = unsafe { GetLastError() };
            match err {
                ERROR_PIPE_BUSY => {
                    let elapsed = start.elapsed();
                    if elapsed >= timeout {
                        return Err(PipeError::PipeBusyTimeout(self.config.pipe_path.clone()));
                    }
                    let remaining_ms =
                        (timeout - elapsed).as_millis().clamp(1, u32::MAX as u128) as u32;
                    // SAFETY: `wide_path` is NUL-terminated UTF-16.
                    let ok = unsafe { WaitNamedPipeW(wide_path.as_ptr(), remaining_ms) };
                    if ok == 0 {
                        // SAFETY: Thread-local Win32 last-error code.
                        let wait_err = unsafe { GetLastError() };
                        if wait_err == ERROR_SEM_TIMEOUT || start.elapsed() >= timeout {
                            return Err(PipeError::PipeBusyTimeout(self.config.pipe_path.clone()));
                        }
                        if wait_err == ERROR_FILE_NOT_FOUND {
                            return Err(PipeError::PipeNotFound(self.config.pipe_path.clone()));
                        }
                        std::thread::sleep(Duration::from_millis(2));
                    }
                }
                ERROR_FILE_NOT_FOUND => {
                    return Err(PipeError::PipeNotFound(self.config.pipe_path.clone()));
                }
                _ => {
                    return Err(PipeError::Io(format!(
                        "CreateFileW failed for `{}` with Win32 error {err}",
                        self.config.pipe_path
                    )));
                }
            }
        };

        let mut payload = valid_cmd.as_bytes().to_vec();
        payload.push(b'\n');
        write_all_handle(handle.0, &payload)?;

        let line_bytes = read_line_with_timeout(handle.0, timeout)?;
        let line = String::from_utf8(line_bytes)
            .map_err(|e| PipeError::Protocol(format!("invalid UTF-8 pipe response: {e}")))?;
        Ok(strip_crlf(&line).to_string())
    }
}

#[cfg(windows)]
fn write_all_handle(handle: win32::Handle, data: &[u8]) -> Result<(), PipeError> {
    let mut offset = 0usize;
    while offset < data.len() {
        let mut written: u32 = 0;
        let chunk = &data[offset..];
        let to_write = chunk.len().min(u32::MAX as usize) as u32;
        // SAFETY: `handle` is open and `chunk` is valid for `to_write` bytes.
        let ok = unsafe {
            win32::WriteFile(
                handle,
                chunk.as_ptr(),
                to_write,
                &mut written,
                std::ptr::null_mut(),
            )
        };
        if ok == 0 {
            // SAFETY: Thread-local Win32 last-error code.
            let err = unsafe { win32::GetLastError() };
            return Err(PipeError::Io(format!(
                "WriteFile failed with Win32 error {err}"
            )));
        }
        if written == 0 {
            return Err(PipeError::Io("WriteFile wrote 0 bytes".to_string()));
        }
        offset += written as usize;
    }
    Ok(())
}

#[cfg(windows)]
fn read_line_with_timeout(
    handle: win32::Handle,
    timeout: std::time::Duration,
) -> Result<Vec<u8>, PipeError> {
    use std::time::{Duration, Instant};
    use win32::*;

    const MAX_RESPONSE_BYTES: usize = 16 * 1024 * 1024;
    let start = Instant::now();
    let mut out = Vec::with_capacity(256);
    let mut buf = [0u8; 4096];
    let mut empty_polls: u32 = 0;

    loop {
        if start.elapsed() >= timeout {
            return Err(PipeError::Io(
                "timed out waiting for pipe response".to_string(),
            ));
        }
        let mut avail: u32 = 0;
        // SAFETY: `handle` is open and output pointers are valid stack locals.
        let peek_ok = unsafe {
            PeekNamedPipe(
                handle,
                std::ptr::null_mut(),
                0,
                std::ptr::null_mut(),
                &mut avail,
                std::ptr::null_mut(),
            )
        };
        if peek_ok == 0 {
            // SAFETY: Thread-local Win32 last-error code.
            let err = unsafe { GetLastError() };
            if err == ERROR_BROKEN_PIPE || err == ERROR_NO_DATA {
                if out.ends_with(b"\n") {
                    return Ok(out);
                }
                return Err(PipeError::Protocol(
                    "incomplete pipe response (EOF before newline)".to_string(),
                ));
            }
            return Err(PipeError::Io(format!(
                "PeekNamedPipe failed with Win32 error {err}"
            )));
        }

        if avail == 0 {
            if start.elapsed() >= timeout {
                return Err(PipeError::Io(
                    "timed out waiting for pipe response".to_string(),
                ));
            }
            empty_polls = empty_polls.saturating_add(1);
            if empty_polls <= 32 {
                std::thread::yield_now();
            } else {
                std::thread::sleep(Duration::from_millis(1));
            }
            continue;
        }
        empty_polls = 0;

        let to_read = (avail as usize).min(buf.len()) as u32;
        let mut read_len: u32 = 0;
        // SAFETY: `handle` is open and `buf` has length `>= to_read`.
        let read_ok = unsafe {
            ReadFile(
                handle,
                buf.as_mut_ptr(),
                to_read,
                &mut read_len,
                std::ptr::null_mut(),
            )
        };
        if read_ok == 0 {
            // SAFETY: Thread-local Win32 last-error code.
            let err = unsafe { GetLastError() };
            if err == ERROR_BROKEN_PIPE && out.ends_with(b"\n") {
                return Ok(out);
            }
            return Err(PipeError::Io(format!(
                "ReadFile failed with Win32 error {err}"
            )));
        }
        if read_len == 0 {
            return Err(PipeError::Protocol(
                "incomplete pipe response (0-byte read)".to_string(),
            ));
        }

        let chunk = &buf[..read_len as usize];
        if let Some(nl_idx) = chunk.iter().position(|&b| b == b'\n') {
            if out.len() + nl_idx + 1 > MAX_RESPONSE_BYTES {
                return Err(PipeError::Protocol(
                    "pipe response exceeded size limit".to_string(),
                ));
            }
            out.extend_from_slice(&chunk[..=nl_idx]);
            return Ok(out);
        }

        if out.len() + chunk.len() > MAX_RESPONSE_BYTES {
            return Err(PipeError::Protocol(
                "pipe response exceeded size limit".to_string(),
            ));
        }
        out.extend_from_slice(chunk);
    }
}

/// High-level client speaking Moodm's `Moodm.Agent` named pipe protocol.
#[derive(Debug, Clone)]
pub struct MoodmPipeClient {
    client: NamedPipeClient,
}

impl MoodmPipeClient {
    pub fn new(config: PipeConfig) -> Self {
        Self {
            client: NamedPipeClient::new(config),
        }
    }

    pub fn config(&self) -> &PipeConfig {
        self.client.config()
    }

    pub fn send_raw(&self, command: &str) -> Result<String, PipeError> {
        self.client.roundtrip_line(command)
    }

    pub fn status(&self) -> Result<DashboardSnapshot, PipeError> {
        let raw = self.send_raw("status")?;
        DashboardSnapshot::from_json_str(&raw)
    }

    pub fn media_toggle(&self) -> Result<ControlReply, PipeError> {
        let raw = self.send_raw("media:toggle")?;
        ControlReply::parse(&raw)
    }

    pub fn media_next(&self) -> Result<ControlReply, PipeError> {
        let raw = self.send_raw("media:next")?;
        ControlReply::parse(&raw)
    }

    pub fn media_previous(&self) -> Result<ControlReply, PipeError> {
        let raw = self.send_raw("media:previous")?;
        ControlReply::parse(&raw)
    }

    pub fn pause_tracking(&self) -> Result<DashboardSnapshot, PipeError> {
        let raw = self.send_raw("pause-tracking")?;
        DashboardSnapshot::from_json_str(&raw)
    }

    pub fn resume_tracking(&self) -> Result<DashboardSnapshot, PipeError> {
        let raw = self.send_raw("resume-tracking")?;
        DashboardSnapshot::from_json_str(&raw)
    }
}

/// Isolated in-process test named pipe server simulating `Moodm.Agent`'s CRLF wire framing.
/// Uses `\\.\pipe\Moodm-Mesh-Test-*` so tests never touch `%LOCALAPPDATA%\Moodm\WindowsMvp\moodm.db`.
#[cfg(windows)]
pub struct IsolatedTestPipeServer {
    pipe_path: String,
    stop: std::sync::Arc<std::sync::atomic::AtomicBool>,
    handle: Option<std::thread::JoinHandle<()>>,
}

#[cfg(windows)]
impl IsolatedTestPipeServer {
    /// Starts an isolated single-instance named pipe server responding with `<response>\r\n` lines.
    pub fn spawn<F>(pipe_path: impl Into<String>, mut handler: F) -> Result<Self, PipeError>
    where
        F: FnMut(&str) -> String + Send + 'static,
    {
        use std::sync::atomic::{AtomicBool, Ordering as AtomicOrdering};
        use std::sync::{mpsc, Arc};
        use win32::*;

        let pipe_path = pipe_path.into();
        if !pipe_path.starts_with(r"\\.\pipe\Moodm-Mesh-Test-") {
            return Err(PipeError::InvalidPipePath(format!(
                "isolated test pipe must start with `\\\\.\\pipe\\Moodm-Mesh-Test-`, got `{pipe_path}`"
            )));
        }

        let wide_path = to_wide_nul(&pipe_path);
        // SAFETY: `wide_path` is a NUL-terminated UTF-16 pipe name.
        let pipe_handle = unsafe {
            CreateNamedPipeW(
                wide_path.as_ptr(),
                PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
                PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
                1,
                65_536,
                65_536,
                5_000,
                std::ptr::null_mut(),
            )
        };
        if pipe_handle == INVALID_HANDLE_VALUE {
            // SAFETY: Thread-local Win32 last-error code.
            let err = unsafe { GetLastError() };
            return Err(PipeError::Io(format!(
                "CreateNamedPipeW failed for `{pipe_path}` with Win32 error {err}"
            )));
        }

        let stop = Arc::new(AtomicBool::new(false));
        let stop_thread = Arc::clone(&stop);
        let (ready_tx, ready_rx) = mpsc::channel();

        let owned_pipe = OwnedHandle(pipe_handle);
        let join = std::thread::spawn(move || {
            let owned = owned_pipe;
            let _ = ready_tx.send(());

            while !stop_thread.load(AtomicOrdering::SeqCst) {
                // SAFETY: `owned.0` is a valid named pipe handle.
                let connected = unsafe { ConnectNamedPipe(owned.0, std::ptr::null_mut()) };
                // SAFETY: Thread-local Win32 last-error code.
                let conn_err = unsafe { GetLastError() };
                if connected == 0 && conn_err != ERROR_PIPE_CONNECTED {
                    break;
                }
                if stop_thread.load(AtomicOrdering::SeqCst) {
                    // SAFETY: `owned.0` is connected.
                    unsafe {
                        DisconnectNamedPipe(owned.0);
                    }
                    break;
                }

                if let Ok(req_bytes) = read_server_line(owned.0) {
                    let req = String::from_utf8_lossy(&req_bytes);
                    let cmd = strip_crlf(&req);
                    let reply = handler(cmd);
                    let mut wire = reply.into_bytes();
                    if !wire.ends_with(b"\r\n") {
                        wire.extend_from_slice(b"\r\n");
                    }
                    let _ = write_all_handle(owned.0, &wire);
                    // SAFETY: `owned.0` is connected.
                    unsafe {
                        FlushFileBuffers(owned.0);
                    }
                }
                // SAFETY: `owned.0` is connected.
                unsafe {
                    DisconnectNamedPipe(owned.0);
                }
            }
        });

        let _ = ready_rx.recv();

        Ok(Self {
            pipe_path,
            stop,
            handle: Some(join),
        })
    }

    pub fn pipe_path(&self) -> &str {
        &self.pipe_path
    }

    pub fn shutdown(&mut self) {
        use std::sync::atomic::Ordering as AtomicOrdering;
        use win32::*;

        if self.stop.swap(true, AtomicOrdering::SeqCst) {
            return;
        }

        // Unblock ConnectNamedPipe if server thread is waiting for a client.
        let wide_path = to_wide_nul(&self.pipe_path);
        // SAFETY: `wide_path` is a NUL-terminated UTF-16 pipe name.
        let h = unsafe {
            CreateFileW(
                wide_path.as_ptr(),
                GENERIC_READ | GENERIC_WRITE,
                0,
                std::ptr::null_mut(),
                OPEN_EXISTING,
                FILE_ATTRIBUTE_NORMAL,
                std::ptr::null_mut(),
            )
        };
        if h != INVALID_HANDLE_VALUE {
            // SAFETY: `h` was just opened by CreateFileW.
            unsafe {
                CloseHandle(h);
            }
        }

        if let Some(join) = self.handle.take() {
            let _ = join.join();
        }
    }
}

#[cfg(windows)]
impl Drop for IsolatedTestPipeServer {
    fn drop(&mut self) {
        self.shutdown();
    }
}

#[cfg(windows)]
fn read_server_line(handle: win32::Handle) -> Result<Vec<u8>, PipeError> {
    use win32::*;

    let mut out = Vec::with_capacity(128);
    let mut byte = [0u8; 1];
    loop {
        let mut read_len: u32 = 0;
        // SAFETY: `handle` is connected and `byte` is 1 byte.
        let ok = unsafe {
            ReadFile(
                handle,
                byte.as_mut_ptr(),
                1,
                &mut read_len,
                std::ptr::null_mut(),
            )
        };
        if ok == 0 || read_len == 0 {
            if out.is_empty() {
                return Err(PipeError::Io(
                    "client disconnected before sending command".to_string(),
                ));
            }
            return Ok(out);
        }
        out.push(byte[0]);
        if byte[0] == b'\n' || out.len() >= 4096 {
            return Ok(out);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_dashboard_snapshot() -> DashboardSnapshot {
        let obs = ObservedMediaSample {
            source: "Spotify".to_string(),
            raw_source: "Spotify.exe".to_string(),
            session_key: "Spotify.exe".to_string(),
            title: "Midnight City".to_string(),
            artist: "M83 — Hurry Up, We're Dreaming".to_string(),
            album: "".to_string(),
            state: PlaybackState::Playing,
            position_ms: 45_000,
            duration_ms: 243_000,
            utc: "2026-11-23T20:00:00.0000000+00:00".to_string(),
            clock_ms: 12345.6,
            artwork_path: None,
            genres: vec!["Synthpop".to_string()],
            track_id: compute_track_id("Midnight City", "M83", "Hurry Up, We're Dreaming"),
        };
        DashboardSnapshot {
            tracking: true,
            status: "Detectando · guardado local".to_string(),
            playback: "Playing".to_string(),
            playback_state: PlaybackState::Playing,
            current: None,
            history: vec![],
            total_listened_ms: 95_000,
            qualified_plays: 2,
            pending_sync: 1,
            database_path: r"C:\isolated\test\moodm.db".to_string(),
            observed: Some(obs),
        }
    }

    #[test]
    fn default_pipe_name_and_crlf_stripping() {
        let name = default_moodm_pipe_name();
        assert!(name.starts_with(r"\\.\pipe\Moodm-WinUI-MVP-"));
        assert!(name.ends_with("-v1"));
        assert_eq!(strip_crlf("ok\r\n"), "ok");
        assert_eq!(strip_crlf("unavailable\n"), "unavailable");
        assert_eq!(strip_crlf("{\"a\":1}\r\n"), "{\"a\":1}");
    }

    #[test]
    fn rejects_commands_over_256_chars_before_sending() {
        let too_long = "a".repeat(257);
        let client = MoodmPipeClient::new(PipeConfig::for_pipe(next_isolated_test_pipe_name()));
        let err = client.send_raw(&too_long).unwrap_err();
        assert!(matches!(
            err,
            PipeError::CommandTooLong { len: 257, max: 256 }
        ));
    }

    #[test]
    fn parses_pascal_case_dashboard_snapshot_with_numeric_state_and_packed_artist() {
        let raw = r#"{
            "Tracking": true,
            "Status": "Detectando · guardado local",
            "Playback": "Playing",
            "Current": null,
            "History": [],
            "TotalListenedMs": 120000,
            "QualifiedPlays": 3,
            "PendingSync": 0,
            "DatabasePath": "C:\\temp\\test.db",
            "Observed": {
                "Source": "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App",
                "SessionKey": "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App",
                "Title": "Nights",
                "Artist": "Frank Ocean — Blonde",
                "Album": "",
                "State": 2,
                "PositionMs": 60000,
                "DurationMs": 307000,
                "Utc": "2026-11-23T20:00:00Z",
                "ClockMs": 1000.0,
                "ArtworkPath": null,
                "Genres": ["R&B"]
            }
        }"#;
        let snap = DashboardSnapshot::from_json_str(&format!("{raw}\r\n")).expect("valid snapshot");
        assert!(snap.tracking);
        assert_eq!(snap.playback_state, PlaybackState::Playing);
        let obs = snap.observed.as_ref().expect("observed sample");
        assert_eq!(obs.source, "Apple Music");
        assert_eq!(obs.artist, "Frank Ocean");
        assert_eq!(obs.album, "Blonde");
        assert_eq!(obs.state, PlaybackState::Playing);
        assert_eq!(obs.track_id.len(), 64);
    }

    #[cfg(windows)]
    #[test]
    fn isolated_named_pipe_roundtrip_handles_crlf_status_and_controls() {
        let pipe_name = next_isolated_test_pipe_name();
        let snapshot_json = sample_dashboard_snapshot().to_json().to_json_string();

        let mut server = IsolatedTestPipeServer::spawn(pipe_name.clone(), move |cmd| match cmd {
            "status" => snapshot_json.clone(),
            "media:toggle" => "ok".to_string(),
            "media:next" => "unavailable".to_string(),
            "media:previous" => "ok".to_string(),
            "pause-tracking" => {
                let mut s = sample_dashboard_snapshot();
                s.tracking = false;
                s.status = "Seguimiento pausado".to_string();
                s.to_json().to_json_string()
            }
            "resume-tracking" => {
                let mut s = sample_dashboard_snapshot();
                s.tracking = true;
                s.to_json().to_json_string()
            }
            other => format!(r#"{{"error":"Unknown command: {other}"}}"#),
        })
        .expect("isolated test pipe server starts");

        let client = MoodmPipeClient::new(PipeConfig::for_pipe(&pipe_name).with_timeout_ms(3_000));

        assert_eq!(client.media_toggle().unwrap(), ControlReply::Ok);
        assert_eq!(client.media_next().unwrap(), ControlReply::Unavailable);
        assert_eq!(client.media_previous().unwrap(), ControlReply::Ok);

        let snap = client.status().expect("status succeeds");
        assert!(snap.tracking);
        assert_eq!(snap.playback_state, PlaybackState::Playing);
        let obs = snap.observed.expect("observed present");
        assert_eq!(obs.source, "Spotify");
        assert_eq!(obs.artist, "M83");
        assert_eq!(obs.album, "Hurry Up, We're Dreaming");

        let paused = client.pause_tracking().expect("pause tracking succeeds");
        assert!(!paused.tracking);
        let resumed = client.resume_tracking().expect("resume tracking succeeds");
        assert!(resumed.tracking);

        let err = client.status();
        assert!(err.is_ok());

        server.shutdown();
    }

    #[cfg(windows)]
    #[test]
    fn missing_pipe_returns_pipe_not_found() {
        let pipe_name = next_isolated_test_pipe_name();
        let client = MoodmPipeClient::new(PipeConfig::for_pipe(pipe_name).with_timeout_ms(500));
        let err = client.status().unwrap_err();
        assert!(matches!(err, PipeError::PipeNotFound(_)));
    }

    #[test]
    fn rejects_empty_and_multiline_commands_and_parses_observed_states_0_1_2() {
        assert!(matches!(
            validate_command("   ", 256),
            Err(PipeError::EmptyCommand)
        ));
        assert!(matches!(
            validate_command("status\nmedia:toggle", 256),
            Err(PipeError::InvalidCommand(_))
        ));

        for (code, expected) in [
            (0, PlaybackState::Stopped),
            (1, PlaybackState::Paused),
            (2, PlaybackState::Playing),
        ] {
            let raw = format!(
                r#"{{"Tracking":true,"Status":"ok","Playback":"Sin sesión","Observed":{{"Source":"chrome.exe","Title":"T","Artist":"A","Album":"","State":{code}}}}}"#
            );
            let snap = DashboardSnapshot::from_json_str(&raw).unwrap();
            assert_eq!(snap.observed.as_ref().unwrap().state, expected);
            assert_eq!(snap.playback_state, expected);
        }

        // Fallback to Playback string if Observed.State is missing
        let fallback_raw = r#"{"Tracking":true,"Status":"ok","Playback":"Paused","Observed":{"Source":"Moodm","Title":"T","Artist":"A","Album":""}}"#;
        let snap = DashboardSnapshot::from_json_str(fallback_raw).unwrap();
        assert_eq!(snap.playback_state, PlaybackState::Paused);
    }
}
