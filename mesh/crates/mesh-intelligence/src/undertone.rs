use std::collections::BTreeMap;
use std::fmt;

use mesh_core::{compute_track_id, Value};

use crate::pulse::PulseUndertoneHint;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum UndertoneSourceKind {
    LocalFile,
    VaultAudio,
    LiveStream,
    MetadataOnly,
    Demo,
}

impl UndertoneSourceKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            UndertoneSourceKind::LocalFile => "local-file",
            UndertoneSourceKind::VaultAudio => "vault-audio",
            UndertoneSourceKind::LiveStream => "live-stream",
            UndertoneSourceKind::MetadataOnly => "metadata-only",
            UndertoneSourceKind::Demo => "demo",
        }
    }
}

impl fmt::Display for UndertoneSourceKind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum EstimateProvenance {
    Measured,
    Estimated,
    Documented,
    UserCorrected,
}

impl EstimateProvenance {
    pub fn as_str(&self) -> &'static str {
        match self {
            EstimateProvenance::Measured => "measured",
            EstimateProvenance::Estimated => "estimated",
            EstimateProvenance::Documented => "documented",
            EstimateProvenance::UserCorrected => "user_corrected",
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct ChordSegment {
    pub time_sec: f64,
    pub end_sec: f64,
    pub chord: String,
    pub roman_numeral: String,
    pub confidence: f64,
    pub bass_note: Option<String>,
    pub corrected_by_user: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct StructureSection {
    pub label: String,
    pub start_sec: f64,
    pub end_sec: f64,
    pub energy_pct: f64,
    pub harmony_density_pct: f64,
    pub description: String,
}

/// Canonical Moodm UNDERTONE v2 acoustic & structural contract.
/// Intentionally omits any numeric `valence` field; emotional synthesis happens strictly via
/// [`PulseUndertoneHint`] inside Pulse.
#[derive(Debug, Clone, PartialEq)]
pub struct UndertoneAnalysis {
    pub schema_version: u32,
    pub track_key: String,
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub analyzed_at_unix_ms: u64,
    pub source_kind: UndertoneSourceKind,
    pub bpm: f64,
    pub key_label: String,
    pub mode: String,
    pub camelot: String,
    pub energy_pct: f64,
    pub brightness_pct: f64,
    pub dynamic_range_db: f64,
    pub spectral_centroid_hz: f64,
    pub lufs_integrated: f64,
    pub chords_timeline: Vec<ChordSegment>,
    pub structure: Vec<StructureSection>,
    pub provenance: BTreeMap<String, EstimateProvenance>,
}

impl UndertoneAnalysis {
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        title: impl Into<String>,
        artist: impl Into<String>,
        album: impl Into<String>,
        source_kind: UndertoneSourceKind,
        analyzed_at_unix_ms: u64,
        bpm: f64,
        key_label: impl Into<String>,
        mode: impl Into<String>,
        camelot: impl Into<String>,
        energy_pct: f64,
        brightness_pct: f64,
        dynamic_range_db: f64,
        spectral_centroid_hz: f64,
        lufs_integrated: f64,
    ) -> Self {
        let title = title.into().trim().to_string();
        let artist = artist.into().trim().to_string();
        let album = album.into().trim().to_string();
        let track_key = format!(
            "{}::{}",
            title.to_ascii_lowercase(),
            artist.to_ascii_lowercase()
        );
        let track_id = compute_track_id(&title, &artist, &album);

        Self {
            schema_version: 2,
            track_key,
            track_id,
            title,
            artist,
            album,
            analyzed_at_unix_ms,
            source_kind,
            bpm,
            key_label: key_label.into(),
            mode: mode.into(),
            camelot: camelot.into(),
            energy_pct: energy_pct.clamp(0.0, 100.0),
            brightness_pct: brightness_pct.clamp(0.0, 100.0),
            dynamic_range_db,
            spectral_centroid_hz,
            lufs_integrated,
            chords_timeline: Vec::new(),
            structure: Vec::new(),
            provenance: BTreeMap::new(),
        }
    }

    pub fn with_provenance(mut self, metric: impl Into<String>, kind: EstimateProvenance) -> Self {
        self.provenance.insert(metric.into(), kind);
        self
    }

    pub fn to_pulse_hint(&self) -> PulseUndertoneHint {
        PulseUndertoneHint {
            bpm: Some(self.bpm),
            key_label: Some(self.key_label.clone()),
            mode: Some(self.mode.clone()),
            energy_pct: Some(self.energy_pct),
            dynamic_range_db: Some(self.dynamic_range_db),
            spectral_centroid_hz: Some(self.spectral_centroid_hz),
            brightness_pct: Some(self.brightness_pct),
        }
    }

    /// Converts into MESH stdlib `intelligence::UndertoneProfile` record [`Value`].
    pub fn to_value(&self) -> Value {
        let mut fields = BTreeMap::new();
        fields.insert("trackId".to_string(), Value::String(self.track_id.clone()));
        fields.insert("bpm".to_string(), Value::Float(self.bpm));
        fields.insert(
            "keyLabel".to_string(),
            Value::String(self.key_label.clone()),
        );
        fields.insert("mode".to_string(), Value::String(self.mode.clone()));
        fields.insert("energyPct".to_string(), Value::Float(self.energy_pct));
        fields.insert(
            "brightnessPct".to_string(),
            Value::Float(self.brightness_pct),
        );
        Value::record("UndertoneProfile", fields)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn undertone_analysis_builds_v2_profile_and_pulse_hint_without_valence() {
        let analysis = UndertoneAnalysis::new(
            "Midnight City",
            "M83",
            "Hurry Up, We're Dreaming",
            UndertoneSourceKind::LocalFile,
            1_700_000_000_000,
            105.0,
            "Si menor",
            "menor",
            "10A",
            78.0,
            64.0,
            7.4,
            2450.0,
            -9.2,
        )
        .with_provenance("bpm", EstimateProvenance::Measured)
        .with_provenance("key", EstimateProvenance::Estimated);

        assert_eq!(analysis.schema_version, 2);
        assert_eq!(analysis.track_key, "midnight city::m83");
        assert_eq!(analysis.track_id.len(), 64);

        let hint = analysis.to_pulse_hint();
        assert_eq!(hint.bpm, Some(105.0));
        assert_eq!(hint.energy_pct, Some(78.0));

        let val = analysis.to_value();
        assert_eq!(val.type_label(), "UndertoneProfile");
        assert!(val.get_field("valence").is_none());
        assert_eq!(
            val.get_field("keyLabel"),
            Some(&Value::String("Si menor".into()))
        );
    }
}
