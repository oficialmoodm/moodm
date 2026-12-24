import { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { LuPause, LuPlay, LuSkipForward, LuSkipBack, LuX, LuChevronDown, LuExternalLink, LuAudioLines, LuVolume2, LuVolumeX } from 'react-icons/lu';
import type { OverlayStatePayload } from '@/features/overlay/contracts';
import { buildProsodicLineSyllables } from '@/features/lyrics/syllables';
import { AppleMusicLyricsBg } from './AppleMusicLyricsBg';
import { formatTime } from './state';
import { artworkPalette } from './atmosphere';
import { readInterfacePalette, softenPalette } from './AppearancePalette';
import './widget.css';

const initial: OverlayStatePayload = {
  status: 'idle',
  track: null,
  positionMs: 0,
  durationMs: 0,
  volume: 1,
  isLiked: false,
};

export default function MoodmWidget() {
  const [state, setState] = useState(initial);
  const [anchor, setAnchor] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [visible, setVisible] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const reduce = useReducedMotion();
  const [palette, setPalette] = useState(readInterfacePalette);
  useEffect(() => {
    let generation = 0;
    const update = async () => {
      const current = ++generation;
      let adaptive = true;
      try { adaptive = localStorage.getItem('moodm_auto_cover_palette') !== 'false'; } catch {}
      const base = readInterfacePalette();
      const cover = state.track?.cover;
      const extracted = adaptive && cover ? await artworkPalette(cover) : null;
      if (current === generation) setPalette(extracted ? softenPalette(extracted) : base);
    };
    void update();
    window.addEventListener('storage', update);
    return () => { generation++; window.removeEventListener('storage', update); };
  }, [state.track?.cover]);

  useEffect(() => {
    let alive = true;
    let receivedUpdate = false;
    const offState = window.moodmElectron?.onOverlayState((value) => {
      receivedUpdate = true;
      if (alive) {
        setState(value);
        setAnchor(Date.now());
        setNow(Date.now());
      }
    });
    void window.moodmElectron?.getOverlayInitialState().then((value) => {
      if (alive && !receivedUpdate && value) {
        setState(value);
        setAnchor(Date.now());
        setNow(Date.now());
      }
    }).catch(() => {});
    const offVisible = window.moodmElectron?.onOverlayVisibility((value) => setVisible(value));
    return () => {
      alive = false;
      offState?.();
      offVisible?.();
    };
  }, []);

  useEffect(() => {
    if (state.status !== 'playing' || !state.track) return;
    const timer = setInterval(() => setNow(Date.now()), 50);
    return () => clearInterval(timer);
  }, [state.status, state.track]);

  const position = Math.max(
    0,
    Math.min(
      state.durationMs || Infinity,
      state.positionMs +
        (state.status === 'playing'
          ? Math.max(
              0,
              Math.min(
                3000,
                now - anchor,
                state.playbackValidUntilMs === undefined
                  ? Infinity
                  : Number.isFinite(state.playbackValidUntilMs)
                  ? state.playbackValidUntilMs - anchor
                  : 0
              )
            )
          : 0)
    )
  );

  const activeLine =
    state.lyricsLines &&
    typeof state.activeLineIndex === 'number' &&
    state.activeLineIndex >= 0 &&
    state.lyricsLines[state.activeLineIndex]
      ? state.lyricsLines[state.activeLineIndex]
      : null;

  const nextLine =
    state.lyricsLines &&
    typeof state.activeLineIndex === 'number' &&
    state.activeLineIndex >= 0 &&
    state.activeLineIndex + 1 < state.lyricsLines.length
      ? state.lyricsLines[state.activeLineIndex + 1]
      : null;

  const activeSyllables = useMemo(() => {
    if (!activeLine?.text) return [];
    return buildProsodicLineSyllables(
      { timeMs: activeLine.timeMs, text: activeLine.text },
      nextLine?.timeMs,
    );
  }, [activeLine?.timeMs, activeLine?.text, nextLine?.timeMs]);

  const renderSyllableLine = (compact = false) => {
    if (!activeLine) return null;
    if (!activeSyllables.length) {
      return <span>{activeLine.text}</span>;
    }
    const leadPos = position + 45;
    return (
      <span className={`moodm-widget-syl-line ${compact ? 'is-compact' : ''}`}>
        {activeSyllables.map((syl, idx) => {
          const span = Math.max(55, syl.endMs - syl.timeMs);
          const prog = reduce
            ? leadPos >= syl.timeMs ? 1 : 0.25
            : Math.max(0, Math.min(1, (leadPos - syl.timeMs) / span));
          const isCurrent = prog > 0.02 && prog < 0.98;
          const isSung = prog >= 0.98;
          const opacity = 0.14 + prog * 0.86;
          const translateY = reduce ? 0 : (1 - prog) * 4.5;
          const blurPx = reduce ? 0 : (1 - prog) * 1.4;
          return (
            <span
              key={`${activeLine.timeMs}-${idx}`}
              className={`moodm-widget-syl ${isCurrent ? 'is-current' : isSung ? 'is-sung' : 'is-upcoming'}`}
              style={{
                opacity,
                transform: `translate3d(0, ${translateY.toFixed(2)}px, 0)`,
                filter: blurPx > 0.05 ? `blur(${blurPx.toFixed(2)}px)` : 'none',
              }}
            >
              {syl.text}
            </span>
          );
        })}
      </span>
    );
  };

  const send = (type: 'togglePlay' | 'next' | 'prev' | 'focusMainWindow' | 'closeOverlay' | 'seek', payload?: any) =>
    window.moodmElectron?.sendOverlayAction(payload !== undefined ? { type, payload } : { type });

  const setMode = (value: boolean) => {
    setExpanded(value);
    window.moodmElectron?.setOverlayExpanded?.(value);
  };

  const setMusicVolume = (volume: number) => {
    const next = Math.max(0, Math.min(1, volume));
    setState(current => ({ ...current, volume: next }));
    window.moodmElectron?.sendOverlayAction({ type: 'setVolume', payload: { volume: next } });
  };

  const volumeControl = (
    <label
      className="moodm-widget-volume"
      title={state.volumeControllable ? 'Volumen de la música en Moodm' : 'Disponible al reproducir música desde Moodm'}
    >
      {state.volume <= 0 ? <LuVolumeX /> : <LuVolume2 />}
      <input
        type="range"
        aria-label="Volumen de la música"
        min={0}
        max={1}
        step={0.01}
        value={state.volume}
        disabled={!state.volumeControllable}
        onChange={event => setMusicVolume(Number(event.target.value))}
      />
    </label>
  );

  return (
    <motion.div
      className={`moodm-widget ${expanded ? 'expanded' : ''}`}
      style={{
        '--widget-accent': `rgb(${palette.primary.join(' ')})`,
        '--widget-rgb': palette.primary.join(' '),
        '--widget-rgb-secondary': palette.secondary.join(' '),
      } as React.CSSProperties}
      initial={false}
      animate={{ opacity: visible ? 1 : 0, scale: visible ? 1 : 0.96 }}
      transition={{ duration: reduce ? 0 : 0.18 }}
    >
      <div className="moodm-widget-bg" aria-hidden="true">
        <AppleMusicLyricsBg
          coverUrl={state.track?.cover}
          genre="pop"
          isPlaying={state.status === 'playing'}
          isStatic={Boolean(reduce)}
        />
        <div className={`moodm-widget-bg-orbs ${state.status === 'playing' && !reduce ? 'is-playing' : ''}`} />
        <div className="moodm-widget-bg-scrim" />
      </div>

      <div className="moodm-widget-cover">
        {state.track?.cover ? (
          <img src={state.track.cover} alt="" />
        ) : (
          <div className="moodm-widget-cover-placeholder">
            <LuAudioLines size={16} />
          </div>
        )}
      </div>

      <div className="moodm-widget-body">
        <button
          className="moodm-widget-info"
          onClick={() => setMode(!expanded)}
          aria-label={expanded ? 'Reducir widget' : 'Ampliar widget'}
        >
          <div className="moodm-widget-header-row">
            <small>
              {state.track ? `${formatTime(position)} / ${formatTime(state.durationMs)}` : 'MOODM'}
            </small>
            {activeLine && (
              <span className="moodm-widget-sync-tag">Sincronizado</span>
            )}
          </div>
          <strong>{state.track?.title || 'Esperando música'}</strong>
          <span>{state.track?.artist || 'Abrir Moodm'}</span>
          {expanded && state.track?.album && <span>{state.track.album}</span>}

          {/* Compact lyric subtitle line */}
          {!expanded && activeLine && (
            <div className="moodm-widget-compact-lyric">
              <span className="compact-lyric-text">{renderSyllableLine(true)}</span>
              {activeLine.translation && (
                <span className="compact-lyric-translation">({activeLine.translation})</span>
              )}
            </div>
          )}
        </button>

        {/* Expanded synchronized lyrics showcase */}
        {expanded && (
          <div className="moodm-widget-lyrics-pane">
            {activeLine ? (
              <div className="moodm-widget-active-line-wrapper">
                <div className="moodm-widget-lyric-active">{renderSyllableLine(false)}</div>
                {activeLine.translation && (
                  <div className="moodm-widget-lyric-translation">{activeLine.translation}</div>
                )}
                {nextLine && (
                  <div className="moodm-widget-lyric-next">{nextLine.text}</div>
                )}
              </div>
            ) : (
              <div className="moodm-widget-lyrics-waiting">
                {state.track ? 'Buscando letra de la canción…' : 'Inicia una canción en tu reproductor'}
              </div>
            )}

            <div
              className="moodm-widget-progress"
              style={{
                position: "relative",
                height: 2,
                margin: "9px 0 7px",
                borderRadius: 999,
                background: "rgba(255,255,255,0.14)",
                cursor: state.track && state.durationMs > 1 ? "pointer" : "default",
                overflow: "hidden",
                WebkitAppRegion: "no-drag",
              } as React.CSSProperties}
              onClick={
                state.track && state.durationMs > 1
                  ? (e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                      send('seek', { positionMs: Math.round(ratio * state.durationMs) });
                    }
                  : undefined
              }
            >
              <span
                style={{
                  display: "block",
                  height: "100%",
                  width: `${state.durationMs ? Math.min(100, (position / state.durationMs) * 100) : 0}%`,
                  borderRadius: 999,
                  background: `linear-gradient(90deg, rgba(${palette.primary.join(' ')}, 0.88), rgba(${palette.primary.join(' ')}, 1))`,
                  boxShadow: `0 0 10px rgba(${palette.primary.join(' ')}, 0.45)`,
                  transition: "width 140ms linear",
                }}
              />
            </div>

            <div className="moodm-widget-actions expanded-actions">
              <button aria-label="Anterior" disabled={!state.track} onClick={() => send('prev')}>
                <LuSkipBack />
              </button>
              <button
                aria-label={state.status === 'playing' ? 'Pausar' : 'Reproducir'}
                disabled={!state.track}
                onClick={() => send('togglePlay')}
                className="moodm-widget-play-btn"
              >
                {state.status === 'playing' ? <LuPause /> : <LuPlay />}
              </button>
              <button aria-label="Siguiente" disabled={!state.track} onClick={() => send('next')}>
                <LuSkipForward />
              </button>
              <button aria-label="Abrir Moodm" onClick={() => send('focusMainWindow')}>
                <LuExternalLink />
              </button>
            </div>
            {volumeControl}
          </div>
        )}
      </div>

      {!expanded && (
        <div className="moodm-widget-actions">
          {volumeControl}
          <button
            aria-label={state.status === 'playing' ? 'Pausar' : 'Reproducir'}
            disabled={!state.track}
            onClick={() => send('togglePlay')}
          >
            {state.status === 'playing' ? <LuPause /> : <LuPlay />}
          </button>
          <button aria-label="Siguiente" disabled={!state.track} onClick={() => send('next')}>
            <LuSkipForward />
          </button>
          <button aria-label="Cerrar widget" onClick={() => send('closeOverlay')}>
            <LuX />
          </button>
        </div>
      )}

      {expanded && (
        <button
          className="moodm-widget-collapse"
          aria-label="Reducir widget"
          onClick={() => setMode(false)}
        >
          <LuChevronDown />
        </button>
      )}
    </motion.div>
  );
}
