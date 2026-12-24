import { LuPause, LuPlay, LuRepeat, LuX } from 'react-icons/lu';
import { explainMusicalElement } from '../musicTheory';
import type {
  UndertoneAnalysis,
  UndertoneExplanationTopic,
  UndertoneStructureSegment,
} from '../types';

interface TimelineDockProps {
  analysis: UndertoneAnalysis;
  isPlaying: boolean;
  hasRealAudio: boolean;
  currentTimeSec: number;
  effBpm: number;
  effMeter: string;
  loopEnabled: boolean;
  loopStartSec: number;
  loopEndSec: number;
  snapToBeat: boolean;
  playbackSpeed: number;
  transposeSt: number;
  metronomeEnabled: boolean;
  countInBars: number;
  countInRemainingBeats: number;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  onSelectSegment: (seg: UndertoneStructureSegment) => void;
  onToggleLoop: () => void;
  onChangeLoopBounds: (startSec: number, endSec: number) => void;
  onToggleSnapToBeat: () => void;
  onChangeSpeed: (speed: number) => void;
  onChangeTranspose: (st: number) => void;
  onToggleMetronome: () => void;
  onChangeCountIn: (bars: number) => void;
}

const fmtSec = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

export function TimelineDock({
  analysis,
  isPlaying,
  hasRealAudio,
  currentTimeSec,
  effBpm,
  effMeter,
  loopEnabled,
  loopStartSec,
  loopEndSec,
  snapToBeat,
  playbackSpeed,
  transposeSt,
  metronomeEnabled,
  countInBars,
  countInRemainingBeats,
  onTogglePlay,
  onSeek,
  onSelectSegment,
  onToggleLoop,
  onChangeLoopBounds,
  onToggleSnapToBeat,
  onChangeSpeed,
  onChangeTranspose,
  onToggleMetronome,
  onChangeCountIn,
}: TimelineDockProps) {
  const dur = Math.max(1, analysis.audio.durationSec);
  const activeChord = analysis.theory.chordsTimeline.find(
    (c) => currentTimeSec >= c.timeSec && currentTimeSec < c.endSec,
  );

  return (
    <section className="ut-timeline-panel" aria-label="Timeline y Loop Lab">
      <div className="ut-transport-row">
        <button
          type="button"
          className="ut-play-btn"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'Pausar estudio UNDERTONE' : 'Reproducir estudio UNDERTONE'}
          title={hasRealAudio ? 'Reproducir / Pausar motor WebAudio' : 'Avance de timeline (carga audio local para escucha real)'}
        >
          {isPlaying ? <LuPause size={16} /> : <LuPlay size={16} />}
        </button>

        <div className="ut-scrubber-col">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
            <span className="ut-mono">
              {fmtSec(currentTimeSec)} / {fmtSec(dur)}
            </span>
            <span style={{ color: 'var(--ut-stone)' }}>
              {countInRemainingBeats > 0
                ? `Conteo previo: ${countInRemainingBeats} pulsos`
                : activeChord
                  ? `Acorde activo: ${activeChord.chord} (${activeChord.romanNumeral})`
                  : `${effBpm} BPM · ${effMeter}`}
            </span>
          </div>

          <div className="ut-structure-strip" role="list" aria-label="Secciones de la canción">
            {analysis.structure.map((seg) => {
              const widthPct = Math.max(6, ((seg.endSec - seg.startSec) / dur) * 100);
              const isAct = currentTimeSec >= seg.startSec && currentTimeSec < seg.endSec;
              return (
                <button
                  key={seg.id}
                  type="button"
                  role="listitem"
                  className={`ut-seg-pill ${isAct ? 'is-active' : ''}`}
                  style={{ width: `${widthPct}%` }}
                  onClick={() => onSelectSegment(seg)}
                  title={`${seg.label}: ${fmtSec(seg.startSec)} – ${fmtSec(seg.endSec)}`}
                >
                  {seg.label}
                </button>
              );
            })}
          </div>

          <input
            type="range"
            className="ut-range"
            min={0}
            max={dur}
            step={0.1}
            value={Math.min(dur, currentTimeSec)}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label="Posición del timeline"
          />
        </div>
      </div>

      {/* Practice & Loop Lab Controls */}
      <div className="ut-subtools-row">
        <div className="ut-subtool-group">
          <button
            type="button"
            className={`ut-btn ${loopEnabled ? 'is-active' : ''}`}
            onClick={onToggleLoop}
          >
            <LuRepeat size={13} />
            Loop Lab {loopEnabled ? 'ON' : 'OFF'}
          </button>
          <span className="ut-mono">
            [{fmtSec(loopStartSec)} – {fmtSec(loopEndSec)}]
          </span>
          <input
            type="number"
            className="ut-input ut-mono"
            min={0}
            max={Math.floor(dur)}
            value={Math.round(loopStartSec)}
            onChange={(e) => onChangeLoopBounds(Number(e.target.value) || 0, loopEndSec)}
            aria-label="Inicio del loop en segundos"
            style={{ width: 60 }}
          />
          <input
            type="number"
            className="ut-input ut-mono"
            min={1}
            max={Math.floor(dur)}
            value={Math.round(loopEndSec)}
            onChange={(e) => onChangeLoopBounds(loopStartSec, Number(e.target.value) || loopStartSec + 4)}
            aria-label="Fin del loop en segundos"
            style={{ width: 60 }}
          />
          <button
            type="button"
            className={`ut-btn ${snapToBeat ? 'is-ochre' : ''}`}
            onClick={onToggleSnapToBeat}
          >
            Snap a Pulso
          </button>
        </div>

        <div className="ut-subtool-group">
          <label>
            Velocidad
            <select
              className="ut-select ut-mono"
              value={playbackSpeed}
              onChange={(e) => onChangeSpeed(Number(e.target.value))}
              aria-label="Velocidad de reproducción"
              style={{ marginLeft: 6 }}
            >
              {[0.5, 0.7, 0.75, 0.85, 0.9, 1, 1.1, 1.25, 1.5].map((sp) => (
                <option key={sp} value={sp}>
                  {sp.toFixed(2)}x
                </option>
              ))}
            </select>
          </label>
          <label>
            Transponer
            <select
              className="ut-select ut-mono"
              value={transposeSt}
              onChange={(e) => onChangeTranspose(Number(e.target.value))}
              aria-label="Transposición en semitonos"
              style={{ marginLeft: 6 }}
            >
              {[-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map((st) => (
                <option key={st} value={st}>
                  {st >= 0 ? `+${st}` : st} st
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={`ut-btn ${metronomeEnabled ? 'is-active' : ''}`}
            onClick={onToggleMetronome}
          >
            Metrónomo
          </button>
          <button
            type="button"
            className={`ut-btn ${countInBars > 0 ? 'is-ochre' : ''}`}
            onClick={() => onChangeCountIn(countInBars > 0 ? 0 : 1)}
          >
            Count-in {countInBars > 0 ? `${countInBars} comp.` : 'OFF'}
          </button>
        </div>
      </div>
    </section>
  );
}

interface RightInspectorDrawerProps {
  analysis: UndertoneAnalysis;
  topic: UndertoneExplanationTopic;
  isOpen: boolean;
  currentTimeSec: number;
  onClose: () => void;
  onJumpToTime: (sec: number) => void;
  onLoopRange: (startSec: number, endSec: number) => void;
  onSendToIntelligence: (startSec: number, endSec: number) => void;
  onQuickAddNote: (timeSec: number, text: string) => void;
}

export function RightInspectorDrawer({
  analysis,
  topic,
  isOpen,
  currentTimeSec,
  onClose,
  onJumpToTime,
  onLoopRange,
  onSendToIntelligence,
  onQuickAddNote,
}: RightInspectorDrawerProps) {
  if (!isOpen) return null;

  const content = explainMusicalElement(topic, analysis);

  let rangeStart = Math.max(0, Math.floor(currentTimeSec));
  let rangeEnd = Math.min(analysis.audio.durationSec, rangeStart + 12);
  if (topic.kind === 'chord') {
    rangeStart = topic.chord.timeSec;
    rangeEnd = topic.chord.endSec;
  } else if (topic.kind === 'section') {
    rangeStart = topic.segment.startSec;
    rangeEnd = topic.segment.endSec;
  }

  return (
    <aside className="ut-inspector" aria-label="Inspector Contextual UNDERTONE">
      <div className="ut-surface-header" style={{ marginBottom: 4 }}>
        <div>
          <div className="ut-section-label">Inspector Contextual</div>
          <div className="ut-mono" style={{ fontSize: 11, color: 'var(--ut-stone)', marginTop: 2 }}>
            {content.badge}
          </div>
        </div>
        <button
          type="button"
          className="ut-btn"
          onClick={onClose}
          aria-label="Cerrar inspector"
          style={{ padding: '4px 7px' }}
        >
          <LuX size={14} />
        </button>
      </div>

      <h3 className="ut-serif" style={{ margin: 0, fontSize: 21, fontWeight: 400, lineHeight: 1.2 }}>
        {content.title}
      </h3>

      {topic.kind === 'chord' && topic.chord.correctedByUser && (
        <span className="ut-tag user_corrected" style={{ alignSelf: 'flex-start' }}>
          Corregido manualmente (orig: {topic.chord.originalChord})
        </span>
      )}

      <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--ut-paper)' }}>
        {content.explanation}
      </p>

      <div
        style={{
          background: 'var(--ut-obsidian)',
          border: '1px solid var(--ut-slate)',
          borderRadius: 6,
          padding: 10,
          fontSize: 12,
          lineHeight: 1.5,
          color: 'var(--ut-stone)',
        }}
      >
        <strong style={{ color: 'var(--ut-ochre)', display: 'block', marginBottom: 4 }}>
          Consejo de escucha / estudio
        </strong>
        {content.listeningTip}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
        <button type="button" className="ut-btn" onClick={() => onJumpToTime(rangeStart)}>
          Ir a {fmtSec(rangeStart)}
        </button>
        <button type="button" className="ut-btn is-ochre" onClick={() => onLoopRange(rangeStart, rangeEnd)}>
          Activar Loop [{fmtSec(rangeStart)}–{fmtSec(rangeEnd)}]
        </button>
        <button type="button" className="ut-btn" onClick={() => onSendToIntelligence(rangeStart, rangeEnd)}>
          Analizar tramo en Intelligence →
        </button>
        <button
          type="button"
          className="ut-btn"
          onClick={() => onQuickAddNote(rangeStart, `Estudiar: ${content.title}`)}
        >
          Guardar como nota de estudio
        </button>
      </div>
    </aside>
  );
}
