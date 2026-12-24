import { memo, useMemo, type ReactNode } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { LuHeartPulse, LuLock, LuSparkles } from 'react-icons/lu';

function SafePulseLink({
  to,
  className,
  style,
  children,
}: {
  to: string;
  className?: string;
  style?: React.CSSProperties;
  children: ReactNode;
}) {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return (
      <Link to={to} className={className} style={style}>
        {children}
      </Link>
    );
  }
  return (
    <a href={`#${to}`} className={className} style={style}>
      {children}
    </a>
  );
}
import { useMoodm } from '../moodm/state';
import {
  PULSE_ETHICAL_DISCLAIMER,
  PULSE_MOOD_MAP,
  PULSE_MOODS,
  buildEmotionalReplayChapters,
  classifyTrackEmotions,
  computePulseSummary,
} from './pulseEngine';
import { usePulseStore } from './pulseStore';
import type { MoodShiftTrackItem, PulseMoodId } from './types';
import type { Track } from '@/shared/types';
import './pulse.css';

export function moodShiftTracksToTracks(items: MoodShiftTrackItem[]): Track[] {
  return items.map((t) => ({
    id: t.trackKey,
    title: t.title,
    artists: t.artist,
    album: t.album ? { id: '', title: t.album } : undefined,
    coverUrl: t.coverUrl || '',
    durationMs: t.durationMs || 180_000,
    playCount: 1,
  }));
}

export const PulseCompactCard = memo(function PulseCompactCard({ periodDays = 7 }: { periodDays?: 7 | 30 | 90 | 0 }) {
  const { sessions } = useMoodm();
  const { settings, undertoneHints, updateSettings } = usePulseStore();
  const enabled = settings.enabled;

  const summary = useMemo(
    () => (enabled ? computePulseSummary(sessions, periodDays, undertoneHints) : null),
    [enabled, sessions, periodDays, undertoneHints],
  );

  if (!enabled || !summary) {
    return (
      <section className="moodm-card" data-testid="pulse-optin-card">
        <div className="moodm-card-heading">
          <span>MOODM PULSE · OPT-IN</span>
          <Link to="/pulse">Explorar Pulse →</Link>
        </div>
        <p style={{ margin: '0 0 10px', fontSize: 13.5, lineHeight: 1.5 }}>
          Descubre cómo suena la atmósfera de tus escuchas sin diagnósticos. Permanece desactivado hasta que tú lo actives.
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="pulse-btn primary"
            onClick={() => void updateSettings({ enabled: true })}
          >
            <LuHeartPulse size={14} /> Activar Moodm Pulse
          </button>
          <Link to="/pulse" className="pulse-btn" style={{ textDecoration: 'none' }}>
            Ver demo conceptual
          </Link>
        </div>
      </section>
    );
  }

  const top3 = summary.items.slice(0, 3);

  return (
    <section className="moodm-card" data-testid="pulse-summary-card">
      <div className="moodm-card-heading">
        <span>MOODM PULSE · {summary.periodLabel.toUpperCase()}</span>
        <Link to="/pulse">Paisaje y Mood Shift →</Link>
      </div>
      <div className="pulse-landscape-list" style={{ marginBottom: 10 }}>
        {top3.map((item) => (
          <div key={item.id} className="pulse-mood-row">
            <div className="pulse-mood-meta">
              <strong>
                <span className="pulse-mood-dot" style={{ backgroundColor: item.color }} />
                {item.label}
              </strong>
              <span>{item.normalizedPct}% · {item.weightedHours} h</span>
            </div>
            <div className="pulse-bar-track">
              <div
                className="pulse-bar-fill"
                style={{ width: `${Math.max(4, item.normalizedPct)}%`, backgroundColor: item.color }}
              />
            </div>
          </div>
        ))}
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 12 }}>
        {summary.observation}
      </p>
    </section>
  );
});

export const PulseProfilePortrait = memo(function PulseProfilePortrait() {
  const { sessions } = useMoodm();
  const { settings, undertoneHints } = usePulseStore();
  const enabled = settings.enabled;
  const publicPortrait = settings.publicPortrait;

  const summary = useMemo(
    () => (enabled && publicPortrait ? computePulseSummary(sessions, 30, undertoneHints) : null),
    [enabled, publicPortrait, sessions, undertoneHints],
  );

  if (!enabled || !publicPortrait || !summary) {
    return null;
  }

  const top3 = summary.items.slice(0, 3);

  return (
    <section className="moodm-card" data-testid="pulse-profile-portrait" style={{ marginBottom: 18 }}>
      <div className="moodm-card-heading">
        <span>RETRATO MUSICAL · MOODM PULSE (PÚBLICO EN TU PERFIL)</span>
        <Link to="/pulse">Ajustar privacidad →</Link>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 8 }}>
        {top3.map((m) => (
          <span
            key={m.id}
            className="pulse-pill"
            style={{ borderColor: m.color, color: '#f3f6fa' }}
          >
            <span className="pulse-mood-dot" style={{ backgroundColor: m.color }} />
            {m.label} {m.normalizedPct}%
          </span>
        ))}
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 12 }}>
        {summary.observation} {PULSE_ETHICAL_DISCLAIMER}
      </p>
    </section>
  );
});

export const PulseStoriesHighlight = memo(function PulseStoriesHighlight() {
  const { sessions } = useMoodm();
  const { settings, undertoneHints } = usePulseStore();
  const enabled = settings.enabled;

  const summary = useMemo(
    () => (enabled ? computePulseSummary(sessions, 0, undertoneHints) : null),
    [enabled, sessions, undertoneHints],
  );

  if (!enabled || !summary) {
    return (
      <section className="moodm-card">
        <div className="moodm-card-heading">
          <span>MEMORY × PULSE</span>
          <Link to="/pulse">Configurar →</Link>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          <LuLock size={12} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          Activa Moodm Pulse para descubrir qué atmósferas emocionales acompañaron tus recuerdos musicales.
        </p>
      </section>
    );
  }

  const lead = summary.items[0];

  return (
    <section className="moodm-card">
      <div className="moodm-card-heading">
        <span>MEMORY × PULSE · atmósferas de tu historia</span>
        <Link to="/pulse">Ver línea temporal →</Link>
      </div>
      <p style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 600 }}>
        Tu hilo conductor histórico tiende a {lead.label} ({lead.normalizedPct}%)
      </p>
      <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
        {summary.observation} {summary.nightRatioPct}% de tus escuchas ocurrió entre 21:00 y 05:00 h.
      </p>
    </section>
  );
});

export const PulseReplaySection = memo(function PulseReplaySection({ year }: { year: number }) {
  const { sessions } = useMoodm();
  const { settings, undertoneHints, updateSettings } = usePulseStore();
  const enabled = settings.enabled;

  const replayData = useMemo(
    () => (enabled ? buildEmotionalReplayChapters(sessions, year, undertoneHints) : null),
    [enabled, sessions, year, undertoneHints],
  );

  if (!enabled || !replayData) {
    return (
      <section className="replay-panel" style={{ marginTop: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <span className="pulse-eyebrow">REPLAY × MOODM PULSE</span>
            <h3 style={{ margin: '4px 0' }}>Emotional Replay (Opcional)</h3>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Descubre capítulos como «Tus noches más tranquilas» y «El mes más energético» de {year}.
            </p>
          </div>
          <button
            type="button"
            className="pulse-btn primary"
            onClick={() => void updateSettings({ enabled: true })}
          >
            <LuHeartPulse size={14} /> Activar Pulse para Replay
          </button>
        </div>
      </section>
    );
  }

  const { summary, chapters } = replayData;
  return (
    <section className="replay-panel" style={{ marginTop: 18 }} data-testid="pulse-replay-chapters">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div>
          <span className="pulse-eyebrow">EMOTIONAL REPLAY · {year}</span>
          <h3 style={{ margin: '4px 0' }}>Capítulos de tu atmósfera musical</h3>
        </div>
        <Link to="/pulse" className="pulse-btn" style={{ textDecoration: 'none' }}>
          Abrir Moodm Pulse →
        </Link>
      </div>

      {chapters.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          Aún no hay suficientes escuchas registradas en {year} para generar capítulos emocionales.
        </p>
      ) : (
        <div className="pulse-grid-2">
          {chapters.map((ch) => (
            <div key={ch.id} className="pulse-observation-box" style={{ borderColor: `${PULSE_MOOD_MAP[ch.moodId].color}44` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span className="pulse-eyebrow" style={{ margin: 0 }}>{ch.kicker}</span>
                <span className="pulse-pill">{ch.statLabel}</span>
              </div>
              <strong style={{ display: 'block', fontSize: 15, marginBottom: 4 }}>{ch.title}</strong>
              <p style={{ margin: 0, fontSize: 12.5, opacity: 0.85 }}>{ch.summary}</p>
            </div>
          ))}
        </div>
      )}
      <p className="muted" style={{ margin: '10px 0 0', fontSize: 11.5 }}>
        Calculado sobre {summary.totalHours} h reales de escucha en {year}. {PULSE_ETHICAL_DISCLAIMER}
      </p>
    </section>
  );
});

export const PulseUndertoneInsight = memo(function PulseUndertoneInsight({
  title,
  artist,
  album,
  bpm,
  keyLabel,
  energyPct,
  brightnessPct,
  dynamicRangeDb,
  spectralCentroidHz,
}: {
  title: string;
  artist: string;
  album?: string;
  bpm?: number;
  keyLabel?: string;
  energyPct?: number;
  brightnessPct?: number;
  dynamicRangeDb?: number;
  spectralCentroidHz?: number;
}) {
  const { cls, ordered } = useMemo(() => {
    const mode: 'Mayor' | 'menor' | undefined = (keyLabel || '').toLowerCase().includes('menor')
      ? 'menor'
      : (keyLabel || '').toLowerCase().includes('mayor')
        ? 'Mayor'
        : undefined;

    const computed = classifyTrackEmotions({
      title,
      artist,
      album,
      undertone: {
        bpm,
        keyLabel,
        mode,
        energyPct,
        brightnessPct,
        dynamicRangeDb,
        spectralCentroidHz,
      },
    });

    const sorted = PULSE_MOODS.map((m) => ({
      ...m,
      pct: Math.round(computed.scores[m.id] * 100),
    })).sort((a, b) => b.pct - a.pct);

    return { cls: computed, ordered: sorted };
  }, [title, artist, album, bpm, keyLabel, energyPct, brightnessPct, dynamicRangeDb, spectralCentroidHz]);

  return (
    <section className="pulse-card" style={{ marginTop: 18 }}>
      <div className="pulse-card-head">
        <div>
          <span className="pulse-eyebrow">UNDERTONE × MOODM PULSE</span>
          <h3>Huella emocional de esta pista</h3>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="pulse-pill">
            <LuSparkles size={11} /> Dominante: {PULSE_MOOD_MAP[cls.dominantMood].label}
          </span>
          <SafePulseLink to="/pulse" className="pulse-btn" style={{ textDecoration: 'none', padding: '5px 11px' }}>
            Explorar en Pulse →
          </SafePulseLink>
        </div>
      </div>

      <div className="pulse-landscape-list">
        {ordered.slice(0, 4).map((m) => (
          <div key={m.id} className="pulse-mood-row">
            <div className="pulse-mood-meta">
              <strong>
                <span className="pulse-mood-dot" style={{ backgroundColor: m.color }} />
                {m.label}
              </strong>
              <span>{m.pct}% intensidad musical</span>
            </div>
            <div className="pulse-bar-track">
              <div className="pulse-bar-fill" style={{ width: `${Math.max(4, m.pct)}%`, backgroundColor: m.color }} />
            </div>
          </div>
        ))}
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 12 }}>
        Señales usadas: {cls.reasons.join(' · ') || 'Telemetría acústica de Undertone'} · Confianza {cls.confidencePct}%. {PULSE_ETHICAL_DISCLAIMER}
      </p>
    </section>
  );
});

export function moodIdFromSelect(val: string): PulseMoodId | 'all' {
  return PULSE_MOODS.some((m) => m.id === val) ? (val as PulseMoodId) : 'all';
}
