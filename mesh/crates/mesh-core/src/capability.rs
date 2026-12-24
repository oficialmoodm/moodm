use std::fmt;
use std::str::FromStr;

/// Canonical MESH capability identifiers enforced at compile time and VM runtime.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[repr(u16)]
pub enum Capability {
    MediaObserve = 1,
    MediaControl = 2,
    UiOverlay = 3,
    HistoryWrite = 4,
    AnalysisRead = 5,
    LyricsRead = 6,
    IdentityObserve = 7,
    NotificationsSend = 8,
    SecurityAuditWrite = 9,
}

impl Capability {
    pub const ALL: [Capability; 9] = [
        Capability::MediaObserve,
        Capability::MediaControl,
        Capability::UiOverlay,
        Capability::HistoryWrite,
        Capability::AnalysisRead,
        Capability::LyricsRead,
        Capability::IdentityObserve,
        Capability::NotificationsSend,
        Capability::SecurityAuditWrite,
    ];

    pub fn as_str(&self) -> &'static str {
        match self {
            Capability::MediaObserve => "media.observe",
            Capability::MediaControl => "media.control",
            Capability::UiOverlay => "ui.overlay",
            Capability::HistoryWrite => "history.write",
            Capability::AnalysisRead => "analysis.read",
            Capability::LyricsRead => "lyrics.read",
            Capability::IdentityObserve => "identity.events.observe",
            Capability::NotificationsSend => "notifications.send",
            Capability::SecurityAuditWrite => "security.audit.write",
        }
    }

    #[allow(clippy::should_implement_trait)]
    pub fn from_str(s: &str) -> Option<Self> {
        match s {
            "media.observe" => Some(Capability::MediaObserve),
            "media.control" => Some(Capability::MediaControl),
            "ui.overlay" => Some(Capability::UiOverlay),
            "history.write" => Some(Capability::HistoryWrite),
            "analysis.read" => Some(Capability::AnalysisRead),
            "lyrics.read" => Some(Capability::LyricsRead),
            "identity.events.observe" => Some(Capability::IdentityObserve),
            "notifications.send" => Some(Capability::NotificationsSend),
            "security.audit.write" => Some(Capability::SecurityAuditWrite),
            _ => None,
        }
    }

    pub fn id(&self) -> u16 {
        *self as u16
    }

    pub fn from_id(id: u16) -> Option<Self> {
        match id {
            1 => Some(Capability::MediaObserve),
            2 => Some(Capability::MediaControl),
            3 => Some(Capability::UiOverlay),
            4 => Some(Capability::HistoryWrite),
            5 => Some(Capability::AnalysisRead),
            6 => Some(Capability::LyricsRead),
            7 => Some(Capability::IdentityObserve),
            8 => Some(Capability::NotificationsSend),
            9 => Some(Capability::SecurityAuditWrite),
            _ => None,
        }
    }
}

impl FromStr for Capability {
    type Err = String;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        Capability::from_str(s).ok_or_else(|| format!("unknown capability: `{s}`"))
    }
}

impl fmt::Display for Capability {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}
