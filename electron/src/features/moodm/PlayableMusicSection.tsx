import { useState, useRef, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LuPlay,
  LuPause,
  LuSkipForward,
  LuSkipBack,
  LuVolume2,
  LuVolumeX,
  LuUpload,
  LuDisc,
  LuSparkles,
  LuMusic,
  LuSearch,
  LuX,
  LuRadio,
} from 'react-icons/lu';
import { playerEngine, usePlayerStore } from '@/features/player';
import { api } from '@/shared/api/api';
import type { Track } from '@/shared/types';
import {
  CATALOG_SONGS,
  CATALOG_CATEGORIES,
  type CatalogSong,
  type CatalogCategory,
  toTrack,
} from './musicCatalog';
import { formatTime } from './state';
import frankOceanDither from '@/assets/frank-ocean-dither.jpg';

export function PlayableMusicSection() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Moodm player store state
  const status = usePlayerStore((s) => s.status);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const positionMs = usePlayerStore((s) => s.positionMs);
  const durationMs = usePlayerStore((s) => s.durationMs);
  const volume = usePlayerStore((s) => s.volume);
  const pitchSemitones = usePlayerStore((s) => s.pitchSemitones);

  const isPlaying = status === 'playing';

  // Selected category & search state
  const [selectedCategory, setSelectedCategory] = useState<CatalogCategory>('Todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<CatalogSong[]>([]);

  // Default display track if nothing in player store yet
  const displayTrack = useMemo(() => {
    if (currentTrack) {
      return {
        id: currentTrack.id,
        title: currentTrack.title,
        artist: currentTrack.artists,
        album: (currentTrack as any).album?.title || 'Moodm Studio',
        coverUrl: currentTrack.coverUrl || frankOceanDither,
        durationMs: durationMs || currentTrack.durationMs || 307000,
      };
    }
    const defaultSong = CATALOG_SONGS[0];
    return {
      id: defaultSong.id,
      title: defaultSong.title,
      artist: defaultSong.artist,
      album: defaultSong.album,
      coverUrl: defaultSong.coverUrl,
      durationMs: defaultSong.durationMs,
    };
  }, [currentTrack, durationMs]);

  // Debounced live search using official catalogue API
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const timeout = setTimeout(async () => {
      try {
        const res = await api.search(q, 'track');
        if (cancelled) return;
        if (res && Array.isArray(res.items)) {
          const songs: CatalogSong[] = res.items
            .filter((item: any) => item.type === 'track' && item.id)
            .slice(0, 12)
            .map((item: any) => ({
              id: item.id,
              title: item.title,
              artist: item.artists || 'Artista',
              album: item.album || 'Álbum',
              category: 'Sencillos' as const,
              durationMs: (item.durationSec || 200) * 1000,
              coverUrl: item.coverUrl || item.cover?.url || frankOceanDither,
              accentColor: '#ffffff',
            }));
          setSearchResults(songs);
        }
      } catch (err) {
        console.warn('Catalogue search error:', err);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [searchQuery]);

  // Filtered tracks based on category or search
  const visibleTracks = useMemo(() => {
    if (searchQuery.trim().length > 0) {
      return searchResults;
    }
    if (selectedCategory === 'Todos') {
      return CATALOG_SONGS;
    }
    return CATALOG_SONGS.filter((s) => s.category === selectedCategory);
  }, [selectedCategory, searchQuery, searchResults]);

  // Full track queue for Moodm playerEngine
  const queueTracks = useMemo(() => {
    return visibleTracks.map(toTrack);
  }, [visibleTracks]);

  // Play a catalog track with Moodm's playerEngine
  const handlePlaySong = (song: CatalogSong) => {
    if (currentTrack?.id === song.id) {
      playerEngine.togglePlayPause();
      return;
    }
    const target = toTrack(song);
    void playerEngine.playTrack(target, queueTracks, 'moodm:catalog');
  };

  // Play / Pause toggle
  const handleToggle = () => {
    if (!currentTrack) {
      const first = visibleTracks[0] || CATALOG_SONGS[0];
      handlePlaySong(first);
    } else {
      playerEngine.togglePlayPause();
    }
  };

  // Previous & Next track
  const handlePrev = () => {
    playerEngine.skipPrevious();
  };

  const handleNext = () => {
    playerEngine.skipNext();
  };

  // Local file upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files[0]) {
      const file = files[0];
      const url = URL.createObjectURL(file);
      const localTrack: Track = {
        id: `local-${Date.now()}`,
        title: file.name.replace(/\.[^/.]+$/, ''),
        artists: 'Música local',
        coverUrl: frankOceanDither,
        durationMs: 0,
        playCount: 1,
        sourceUrl: url,
      };
      void playerEngine.playTrack(localTrack, [localTrack], 'moodm:local');
    }
  };

  const totalDuration = durationMs || displayTrack.durationMs || 1;
  const progressPercent = Math.min(100, Math.max(0, (positionMs / totalDuration) * 100));

  return (
    <section className="moodm-card moodm-playable-hero">
      {/* Top Header */}
      <div className="moodm-card-heading">
        <div className="flex items-center gap-2">
          <span style={{ color: '#ffffff', fontWeight: 600 }}>
            CATÁLOGO & MOTOR MOODM
          </span>
          <span className="muted">· Streaming de audio con alta fidelidad y portadas</span>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            style={{ display: 'none' }}
            onChange={handleFileUpload}
          />
          <button
            type="button"
            className="moodm-btn-pill"
            onClick={() => fileInputRef.current?.click()}
            title="Cargar archivo MP3, WAV, FLAC o M4A"
          >
            <LuUpload size={13} />
            <span>Cargar música local</span>
          </button>
        </div>
      </div>

      {/* Main Music Player Card */}
      <div className="moodm-player-main-grid">
        {/* Vinyl / Album Art Showcase */}
        <div className="moodm-vinyl-container">
          <div className={`moodm-vinyl-disc ${isPlaying ? 'is-spinning' : ''}`}>
            <div className="moodm-vinyl-grooves" />
            <div className="moodm-vinyl-center" style={{ backgroundColor: '#ffffff' }}>
              <LuDisc size={18} color="#0c0d0e" />
            </div>
          </div>
          <div
            className="moodm-album-sleeve"
            style={{
              borderColor: 'rgba(255, 255, 255, 0.2)',
              background: `linear-gradient(135deg, rgba(20,22,25,0.92), rgba(12,13,15,0.95))`,
            }}
          >
            <img
              src={displayTrack.coverUrl}
              alt={displayTrack.title}
              className="moodm-sleeve-img"
              onError={(e) => {
                // Fallback if image fails to load
                (e.currentTarget as HTMLImageElement).src = frankOceanDither;
              }}
            />
          </div>
        </div>

        {/* Player Controls & Track Info */}
        <div className="moodm-player-details">
          <div className="moodm-player-title-row">
            <div>
              <h2 className="moodm-now-title">{displayTrack.title}</h2>
              <p className="moodm-now-artist">
                <span>{displayTrack.artist}</span>
                <span className="muted"> — {displayTrack.album}</span>
              </p>
            </div>
            <div
              className="moodm-badge-studio"
              style={{ borderColor: 'rgba(255, 255, 255, 0.2)', color: '#ffffff' }}
            >
              <LuSparkles size={11} />
              <span>Moodm Audio Engine · {status === 'loading' ? 'Cargando…' : 'Audio local'}</span>
            </div>
          </div>

          {/* Scrubbable Seekbar */}
          <div className="moodm-player-seek-row">
            <span className="moodm-time-label">{formatTime(positionMs)}</span>
            <div
              className="moodm-player-bar"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const clickX = e.clientX - rect.left;
                const ratio = Math.max(0, Math.min(1, clickX / rect.width));
                playerEngine.seek(ratio * totalDuration);
              }}
            >
              <span
                className="moodm-player-bar-fill"
                style={{
                  width: `${progressPercent}%`,
                  backgroundColor: '#ffffff',
                }}
              />
            </div>
            <span className="moodm-time-label muted">
              {formatTime(totalDuration)}
            </span>
          </div>

          {/* Action Buttons: Prev, Play/Pause, Next, Pitch, Volume */}
          <div className="moodm-player-actions-row">
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="moodm-icon-btn"
                onClick={handlePrev}
                title="Pista anterior"
              >
                <LuSkipBack size={16} />
              </button>
              <button
                type="button"
                className="moodm-play-btn-circle"
                onClick={handleToggle}
                style={{
                  backgroundColor: '#ffffff',
                  color: '#0c0d0e',
                }}
                title={isPlaying ? 'Pausar' : 'Reproducir'}
              >
                {isPlaying ? <LuPause size={18} /> : <LuPlay size={18} style={{ transform: 'translateX(1px)' }} />}
              </button>
              <button
                type="button"
                className="moodm-icon-btn"
                onClick={handleNext}
                title="Pista siguiente"
              >
                <LuSkipForward size={16} />
              </button>
            </div>

            {/* Pitch shifter control */}
            <div className="moodm-pitch-control">
              <span className="moodm-pitch-label">Tono:</span>
              <button
                type="button"
                className="moodm-pitch-btn"
                onClick={() => playerEngine.setPitchSemitones(pitchSemitones - 1)}
                title="Bajar 1 semitono"
              >
                −1
              </button>
              <button
                type="button"
                className="moodm-pitch-btn reset"
                onClick={() => playerEngine.setPitchSemitones(0)}
                title="Restablecer tono original"
              >
                {pitchSemitones >= 0 ? `+${pitchSemitones}` : pitchSemitones} st
              </button>
              <button
                type="button"
                className="moodm-pitch-btn"
                onClick={() => playerEngine.setPitchSemitones(pitchSemitones + 1)}
                title="Subir 1 semitono"
              >
                +1
              </button>
            </div>

            {/* Volume control */}
            <div className="moodm-volume-control">
              <button
                type="button"
                className="moodm-icon-btn"
                onClick={() => playerEngine.setVolume(volume > 0 ? 0 : 0.85)}
                title={volume > 0 ? 'Silenciar' : 'Activar sonido'}
              >
                {volume > 0 ? <LuVolume2 size={16} /> : <LuVolumeX size={16} />}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.02"
                value={volume}
                onChange={(e) => playerEngine.setVolume(parseFloat(e.target.value))}
                className="moodm-volume-slider"
                style={{ accentColor: '#ffffff' }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Search Bar & Category Filter Tabs */}
      <div className="moodm-catalog-header-bar">
        <div className="moodm-album-tabs" style={{ margin: 0 }}>
          {CATALOG_CATEGORIES.map((cat) => {
            const isSelected = selectedCategory === cat && !searchQuery;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat);
                  setSearchQuery('');
                }}
                className={`moodm-album-tab-btn ${isSelected ? 'active' : ''}`}
                style={{
                  borderColor: isSelected ? '#ffffff' : undefined,
                  color: isSelected ? '#fff' : undefined,
                }}
              >
                <span>{cat}</span>
              </button>
            );
          })}
        </div>

        {/* Search Input in Catalog */}
        <div className="moodm-catalog-search-wrap">
          <LuSearch size={14} className="moodm-search-icon" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar cualquier canción o artista…"
            className="moodm-catalog-search-input"
          />
          {searchQuery && (
            <button
              type="button"
              className="moodm-search-clear-btn"
              onClick={() => setSearchQuery('')}
              title="Borrar búsqueda"
            >
              <LuX size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Catalog Grid of Songs with Covers */}
      <div className="moodm-tracklist-section">
        <div className="flex items-center justify-between mb-3">
          <h3 className="moodm-tracklist-heading" style={{ margin: 0 }}>
            {searchQuery
              ? `Resultados de búsqueda "${searchQuery}" (${visibleTracks.length})`
              : `Catálogo de canciones · ${selectedCategory} (${visibleTracks.length})`}
          </h3>
          {isSearching && <span className="muted text-xs">Buscando en Moodm…</span>}
        </div>

        <div className="moodm-catalog-grid">
          {visibleTracks.map((trk, idx) => {
            const isCurrent = currentTrack?.id === trk.id;
            const isCurrentPlaying = isCurrent && isPlaying;

            return (
              <div
                key={trk.id + '-' + idx}
                onClick={() => handlePlaySong(trk)}
                className={`moodm-catalog-card ${isCurrent ? 'active' : ''}`}
                style={{
                  borderColor: isCurrent ? '#ffffff' : undefined,
                }}
              >
                {/* Track Cover Thumbnail */}
                <div className="moodm-catalog-thumb-container">
                  <img
                    src={trk.coverUrl}
                    alt={trk.title}
                    className="moodm-catalog-thumb-img"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = frankOceanDither;
                    }}
                  />
                  <div className={`moodm-catalog-thumb-overlay ${isCurrentPlaying ? 'show' : ''}`}>
                    {isCurrentPlaying ? (
                      <div className="moodm-equalizer-bars">
                        <span className="eq-bar bar-1" />
                        <span className="eq-bar bar-2" />
                        <span className="eq-bar bar-3" />
                      </div>
                    ) : (
                      <LuPlay size={16} color="#fff" />
                    )}
                  </div>
                </div>

                {/* Track Metadata */}
                <div className="moodm-catalog-meta min-w-0">
                  <p className={`moodm-catalog-title truncate ${isCurrent ? 'highlight' : ''}`}>
                    {trk.title}
                  </p>
                  <p className="moodm-catalog-artist truncate">
                    {trk.artist} · <span className="muted">{trk.album}</span>
                  </p>
                </div>

                {/* Duration & Playing Indicator */}
                <div className="moodm-catalog-right">
                  {isCurrentPlaying ? (
                    <span className="moodm-playing-pill">EN VIVO</span>
                  ) : (
                    <span className="muted">{formatTime(trk.durationMs)}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {visibleTracks.length === 0 && !isSearching && (
          <div className="moodm-empty text-center py-8">
            <p className="muted">No se encontraron canciones para la búsqueda.</p>
          </div>
        )}
      </div>
    </section>
  );
}
