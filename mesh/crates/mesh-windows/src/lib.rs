//! MESH Windows native bridge (`Moodm.Agent` named pipe protocol, simulated multi-session adapter,
//! and authoritative GSMTC source selection).

pub mod adapter;
pub mod pipe;
pub mod selector;
pub mod sim;

pub use adapter::{
    BridgeError, ControlAction, ControlOutcome, MediaBridgeAdapter, PipeMediaAdapter,
};
#[cfg(windows)]
pub use pipe::IsolatedTestPipeServer;
pub use pipe::{
    default_moodm_pipe_name, next_isolated_test_pipe_name, strip_crlf, validate_command,
    ControlReply, DashboardSnapshot, MoodmPipeClient, NamedPipeClient, ObservedMediaSample,
    PipeConfig, PipeError, WireListeningSession,
};
pub use selector::{
    clean_artist_and_album, is_transient_buffering_title, normalize_source_id,
    select_authoritative_session, WindowsSession,
};
pub use sim::{SimSessionAdapter, SimTrack};
