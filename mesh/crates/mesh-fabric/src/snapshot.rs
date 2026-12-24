use std::collections::BTreeMap;

use mesh_core::{compute_track_id, EventEnvelope, PlaybackSnapshot, PlaybackState, Value};

use crate::envelope::{
    TOPIC_MUSIC_CONTROL_CONFIRMED, TOPIC_MUSIC_PLAYBACK_CHANGED, TOPIC_MUSIC_PLAYBACK_STATE,
    TOPIC_MUSIC_POSITION_TICK, TOPIC_MUSIC_SESSION_CHANGED, TOPIC_MUSIC_TRACK_CHANGED,
    TOPIC_WINDOWS_SESSION_CHANGED,
};

/// Returns true if `topic` carries authoritative playback or session state updates.
pub fn is_playback_topic(topic: &str) -> bool {
    matches!(
        topic,
        TOPIC_WINDOWS_SESSION_CHANGED
            | TOPIC_MUSIC_SESSION_CHANGED
            | TOPIC_MUSIC_TRACK_CHANGED
            | TOPIC_MUSIC_PLAYBACK_CHANGED
            | TOPIC_MUSIC_PLAYBACK_STATE
            | TOPIC_MUSIC_POSITION_TICK
            | TOPIC_MUSIC_CONTROL_CONFIRMED
            | "music.snapshot"
            | "playback.snapshot"
    )
}

/// Applies a validated [`EventEnvelope`] onto the authoritative [`PlaybackSnapshot`].
/// Returns `true` if the snapshot was updated.
pub fn apply_event_to_snapshot(
    snapshot: &mut PlaybackSnapshot,
    has_snapshot: &mut bool,
    envelope: &EventEnvelope,
) -> bool {
    if !is_playback_topic(&envelope.topic) {
        return false;
    }

    *has_snapshot = true;
    let prev_track_id = snapshot.track_id.clone();
    let prev_title = snapshot.title.clone();

    if !envelope.source_id.is_empty() {
        snapshot.source_id = envelope.source_id.clone();
    }
    if !envelope.session_id.is_empty() {
        snapshot.session_id = envelope.session_id.clone();
    }
    snapshot.session_epoch = envelope.session_epoch;
    snapshot.sequence = envelope.sequence;
    snapshot.observed_at_mono_ns = envelope.observed_at_mono_ns;
    if envelope.occurred_at_unix_ms > 0 {
        snapshot.updated_at_unix_ms = envelope.occurred_at_unix_ms;
    }

    match &envelope.payload {
        Value::String(s) => {
            if let Some(st) = PlaybackState::from_str(s) {
                snapshot.state = st;
            }
        }
        Value::Bool(playing) => {
            snapshot.state = if *playing {
                PlaybackState::Playing
            } else {
                PlaybackState::Paused
            };
        }
        Value::Record { fields, .. } => {
            apply_record_fields(
                snapshot,
                fields,
                &envelope.topic,
                &prev_track_id,
                &prev_title,
            );
        }
        _ => {}
    }

    true
}

fn apply_record_fields(
    snapshot: &mut PlaybackSnapshot,
    fields: &BTreeMap<String, Value>,
    topic: &str,
    prev_track_id: &str,
    prev_title: &str,
) {
    if let Some(s) = get_str(fields, &["sourceId", "source_id"]) {
        snapshot.source_id = s.to_string();
    }
    if let Some(s) = get_str(fields, &["sessionId", "session_id"]) {
        snapshot.session_id = s.to_string();
    }
    if let Some(v) = get_u64(fields, &["sessionEpoch", "session_epoch"]) {
        snapshot.session_epoch = v;
    }

    let mut explicit_track_id = false;
    let mut updated_track_meta = false;

    if let Some(Value::Record {
        fields: track_fields,
        ..
    }) = fields.get("track")
    {
        if let Some(s) = get_str(track_fields, &["trackId", "track_id", "id"]) {
            snapshot.track_id = s.to_string();
            explicit_track_id = !s.is_empty();
        }
        if let Some(s) = get_str(track_fields, &["title"]) {
            snapshot.title = s.to_string();
            updated_track_meta = true;
        }
        if let Some(s) = get_str(track_fields, &["artist"]) {
            snapshot.artist = s.to_string();
            updated_track_meta = true;
        }
        if let Some(s) = get_str(track_fields, &["album"]) {
            snapshot.album = s.to_string();
            updated_track_meta = true;
        }
        if let Some(s) = get_str(
            track_fields,
            &["artworkPath", "artwork_path", "coverUrl", "cover_url"],
        ) {
            snapshot.artwork_path = s.to_string();
        }
        if let Some(v) = get_u64(track_fields, &["durationMs", "duration_ms"]) {
            snapshot.duration_ms = v;
        }
    }

    if let Some(s) = get_str(fields, &["trackId", "track_id"]) {
        snapshot.track_id = s.to_string();
        explicit_track_id = !s.is_empty();
    }
    if let Some(s) = get_str(fields, &["title"]) {
        snapshot.title = s.to_string();
        updated_track_meta = true;
    }
    if let Some(s) = get_str(fields, &["artist"]) {
        snapshot.artist = s.to_string();
        updated_track_meta = true;
    }
    if let Some(s) = get_str(fields, &["album"]) {
        snapshot.album = s.to_string();
        updated_track_meta = true;
    }
    if let Some(s) = get_str(
        fields,
        &["artworkPath", "artwork_path", "coverUrl", "cover_url"],
    ) {
        snapshot.artwork_path = s.to_string();
    }

    if let Some(st) = get_str(fields, &["state", "playbackState", "playback_state"])
        .and_then(PlaybackState::from_str)
    {
        snapshot.state = st;
    } else if let Some(playing) = get_bool(fields, &["playing", "isPlaying", "is_playing"]) {
        snapshot.state = if playing {
            PlaybackState::Playing
        } else {
            PlaybackState::Paused
        };
    }

    if let Some(v) = get_u64(fields, &["durationMs", "duration_ms"]) {
        snapshot.duration_ms = v;
    }

    let explicit_position = get_u64(fields, &["positionMs", "position_ms"]);
    if let Some(pos) = explicit_position {
        snapshot.position_ms = pos;
    } else if topic == TOPIC_MUSIC_TRACK_CHANGED
        && (snapshot.track_id != prev_track_id || snapshot.title != prev_title)
    {
        snapshot.position_ms = 0;
    }

    if let Some(rate) = get_f64(fields, &["rate", "playbackRate", "playback_rate"]) {
        snapshot.rate = rate;
    }
    if let Some(mono) = get_u64(fields, &["observedAtMonoNs", "observed_at_mono_ns"]) {
        snapshot.observed_at_mono_ns = mono;
    }
    if let Some(unix) = get_u64(fields, &["updatedAtUnixMs", "updated_at_unix_ms"]) {
        snapshot.updated_at_unix_ms = unix;
    }

    if updated_track_meta && !explicit_track_id && !snapshot.title.is_empty() {
        snapshot.track_id = compute_track_id(&snapshot.title, &snapshot.artist, &snapshot.album);
    }
}

fn get_str<'a>(fields: &'a BTreeMap<String, Value>, keys: &[&str]) -> Option<&'a str> {
    for k in keys {
        if let Some(v) = fields.get(*k) {
            if let Some(s) = v.as_str() {
                return Some(s);
            }
            if let Value::Option(Some(inner)) = v {
                if let Some(s) = inner.as_str() {
                    return Some(s);
                }
            }
        }
    }
    None
}

fn get_u64(fields: &BTreeMap<String, Value>, keys: &[&str]) -> Option<u64> {
    for k in keys {
        if let Some(v) = fields.get(*k) {
            match v {
                Value::Int(i) if *i >= 0 => return Some(*i as u64),
                Value::Float(f) if *f >= 0.0 && f.is_finite() => return Some(*f as u64),
                _ => {}
            }
        }
    }
    None
}

fn get_f64(fields: &BTreeMap<String, Value>, keys: &[&str]) -> Option<f64> {
    for k in keys {
        if let Some(v) = fields.get(*k) {
            if let Some(f) = v.as_float() {
                if f.is_finite() {
                    return Some(f);
                }
            }
        }
    }
    None
}

fn get_bool(fields: &BTreeMap<String, Value>, keys: &[&str]) -> Option<bool> {
    for k in keys {
        if let Some(v) = fields.get(*k) {
            if let Some(b) = v.as_bool() {
                return Some(b);
            }
        }
    }
    None
}
