import React, { useEffect, useMemo, useState } from 'react';
import {
  LuActivity,
  LuArrowRight,
  LuBookOpen,
  LuClock,
  LuEye,
  LuEyeOff,
  LuHeartPulse,
  LuListPlus,
  LuLock,
  LuPlay,
  LuShuffle,
  LuShield,
  LuSparkles,
  LuTrash2,
} from 'react-icons/lu';
import type { Track } from '@/shared/types';
import { useMoodm } from '../moodm/state';
import { useAccountPlaylists } from '../moodm/collectionsStore';
import { playerEngine } from '../player/engine/playerEngine';
import { moodShiftTracksToTracks } from './PulseWidgets';
import {
  PULSE_ETHICAL_DISCLAIMER,
  PULSE_MOOD_MAP,
  PULSE_MOODS,
  buildEmotionalTimeline,
  buildMoodShiftPlaylist,
  classifyTrackEmotions,
  computePulseSummary,
  createDemoPulseDataset,
  normalizeTrackIdentity,
} from './pulseEngine';
import { usePulseStore } from './pulseStore';
import type { MoodShiftStrategy, PulseMoodId } from './types';
import './pulse.css';

const JOURNAL_MOOD_OPTIONS = [
  'En calma',
  'Nostálgico',
  'Con energía',
  'Alegre',
  'Concentrado',
  'Tenso / agotado',
];

export function PulsePage() {
  const { sessions } = useMoodm();
  const pulse = usePulseStore();
  const { create: createPlaylist } = useAccountPlaylists();

  const [periodDays, setPeriodDays] = useState<7 | 30 | 90 | 0>(30);
  const [forceDemo, setForceDemo] = useState(false);
  const [timelineGranularity, setTimelineGranularity] = useState<'day' | 'week' | 'month'>('day');
  const [timelineDaypart, setTimelineDaypart] = useState<'all' | 'morning' | 'afternoon' | 'night'>('all');
  const [selectedTimelineKey, setSelectedTimelineKey] = useState<string | null>(null);

  const [focusMood, setFocusMood] = useState<PulseMoodId | null>(null);
  const [shiftTarget, setShiftTarget] = useState<PulseMoodId>('calma');
  const [shiftStrategy, setShiftStrategy] = useState<MoodShiftStrategy>('continuar');
  const [shuffleOrder, setShuffleOrder] = useState(0);

  const [declaredMood, setDeclaredMood] = useState(JOURNAL_MOOD_OPTIONS[0]);
  const [journalNote, setJournalNote] = useState('');
  const [journalFilter, setJournalFilter] = useState<string>('all');
  const [ollamaSummary, setOllamaSummary] = useState<string | null>(null);
  const [ollamaMeta, setOllamaMeta] = useState<{ source: 'ollama' | 'local'; model?: string; fallbackReason?: string } | null>(null);
  const [ollamaStatus, setOllamaStatus] = useState<'idle' | 'loading' | 'ready'>('idle');
  const [confirmClear, setConfirmClear] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2800);
  };

  const isEnabled = pulse.settings.enabled;
  const showingDemo = forceDemo || (!isEnabled && sessions.length === 0);

  const summary = useMemo(() => {
    if (showingDemo || !isEnabled) return createDemoPulseDataset();
    return computePulseSummary(sessions, periodDays, pulse.undertoneHints);
  }, [showingDemo, isEnabled, sessions, periodDays, pulse.undertoneHints]);

  const dominantMoodId: PulseMoodId = summary.items[0]?.id || 'melancolia';
  const activeFocusMood: PulseMoodId = focusMood || dominantMoodId;
  const activeAccentColor = PULSE_MOOD_MAP[activeFocusMood]?.color || '#8aa7db';

  const timeline = useMemo(() => {
    if (!isEnabled && !showingDemo) return [];
    const source = showingDemo ? sessions.slice(0, 80) : sessions;
    return buildEmotionalTimeline(source, timelineGranularity, timelineDaypart, pulse.undertoneHints).slice(-14);
  }, [isEnabled, showingDemo, sessions, timelineGranularity, timelineDaypart, pulse.undertoneHints]);

  const activeTimelinePoint = useMemo(() => {
    if (!timeline.length) return null;
    if (selectedTimelineKey) {
      const found = timeline.find((t) => t.bucketKey === selectedTimelineKey);
      if (found) return found;
    }
    return timeline[timeline.length - 1];
  }, [timeline, selectedTimelineKey]);

  const baseMoodShift = useMemo(
    () =>
      buildMoodShiftPlaylist(
        sessions,
        shiftTarget,
        shiftStrategy,
        dominantMoodId,
        pulse.undertoneHints,
      ),
    [sessions, shiftTarget, shiftStrategy, dominantMoodId, pulse.undertoneHints],
  );

  // Allow user to shuffle/rotate the generated mix while keeping smooth transition endpoints
  const moodShiftTracks = useMemo(() => {
    if (shuffleOrder === 0 || baseMoodShift.tracks.length <= 2) return baseMoodShift.tracks;
    const copy = [...baseMoodShift.tracks];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = (i * 7 + shuffleOrder * 13) % (i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }, [baseMoodShift.tracks, shuffleOrder]);

  // Tracks from user's history matching the clicked mood in "Tu paisaje musical"
  const focusMoodTracks = useMemo<Track[]>(() => {
    if (!sessions.length) return [];
    const map = new Map<string, { track: Track; score: number }>();
    for (let i = sessions.length - 1; i >= 0 && map.size < 45; i--) {
      const s = sessions[i];
      if (!s || s.Excluded || !s.Title) continue;
      const key = normalizeTrackIdentity(s.Title, s.Artist);
      if (map.has(key)) continue;
      const cls = classifyTrackEmotions({
        title: s.Title,
        artist: s.Artist,
        album: s.Album,
        genres: s.Genres,
        undertone: pulse.undertoneHints[key] || null,
      });
      const sc = cls.scores[activeFocusMood] ?? 0;
      if (cls.dominantMood === activeFocusMood || sc >= 0.42) {
        map.set(key, {
          score: sc,
          track: {
            id: s.TrackId || `pulse:${key}`,
            title: s.Title,
            artists: s.Artist || 'Artista',
            album: s.Album ? { id: '', title: s.Album } : undefined,
            coverUrl: s.ArtworkPath || '',
            durationMs: s.DurationMs || 180000,
            playCount: 1,
          },
        });
      }
    }
    return [...map.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map((v) => v.track);
  }, [sessions, activeFocusMood, pulse.undertoneHints]);

  // Lazily persist track classification cache into isolated local Pulse storage when Pulse is enabled
  useEffect(() => {
    if (!isEnabled || !sessions.length || !window.moodmElectron?.pulseSaveTrackScores) return;
    const seen = new Map<string, (typeof sessions)[number]>();
    for (let i = sessions.length - 1; i >= 0 && seen.size < 60; i--) {
      const s = sessions[i];
      if (!s || s.Excluded || !s.Title) continue;
      const key = normalizeTrackIdentity(s.Title, s.Artist);
      if (!seen.has(key)) seen.set(key, s);
    }
    const items = [...seen.entries()].map(([trackKey, s]) => {
      const hr = new Date(s.StartedAt).getHours();
      const cls = classifyTrackEmotions({
        title: s.Title,
        artist: s.Artist,
        album: s.Album,
        genres: s.Genres,
        avgHour: Number.isNaN(hr) ? undefined : hr,
        undertone: pulse.undertoneHints[trackKey] || null,
      });
      return {
        trackKey,
        scores: cls.scores,
        confidence: cls.confidencePct,
        sourceMethod: cls.sourceMethod,
        reasons: cls.reasons,
      };
    });
    if (items.length) {
      void window.moodmElectron.pulseSaveTrackScores(items).catch(() => {});
    }
  }, [isEnabled, sessions.length, pulse.undertoneHints]);

  const handleSelectLandscapeMood = (moodId: PulseMoodId) => {
    setFocusMood(moodId);
    setShiftTarget(moodId);
    setShuffleOrder(0);
  };

  const handlePlayShift = (startIndex = 0) => {
    if (!moodShiftTracks.length) {
      showToast('Escucha algunas canciones primero para armar tu mix Mood Shift');
      return;
    }
    const queue = moodShiftTracksToTracks(moodShiftTracks);
    const target = queue[startIndex] || queue[0];
    void playerEngine.playTrack(target, queue, 'moodm:pulse:shift');
    showToast(`Cargando «${target.title}» en ${baseMoodShift.title}…`);
  };

  const handleSaveShiftPlaylist = () => {
    if (!moodShiftTracks.length) {
      showToast('No hay suficientes pistas en este mix todavía');
      return;
    }
    const tracks = moodShiftTracksToTracks(moodShiftTracks);
    const res = createPlaylist({
      name: baseMoodShift.title,
      description: `${baseMoodShift.subtitle} Generada por Moodm Pulse.`,
      autoRule: { kind: 'manual', autoAppendOnListen: false },
      tracks,
    });
    if (res.ok) showToast(`Playlist «${baseMoodShift.title}» guardada (${tracks.length} pistas)`);
  };

  const handleOllamaInsight = async () => {
    setOllamaStatus('loading');
    const summaryText = summary.items
      .slice(0, 4)
      .map((i) => `${i.label} ${i.normalizedPct}%`)
      .join(', ');
    try {
      const res = await window.moodmElectron?.pulseGenerateOllamaInsight?.({
        periodLabel: summary.periodLabel,
        topMoods: summary.items.slice(0, 4).map((i) => ({ label: i.label, pct: i.normalizedPct })),
        summaryText: summaryText || summary.observation,
        nightRatioPct: summary.nightRatioPct,
        totalHours: summary.totalHours,
        model: pulse.settings.ollamaModel,
      });
      setOllamaSummary(res?.text || summary.observation);
      setOllamaMeta(
        res
          ? { source: res.source, model: res.model || pulse.settings.ollamaModel, fallbackReason: res.fallbackReason }
          : { source: 'local', model: pulse.settings.ollamaModel, fallbackReason: 'offline' },
      );
    } catch {
      setOllamaSummary(summary.observation);
      setOllamaMeta({ source: 'local', model: pulse.settings.ollamaModel, fallbackReason: 'error' });
    } finally {
      setOllamaStatus('ready');
    }
  };

  const handleAddJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    const top1 = summary.items[0];
    const top2 = summary.items[1];
    const musicSnapshot = top1
      ? `${top1.label} (${top1.normalizedPct}%)${top2 ? ` · ${top2.label} (${top2.normalizedPct}%)` : ''}`
      : 'Sin lecturas recientes';
    await pulse.addJournal({
      declaredMood,
      note: journalNote.trim(),
      musicSummary: musicSnapshot,
    });
    setJournalNote('');
    showToast('Nota privada guardada en tu Mood Journal local');
  };

  const filteredJournal = useMemo(() => {
    if (journalFilter === 'all') return pulse.journal;
    return pulse.journal.filter((j) => j.declaredMood === journalFilter);
  }, [pulse.journal, journalFilter]);

  return (
    <div
      className="moodm-page pulse-page"
      style={{ '--pulse-accent': activeAccentColor } as React.CSSProperties}
    >
      {/* Editorial Aura Hero */}
      <div className="pulse-aura-hero">
        <header className="pulse-header">
          <div>
            <p className="pulse-eyebrow">MOODM / PULSE · INTELIGENCIA ACÚSTICA &amp; PAISAJE EMOCIONAL</p>
            <h1>
              <LuHeartPulse size={26} style={{ color: activeAccentColor }} />
              <span>
                Moodm <em>Pulse</em>
              </span>
            </h1>
            <p className="pulse-subtitle">
              Descubre la textura emocional de lo que escuchas y arma transiciones sonoras instantáneas sin salir de tu biblioteca local.
            </p>
          </div>

          <div className="pulse-controls-row">
            <div className="pulse-period-segmented" role="group" aria-label="Periodo de análisis">
              {([7, 30, 90, 0] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`pulse-btn seg ${!forceDemo && periodDays === d ? 'primary' : ''}`}
                  onClick={() => {
                    setForceDemo(false);
                    setPeriodDays(d);
                  }}
                >
                  {d === 0 ? 'Histórico' : `${d} días`}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={`pulse-btn ${forceDemo ? 'primary' : ''}`}
              onClick={() => setForceDemo((v) => !v)}
            >
              <LuSparkles size={13} />
              {forceDemo ? 'Ver mis escuchas' : 'Modo demo'}
            </button>
          </div>
        </header>

        {(isEnabled || forceDemo) && (
          <div className="pulse-kpi-strip">
            <div className="pulse-kpi-cell">
              <small>DOMINANTE</small>
              <strong style={{ color: PULSE_MOOD_MAP[dominantMoodId]?.color || '#fff' }}>
                {summary.items[0]?.label || 'En espera'}
              </strong>
              <span>{summary.items[0]?.normalizedPct ?? 0}% del tiempo escuchado</span>
            </div>
            <div className="pulse-kpi-cell">
              <small>TIEMPO PONDERADO</small>
              <strong>{summary.totalHours} h</strong>
              <span>{summary.periodLabel}</span>
            </div>
            <div className="pulse-kpi-cell">
              <small>ESCUCHA NOCTURNA</small>
              <strong>{summary.nightRatioPct}%</strong>
              <span>Entre 22:00 h y 06:00 h</span>
            </div>
            <div className="pulse-kpi-cell">
              <small>CONFIANZA ACÚSTICA</small>
              <strong>{summary.confidencePct}%</strong>
              <span>{pulse.journal.length} entradas en diario</span>
            </div>
          </div>
        )}
      </div>

      {toast && (
        <div className="pulse-observation-box" role="status" style={{ borderColor: 'rgba(255,255,255,0.26)' }}>
          {toast}
        </div>
      )}

      {/* Privacy & Opt-in Control Bar */}
      <section className={`pulse-privacy-banner ${!isEnabled ? 'is-locked' : ''}`}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxWidth: 680 }}>
          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
            <LuShield size={15} />
            {isEnabled
              ? 'Análisis emocional local activo (almacenamiento aislado · opt-in)'
              : 'Moodm Pulse está desactivado por defecto para proteger tu privacidad'}
          </strong>
          <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.68)' }}>
            {PULSE_ETHICAL_DISCLAIMER}
            {isEnabled && ` · ${pulse.cachedTrackCount} pistas indexadas localmente.`}
          </span>
        </div>

        <div className="pulse-controls-row">
          <button
            type="button"
            className={`pulse-btn ${!isEnabled ? 'primary' : ''}`}
            onClick={() => void pulse.updateSettings({ enabled: !isEnabled })}
          >
            {isEnabled ? 'Pausar Pulse' : 'Activar análisis local'}
          </button>

          {isEnabled && (
            <>
              <button
                type="button"
                className="pulse-btn"
                onClick={() => void pulse.updateSettings({ publicPortrait: !pulse.settings.publicPortrait })}
                title="Decide si el retrato emocional aparece en tu vista de Perfil"
              >
                {pulse.settings.publicPortrait ? <LuEye size={14} /> : <LuEyeOff size={14} />}
                {pulse.settings.publicPortrait ? 'Visible en Perfil' : 'Privado en Perfil'}
              </button>

              {!confirmClear ? (
                <button
                  type="button"
                  className="pulse-btn danger"
                  onClick={() => setConfirmClear(true)}
                >
                  <LuTrash2 size={13} />
                  Limpiar Pulse
                </button>
              ) : (
                <button
                  type="button"
                  className="pulse-btn danger"
                  onClick={() => {
                    setConfirmClear(false);
                    void pulse.clearHistory();
                    showToast('Datos de Pulse borrados; tu historial musical sigue intacto');
                  }}
                >
                  Confirmar borrado
                </button>
              )}
            </>
          )}
        </div>
      </section>

      {(isEnabled || forceDemo) && (
        <>
          {/* Tu paisaje musical interactivo + Mood Shift conectado */}
          <div className="pulse-grid-2">
            <section className="pulse-card">
              <div className="pulse-card-head">
                <div>
                  <h2>Tu paisaje musical</h2>
                  <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.58)' }}>
                    Haz clic en cualquier atmósfera para inspeccionar pistas y sincronizar Mood Shift
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {summary.isDemo && (
                    <span className="pulse-pill" style={{ borderColor: 'rgba(240, 157, 104, 0.45)', color: '#f3b78b' }}>
                      Datos de demostración
                    </span>
                  )}
                  <span className="pulse-pill">Confianza {summary.confidencePct}%</span>
                </div>
              </div>

              <div className="pulse-landscape-list">
                {summary.items.map((item) => {
                  const selected = activeFocusMood === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`pulse-mood-row ${selected ? 'is-selected' : ''}`}
                      onClick={() => handleSelectLandscapeMood(item.id)}
                    >
                      <div className="pulse-mood-meta">
                        <strong>
                          <span className="pulse-mood-dot" style={{ backgroundColor: item.color }} />
                          {item.label}
                          <span style={{ fontWeight: 400, fontSize: 11.5, color: 'rgba(255,255,255,0.54)' }}>
                            · {item.subtitle}
                          </span>
                        </strong>
                        <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                          {item.normalizedPct}%{' '}
                          <span style={{ fontSize: 11, fontWeight: 400, opacity: 0.58 }}>
                            ({item.weightedHours}h)
                          </span>
                        </span>
                      </div>
                      <div className="pulse-bar-track">
                        <div
                          className="pulse-bar-fill"
                          style={{ width: `${Math.max(3, item.normalizedPct)}%`, backgroundColor: item.color }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Pistas reales en la atmósfera enfocada */}
              {focusMoodTracks.length > 0 && (
                <div className="pulse-focus-drawer">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, color: 'rgba(255,255,255,0.62)' }}>
                    <span style={{ fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
                      En tu biblioteca · {PULSE_MOOD_MAP[activeFocusMood].label}
                    </span>
                    <span>Clic para reproducir</span>
                  </div>
                  {focusMoodTracks.map((tr, idx) => (
                    <button
                      key={tr.id}
                      type="button"
                      className="pulse-focus-track-btn"
                      onClick={() => {
                        playerEngine.playTrack(tr, focusMoodTracks, `moodm:pulse:${activeFocusMood}`);
                        showToast(`Reproduciendo «${tr.title}»`);
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <strong>{tr.title}</strong>{' '}
                        <span style={{ opacity: 0.6 }}>— {tr.artists}</span>
                      </span>
                      <LuPlay size={12} style={{ flexShrink: 0, opacity: idx === 0 ? 1 : 0.65 }} />
                    </button>
                  ))}
                </div>
              )}

              <div className="pulse-observation-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
                      Lectura de Pulse
                    </strong>
                    <span className="pulse-pill" data-testid="pulse-insight-source">
                      {ollamaMeta?.source === 'ollama'
                        ? `Ollama (${ollamaMeta.model || pulse.settings.ollamaModel})`
                        : ollamaMeta?.fallbackReason === 'model_missing'
                          ? `Resumen local determinista — modelo ${ollamaMeta.model} no instalado`
                          : ollamaMeta?.fallbackReason === 'timeout'
                            ? 'Resumen local determinista — tiempo agotado en Ollama'
                            : ollamaMeta?.fallbackReason
                              ? 'Resumen local determinista — Ollama no detectado'
                              : 'Resumen local determinista'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="pulse-btn"
                    onClick={() => void handleOllamaInsight()}
                    style={{ padding: '5px 11px', fontSize: 11 }}
                  >
                    <LuSparkles size={12} />
                    {ollamaStatus === 'loading' ? 'Analizando…' : 'Síntesis Ollama local'}
                  </button>
                </div>
                <p style={{ margin: 0 }}>{ollamaSummary || summary.observation}</p>
              </div>
            </section>

            {/* Mood Shift Studio */}
            <section className="pulse-card">
              <div className="pulse-card-head">
                <div>
                  <h2>Estudio Mood Shift</h2>
                  <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.58)' }}>
                    Mantén tu atmósfera actual o construye un puente gradual hacia otra
                  </span>
                </div>
                <div className="pulse-period-segmented">
                  <button
                    type="button"
                    className={`pulse-btn seg ${shiftStrategy === 'continuar' ? 'primary' : ''}`}
                    onClick={() => setShiftStrategy('continuar')}
                  >
                    Inmersión
                  </button>
                  <button
                    type="button"
                    className={`pulse-btn seg ${shiftStrategy === 'transicion' ? 'primary' : ''}`}
                    onClick={() => setShiftStrategy('transicion')}
                  >
                    Puente gradual
                  </button>
                </div>
              </div>

              <div className="pulse-shift-route-bar">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                  <span className="pulse-mood-dot" style={{ backgroundColor: PULSE_MOOD_MAP[dominantMoodId].color }} />
                  {shiftStrategy === 'transicion' ? (
                    <>
                      <span>{PULSE_MOOD_MAP[dominantMoodId].label}</span>
                      <LuArrowRight size={13} style={{ opacity: 0.6 }} />
                      <span className="pulse-mood-dot" style={{ backgroundColor: PULSE_MOOD_MAP[shiftTarget].color }} />
                      <span>{PULSE_MOOD_MAP[shiftTarget].label}</span>
                    </>
                  ) : (
                    <span>Enfoque continuo: {PULSE_MOOD_MAP[shiftTarget].label}</span>
                  )}
                </span>
                <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.58)', fontVariantNumeric: 'tabular-nums' }}>
                  {moodShiftTracks.length} pistas listas
                </span>
              </div>

              <div className="pulse-shift-chips">
                {PULSE_MOODS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`pulse-shift-chip ${shiftTarget === m.id ? 'active' : ''}`}
                    onClick={() => {
                      setShiftTarget(m.id);
                      setShuffleOrder(0);
                    }}
                  >
                    <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                      <span className="pulse-mood-dot" style={{ backgroundColor: m.color }} />
                      {m.label}
                    </strong>
                    <small>{m.subtitle}</small>
                  </button>
                ))}
              </div>

              <div className="pulse-shift-tracks">
                {moodShiftTracks.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 12.5, color: 'rgba(255, 255, 255, 0.58)' }}>
                    Escucha música en tu biblioteca para construir mezclas personalizadas por atmósfera.
                  </p>
                ) : (
                  moodShiftTracks.map((tr, idx) => (
                    <div
                      key={`${tr.trackKey}-${idx}`}
                      className="pulse-shift-track-row"
                      role="button"
                      tabIndex={0}
                      onClick={() => handlePlayShift(idx)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handlePlayShift(idx);
                        }
                      }}
                      title="Haz clic para reproducir desde esta pista"
                    >
                      <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontSize: 11, opacity: 0.48, fontVariantNumeric: 'tabular-nums', width: 18 }}>
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {tr.title} <span style={{ opacity: 0.6, fontWeight: 400 }}>— {tr.artist}</span>
                          </div>
                          <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.56)' }}>
                            {tr.bridgeRole} · Afinidad {tr.targetMatchPct}%
                          </div>
                        </div>
                      </div>
                      <span
                        className="pulse-pill"
                        style={{
                          borderColor: PULSE_MOOD_MAP[tr.dominantMood].color,
                          color: PULSE_MOOD_MAP[tr.dominantMood].color,
                        }}
                      >
                        {PULSE_MOOD_MAP[tr.dominantMood].label}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div className="pulse-controls-row">
                <button type="button" className="pulse-btn primary" onClick={() => handlePlayShift(0)}>
                  <LuPlay size={13} /> Reproducir mix
                </button>
                <button
                  type="button"
                  className="pulse-btn"
                  disabled={moodShiftTracks.length < 3}
                  onClick={() => setShuffleOrder((n) => n + 1)}
                >
                  <LuShuffle size={13} /> Variar orden
                </button>
                <button type="button" className="pulse-btn" onClick={handleSaveShiftPlaylist}>
                  <LuListPlus size={14} /> Guardar en Playlists
                </button>
              </div>
            </section>
          </div>

          {/* Interactive Emotional Timeline */}
          <section className="pulse-card">
            <div className="pulse-card-head">
              <div>
                <h2>
                  <LuClock size={15} style={{ verticalAlign: 'middle', marginRight: 8 }} />
                  Línea de tiempo emocional
                </h2>
                <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.58)' }}>
                  Selecciona cualquier columna para ver el desglose horario o semanal
                </span>
              </div>
              <div className="pulse-controls-row">
                <div className="pulse-period-segmented">
                  {(['day', 'week', 'month'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      className={`pulse-btn seg ${timelineGranularity === g ? 'primary' : ''}`}
                      onClick={() => setTimelineGranularity(g)}
                    >
                      {g === 'day' ? 'Días' : g === 'week' ? 'Semanas' : 'Meses'}
                    </button>
                  ))}
                </div>
                <div className="pulse-period-segmented">
                  {(['all', 'morning', 'afternoon', 'night'] as const).map((dp) => (
                    <button
                      key={dp}
                      type="button"
                      className={`pulse-btn seg ${timelineDaypart === dp ? 'primary' : ''}`}
                      onClick={() => setTimelineDaypart(dp)}
                    >
                      {dp === 'all' ? 'Todo' : dp === 'morning' ? 'Mañana' : dp === 'afternoon' ? 'Tarde' : 'Noche'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {timeline.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: 'rgba(255, 255, 255, 0.58)' }}>
                No hay sesiones suficientes para trazar este segmento horario.
              </p>
            ) : (
              <>
                <div className="pulse-timeline-bars">
                  {timeline.map((pt) => {
                    const isSelected = activeTimelinePoint?.bucketKey === pt.bucketKey;
                    return (
                      <button
                        key={pt.bucketKey}
                        type="button"
                        className={`pulse-tl-col ${isSelected ? 'is-selected' : ''}`}
                        onClick={() => setSelectedTimelineKey(pt.bucketKey)}
                        title={`${pt.label}: ${pt.totalHours} h`}
                      >
                        <div className="pulse-tl-stack">
                          {PULSE_MOODS.map((m) => (
                            <div
                              key={m.id}
                              style={{
                                height: `${pt.percentages[m.id]}%`,
                                backgroundColor: m.color,
                                opacity: 0.92,
                              }}
                            />
                          ))}
                        </div>
                        <small>{pt.label}</small>
                      </button>
                    );
                  })}
                </div>

                {activeTimelinePoint && (
                  <div className="pulse-tl-inspector">
                    <div>
                      <strong style={{ color: '#fff' }}>{activeTimelinePoint.label}</strong>
                      <span style={{ marginLeft: 10, color: 'rgba(255,255,255,0.62)' }}>
                        {activeTimelinePoint.totalHours} h escuchadas · Dominante:{' '}
                        <strong style={{ color: PULSE_MOOD_MAP[activeTimelinePoint.dominantMood].color }}>
                          {PULSE_MOOD_MAP[activeTimelinePoint.dominantMood].label}
                        </strong>
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {PULSE_MOODS.filter((m) => activeTimelinePoint.percentages[m.id] >= 8)
                        .sort((a, b) => activeTimelinePoint.percentages[b.id] - activeTimelinePoint.percentages[a.id])
                        .slice(0, 4)
                        .map((m) => (
                          <span key={m.id} className="pulse-pill">
                            <span className="pulse-mood-dot" style={{ backgroundColor: m.color }} />
                            {m.label} {activeTimelinePoint.percentages[m.id]}%
                          </span>
                        ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>

          {/* Mood Journal */}
          <section className="pulse-card">
            <div className="pulse-card-head">
              <div>
                <h2>
                  <LuBookOpen size={15} style={{ verticalAlign: 'middle', marginRight: 8 }} />
                  Mood Journal (Privado y local)
                </h2>
                <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.58)' }}>
                  Anota cómo te sientes y compáralo libremente con el sonido que elegiste hoy
                </span>
              </div>
              <span className="pulse-pill">
                <LuLock size={11} /> Solo en tu equipo
              </span>
            </div>

            <div className="pulse-journal-mood-pills" role="radiogroup" aria-label="Estado declarado">
              {JOURNAL_MOOD_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className={`pulse-journal-mood-pill ${declaredMood === opt ? 'active' : ''}`}
                  onClick={() => setDeclaredMood(opt)}
                >
                  {opt}
                </button>
              ))}
            </div>

            <form onSubmit={(e) => void handleAddJournal(e)} style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <input
                type="text"
                value={journalNote}
                onChange={(e) => setJournalNote(e.target.value)}
                placeholder={`Nota para «${declaredMood}» (ej. sesión nocturna de enfoque)...`}
                style={{
                  flex: '1 1 260px',
                  padding: '10px 14px',
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.045)',
                  color: '#ffffff',
                  border: '1px solid rgba(255,255,255,0.12)',
                  fontSize: 13,
                }}
              />

              <button type="submit" className="pulse-btn primary">
                Guardar nota
              </button>
            </form>

            {pulse.journal.length > 0 && (
              <>
                {pulse.journal.length > 2 && (
                  <div className="pulse-controls-row" style={{ marginTop: 2 }}>
                    <button
                      type="button"
                      className={`pulse-btn seg ${journalFilter === 'all' ? 'primary' : ''}`}
                      onClick={() => setJournalFilter('all')}
                    >
                      Todas ({pulse.journal.length})
                    </button>
                    {JOURNAL_MOOD_OPTIONS.filter((m) => pulse.journal.some((j) => j.declaredMood === m)).map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`pulse-btn seg ${journalFilter === m ? 'primary' : ''}`}
                        onClick={() => setJournalFilter(m)}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                )}

                <div className="pulse-journal-list">
                  {filteredJournal.map((entry) => (
                    <div key={entry.id} className="pulse-journal-entry">
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ color: '#fff' }}>{entry.declaredMood}</strong>
                          <span className="pulse-pill">
                            <LuActivity size={11} /> {entry.musicSummary}
                          </span>
                        </div>
                        {entry.note && <p style={{ margin: '6px 0 4px', fontSize: 13, opacity: 0.9 }}>{entry.note}</p>}
                        <small style={{ color: 'rgba(255,255,255,0.48)' }}>
                          {entry.createdAt && !Number.isNaN(Date.parse(entry.createdAt))
                            ? new Date(entry.createdAt).toLocaleString('es-MX')
                            : 'Recién guardada'}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="pulse-btn danger"
                        style={{ padding: '6px 10px' }}
                        onClick={() => void pulse.deleteJournal(entry.id)}
                        title="Eliminar nota"
                      >
                        <LuTrash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
