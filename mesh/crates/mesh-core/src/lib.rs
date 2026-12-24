//! Core types, diagnostics, capability model, event envelopes, JSON codec, and SHA-256 for MOODM MESH.

pub mod capability;
pub mod event;
pub mod json;
pub mod sha256;
pub mod span;
pub mod types;

pub use capability::Capability;
pub use event::{
    is_authoritative_host_only_topic, EventEnvelope, PlaybackSnapshot, PlaybackState, Priority,
    AUTHORITATIVE_IDENTITY_TOPICS,
};
pub use json::{JsonError, JsonValue};
pub use sha256::{compute_track_id, sha256_bytes, sha256_hex, sha256_hex_upper, Sha256};
pub use span::{Diagnostic, Severity, Span};
pub use types::{drop_value_safely, Type, Value};

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    #[test]
    fn capability_roundtrip_and_ids() {
        for cap in Capability::ALL {
            let s = cap.as_str();
            assert_eq!(Capability::from_str(s), Some(cap));
            let id = cap.id();
            assert_eq!(Capability::from_id(id), Some(cap));
            assert_eq!(cap.to_string(), s);
        }
        assert_eq!(Capability::from_str("network.fetch"), None);
        assert_eq!(Capability::from_id(0), None);
        assert_eq!(Capability::from_id(99), None);
    }

    #[test]
    fn span_merge_and_diagnostic_display() {
        let s1 = Span::new("test.mesh", 10, 15, 2, 3);
        let s2 = Span::new("test.mesh", 20, 28, 2, 13);
        let merged = s1.merge(&s2);
        assert_eq!(merged.start, 10);
        assert_eq!(merged.end, 28);
        assert_eq!(merged.line, 2);
        assert_eq!(merged.col, 3);

        let diag = Diagnostic::error("E2001", "undeclared capability `media.control`", s1)
            .with_hint("add `capability media.control` at top of module");
        let text = diag.to_string();
        assert!(text.contains("error[E2001]: undeclared capability `media.control`"));
        assert!(text.contains("test.mesh:2:3"));
        assert!(text.contains("hint: add `capability media.control`"));
    }

    #[test]
    fn value_structural_equality_and_json_roundtrip() {
        let mut fields = BTreeMap::new();
        fields.insert(
            "title".to_string(),
            Value::String("Midnight City".to_string()),
        );
        fields.insert("durationMs".to_string(), Value::Int(243_000));
        fields.insert("playing".to_string(), Value::Bool(true));
        fields.insert("rating".to_string(), Value::Float(4.5));
        fields.insert(
            "tag".to_string(),
            Value::some(Value::String("synth".to_string())),
        );

        let rec = Value::record("Track", fields);
        let rec2 = rec.clone();
        assert_eq!(rec, rec2);

        let json = rec.to_json();
        let encoded = json.to_json_string();
        let decoded = JsonValue::parse(&encoded).expect("valid json");
        let back = Value::from_json(&decoded);
        assert_eq!(
            back.get_field("title"),
            Some(&Value::String("Midnight City".to_string()))
        );
        assert_eq!(back.get_field("durationMs"), Some(&Value::Int(243_000)));
        assert_eq!(back.type_label(), "Track");
    }

    #[test]
    fn json_parser_handles_escapes_surrogates_numbers_and_errors() {
        let raw = r#"{
            "str": "hello\n\"world\"\\\/\b\f\r\t\u0041\uD83C\uDFB5",
            "int": -42,
            "float": 3.14159,
            "exp": 1.5e2,
            "bool": true,
            "nil": null,
            "arr": [1, 2, {"nested": false}]
        }"#;
        let parsed = JsonValue::parse(raw).expect("should parse complex JSON");
        assert_eq!(
            parsed.get("str").and_then(|v| v.as_str()),
            Some("hello\n\"world\"\\/\u{0008}\u{000C}\r\tA🎵")
        );
        assert_eq!(parsed.get("int").and_then(|v| v.as_i64()), Some(-42));
        assert_eq!(parsed.get("exp").and_then(|v| v.as_f64()), Some(150.0));
        assert_eq!(parsed.get("bool").and_then(|v| v.as_bool()), Some(true));
        assert!(parsed.get("nil").unwrap().is_null());

        let compact = parsed.to_json_string();
        let reparsed = JsonValue::parse(&compact).expect("reparse compact");
        assert_eq!(parsed, reparsed);

        assert!(JsonValue::parse("01").is_err());
        assert!(JsonValue::parse("{\"a\": 1} extra").is_err());
        assert!(JsonValue::parse("\"unterminated").is_err());
        assert!(JsonValue::parse("\"\\uD800\"").is_err());
    }

    #[test]
    fn sha256_nist_vectors_and_moodm_track_id() {
        // NIST empty string vector
        assert_eq!(
            sha256_hex(b""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        // NIST "abc" vector
        assert_eq!(
            sha256_hex(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        // Multi-block (>64 bytes) NIST vector
        assert_eq!(
            sha256_hex(b"abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu"),
            "cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1"
        );

        let id1 = compute_track_id("  Midnight City ", "M83", "Hurry Up, We're Dreaming");
        let id2 = compute_track_id("midnight city", "m83", "hurry up, we're dreaming");
        assert_eq!(id1, id2);
        assert_eq!(id1.len(), 64);
        assert!(id1
            .chars()
            .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_lowercase()));
    }

    #[test]
    fn playback_snapshot_monotonic_estimation_and_priority_ordering() {
        assert!(Priority::Control < Priority::Visual);
        assert!(Priority::Visual < Priority::Background);

        let snap = PlaybackSnapshot {
            source_id: "Spotify".into(),
            session_id: "sess-1".into(),
            session_epoch: 2,
            track_id: compute_track_id("Track", "Artist", "Album"),
            title: "Track".into(),
            artist: "Artist".into(),
            album: "Album".into(),
            artwork_path: String::new(),
            state: PlaybackState::Playing,
            position_ms: 10_000,
            duration_ms: 15_000,
            rate: 1.0,
            observed_at_mono_ns: 1_000_000_000,
            updated_at_unix_ms: 1_700_000_000_000,
            sequence: 5,
        };
        assert_eq!(snap.estimated_position_ms(3_000_000_000), 12_000);
        assert_eq!(snap.estimated_position_ms(10_000_000_000), 15_000); // clamped to duration_ms
        assert_eq!(
            snap.to_value().get_field("title"),
            Some(&Value::String("Track".into()))
        );
        assert_eq!(
            snap.to_json().get("state").and_then(|v| v.as_str()),
            Some("Playing")
        );
    }

    #[test]
    fn event_envelope_json_and_json_depth_limit() {
        let env = EventEnvelope::new(
            1,
            "music.playbackChanged",
            "Apple Music",
            "sess-am",
            3,
            9,
            1_700_000_000_123,
            5_000_000,
            Priority::Control,
            Value::String("ok".into()),
        );
        let j = env.to_json();
        assert_eq!(j.get("eventId").and_then(|v| v.as_u64()), Some(1));
        assert_eq!(j.get("priority").and_then(|v| v.as_str()), Some("control"));
        assert!(j.to_json_pretty().contains('\n'));

        assert!(Value::Int(5) < Value::Int(10));
        assert!(Value::none() < Value::some(Value::Int(1)));

        let too_deep = "[".repeat(300) + &"]".repeat(300);
        assert!(JsonValue::parse(&too_deep).is_err());
    }
}
