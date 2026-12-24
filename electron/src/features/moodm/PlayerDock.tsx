import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  LuCheck,
  LuHeart,
  LuListMusic,
  LuMic,
  LuPause,
  LuPictureInPicture2,
  LuPlay,
  LuPlus,
  LuRepeat,
  LuRepeat1,
  LuShuffle,
  LuSkipBack,
  LuSkipForward,
  LuVolume1,
  LuVolume2,
  LuVolumeX,
  LuX,
} from 'react-icons/lu';
import { playerEngine } from '@/features/player/engine/playerEngine';
import { usePlayerStore } from '@/features/player/store/playerStore';
import type { Track } from '@/shared/types';
import { appendTrackToAutoPlaylists, useAccountPlaylists } from './collectionsStore';
import { formatSourceName, formatTime, useArtwork, useLivePosition, useMoodm, type Snapshot } from './state';
import { useCurrentLyricPreview } from './useCurrentLyricPreview';
import { useAppVolume } from './volumeControl';

const DockTimeline = memo(function DockTimeline({
  snapshot,
  total,
  own,
  onSeek,
}: {
  snapshot: Snapshot | null;
  total: number;
  own: boolean;
  onSeek: (valueMs: number) => void;
}) {
  const ms = useLivePosition(snapshot);
  const progressPct = total > 0 ? Math.min(100, Math.max(0, (ms / total) * 100)) : 0;

  return (
    <div className="dock-timeline">
      <span>{formatTime(ms)}</span>
      <input
        type="range"
        className="dock-album-scrubber"
        aria-label="Posición de reproducción"
        min={0}
        max={Math.max(1, total)}
        value={Math.min(ms, total || 1)}
        disabled={!own || !total}
        onChange={(e) => onSeek(Number(e.target.value))}
        style={{
          background: `linear-gradient(to right, rgb(var(--mood-primary, 255 255 255)) 0%, rgb(var(--mood-secondary, 255 255 255)) ${progressPct}%, rgba(255, 255, 255, 0.18) ${progressPct}%, rgba(255, 255, 255, 0.18) 100%)`,
          height: 5,
          borderRadius: 999,
          appearance: 'none',
          opacity: 1,
        }}
      />
      <span>{formatTime(total)}</span>
    </div>
  );
});

const DockLiveLyricLink = memo(function DockLiveLyricLink({
  title,
  artist,
  total,
  trackId,
  snapshot,
}: {
  title: string;
  artist: string;
  total: number;
  trackId?: string;
  snapshot: Snapshot | null;
}) {
  const ms = useLivePosition(snapshot);
  const liveLyric = useCurrentLyricPreview({
    title,
    artist,
    durationMs: total,
    positionMs: ms,
    trackId,
  });

  return (
    <Link
      to="/lyrics"
      className="dock-live-lyric-link"
      title={liveLyric.line ? `${liveLyric.line} — Clic para abrir Letras` : 'Ver letra completa'}
    >
      <span>{liveLyric.line || 'Ver letra'}</span>
    </Link>
  );
});

export function PlayerDock() {
  const { snapshot, nativeSnapshot, isLocalPlayback, favorites, toggleFavorite } = useMoodm();
  const localTrack = usePlayerStore((s) => s.currentTrack);
  const localStatus = usePlayerStore((s) => s.status);
  const localDur = usePlayerStore((s) => s.durationMs);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const repeat = usePlayerStore((s) => s.repeat);
  const queue = usePlayerStore((s) => s.queue);
  const playbackRate = usePlayerStore((s) => s.playbackRate ?? 1);
  const setQueue = usePlayerStore((s) => s.setQueue);
  const reduceMotion = useReducedMotion();

  const native = nativeSnapshot?.Observed || nativeSnapshot?.Current || snapshot?.Observed || snapshot?.Current;

  const isNativePlaying = nativeSnapshot?.Playback === 'Playing';
  const isLocalPlaying = localStatus === 'playing' || localStatus === 'loading';
  const own = Boolean(isLocalPlayback && localTrack && (isLocalPlaying || (localStatus === 'paused' && !isNativePlaying)));
  const playing = own ? localStatus === 'playing' : snapshot?.Playback === 'Playing';
  const title = own ? localTrack?.title : native?.Title;
  const rawArtist = own ? localTrack?.artists : native?.Artist;
  const artist = rawArtist ? rawArtist.split(/\s+[—–]\s+/)[0].trim() : '';
  const album = own
    ? typeof localTrack?.album === 'string'
      ? localTrack.album
      : localTrack?.album?.title || ''
    : native?.Album || '';
  const total = own ? localDur || localTrack?.durationMs || 0 : native?.DurationMs || 0;
  const trackId = own ? localTrack?.id : native?.TrackId;
  const art = useArtwork(own ? localTrack?.coverUrl : native?.ArtworkPath, title || '', artist, album);

  const isFav = Boolean(trackId && favorites.includes(trackId));

  const volumeCtrl = useAppVolume(own ? 'Moodm' : native?.Source, own);

  const { owner, playlists, addTrack, create } = useAccountPlaylists();
  const [playlistMenuOpen, setPlaylistMenuOpen] = useState(false);
  const [queueMenuOpen, setQueueMenuOpen] = useState(false);
  const [quickPlaylistName, setQuickPlaylistName] = useState('');
  const [addedFeedback, setAddedFeedback] = useState<string | null>(null);
  const [dockNotice, setDockNotice] = useState<string | null>(null);

  const popoverRef = useRef<HTMLDivElement>(null);
  const queuePopoverRef = useRef<HTMLDivElement>(null);

  const showDockNotice = useCallback((msg: string) => {
    setDockNotice(msg);
    window.setTimeout(() => {
      setDockNotice((cur) => (cur === msg ? null : cur));
    }, 2600);
  }, []);

  const currentAsTrack = useMemo<Track | null>(() => {
    if (!title) return null;
    if (own && localTrack) {
      return {
        ...localTrack,
        coverUrl: art || localTrack.coverUrl,
      };
    }
    const id = trackId || `smtc:${title.toLowerCase()}::${artist.toLowerCase()}`;
    return {
      id,
      title,
      artists: artist || 'Artista desconocido',
      album: album ? { id: '', title: album } : undefined,
      coverUrl: art || '',
      durationMs: total || 180000,
      playCount: 1,
      source: native?.Source ? `smtc:${native.Source}` : 'smtc',
    };
  }, [album, art, artist, localTrack, native?.Source, own, title, total, trackId]);

  const lastAutoTrackRef = useRef<string>('');
  useEffect(() => {
    if (!currentAsTrack || !playing) return;
    const key = `${owner}:${currentAsTrack.id}`;
    if (lastAutoTrackRef.current === key) return;
    lastAutoTrackRef.current = key;
    appendTrackToAutoPlaylists(owner, currentAsTrack);
  }, [currentAsTrack, owner, playing]);

  useEffect(() => {
    if (!playlistMenuOpen && !queueMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (playlistMenuOpen && popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPlaylistMenuOpen(false);
      }
      if (queueMenuOpen && queuePopoverRef.current && !queuePopoverRef.current.contains(e.target as Node)) {
        setQueueMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPlaylistMenuOpen(false);
        setQueueMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [playlistMenuOpen, queueMenuOpen]);

  const runExternalCommand = (cmd: 'media:toggle' | 'media:previous' | 'media:next') => {
    if (!window.moodmElectron?.moodmAgent) {
      showDockNotice('Control externo disponible en la app de escritorio');
      return;
    }
    void window.moodmElectron
      .moodmAgent(cmd)
      .then((res) => {
        if (res === 'unavailable') {
          showDockNotice('Control directo disponible en la app de escritorio');
        }
      })
      .catch(() => {
        showDockNotice('Control externo disponible en la app de escritorio');
      });
  };

  const handleToggle = () => {
    if (own) {
      playerEngine.togglePlayPause();
      return;
    }
    runExternalCommand('media:toggle');
  };

  const handlePrev = () => {
    if (own) {
      playerEngine.skipPrevious();
      return;
    }
    runExternalCommand('media:previous');
  };

  const handleNext = () => {
    if (own) {
      playerEngine.skipNext();
      return;
    }
    runExternalCommand('media:next');
  };

  const handleCyclePlaybackRate = () => {
    if (!own) {
      showDockNotice('Velocidad disponible al reproducir mezclas o audio local en Moodm');
      return;
    }
    const rates = [0.75, 1, 1.25, 1.5];
    const curIdx = rates.findIndex((r) => Math.abs(r - playbackRate) < 0.02);
    const nextRate = rates[(curIdx + 1) % rates.length];
    playerEngine.setPlaybackRate(nextRate);
    showDockNotice(`Velocidad de reproducción: ${nextRate}×`);
  };

  const handleSeek = useCallback((valueMs: number) => {
    if (own) playerEngine.seek(valueMs);
  }, [own]);

  const handleReturnToNative = () => {
    playerEngine.stop();
    if (nativeSnapshot?.Playback !== 'Playing') {
      void window.moodmElectron?.moodmAgent('media:toggle').catch(() => {});
    }
  };

  const handleStopLocal = () => {
    playerEngine.stop();
  };

  const handleToggleShuffle = () => {
    playerEngine.setShuffle(!shuffle);
  };

  const handleCycleRepeat = () => {
    const next = repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off';
    playerEngine.setRepeat(next);
  };

  const handleAddToPlaylist = (playlistId: string) => {
    if (!currentAsTrack) return;
    const updated = addTrack(playlistId, currentAsTrack);
    const targetPl = updated.find((p) => p.id === playlistId);
    setAddedFeedback(playlistId);
    if (targetPl) {
      showDockNotice(`Guardada en «${targetPl.name}» (${targetPl.tracks.length} pistas)`);
    }
    setTimeout(() => setAddedFeedback(null), 1600);
  };

  const handleQuickCreate = () => {
    if (!quickPlaylistName.trim() || !currentAsTrack) return;
    const res = create({
      name: quickPlaylistName.trim(),
      coverUrl: currentAsTrack.coverUrl,
      tracks: [currentAsTrack],
    });
    if (res.ok && res.playlist) {
      setQuickPlaylistName('');
      setAddedFeedback(res.playlist.id);
      showDockNotice(`Playlist «${res.playlist.name}» creada (1 pista)`);
      setTimeout(() => setAddedFeedback(null), 1600);
    }
  };

  return (
    <footer
      className={`moodm-player-dock${playing ? ' is-playing' : ''}`}
      style={{
        position: 'relative',
        background: title
          ? 'linear-gradient(125deg, rgba(var(--mood-primary, 170 150 130), 0.24) 0%, rgba(var(--mood-secondary, 110 130 155), 0.14) 48%, rgba(12, 14, 18, 0.90) 100%)'
          : undefined,
        borderColor: title ? 'rgba(var(--mood-primary, 255 255 255), 0.28)' : undefined,
      }}
    >
      {dockNotice && (
        <div
          role="status"
          style={{
            position: 'absolute',
            top: -36,
            right: 24,
            padding: '5px 12px',
            borderRadius: 999,
            background: 'rgba(15, 20, 28, 0.96)',
            border: '1px solid rgba(255,255,255,0.18)',
            color: '#e2e8f0',
            fontSize: 11.5,
            fontWeight: 600,
            boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
            zIndex: 80,
            pointerEvents: 'none',
          }}
        >
          {dockNotice}
        </div>
      )}
      {/* Left: Cover + Track metadata */}
      <div className="dock-track">
        <Link to="/lyrics" className="dock-art-link" title="Abrir vista inmersiva de Letras">
          {art ? (
            <img src={art} alt={title ? `Portada de ${title}` : 'Portada'} className="dock-art-img" />
          ) : (
            <div className="dock-art">♪</div>
          )}
          {playing && (
            <span className="dock-eq-badge" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          )}
        </Link>
        <div className="dock-track-info">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <strong title={title || 'Sin reproducción'} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {title || 'Reproduce música para empezar'}
            </strong>
            {own ? (
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 600,
                  padding: '1px 6px',
                  borderRadius: 6,
                  background: 'rgba(255,255,255,0.12)',
                  color: '#93c5fd',
                  whiteSpace: 'nowrap',
                }}
                title="Reproduciendo pista local de Moodm"
              >
                Local
              </span>
            ) : native?.Source ? (
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 600,
                  padding: '1px 6px',
                  borderRadius: 6,
                  background: 'rgba(255,255,255,0.08)',
                  color: '#cbd5e1',
                  whiteSpace: 'nowrap',
                }}
                title={`Seguimiento en vivo de ${formatSourceName(native.Source)}`}
              >
                {formatSourceName(native.Source)}
              </span>
            ) : null}
          </div>
          <small style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {artist ? (
                <Link to={`/artist/${encodeURIComponent(artist)}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                  {artist}
                </Link>
              ) : (
                'Moodm Audio Engine'
              )}
              {album ? ` · ${album}` : ''}
            </span>
            {own && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 'auto' }}>
                {native?.Title && (
                  <button
                    type="button"
                    onClick={handleReturnToNative}
                    title={`Volver a ${formatSourceName(native?.Source)}: ${native.Title}`}
                    style={{
                      background: 'rgba(255,255,255,0.1)',
                      border: '1px solid rgba(255,255,255,0.18)',
                      borderRadius: 999,
                      padding: '1px 7px',
                      color: '#fff',
                      fontSize: 10,
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span>Volver a {formatSourceName(native?.Source)}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleStopLocal}
                  title="Detener reproductor local y liberar audio"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#94a3b8',
                    cursor: 'pointer',
                    padding: 2,
                    display: 'inline-flex',
                    alignItems: 'center',
                  }}
                >
                  <LuX size={13} />
                </button>
              </span>
            )}
          </small>
        </div>
      </div>

      {/* Center: Transport + Colored Scrubber */}
      <div className="dock-transport" style={{ minWidth: 0 }}>
        <div className="dock-buttons">
          <motion.button
            type="button"
            className={`dock-mode-btn${shuffle ? ' is-active' : ''}`}
            aria-label={shuffle ? 'Desactivar aleatorio' : 'Activar aleatorio'}
            title={shuffle ? 'Aleatorio activado' : 'Aleatorio'}
            onClick={handleToggleShuffle}
            whileHover={reduceMotion ? undefined : { scale: 1.12 }}
            whileTap={reduceMotion ? undefined : { scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 480, damping: 24 }}
          >
            <LuShuffle size={14} />
          </motion.button>
          <motion.button
            type="button"
            className="dock-skip-btn"
            aria-label="Anterior"
            disabled={!title}
            onClick={handlePrev}
            whileHover={reduceMotion || !title ? undefined : { scale: 1.12, x: -1 }}
            whileTap={reduceMotion || !title ? undefined : { scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 480, damping: 24 }}
          >
            <LuSkipBack size={16} />
          </motion.button>
          <motion.button
            type="button"
            className="dock-play"
            aria-label={playing ? 'Pausar' : 'Reproducir'}
            disabled={!title}
            onClick={handleToggle}
            whileHover={reduceMotion || !title ? undefined : { scale: 1.08 }}
            whileTap={reduceMotion || !title ? undefined : { scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 520, damping: 22 }}
          >
            {playing ? <LuPause size={16} /> : <LuPlay size={16} style={{ marginLeft: 2 }} />}
          </motion.button>
          <motion.button
            type="button"
            className="dock-skip-btn"
            aria-label="Siguiente"
            disabled={!title}
            onClick={handleNext}
            whileHover={reduceMotion || !title ? undefined : { scale: 1.12, x: 1 }}
            whileTap={reduceMotion || !title ? undefined : { scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 480, damping: 24 }}
          >
            <LuSkipForward size={16} />
          </motion.button>
          <motion.button
            type="button"
            className={`dock-mode-btn${repeat !== 'off' ? ' is-active' : ''}`}
            aria-label={
              repeat === 'off'
                ? 'Repetir desactivado'
                : repeat === 'all'
                  ? 'Repetir cola'
                  : 'Repetir canción'
            }
            title={
              repeat === 'off'
                ? 'Repetir: Desactivado'
                : repeat === 'all'
                  ? 'Repetir: Toda la cola'
                  : 'Repetir: Una canción'
            }
            onClick={handleCycleRepeat}
            whileHover={reduceMotion ? undefined : { scale: 1.12 }}
            whileTap={reduceMotion ? undefined : { scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 480, damping: 24 }}
          >
            {repeat === 'one' ? <LuRepeat1 size={14} /> : <LuRepeat size={14} />}
          </motion.button>
        </div>

        <DockTimeline snapshot={snapshot} total={total} own={own} onSeek={handleSeek} />
      </div>

      {/* Center-Right: Live Lyric Shortcut Pill (between Transport and Tools) */}
      {title && (
        <DockLiveLyricLink
          title={title}
          artist={artist}
          total={total}
          trackId={trackId}
          snapshot={snapshot}
        />
      )}

      {/* Right: Favorite, Add to Playlist, Lyrics shortcut, Widget, Real App Volume */}
      <div className="dock-tools">
        <motion.button
          type="button"
          className={`dock-tool-btn${isFav ? ' is-fav' : ''}`}
          aria-label={isFav ? 'Quitar de favoritos' : 'Añadir a favoritos'}
          title={isFav ? 'En favoritos' : 'Añadir a favoritos'}
          disabled={!trackId}
          onClick={() => trackId && void toggleFavorite(trackId)}
          style={{ color: isFav ? 'rgb(var(--mood-primary, 255 255 255))' : undefined }}
          whileHover={reduceMotion || !trackId ? undefined : { scale: 1.12 }}
          whileTap={reduceMotion || !trackId ? undefined : { scale: 0.88 }}
          transition={{ type: 'spring', stiffness: 480, damping: 22 }}
        >
          <LuHeart fill={isFav ? 'currentColor' : 'none'} />
        </motion.button>

        <div ref={popoverRef} style={{ position: 'relative' }}>
          <motion.button
            type="button"
            className="dock-tool-btn"
            aria-label="Agregar a playlist"
            title="Agregar canción a playlist"
            disabled={!currentAsTrack}
            onClick={() => setPlaylistMenuOpen((v) => !v)}
            whileHover={reduceMotion || !currentAsTrack ? undefined : { scale: 1.12 }}
            whileTap={reduceMotion || !currentAsTrack ? undefined : { scale: 0.88 }}
            transition={{ type: 'spring', stiffness: 480, damping: 22 }}
          >
            <LuPlus />
          </motion.button>

          {playlistMenuOpen && currentAsTrack && (
            <div className="dock-playlist-popover" role="dialog" aria-label="Agregar a playlist">
              <strong style={{ fontSize: 12, color: '#fff', marginBottom: 4 }}>
                Agregar «{currentAsTrack.title}» a playlist
              </strong>
              <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                <input
                  value={quickPlaylistName}
                  onChange={(e) => setQuickPlaylistName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleQuickCreate();
                  }}
                  placeholder="Nueva playlist…"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: '6px 9px',
                    borderRadius: 8,
                    border: '1px solid rgba(255,255,255,0.14)',
                    background: 'rgba(255,255,255,0.06)',
                    color: '#fff',
                    fontSize: 11.5,
                  }}
                />
                <button
                  type="button"
                  onClick={handleQuickCreate}
                  disabled={!quickPlaylistName.trim()}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'rgb(var(--mood-primary, 255 255 255))',
                    color: '#090a0c',
                    fontWeight: 700,
                    fontSize: 11,
                  }}
                >
                  Crear
                </button>
              </div>
              {playlists.length === 0 ? (
                <small style={{ color: '#94a3b8', fontSize: 11 }}>
                  Aún no tienes playlists. Crea una arriba al instante.
                </small>
              ) : (
                playlists.map((pl) => {
                  const hasTrack = pl.tracks.some(
                    (t) =>
                      t.id === currentAsTrack.id ||
                      t.title.toLowerCase() === currentAsTrack.title.toLowerCase(),
                  );
                  const justAdded = addedFeedback === pl.id;
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => handleAddToPlaylist(pl.id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: justAdded || hasTrack ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.04)',
                        border: '1px solid rgba(255,255,255,0.08)',
                        color: '#f1f5f9',
                        fontSize: 12,
                        textAlign: 'left',
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {pl.name}{' '}
                        <small style={{ color: '#94a3b8', fontSize: 10.5 }}>({pl.tracks.length})</small>
                      </span>
                      <span style={{ fontSize: 11, color: '#a3b8c2', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        {justAdded || hasTrack ? <LuCheck size={13} /> : <LuPlus size={13} />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          className="dock-tool-btn"
          aria-label={`Velocidad de reproducción ${own ? playbackRate : 1}x`}
          title={
            own
              ? `Velocidad: ${playbackRate}× (clic para cambiar)`
              : 'Velocidad ajustable al reproducir audio local o mixes en Moodm'
          }
          onClick={handleCyclePlaybackRate}
          style={{
            width: 'auto',
            padding: '0 10px',
            fontSize: 13,
            fontWeight: 700,
            opacity: own ? 1 : 0.65,
          }}
        >
          {own ? `${playbackRate}×` : '1×'}
        </button>

        <div ref={queuePopoverRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className="dock-tool-btn"
            aria-label="Cola de reproducción"
            title={`Cola de reproducción (${queue.length} pistas)`}
            onClick={() => {
              setQueueMenuOpen((v) => !v);
              setPlaylistMenuOpen(false);
            }}
          >
            <LuListMusic size={19} />
          </button>

          {queueMenuOpen && (
            <div
              className="dock-playlist-popover"
              role="dialog"
              aria-label="Cola de reproducción"
              style={{ width: 310, maxHeight: 320, overflowY: 'auto' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <strong style={{ fontSize: 12, color: '#fff' }}>
                  Cola de reproducción ({queue.length})
                </strong>
                {queue.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setQueue([]);
                      showDockNotice('Cola vaciada');
                    }}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: '#94a3b8',
                      fontSize: 11,
                      cursor: 'pointer',
                    }}
                  >
                    Limpiar
                  </button>
                )}
              </div>
              {!own && native?.Title && (
                <div
                  style={{
                    padding: '7px 9px',
                    borderRadius: 8,
                    background: 'rgba(255,255,255,0.06)',
                    marginBottom: 6,
                    fontSize: 11.5,
                  }}
                >
                  <small style={{ display: 'block', color: '#93c5fd', fontSize: 10 }}>
                    SONANDO EN {formatSourceName(native.Source).toUpperCase()}
                  </small>
                  <strong style={{ display: 'block', color: '#fff' }}>{native.Title}</strong>
                  <span style={{ color: '#94a3b8', fontSize: 11 }}>{artist}</span>
                </div>
              )}
              {queue.length === 0 ? (
                <small style={{ color: '#94a3b8', fontSize: 11.5, lineHeight: 1.45, display: 'block' }}>
                  No hay pistas en la cola local. Reproduce una playlist o un mix de Mood Shift para encolar canciones.
                </small>
              ) : (
                queue.map((qt, idx) => {
                  const isCurrentQ = own && localTrack?.id === qt.id;
                  return (
                    <div
                      key={`${qt.id}-${idx}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '6px 8px',
                        borderRadius: 8,
                        background: isCurrentQ ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.03)',
                        marginBottom: 4,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => void playerEngine.playTrack(qt, queue, undefined, undefined, idx, true)}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          background: 'transparent',
                          border: 'none',
                          color: '#f1f5f9',
                          textAlign: 'left',
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        <strong style={{ display: 'block', fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {isCurrentQ ? '▶ ' : `${idx + 1}. `}
                          {qt.title}
                        </strong>
                        <small style={{ display: 'block', color: '#94a3b8', fontSize: 10.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {qt.artists}
                        </small>
                      </button>
                      <button
                        type="button"
                        aria-label={`Quitar ${qt.title} de la cola`}
                        onClick={() => {
                          const nextQ = queue.filter((_, i) => i !== idx);
                          setQueue(nextQ);
                        }}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#94a3b8',
                          cursor: 'pointer',
                          padding: 2,
                        }}
                      >
                        <LuX size={13} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        <Link to="/lyrics" className="dock-lyrics-pill" title="Abrir vista inmersiva de Letras">
          <LuMic size={13} />
          <span>Letras</span>
        </Link>

        <motion.button
          type="button"
          className="dock-tool-btn"
          aria-label="Alternar widget flotante"
          title="Alternar widget flotante"
          onClick={() => void window.moodmElectron?.toggleOverlay?.()}
          whileHover={reduceMotion ? undefined : { scale: 1.12 }}
          whileTap={reduceMotion ? undefined : { scale: 0.88 }}
          transition={{ type: 'spring', stiffness: 480, damping: 22 }}
        >
          <LuPictureInPicture2 />
        </motion.button>

        <div className="dock-volume-wrap" title={`Volumen de ${volumeCtrl.targetLabel}`}>
          <button
            type="button"
            className="dock-tool-btn"
            aria-label={volumeCtrl.muted ? 'Activar sonido' : 'Silenciar'}
            title={`${volumeCtrl.muted ? 'Activar' : 'Silenciar'} (${volumeCtrl.targetLabel})`}
            onClick={volumeCtrl.toggleMute}
            style={{ width: 26, height: 26 }}
          >
            {volumeCtrl.muted || volumeCtrl.volume <= 0.01 ? (
              <LuVolumeX size={15} className="dock-volume-icon" />
            ) : volumeCtrl.volume < 0.5 ? (
              <LuVolume1 size={15} className="dock-volume-icon" />
            ) : (
              <LuVolume2 size={15} className="dock-volume-icon" />
            )}
          </button>
          <input
            type="range"
            aria-label="Volumen"
            min={0}
            max={1}
            step={0.01}
            value={volumeCtrl.volume}
            onChange={(e) => volumeCtrl.setVolume(Number(e.target.value))}
          />
        </div>
      </div>
    </footer>
  );
}
