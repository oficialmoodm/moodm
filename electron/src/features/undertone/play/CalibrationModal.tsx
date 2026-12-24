import React, { useState } from 'react';
import type { AudioInputDeviceOption, MidiInputDeviceOption } from './liveAudioCapture';
import type { PlayCalibrationConfig, PlayDetectedFrame, PlayInputSource } from './playTypes';

interface CalibrationModalProps {
  open: boolean;
  config: PlayCalibrationConfig;
  audioDevices: AudioInputDeviceOption[];
  midiDevices: MidiInputDeviceOption[];
  liveFrame: PlayDetectedFrame | null;
  onMeasureNoiseFloor: (deviceId: string) => Promise<number>;
  onSave: (next: PlayCalibrationConfig) => void;
  onClose: () => void;
}

export const CalibrationModal: React.FC<CalibrationModalProps> = ({
  open,
  config,
  audioDevices,
  midiDevices,
  liveFrame,
  onMeasureNoiseFloor,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<PlayCalibrationConfig>(config);
  const [measuringNoise, setMeasuringNoise] = useState(false);

  if (!open) return null;

  const centsClamped = Math.max(-50, Math.min(50, liveFrame?.centsOff ?? 0));
  const needlePct = 50 + centsClamped;

  const handleProbeNoise = async () => {
    setMeasuringNoise(true);
    try {
      const db = await onMeasureNoiseFloor(draft.deviceKey);
      setDraft((prev) => ({ ...prev, noiseFloorDb: db }));
    } finally {
      setMeasuringNoise(false);
    }
  };

  return (
    <div className="ut-play-modal-backdrop" role="dialog" aria-modal="true" aria-label="Calibración de audio y afinador">
      <div className="ut-play-modal">
        <div className="ut-play-modal-head">
          <div>
            <div className="ut-section-label">PREPARACIÓN DE ENTRADA Y AFINACIÓN</div>
            <h3>Calibración de Micrófono, Interfaz USB y MIDI</h3>
          </div>
          <button type="button" className="ut-btn ut-btn-sm" onClick={onClose}>
            Cerrar
          </button>
        </div>

        <div className="ut-play-calibration-notice">
          Recomendación: usa auriculares o interfaz de audio para evitar que el sonido de la pista entre de nuevo al micrófono (crosstalk).
        </div>

        <div className="ut-play-cal-grid">
          <label className="ut-play-field">
            <span>Fuente de entrada</span>
            <select
              value={draft.inputSource}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, inputSource: e.target.value as PlayInputSource }))
              }
            >
              <option value="microphone">Micrófono / Interfaz WASAPI</option>
              <option value="midi">Teclado / Batería USB MIDI</option>
              <option value="simulated">Simulación interactiva (sin hardware)</option>
            </select>
          </label>

          <label className="ut-play-field">
            <span>Dispositivo activo</span>
            <select
              value={draft.deviceKey}
              onChange={(e) => setDraft((prev) => ({ ...prev, deviceKey: e.target.value }))}
            >
              <option value="default">Predeterminado del sistema</option>
              {audioDevices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  [Audio] {d.label}
                </option>
              ))}
              {midiDevices.map((m) => (
                <option key={m.id} value={m.id}>
                  [MIDI] {m.name} ({m.manufacturer})
                </option>
              ))}
            </select>
          </label>

          <div className="ut-play-field">
            <span>Ruido de sala: {draft.noiseFloorDb} dBFS</span>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="range"
                min={-78}
                max={-24}
                step={1}
                value={draft.noiseFloorDb}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, noiseFloorDb: Number(e.target.value) }))
                }
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="ut-btn ut-btn-sm"
                disabled={measuringNoise}
                onClick={handleProbeNoise}
              >
                {measuringNoise ? 'Midiendo...' : 'Medir silencio'}
              </button>
            </div>
          </div>

          <label className="ut-play-field">
            <span>Compensación de latencia: {draft.latencyMs} ms</span>
            <input
              type="range"
              min={0}
              max={180}
              step={5}
              value={draft.latencyMs}
              onChange={(e) => setDraft((prev) => ({ ...prev, latencyMs: Number(e.target.value) }))}
            />
          </label>

          <label className="ut-play-field">
            <span>Afinación de referencia A4: {draft.referenceHz} Hz</span>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="range"
                min={415}
                max={466}
                step={1}
                value={draft.referenceHz}
                onChange={(e) => setDraft((prev) => ({ ...prev, referenceHz: Number(e.target.value) }))}
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="ut-btn ut-btn-sm"
                onClick={() => setDraft((prev) => ({ ...prev, referenceHz: 440 }))}
              >
                440 Hz
              </button>
            </div>
          </label>
        </div>

        <div className="ut-play-tuner-box">
          <div className="ut-section-label">AFINADOR CROMÁTICO EN VIVO</div>
          <div className="ut-play-tuner-readout">
            <strong>{liveFrame?.noteName && liveFrame.noteName !== '--' ? liveFrame.noteName : '--'}</strong>
            <span className="ut-muted">
              {liveFrame && liveFrame.frequencyHz > 0
                ? `${liveFrame.frequencyHz} Hz · ${liveFrame.centsOff >= 0 ? '+' : ''}${liveFrame.centsOff} cents`
                : 'Toca una cuerda o tecla con la escucha activa para comprobar la afinación'}
            </span>
          </div>
          <div className="ut-play-tuner-track">
            <span className="ut-play-tuner-center" />
            <span className="ut-play-tuner-needle" style={{ left: `${needlePct}%` }} />
          </div>
        </div>

        <div className="ut-play-modal-foot">
          <button type="button" className="ut-btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="ut-btn ut-btn-primary"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
          >
            Guardar calibración
          </button>
        </div>
      </div>
    </div>
  );
};
