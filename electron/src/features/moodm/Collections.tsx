import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  LuCheck,
  LuChevronDown,
  LuChevronUp,
  LuCopy,
  LuDisc3,
  LuFilm,
  LuImage,
  LuListMusic,
  LuMusic2,
  LuPause,
  LuPlay,
  LuPlus,
  LuSearch,
  LuShuffle,
  LuSparkles,
  LuTrash2,
  LuX,
} from 'react-icons/lu';
import { playerEngine } from '../player/engine/playerEngine';
import { usePlayerStore } from '../player/store/playerStore';
import { useAuthStore } from '../auth/store/authStore';
import type { Track } from '@/shared/types';
import { artworkPalette } from './atmosphere';
import {
  normalizeTrackKey,
  saveAccountPlaylists,
  useAccountPlaylists,
  type MoodmCollection,
} from './collectionsStore';
import { formatTime, useArtwork, useMoodm, type ListeningSession } from './state';
import { PlaylistReplay } from './PlaylistReplay';
import './archive.css';
import './playlistStudio.css';

function resizeImageFile(file: File, maxWidth: number, maxHeight: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return reject(new Error('Archivo vacío'));
      const img = new Image();
      img.onload = () => {
        try {
          const ratio = Math.min(1, maxWidth / Math.max(1, img.width), maxHeight / Math.max(1, img.height));
          const w = Math.max(1, Math.round(img.width * ratio));
          const h = Math.max(1, Math.round(img.height * ratio));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(dataUrl);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.86));
        } catch {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function formatDurationMs(ms?: number): string {
  const sec = Math.max(0, Math.round((ms || 0) / 1000));
  if (!sec) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const ArtImage = memo(function ArtImage({
  src,
  alt,
  fallback = '♪',
}: {
  src?: string;
  alt: string;
  fallback?: string;
}) {
  const isDirect =
    !src ||
    src.startsWith('data:') ||
    src.startsWith('http') ||
    src.startsWith('blob:') ||
    src.startsWith('/');
  const resolved = useArtwork(isDirect ? undefined : src);
  const url = isDirect ? src : resolved;

  if (!url) {
    return (
      <div className="pl2-art-fallback" aria-label={alt}>
        <span>{fallback}</span>
      </div>
    );
  }
  return <img src={url} alt={alt} loading="lazy" />;
});

const PlaylistCover = memo(function PlaylistCover({
  playlist,
  size = 'lg',
}: {
  playlist: MoodmCollection;
  size?: 'sm' | 'lg';
}) {
  const uniqueCovers = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const t of playlist.tracks) {
      if (t.coverUrl && !seen.has(t.coverUrl)) {
        seen.add(t.coverUrl);
        out.push(t.coverUrl);
        if (out.length === 4) break;
      }
    }
    return out;
  }, [playlist.tracks]);

  if (playlist.coverUrl) {
    return (
      <div className={`pl2-cover is-${size}`}>
        <ArtImage src={playlist.coverUrl} alt={playlist.name} fallback={playlist.name.slice(0, 1).toUpperCase()} />
      </div>
    );
  }

  if (uniqueCovers.length >= 4) {
    return (
      <div className={`pl2-cover is-${size} is-collage`}>
        {uniqueCovers.map((c, idx) => (
          <div key={`${c}-${idx}`} className="pl2-collage-cell">
            <ArtImage src={c} alt={`${playlist.name} ${idx + 1}`} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={`pl2-cover is-${size}`}>
      <ArtImage
        src={uniqueCovers[0]}
        alt={playlist.name}
        fallback={playlist.name.slice(0, 1).toUpperCase() || '♪'}
      />
    </div>
  );
});

function buildCatalogFromSessions(sessions: ListeningSession[]): Track[] {
  const byKey = new Map<string, { track: Track; plays: number; lastAt: number }>();
  for (const s of sessions) {
    if (!s || s.Excluded || !s.Title) continue;
    const artist = (s.Artist || 'Artista').split(/\s+[—–]\s+/)[0].trim() || 'Artista';
    const key = normalizeTrackKey(s.Title, artist);
    const ts = Date.parse(s.StartedAt || '') || 0;
    const prev = byKey.get(key);
    if (prev) {
      prev.plays += 1;
      prev.track.playCount = prev.plays;
      if (ts > prev.lastAt) prev.lastAt = ts;
      if (!prev.track.coverUrl && s.ArtworkPath) prev.track.coverUrl = s.ArtworkPath;
    } else {
      byKey.set(key, {
        plays: 1,
        lastAt: ts,
        track: {
          id: s.TrackId || `hist:${key}`,
          title: s.Title,
          artists: artist,
          coverUrl: s.ArtworkPath || '',
          durationMs: s.DurationMs || 180_000,
          playCount: 1,
        },
      });
    }
  }
  return [...byKey.values()]
    .sort((a, b) => b.plays - a.plays || b.lastAt - a.lastAt)
    .map((x) => x.track);
}

type SortKey = 'manual' | 'title' | 'artist' | 'duration';
type FilterMode = 'all' | 'manual' | 'auto';

export function Collections() {
  const { sessions } = useMoodm();
  const { playlists, create, saveAll, addTrack } = useAccountPlaylists();

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const playerStatus = usePlayerStore((s) => s.status);
  const isPlayingNow = playerStatus === 'playing' || playerStatus === 'loading';

  const [selectedId, setSelectedId] = useState<string | null>(() => playlists[0]?.id ?? null);
  const [listQuery, setListQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [trackQuery, setTrackQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('manual');
  const [showAddDrawer, setShowAddDrawer] = useState(false);
  const [addSearch, setAddSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [editingMeta, setEditingMeta] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftDesc, setDraftDesc] = useState('');
  const [showReplayModal, setShowReplayModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [heroAccent, setHeroAccent] = useState<readonly [number, number, number]>([116, 152, 168]);

  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    if (!playlists.length) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !playlists.some((p) => p.id === selectedId)) {
      setSelectedId(playlists[0].id);
    }
  }, [playlists, selectedId]);

  const active = useMemo(
    () => playlists.find((p) => p.id === selectedId) ?? playlists[0] ?? null,
    [playlists, selectedId],
  );

  // Extract dynamic accent color from active playlist artwork
  const activeCoverRef = active?.coverUrl || active?.tracks.find((t) => t.coverUrl)?.coverUrl;
  const isDirectCover =
    !activeCoverRef ||
    activeCoverRef.startsWith('data:') ||
    activeCoverRef.startsWith('http') ||
    activeCoverRef.startsWith('blob:') ||
    activeCoverRef.startsWith('/');
  const resolvedCoverForPalette = useArtwork(isDirectCover ? undefined : activeCoverRef);
  const paletteImageUrl = isDirectCover ? activeCoverRef : resolvedCoverForPalette;

  useEffect(() => {
    let cancelled = false;
    if (!paletteImageUrl) {
      setHeroAccent([116, 152, 168]);
      return;
    }
    void artworkPalette(paletteImageUrl).then((pal) => {
      if (!cancelled && pal?.primary) {
        setHeroAccent(pal.primary);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [paletteImageUrl]);

  const catalogTracks = useMemo(() => buildCatalogFromSessions(sessions || []), [sessions]);

  const filteredPlaylists = useMemo(() => {
    const q = listQuery.trim().toLowerCase();
    return playlists.filter((p) => {
      if (filterMode === 'auto' && (!p.autoRule || p.autoRule.kind === 'manual')) return false;
      if (filterMode === 'manual' && p.autoRule && p.autoRule.kind !== 'manual') return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      );
    });
  }, [playlists, listQuery, filterMode]);

  const visibleTracks = useMemo(() => {
    if (!active) return [];
    const q = trackQuery.trim().toLowerCase();
    let list = active.tracks.map((track, originalIndex) => ({ track, originalIndex }));
    if (q) {
      list = list.filter(
        ({ track }) =>
          track.title.toLowerCase().includes(q) ||
          track.artists.toLowerCase().includes(q),
      );
    }
    if (sortBy === 'title') {
      list = [...list].sort((a, b) => a.track.title.localeCompare(b.track.title));
    } else if (sortBy === 'artist') {
      list = [...list].sort((a, b) => a.track.artists.localeCompare(b.track.artists));
    } else if (sortBy === 'duration') {
      list = [...list].sort((a, b) => (b.track.durationMs || 0) - (a.track.durationMs || 0));
    }
    return list;
  }, [active, trackQuery, sortBy]);

  const addCandidates = useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    const filtered = q
      ? catalogTracks.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.artists.toLowerCase().includes(q),
        )
      : catalogTracks;
    return filtered.slice(0, 24);
  }, [catalogTracks, addSearch]);

  const updateActivePlaylist = useCallback(
    (patch: Partial<MoodmCollection>) => {
      if (!active) return;
      const next = playlists.map((p) =>
        p.id === active.id ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p,
      );
      saveAll(next);
    },
    [active, playlists, saveAll],
  );

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    const res = create({ name: trimmed, description: newDesc.trim() || undefined, tracks: [] });
    if (res.ok && res.playlist) {
      setSelectedId(res.playlist.id);
      setNewName('');
      setNewDesc('');
      setCreating(false);
      setShowAddDrawer(true);
      showToast(`Playlist «${res.playlist.name}» creada`);
    }
  };

  const handleCreateSmartPreset = (preset: 'top25' | 'night' | 'recent') => {
    let name = 'Top 25 de tu Historial';
    let desc = 'Tus canciones más escuchadas reunidas automáticamente.';
    let tracks: Track[] = [];

    if (preset === 'top25') {
      tracks = catalogTracks.slice(0, 25);
    } else if (preset === 'night') {
      name = 'Sesión Nocturna';
      desc = 'Selección de tus escuchas entre las 22:00 y las 05:00.';
      const nightSessions = (sessions || []).filter((s) => {
        const h = new Date(s.StartedAt).getHours();
        return h >= 22 || h < 5;
      });
      tracks = buildCatalogFromSessions(nightSessions).slice(0, 20);
      if (!tracks.length) tracks = catalogTracks.slice(0, 15);
    } else {
      name = 'Rotación Reciente';
      desc = 'Lo último que ha sonado en tu biblioteca.';
      const recent = [...(sessions || [])]
        .sort((a, b) => Date.parse(b.StartedAt) - Date.parse(a.StartedAt))
        .slice(0, 80);
      tracks = buildCatalogFromSessions(recent).slice(0, 20);
    }

    const res = create({ name, description: desc, tracks });
    if (res.ok && res.playlist) {
      setSelectedId(res.playlist.id);
      showToast(`«${name}» creada con ${tracks.length} canciones`);
    }
  };

  const handleDuplicate = () => {
    if (!active) return;
    const res = create({
      name: `${active.name} (Copia)`,
      description: active.description,
      coverUrl: active.coverUrl,
      tracks: [...active.tracks],
    });
    if (res.ok && res.playlist) {
      setSelectedId(res.playlist.id);
      showToast(`Copia creada: «${res.playlist.name}»`);
    }
  };

  const handleDelete = () => {
    if (!active) return;
    const removedName = active.name;
    saveAll(playlists.filter((p) => p.id !== active.id));
    showToast(`Playlist «${removedName}» eliminada`);
  };

  const handleUploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !active) return;
    try {
      const dataUrl = await resizeImageFile(file, 640, 640);
      updateActivePlaylist({ coverUrl: dataUrl });
      showToast('Portada actualizada');
    } catch {
      showToast('No se pudo cargar la imagen');
    }
  };

  const handleMoveTrack = (idx: number, dir: -1 | 1) => {
    if (!active) return;
    const target = idx + dir;
    if (target < 0 || target >= active.tracks.length) return;
    const copy = [...active.tracks];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    updateActivePlaylist({ tracks: copy });
  };

  const handleRemoveTrack = (idx: number) => {
    if (!active) return;
    const copy = active.tracks.filter((_, i) => i !== idx);
    updateActivePlaylist({ tracks: copy });
  };

  const activeTotalMs = useMemo(
    () => (active ? active.tracks.reduce((sum, t) => sum + (t.durationMs || 180_000), 0) : 0),
    [active],
  );

  const isPlayingActivePlaylist = Boolean(
    active &&
      currentTrack &&
      isPlayingNow &&
      active.tracks.some(
        (t) =>
          t.id === currentTrack.id ||
          normalizeTrackKey(t.title, t.artists) === normalizeTrackKey(currentTrack.title, currentTrack.artists),
      ),
  );

  const handlePlayAll = () => {
    if (!active || !active.tracks.length) return;
    if (isPlayingActivePlaylist) {
      playerEngine.togglePlayPause();
      return;
    }
    void playerEngine.playTrack(active.tracks[0], active.tracks, active.name, active.coverUrl || null, 0);
  };

  const handleShufflePlay = () => {
    if (!active || !active.tracks.length) return;
    void playerEngine.playShuffled(active.tracks, active.name, active.coverUrl || null);
  };

  const accentStyle = {
    '--pl2-accent': `${heroAccent[0]} ${heroAccent[1]} ${heroAccent[2]}`,
  } as CSSProperties;

  return (
    <section className="pl2-shell" style={accentStyle}>
      <AnimatePresence>
        {toast && (
          <motion.div
            className="pl2-toast"
            role="status"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
          >
            <LuCheck size={14} />
            <span>{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── LEFT LIBRARY RAIL ── */}
      <aside className="pl2-sidebar">
        <div className="pl2-side-head">
          <div>
            <span className="pl2-eyebrow">COLECCIÓN</span>
            <h2>
              Playlists <small>{playlists.length}</small>
            </h2>
          </div>
          <button
            type="button"
            className="pl2-new-btn"
            onClick={() => setCreating((v) => !v)}
            title="Crear nueva playlist"
          >
            <LuPlus size={15} />
            <span>Nueva</span>
          </button>
        </div>

        <AnimatePresence>
          {creating && (
            <motion.form
              className="pl2-create-card"
              onSubmit={handleCreateSubmit}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
            >
              <input
                type="text"
                placeholder="Nombre de la playlist"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                autoFocus
                required
              />
              <input
                type="text"
                placeholder="Descripción opcional"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
              />
              <div className="pl2-create-actions">
                <button type="submit" className="is-primary">
                  Crear
                </button>
                <button type="button" onClick={() => setCreating(false)}>
                  Cancelar
                </button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        <div className="pl2-search-box">
          <LuSearch size={14} />
          <input
            type="text"
            placeholder="Buscar playlist…"
            value={listQuery}
            onChange={(e) => setListQuery(e.target.value)}
          />
          {listQuery && (
            <button type="button" onClick={() => setListQuery('')} aria-label="Limpiar búsqueda">
              <LuX size={13} />
            </button>
          )}
        </div>

        <div className="pl2-filter-pills" role="tablist">
          {(
            [
              ['all', 'Todas'],
              ['manual', 'Manuales'],
              ['auto', 'Auto'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={filterMode === key ? 'is-active' : ''}
              onClick={() => setFilterMode(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="pl2-list">
          {filteredPlaylists.map((pl) => {
            const isSel = active?.id === pl.id;
            const totalMs = pl.tracks.reduce((acc, t) => acc + (t.durationMs || 180_000), 0);
            return (
              <button
                key={pl.id}
                type="button"
                className={`pl2-list-item ${isSel ? 'is-selected' : ''}`}
                onClick={() => {
                  setSelectedId(pl.id);
                  setEditingMeta(false);
                }}
              >
                <PlaylistCover playlist={pl} size="sm" />
                <div className="pl2-list-meta">
                  <strong>{pl.name}</strong>
                  <small>
                    {pl.tracks.length} {pl.tracks.length === 1 ? 'pista' : 'pistas'} · {formatTime(totalMs)}
                  </small>
                </div>
              </button>
            );
          })}

          {filteredPlaylists.length === 0 && (
            <div className="pl2-list-empty">
              <LuListMusic size={20} />
              <span>Sin playlists en esta vista</span>
            </div>
          )}
        </div>

        {catalogTracks.length > 0 && (
          <div className="pl2-smart-box">
            <span className="pl2-eyebrow">GENERAR AL INSTANTE</span>
            <div className="pl2-smart-grid">
              <button type="button" onClick={() => handleCreateSmartPreset('top25')}>
                <LuSparkles size={13} /> Top 25
              </button>
              <button type="button" onClick={() => handleCreateSmartPreset('night')}>
                <LuDisc3 size={13} /> Nocturna
              </button>
              <button type="button" onClick={() => handleCreateSmartPreset('recent')}>
                <LuMusic2 size={13} /> Reciente
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* ── RIGHT EDITORIAL STAGE ── */}
      <main className="pl2-stage">
        {!active ? (
          <div className="pl2-empty-hero">
            <div className="pl2-empty-icon">
              <LuListMusic size={34} />
            </div>
            <h1>Tu estudio de playlists</h1>
            <p>
              Crea colecciones a medida, combínalas con tu historial real de escucha o genera una playlist
              inteligente en un clic.
            </p>
            <div className="pl2-empty-actions">
              <button type="button" className="pl2-btn is-primary" onClick={() => setCreating(true)}>
                <LuPlus size={16} /> Crear primera playlist
              </button>
              {catalogTracks.length > 0 && (
                <button
                  type="button"
                  className="pl2-btn"
                  onClick={() => handleCreateSmartPreset('top25')}
                >
                  <LuSparkles size={15} /> Generar Top 25
                </button>
              )}
            </div>
          </div>
        ) : (
          <motion.div
            key={active.id}
            className="pl2-stage-inner"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          >
            {/* Dynamic Editorial Hero */}
            <header className="pl2-hero">
              <div className="pl2-hero-glow" aria-hidden="true" />
              <div className="pl2-cover-wrap">
                <PlaylistCover playlist={active} size="lg" />
                <button
                  type="button"
                  className="pl2-cover-edit"
                  onClick={() => coverInputRef.current?.click()}
                  title="Cambiar portada"
                >
                  <LuImage size={16} />
                  <span>Cambiar portada</span>
                </button>
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={handleUploadCover}
                />
              </div>

              <div className="pl2-hero-info">
                <div className="pl2-hero-badges">
                  <span className="pl2-badge">PLAYLIST</span>
                  {active.autoRule && active.autoRule.kind !== 'manual' && (
                    <span className="pl2-badge is-accent">AUTO</span>
                  )}
                  <span className="pl2-meta-dot">
                    {active.tracks.length} {active.tracks.length === 1 ? 'canción' : 'canciones'} ·{' '}
                    {formatTime(activeTotalMs)}
                  </span>
                </div>

                {editingMeta ? (
                  <form
                    className="pl2-edit-meta"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (draftName.trim()) {
                        updateActivePlaylist({
                          name: draftName.trim(),
                          description: draftDesc.trim() || undefined,
                        });
                      }
                      setEditingMeta(false);
                      showToast('Cambios guardados');
                    }}
                  >
                    <input
                      type="text"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      autoFocus
                    />
                    <input
                      type="text"
                      placeholder="Añade una descripción…"
                      value={draftDesc}
                      onChange={(e) => setDraftDesc(e.target.value)}
                    />
                    <div className="pl2-edit-meta-btns">
                      <button type="submit" className="pl2-btn is-primary">
                        Guardar
                      </button>
                      <button type="button" className="pl2-btn" onClick={() => setEditingMeta(false)}>
                        Cancelar
                      </button>
                    </div>
                  </form>
                ) : (
                  <div
                    className="pl2-title-block"
                    onClick={() => {
                      setDraftName(active.name);
                      setDraftDesc(active.description || '');
                      setEditingMeta(true);
                    }}
                    title="Haz clic para editar título o descripción"
                  >
                    <h1>{active.name}</h1>
                    <p>{active.description || 'Haz clic aquí para añadir una descripción a tu playlist.'}</p>
                  </div>
                )}

                <div className="pl2-actions">
                  <button
                    type="button"
                    className="pl2-btn is-primary"
                    disabled={active.tracks.length === 0}
                    onClick={handlePlayAll}
                  >
                    {isPlayingActivePlaylist ? <LuPause size={16} /> : <LuPlay size={16} fill="currentColor" />}
                    <span>{isPlayingActivePlaylist ? 'Pausar' : 'Reproducir'}</span>
                  </button>

                  <button
                    type="button"
                    className="pl2-btn"
                    disabled={active.tracks.length < 2}
                    onClick={handleShufflePlay}
                  >
                    <LuShuffle size={15} />
                    <span>Aleatorio</span>
                  </button>

                  <button
                    type="button"
                    className={`pl2-btn ${showAddDrawer ? 'is-toggled' : ''}`}
                    onClick={() => setShowAddDrawer((v) => !v)}
                  >
                    <LuPlus size={15} />
                    <span>Añadir canciones</span>
                  </button>

                  {active.tracks.length > 0 && (
                    <button
                      type="button"
                      className="pl2-btn"
                      onClick={() => setShowReplayModal(true)}
                      title="Ver cápsula visual de esta playlist"
                    >
                      <LuFilm size={15} />
                      <span>Replay</span>
                    </button>
                  )}

                  <button type="button" className="pl2-icon-btn" onClick={handleDuplicate} title="Duplicar playlist">
                    <LuCopy size={15} />
                  </button>
                  <button
                    type="button"
                    className="pl2-icon-btn is-danger"
                    onClick={handleDelete}
                    title="Eliminar playlist"
                  >
                    <LuTrash2 size={15} />
                  </button>
                </div>
              </div>
            </header>

            {/* Collapsible Add Songs from History Drawer */}
            <AnimatePresence>
              {(showAddDrawer || active.tracks.length === 0) && catalogTracks.length > 0 && (
                <motion.section
                  className="pl2-add-panel"
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                >
                  <div className="pl2-add-head">
                    <div>
                      <strong>Añadir desde tu historial</strong>
                      <small>Haz clic en cualquier canción para sumarla a «{active.name}»</small>
                    </div>
                    <div className="pl2-add-controls">
                      <div className="pl2-search-box is-compact">
                        <LuSearch size={13} />
                        <input
                          type="text"
                          placeholder="Buscar canción o artista…"
                          value={addSearch}
                          onChange={(e) => setAddSearch(e.target.value)}
                        />
                      </div>
                      <button
                        type="button"
                        className="pl2-btn is-sm"
                        onClick={() => {
                          const toAdd = addCandidates
                            .slice(0, 10)
                            .filter(
                              (cand) =>
                                !active.tracks.some(
                                  (t) =>
                                    t.id === cand.id ||
                                    normalizeTrackKey(t.title, t.artists) ===
                                      normalizeTrackKey(cand.title, cand.artists),
                                ),
                            );
                          if (!toAdd.length) {
                            showToast('Esas canciones ya están en la playlist');
                            return;
                          }
                          updateActivePlaylist({ tracks: [...active.tracks, ...toAdd] });
                          showToast(`${toAdd.length} canciones añadidas`);
                        }}
                      >
                        <LuPlus size={13} /> Añadir 10
                      </button>
                      {active.tracks.length > 0 && (
                        <button
                          type="button"
                          className="pl2-icon-btn"
                          onClick={() => setShowAddDrawer(false)}
                          aria-label="Cerrar panel"
                        >
                          <LuX size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="pl2-add-grid">
                    {addCandidates.map((cand) => {
                      const exists = active.tracks.some(
                        (t) =>
                          t.id === cand.id ||
                          normalizeTrackKey(t.title, t.artists) ===
                            normalizeTrackKey(cand.title, cand.artists),
                      );
                      return (
                        <button
                          key={cand.id}
                          type="button"
                          className={`pl2-add-chip ${exists ? 'is-added' : ''}`}
                          onClick={() => {
                            if (exists) return;
                            addTrack(active.id, cand);
                            showToast(`«${cand.title}» añadida`);
                          }}
                        >
                          <div className="pl2-chip-art">
                            <ArtImage src={cand.coverUrl} alt={cand.title} />
                          </div>
                          <div className="pl2-chip-meta">
                            <strong>{cand.title}</strong>
                            <small>{cand.artists}</small>
                          </div>
                          <span className="pl2-chip-icon">
                            {exists ? <LuCheck size={14} /> : <LuPlus size={14} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </motion.section>
              )}
            </AnimatePresence>

            {/* Tracklist Toolbar + Clean Table */}
            {active.tracks.length > 0 && (
              <section className="pl2-tracks-wrap">
                <div className="pl2-tracks-bar">
                  <div className="pl2-search-box is-compact">
                    <LuSearch size={13} />
                    <input
                      type="text"
                      placeholder="Filtrar canciones en esta playlist…"
                      value={trackQuery}
                      onChange={(e) => setTrackQuery(e.target.value)}
                    />
                  </div>
                  <select
                    aria-label="Ordenar canciones"
                    className="pl2-sort-select"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortKey)}
                  >
                    <option value="manual">Orden manual</option>
                    <option value="title">Título (A-Z)</option>
                    <option value="artist">Artista (A-Z)</option>
                    <option value="duration">Duración</option>
                  </select>
                </div>

                <div className="pl2-table-head">
                  <span>#</span>
                  <span>Canción</span>
                  <span className="pl2-col-album">Álbum</span>
                  <span className="pl2-col-dur">Duración</span>
                  <span />
                </div>

                <div className="pl2-table-body">
                  {visibleTracks.map(({ track, originalIndex }, displayIdx) => {
                    const isCurrent = Boolean(
                      currentTrack &&
                        (currentTrack.id === track.id ||
                          normalizeTrackKey(currentTrack.title, currentTrack.artists) ===
                            normalizeTrackKey(track.title, track.artists)),
                    );
                    return (
                      <div
                        key={`${track.id}-${originalIndex}`}
                        className={`pl2-row ${isCurrent ? 'is-playing' : ''}`}
                        onDoubleClick={() =>
                          void playerEngine.playTrack(
                            track,
                            active.tracks,
                            active.name,
                            active.coverUrl || null,
                            originalIndex,
                          )
                        }
                      >
                        <button
                          type="button"
                          className="pl2-row-idx"
                          onClick={() => {
                            if (isCurrent) {
                              playerEngine.togglePlayPause();
                            } else {
                              void playerEngine.playTrack(
                                track,
                                active.tracks,
                                active.name,
                                active.coverUrl || null,
                                originalIndex,
                              );
                            }
                          }}
                          aria-label={`Reproducir ${track.title}`}
                        >
                          <span className="pl2-idx-num">{displayIdx + 1}</span>
                          <span className="pl2-idx-play">
                            {isCurrent && isPlayingNow ? (
                              <LuPause size={14} />
                            ) : (
                              <LuPlay size={14} fill="currentColor" />
                            )}
                          </span>
                        </button>

                        <div className="pl2-row-main">
                          <div className="pl2-row-art">
                            <ArtImage src={track.coverUrl} alt={track.title} />
                          </div>
                          <div className="pl2-row-text">
                            <strong>{track.title}</strong>
                            <small>{track.artists}</small>
                          </div>
                        </div>

                        <span className="pl2-col-album">{track.artists.split(',')[0] || '—'}</span>
                        <span className="pl2-col-dur">{formatDurationMs(track.durationMs)}</span>

                        <div className="pl2-row-actions">
                          {sortBy === 'manual' && (
                            <>
                              <button
                                type="button"
                                disabled={originalIndex === 0}
                                onClick={() => handleMoveTrack(originalIndex, -1)}
                                title="Subir"
                                aria-label="Subir"
                              >
                                <LuChevronUp size={14} />
                              </button>
                              <button
                                type="button"
                                disabled={originalIndex === active.tracks.length - 1}
                                onClick={() => handleMoveTrack(originalIndex, 1)}
                                title="Bajar"
                                aria-label="Bajar"
                              >
                                <LuChevronDown size={14} />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            className="is-danger"
                            onClick={() => handleRemoveTrack(originalIndex)}
                            title="Quitar de la playlist"
                            aria-label="Quitar"
                          >
                            <LuX size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </motion.div>
        )}
      </main>

      {showReplayModal && active && (
        <div
          className="pl2-replay-overlay"
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            background: 'rgba(6, 7, 10, 0.86)',
            backdropFilter: 'blur(20px)',
            display: 'grid',
            placeItems: 'center',
            padding: 24,
            overflow: 'auto',
          }}
          onClick={() => setShowReplayModal(false)}
        >
          <div
            style={{
              position: 'relative',
              width: 'min(920px, 100%)',
              maxHeight: '90vh',
              overflow: 'auto',
              borderRadius: 20,
              background: '#111216',
              border: '1px solid rgba(255,255,255,0.1)',
              padding: 24,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowReplayModal(false)}
              aria-label="Cerrar Replay"
              style={{
                position: 'absolute',
                top: 16,
                right: 16,
                width: 34,
                height: 34,
                borderRadius: 999,
                border: '1px solid rgba(255,255,255,0.14)',
                background: 'rgba(255,255,255,0.08)',
                color: '#fff',
                display: 'grid',
                placeItems: 'center',
                cursor: 'pointer',
              }}
            >
              <LuX size={16} />
            </button>
            <PlaylistReplay active={active} />
          </div>
        </div>
      )}
    </section>
  );
}

export default Collections;
