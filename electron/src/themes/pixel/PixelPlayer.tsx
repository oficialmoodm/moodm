import type { RefObject } from 'react';
import { Link } from 'react-router-dom';
import {
  LuCheck,
  LuHeart,
  LuMic,
  LuPause,
  LuPictureInPicture2,
  LuPlay,
  LuPlus,
  LuSkipBack,
  LuSkipForward,
  LuVolume1,
  LuVolume2,
  LuVolumeX,
} from 'react-icons/lu';
import type { Track } from '@/shared/types';
import type { PixelPlayerStyle } from '../theme-types';

function formatTime(ms: number) {
  if (!Number.isFinite(ms) || ms <= 0) return '0:00';
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function PixelCassetteSprite({ animate }: { animate: boolean }) {
  return (
    <svg
      viewBox="0 0 64 40"
      width="64"
      height="40"
      shapeRendering="crispEdges"
      className="pixel-sprite pixel-cassette-sprite"
      data-playing={animate ? 'true' : 'false'}
      aria-hidden="true"
    >
      {/* Shell */}
      <rect x="2" y="2" width="60" height="36" fill="var(--pixel-surface-raised)" />
      <rect x="2" y="2" width="60" height="2" fill="var(--pixel-border)" />
      <rect x="2" y="36" width="60" height="2" fill="var(--pixel-bg)" />
      <rect x="2" y="2" width="2" height="36" fill="var(--pixel-border)" />
      <rect x="60" y="2" width="2" height="36" fill="var(--pixel-bg)" />

      {/* Top Label Strip */}
      <rect x="8" y="6" width="48" height="9" fill="var(--pixel-text)" />
      <rect x="10" y="9" width="28" height="2" fill="var(--pixel-accent)" />
      <rect x="42" y="9" width="10" height="2" fill="var(--pixel-bg)" />

      {/* Tape Window */}
      <rect x="12" y="17" width="40" height="12" fill="var(--pixel-bg)" />
      <rect x="24" y="19" width="16" height="8" fill="var(--pixel-surface)" />
      <rect x="26" y="21" width="12" height="4" fill="var(--pixel-accent)" />

      {/* Left Reel */}
      <g className={animate ? 'pixel-reel-spin' : undefined}>
        <rect x="16" y="20" width="6" height="6" fill="var(--pixel-text)" />
        <rect x="18" y="22" width="2" height="2" fill="var(--pixel-bg)" />
        <rect x="18" y="20" width="2" height="1" fill="var(--pixel-accent)" />
        <rect x="18" y="25" width="2" height="1" fill="var(--pixel-accent)" />
      </g>

      {/* Right Reel */}
      <g className={animate ? 'pixel-reel-spin' : undefined}>
        <rect x="42" y="20" width="6" height="6" fill="var(--pixel-text)" />
        <rect x="44" y="22" width="2" height="2" fill="var(--pixel-bg)" />
        <rect x="44" y="20" width="2" height="1" fill="var(--pixel-accent)" />
        <rect x="44" y="25" width="2" height="1" fill="var(--pixel-accent)" />
      </g>

      {/* Bottom trapezoid pins */}
      <rect x="16" y="32" width="32" height="4" fill="var(--pixel-border)" />
      <rect x="20" y="33" width="3" height="2" fill="var(--pixel-bg)" />
      <rect x="41" y="33" width="3" height="2" fill="var(--pixel-bg)" />
    </svg>
  );
}

function PixelVinylSprite({ animate }: { animate: boolean }) {
  return (
    <svg
      viewBox="0 0 44 44"
      width="44"
      height="44"
      shapeRendering="crispEdges"
      className="pixel-sprite pixel-vinyl-sprite"
      data-playing={animate ? 'true' : 'false'}
      aria-hidden="true"
    >
      <g className={animate ? 'pixel-disc-spin' : undefined}>
        <rect x="10" y="4" width="24" height="36" fill="var(--pixel-bg)" />
        <rect x="6" y="8" width="32" height="28" fill="var(--pixel-bg)" />
        <rect x="4" y="12" width="36" height="20" fill="var(--pixel-bg)" />
        {/* Grooves */}
        <rect x="12" y="8" width="20" height="2" fill="var(--pixel-border)" />
        <rect x="12" y="34" width="20" height="2" fill="var(--pixel-border)" />
        <rect x="8" y="14" width="2" height="16" fill="var(--pixel-surface-raised)" />
        <rect x="34" y="14" width="2" height="16" fill="var(--pixel-surface-raised)" />
        {/* Center Label */}
        <rect x="16" y="16" width="12" height="12" fill="var(--pixel-accent)" />
        <rect x="20" y="20" width="4" height="4" fill="var(--pixel-text)" />
        <rect x="21" y="21" width="2" height="2" fill="var(--pixel-bg)" />
      </g>
      {/* Tonearm */}
      <rect
        x="36"
        y="6"
        width="4"
        height="4"
        fill="var(--pixel-text-muted)"
      />
      <rect
        x={animate ? 28 : 35}
        y="10"
        width="2"
        height="16"
        fill="var(--pixel-text)"
      />
    </svg>
  );
}

function PixelConsoleReadout({
  title,
  playing,
  animate,
  progressPct,
}: {
  title: string;
  playing: boolean;
  animate: boolean;
  progressPct: number;
}) {
  const filledBlocks = Math.round((Math.min(100, Math.max(0, progressPct)) / 100) * 12);
  const heights = [3, 6, 4, 7, 5, 8, 4, 6];

  return (
    <div className="pixel-console-lcd" aria-label="Pantalla retro del reproductor">
      <div className="pixel-console-lcd-top">
        <span className="pixel-console-badge">
          {playing ? 'PLAY' : title ? 'PAUSE' : 'IDLE'}
        </span>
        <div className="pixel-console-eq" data-playing={animate ? 'true' : 'false'}>
          {heights.map((h, i) => (
            <span
              key={i}
              className="pixel-console-eq-bar"
              style={{
                height: playing ? `${h * 2}px` : '4px',
                animationDelay: `${i * 0.11}s`,
              }}
            />
          ))}
        </div>
      </div>
      <div className="pixel-console-meter" aria-hidden="true">
        {Array.from({ length: 12 }).map((_, i) => (
          <span
            key={i}
            className={
              i < filledBlocks
                ? 'pixel-console-cell filled'
                : 'pixel-console-cell'
            }
          />
        ))}
      </div>
    </div>
  );
}

export interface PixelPlayerProps {
  title: string;
  artist: string;
  album: string;
  art: string;
  playing: boolean;
  ms: number;
  total: number;
  progressPct: number;
  own: boolean;
  isFav: boolean;
  trackId?: string;
  currentAsTrack: Track | null;
  liveLyricLine?: string;
  volumeCtrl: {
    volume: number;
    muted: boolean;
    targetLabel: string;
    setVolume: (v: number) => void;
    toggleMute: () => void;
  };
  playlists: Array<{ id: string; name: string; tracks: Array<{ id: string; title: string }> }>;
  quickPlaylistName: string;
  setQuickPlaylistName: (value: string) => void;
  playlistMenuOpen: boolean;
  setPlaylistMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  addedFeedback: string | null;
  popoverRef: RefObject<HTMLDivElement | null>;
  handleToggle: () => void;
  handlePrev: () => void;
  handleNext: () => void;
  handleSeek: (valueMs: number) => void;
  handleAddToPlaylist: (playlistId: string) => void;
  handleQuickCreate: () => void;
  onToggleFavorite: () => void;
  playerStyle: PixelPlayerStyle;
  pixelateCovers: boolean;
  reduceMotion: boolean;
  isDocumentVisible: boolean;
}

export function PixelPlayer({
  title,
  artist,
  album,
  art,
  playing,
  ms,
  total,
  progressPct,
  own,
  isFav,
  trackId,
  currentAsTrack,
  liveLyricLine,
  volumeCtrl,
  playlists,
  quickPlaylistName,
  setQuickPlaylistName,
  playlistMenuOpen,
  setPlaylistMenuOpen,
  addedFeedback,
  popoverRef,
  handleToggle,
  handlePrev,
  handleNext,
  handleSeek,
  handleAddToPlaylist,
  handleQuickCreate,
  onToggleFavorite,
  playerStyle,
  pixelateCovers,
  reduceMotion,
  isDocumentVisible,
}: PixelPlayerProps) {
  const animate = playing && !reduceMotion && isDocumentVisible;

  return (
    <footer
      className={`moodm-player-dock pixel-player-dock pixel-player-mode-${playerStyle}`}
      data-pixel-player-style={playerStyle}
      style={{ position: 'relative' }}
    >
      {/* Left: Retro deck emblem + Cover + Track metadata */}
      <div className="dock-track pixel-dock-track">
        {playerStyle === 'cassette' && <PixelCassetteSprite animate={animate} />}
        {playerStyle === 'vinyl' && <PixelVinylSprite animate={animate} />}

        {art ? (
          <img
            src={art}
            alt={title ? `Portada de ${title}` : 'Portada'}
            className={`dock-art-img ${pixelateCovers ? 'pixel-cover-pixelated' : ''}`}
          />
        ) : (
          <div className="dock-art pixel-dock-art-fallback">♪</div>
        )}

        <div className="dock-track-info">
          <strong title={title || 'Sin reproducción'}>
            {title || 'Reproduce música para empezar'}
          </strong>
          <small>
            {artist ? (
              <Link
                to={`/artist/${encodeURIComponent(artist)}`}
                style={{ color: 'inherit', textDecoration: 'none' }}
              >
                {artist}
              </Link>
            ) : (
              'Moodm Audio Engine'
            )}
            {album ? ` · ${album}` : ''}
          </small>
        </div>
      </div>

      {/* Center: Hardware-style Transport + Stepped Timeline (plus Console LCD when in console mode) */}
      <div className="dock-transport pixel-dock-transport" style={{ minWidth: 0 }}>
        {playerStyle === 'console' && (
          <PixelConsoleReadout
            title={title}
            playing={playing}
            animate={animate}
            progressPct={progressPct}
          />
        )}

        <div className="pixel-transport-stack">
          <div className="dock-buttons pixel-dock-buttons" style={{ gap: 10, flexWrap: 'nowrap' }}>
            <button
              type="button"
              className="pixel-ctrl-btn"
              aria-label="Anterior"
              disabled={!title}
              onClick={handlePrev}
            >
              <LuSkipBack />
            </button>
            <button
              type="button"
              className="dock-play pixel-ctrl-btn pixel-play-btn"
              aria-label={playing ? 'Pausar' : 'Reproducir'}
              disabled={!title}
              onClick={handleToggle}
            >
              {playing ? <LuPause /> : <LuPlay style={{ marginLeft: 1 }} />}
            </button>
            <button
              type="button"
              className="pixel-ctrl-btn"
              aria-label="Siguiente"
              disabled={!title}
              onClick={handleNext}
            >
              <LuSkipForward />
            </button>
          </div>

          <div className="dock-timeline pixel-dock-timeline">
            <span>{formatTime(ms)}</span>
            <input
              type="range"
              aria-label="Posición de reproducción"
              min={0}
              max={Math.max(1, total)}
              value={Math.min(ms, total || 1)}
              disabled={!own || !total}
              onChange={(e) => handleSeek(Number(e.target.value))}
              style={{
                background: `linear-gradient(to right, var(--pixel-accent) 0%, var(--pixel-accent) ${progressPct}%, var(--pixel-bg) ${progressPct}%, var(--pixel-bg) 100%)`,
                height: 8,
                appearance: 'none',
              }}
            />
            <span>{formatTime(total)}</span>
          </div>
        </div>
      </div>

      {/* Center-Right: Live Lyric Pill */}
      {title && (
        <Link
          to="/lyrics"
          className="dock-live-lyric-link pixel-live-lyric-link"
          title={
            liveLyricLine
              ? `${liveLyricLine} — Clic para abrir Letras`
              : 'Ver letra completa'
          }
        >
          <span>{liveLyricLine || 'Ver letra'}</span>
        </Link>
      )}

      {/* Right: Favorite, Add to Playlist, AfterScene, Lyrics, Widget, Volume */}
      <div className="dock-tools pixel-dock-tools" style={{ gap: 8 }}>
        <button
          type="button"
          className="dock-tool-btn pixel-tool-btn"
          aria-label={isFav ? 'Quitar de favoritos' : 'Añadir a favoritos'}
          title={isFav ? 'En favoritos' : 'Añadir a favoritos'}
          disabled={!trackId}
          onClick={onToggleFavorite}
          data-fav={isFav ? 'true' : 'false'}
        >
          <LuHeart fill={isFav ? 'currentColor' : 'none'} />
        </button>

        <div ref={popoverRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className="dock-tool-btn pixel-tool-btn"
            aria-label="Agregar a playlist"
            title="Agregar canción a playlist"
            disabled={!currentAsTrack}
            onClick={() => setPlaylistMenuOpen((v) => !v)}
          >
            <LuPlus />
          </button>

          {playlistMenuOpen && currentAsTrack && (
            <div className="dock-playlist-popover" role="dialog" aria-label="Agregar a playlist">
              <strong style={{ fontSize: 12, marginBottom: 4 }}>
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
                />
                <button
                  type="button"
                  onClick={handleQuickCreate}
                  disabled={!quickPlaylistName.trim()}
                >
                  Crear
                </button>
              </div>
              {playlists.length === 0 ? (
                <small style={{ fontSize: 11 }}>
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
                        textAlign: 'left',
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {pl.name}
                      </span>
                      <span style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        {justAdded || hasTrack ? <LuCheck size={13} /> : <LuPlus size={13} />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        <Link to="/lyrics" className="dock-lyrics-pill pixel-pill-btn" title="Abrir vista inmersiva de Letras">
          <LuMic size={13} />
          <span>Letras</span>
        </Link>

        <button
          type="button"
          className="dock-tool-btn pixel-tool-btn"
          aria-label="Alternar widget flotante"
          title="Alternar widget flotante"
          onClick={() => void window.moodmElectron?.toggleOverlay?.()}
        >
          <LuPictureInPicture2 />
        </button>

        <div className="dock-volume-wrap" title={`Volumen de ${volumeCtrl.targetLabel}`}>
          <button
            type="button"
            className="dock-tool-btn pixel-tool-btn"
            aria-label={volumeCtrl.muted ? 'Activar sonido' : 'Silenciar'}
            title={`${volumeCtrl.muted ? 'Activar' : 'Silenciar'} (${volumeCtrl.targetLabel})`}
            onClick={volumeCtrl.toggleMute}
            style={{ width: 28, height: 28 }}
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
