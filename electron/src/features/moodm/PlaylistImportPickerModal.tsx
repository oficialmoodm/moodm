import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { LuCheck, LuListMusic, LuSearch, LuX } from 'react-icons/lu';
import type { Track } from '@/shared/types';

export interface ImportablePlaylistCandidate {
  id: string;
  name: string;
  description: string;
  coverUrl?: string;
  sourceLabel: string;
  tracks: Track[];
}

interface PlaylistImportPickerModalProps {
  candidates: ImportablePlaylistCandidate[];
  onClose: () => void;
  onConfirm: (selected: ImportablePlaylistCandidate[]) => void;
}

function fmtDur(ms: number): string {
  const sec = Math.max(0, Math.round((ms || 180_000) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function PlaylistImportPickerModal({
  candidates,
  onClose,
  onConfirm,
}: PlaylistImportPickerModalProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [search, setSearch] = useState('');

  // Which playlists are enabled
  const [enabledPlaylists, setEnabledPlaylists] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const c of candidates) init[c.id] = true;
    return init;
  });

  // Editable playlist names
  const [names, setNames] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const c of candidates) init[c.id] = c.name;
    return init;
  });

  // Selected track keys per playlist (playlistId -> Set of track indices)
  const [selectedTracks, setSelectedTracks] = useState<Record<string, Record<number, boolean>>>(() => {
    const init: Record<string, Record<number, boolean>> = {};
    for (const c of candidates) {
      const map: Record<number, boolean> = {};
      c.tracks.forEach((_, idx) => {
        map[idx] = true;
      });
      init[c.id] = map;
    }
    return init;
  });

  const active = candidates[activeIdx] ?? candidates[0];

  const filteredTracks = useMemo(() => {
    if (!active) return [];
    const q = search.trim().toLowerCase();
    return active.tracks
      .map((track, idx) => ({ track, idx }))
      .filter(({ track }) => {
        if (!q) return true;
        return (
          track.title.toLowerCase().includes(q) ||
          track.artists.toLowerCase().includes(q)
        );
      });
  }, [active, search]);

  const activeSelectedCount = useMemo(() => {
    if (!active) return 0;
    const map = selectedTracks[active.id] || {};
    return active.tracks.reduce((acc, _, idx) => acc + (map[idx] ? 1 : 0), 0);
  }, [active, selectedTracks]);

  const totalSummary = useMemo(() => {
    let playlistsCount = 0;
    let tracksCount = 0;
    for (const c of candidates) {
      if (!enabledPlaylists[c.id]) continue;
      const map = selectedTracks[c.id] || {};
      const kept = c.tracks.filter((_, idx) => map[idx]).length;
      if (c.tracks.length === 0 || kept > 0) {
        playlistsCount += 1;
        tracksCount += kept;
      }
    }
    return { playlistsCount, tracksCount };
  }, [candidates, enabledPlaylists, selectedTracks]);

  const toggleTrack = (plId: string, idx: number) => {
    setSelectedTracks((prev) => ({
      ...prev,
      [plId]: {
        ...(prev[plId] || {}),
        [idx]: !(prev[plId]?.[idx]),
      },
    }));
  };

  const setAllTracksForActive = (val: boolean) => {
    if (!active) return;
    const map: Record<number, boolean> = {};
    active.tracks.forEach((_, idx) => {
      map[idx] = val;
    });
    setSelectedTracks((prev) => ({ ...prev, [active.id]: map }));
  };

  const setAllPlaylistsEnabled = (val: boolean) => {
    const next: Record<string, boolean> = {};
    for (const c of candidates) next[c.id] = val;
    setEnabledPlaylists(next);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleConfirm = () => {
    const out: ImportablePlaylistCandidate[] = [];
    for (const c of candidates) {
      if (!enabledPlaylists[c.id]) continue;
      const map = selectedTracks[c.id] || {};
      const keptTracks = c.tracks.filter((_, idx) => map[idx]);
      if (c.tracks.length > 0 && keptTracks.length === 0) continue;
      out.push({
        ...c,
        name: (names[c.id] || c.name).trim() || c.name,
        tracks: keptTracks,
      });
    }
    onConfirm(out);
  };

  if (!active) return null;

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Elegir playlists y canciones para subir a Moodm"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 99999,
        background: 'rgba(6, 8, 12, 0.84)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 20px',
        boxSizing: 'border-box',
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: 'min(940px, 100%)',
          maxHeight: 'min(740px, calc(100vh - 48px))',
          borderRadius: 22,
          background: '#11141c',
          border: '1px solid rgba(255,255,255,0.14)',
          color: '#f4f5f7',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 28px 72px rgba(0,0,0,0.72)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            flexShrink: 0,
            padding: '16px 22px',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <LuListMusic size={20} style={{ color: '#1db954', flexShrink: 0 }} />
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                Elige qué playlist y canciones transferir a Moodm
              </h2>
              <small style={{ color: 'rgba(255,255,255,0.62)' }}>
                Marca o desmarca las playlists y canciones que quieras agregar
              </small>
            </div>
          </div>
          <button
            type="button"
            className="conn-btn"
            onClick={onClose}
            aria-label="Cerrar"
            style={{ padding: '7px 9px' }}
          >
            <LuX size={16} />
          </button>
        </div>

        {/* Body */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: candidates.length > 1 ? '260px 1fr' : '1fr',
            minHeight: 0,
            flex: 1,
            overflow: 'hidden',
          }}
        >
          {/* Left playlist selector (when multiple playlists) */}
          {candidates.length > 1 && (
            <aside
              style={{
                borderRight: '1px solid rgba(255,255,255,0.08)',
                padding: 12,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                minHeight: 0,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  padding: '4px 6px 8px',
                }}
              >
                <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'rgba(255,255,255,0.55)' }}>
                  Playlists ({candidates.length})
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => setAllPlaylistsEnabled(true)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#1db954',
                      fontSize: 11,
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    Todas
                  </button>
                  <span style={{ opacity: 0.3, fontSize: 11 }}>·</span>
                  <button
                    type="button"
                    onClick={() => setAllPlaylistsEnabled(false)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'rgba(255,255,255,0.6)',
                      fontSize: 11,
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    Ninguna
                  </button>
                </div>
              </div>
              {candidates.map((c, idx) => {
                const isSelected = idx === activeIdx;
                const isEnabled = Boolean(enabledPlaylists[c.id]);
                const map = selectedTracks[c.id] || {};
                const keptCount = c.tracks.filter((_, tIdx) => map[tIdx]).length;
                return (
                  <div
                    key={c.id}
                    onClick={() => setActiveIdx(idx)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '9px 10px',
                      borderRadius: 12,
                      cursor: 'pointer',
                      background: isSelected ? 'rgba(255,255,255,0.11)' : 'rgba(255,255,255,0.03)',
                      border: isSelected ? '1px solid rgba(255,255,255,0.22)' : '1px solid transparent',
                      opacity: isEnabled ? 1 : 0.55,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isEnabled}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        setEnabledPlaylists((prev) => ({ ...prev, [c.id]: e.target.checked }))
                      }
                      style={{ accentColor: '#1db954', width: 15, height: 15, cursor: 'pointer', flexShrink: 0 }}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong style={{ display: 'block', fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {names[c.id] || c.name}
                      </strong>
                      <small style={{ color: 'rgba(255,255,255,0.55)', fontSize: 11 }}>
                        {keptCount}/{c.tracks.length} canciones
                      </small>
                    </div>
                  </div>
                );
              })}
            </aside>
          )}

          {/* Right track selector */}
          <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
            <div
              style={{
                flexShrink: 0,
                padding: '12px 18px',
                borderBottom: '1px solid rgba(255,255,255,0.08)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <input
                  type="checkbox"
                  checked={Boolean(enabledPlaylists[active.id])}
                  onChange={(e) =>
                    setEnabledPlaylists((prev) => ({ ...prev, [active.id]: e.target.checked }))
                  }
                  title="Incluir esta playlist"
                  style={{ accentColor: '#1db954', width: 17, height: 17, cursor: 'pointer', flexShrink: 0 }}
                />
                <input
                  className="conn-input"
                  value={names[active.id] ?? active.name}
                  onChange={(e) => setNames((prev) => ({ ...prev, [active.id]: e.target.value }))}
                  placeholder="Nombre de la playlist en Moodm"
                  style={{ flex: 1, minWidth: 200, fontWeight: 600 }}
                />
                <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.68)' }}>
                  {activeSelectedCount} de {active.tracks.length} canciones
                </span>
              </div>

              {active.tracks.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ position: 'relative', flex: 1, minWidth: 180 }}>
                    <LuSearch
                      size={14}
                      style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', opacity: 0.5 }}
                    />
                    <input
                      className="conn-input"
                      style={{ paddingLeft: 32, paddingTop: 7, paddingBottom: 7 }}
                      placeholder="Filtrar canciones..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                  <button type="button" className="conn-btn" onClick={() => setAllTracksForActive(true)}>
                    Seleccionar todas
                  </button>
                  <button type="button" className="conn-btn" onClick={() => setAllTracksForActive(false)}>
                    Desmarcar todas
                  </button>
                </div>
              )}
            </div>

            <div
              style={{
                flex: 1,
                minHeight: 0,
                overflowY: 'auto',
                padding: '10px 18px',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              {active.tracks.length === 0 ? (
                <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 13 }}>
                  Esta playlist se creará lista para que agregues canciones desde Moodm.
                </p>
              ) : (
                filteredTracks.map(({ track, idx }) => {
                  const checked = Boolean(selectedTracks[active.id]?.[idx]);
                  return (
                    <label
                      key={`${track.id}-${idx}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: '8px 10px',
                        borderRadius: 11,
                        background: checked ? 'rgba(29, 185, 84, 0.09)' : 'rgba(255,255,255,0.03)',
                        border: checked ? '1px solid rgba(29, 185, 84, 0.28)' : '1px solid rgba(255,255,255,0.06)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleTrack(active.id, idx)}
                        style={{ accentColor: '#1db954', width: 16, height: 16, cursor: 'pointer', flexShrink: 0 }}
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong style={{ display: 'block', fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {track.title}
                        </strong>
                        <small style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12 }}>
                          {track.artists}
                        </small>
                      </div>
                      <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.55)', flexShrink: 0 }}>
                        {fmtDur(track.durationMs)}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Pinned Footer */}
        <div
          style={{
            flexShrink: 0,
            padding: '14px 22px',
            borderTop: '1px solid rgba(255,255,255,0.1)',
            background: '#0d1017',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.78)' }}>
            Se transferirán <strong>{totalSummary.playlistsCount}</strong> playlist(s) con{' '}
            <strong>{totalSummary.tracksCount}</strong> canciones seleccionadas.
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button type="button" className="conn-btn" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="button"
              className="conn-btn is-spotify"
              style={{
                background: '#1db954',
                borderColor: '#1db954',
                color: '#08120c',
                fontWeight: 700,
                padding: '9px 18px',
                cursor: totalSummary.playlistsCount === 0 ? 'not-allowed' : 'pointer',
                opacity: totalSummary.playlistsCount === 0 ? 0.45 : 1,
              }}
              disabled={totalSummary.playlistsCount === 0}
              onClick={handleConfirm}
            >
              <LuCheck size={15} /> Transferir a Moodm
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
