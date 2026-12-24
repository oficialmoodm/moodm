import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LuArrowLeft,
  LuCheck,
  LuChevronRight,
  LuCopy,
  LuDownload,
  LuExternalLink,
  LuListMusic,
  LuLogIn,
  LuRefreshCw,
  LuSparkles,
  LuUnlink,
} from 'react-icons/lu';
import type { Track } from '@/shared/types';
import { useMoodm } from './state';
import { useAccountPlaylists } from './collectionsStore';
import { MusicAppLogo } from './MusicAppLogos';
import {
  PlaylistImportPickerModal,
  type ImportablePlaylistCandidate,
} from './PlaylistImportPickerModal';
import {
  computeAppUsageStats,
  computeDetailedAppStats,
  formatUsageDuration,
  loadLinkedApps,
  saveLinkedApps,
  type LinkedAppsMap,
  type MusicAppId,
  type UsageTimeRange,
} from './appUsageTracker';
import './connections.css';

interface SpotifyProfileUI {
  id: string;
  displayName: string;
  email?: string;
  country?: string;
  product?: string;
  followers: number;
  avatarUrl?: string;
  externalUrl?: string;
}

interface SpotifyPlaylistUI {
  id: string;
  name: string;
  description: string;
  coverUrl: string;
  trackCount: number;
  ownerName: string;
  isPublic: boolean;
  externalUrl: string;
}

interface SpotifyTrackUI {
  id: string;
  title: string;
  artists: string;
  album: string;
  coverUrl: string;
  durationMs: number;
  previewUrl?: string;
  externalUrl?: string;
  playedAt?: string;
}

function toMoodmTrack(t: SpotifyTrackUI): Track {
  return {
    id: t.id,
    title: t.title,
    artists: t.artists,
    coverUrl: t.coverUrl,
    durationMs: t.durationMs || 180_000,
    playCount: 1,
  };
}

export function ConnectionsPage() {
  const { sessions, snapshot } = useMoodm();
  const { create: createPlaylist } = useAccountPlaylists();

  const [range, setRange] = useState<UsageTimeRange>('all');
  const [selectedAppId, setSelectedAppId] = useState<MusicAppId | null>(null);
  const [linkedApps, setLinkedApps] = useState<LinkedAppsMap>(() => loadLinkedApps());
  const [officialSessions, setOfficialSessions] = useState<Record<string, boolean>>({});
  const [servicePlaylistsByApp, setServicePlaylistsByApp] = useState<Record<string, any[]>>({});
  const [loggingInAppId, setLoggingInAppId] = useState<MusicAppId | null>(null);
  const [syncingAppId, setSyncingAppId] = useState<MusicAppId | null>(null);

  // Spotify state
  const [spConnected, setSpConnected] = useState(false);
  const [spClientId, setSpClientId] = useState('');
  const [spRedirectUri, setSpRedirectUri] = useState('http://127.0.0.1:43821/spotify/callback');
  const [spProfile, setSpProfile] = useState<SpotifyProfileUI | null>(null);
  const [spPlaylists, setSpPlaylists] = useState<SpotifyPlaylistUI[]>([]);
  const [spLiked, setSpLiked] = useState<SpotifyTrackUI[]>([]);
  const [spRecent, setSpRecent] = useState<SpotifyTrackUI[]>([]);
  const [spTopTracks, setSpTopTracks] = useState<SpotifyTrackUI[]>([]);
  const [spBusy, setSpBusy] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [publicUrl, setPublicUrl] = useState('');
  const [publicBusy, setPublicBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [pickerCandidates, setPickerCandidates] = useState<ImportablePlaylistCandidate[] | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  const spApi = (window as any).moodmElectron?.moodmSpotify;
  const serviceLoginApi = (window as any).moodmElectron?.moodmServiceLogin;

  useEffect(() => {
    if (!serviceLoginApi) return;
    void serviceLoginApi.getStatus().then((st: Record<string, boolean>) => {
      if (st && typeof st === 'object') setOfficialSessions(st);
    });
  }, [serviceLoginApi]);

  const loadSpotifyData = useCallback(async () => {
    if (!spApi) return;
    setSpBusy(true);
    try {
      const [plRes, libRes] = await Promise.all([spApi.getPlaylists(), spApi.getLibrary()]);
      if (plRes?.ok) setSpPlaylists(plRes.playlists || []);
      if (libRes?.ok) {
        setSpLiked(libRes.liked || []);
        setSpRecent(libRes.recent || []);
        setSpTopTracks(libRes.topTracks || []);
      }
    } catch {
      // ignore
    } finally {
      setSpBusy(false);
    }
  }, [spApi]);

  useEffect(() => {
    if (!spApi) return;
    void spApi.getStatus().then((st: any) => {
      if (!st) return;
      setSpConnected(Boolean(st.connected));
      if (st.clientId) setSpClientId(st.clientId);
      if (st.redirectUri) setSpRedirectUri(st.redirectUri);
      setSpProfile(st.profile || null);
      if (st.connected) {
        void loadSpotifyData();
      }
    });
  }, [spApi, loadSpotifyData]);

  const usage = useMemo(
    () => computeAppUsageStats(sessions || [], range, snapshot?.Observed?.Source ?? snapshot?.Current?.Source),
    [sessions, range, snapshot?.Observed?.Source, snapshot?.Current?.Source],
  );

  const selectedSummary = useMemo(
    () => (selectedAppId ? usage.apps.find((a) => a.appId === selectedAppId) ?? null : null),
    [usage.apps, selectedAppId],
  );

  const selectedDetails = useMemo(
    () => (selectedAppId ? computeDetailedAppStats(sessions || [], selectedAppId, range) : null),
    [sessions, selectedAppId, range],
  );

  // Auto-load real playlists from the connected service when entering its dedicated view
  const autoLoadedAppsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!selectedAppId || !serviceLoginApi) return;
    if (selectedAppId === 'moodm' || selectedAppId === 'other') return;
    if (!officialSessions[selectedAppId]) return;
    if (autoLoadedAppsRef.current.has(selectedAppId)) return;
    autoLoadedAppsRef.current.add(selectedAppId);
    const metaName = selectedSummary?.meta.name || selectedAppId;
    setSyncingAppId(selectedAppId);
    void serviceLoginApi
      .syncPlaylists(selectedAppId)
      .then((res: any) => {
        if (Array.isArray(res?.playlists) && res.playlists.length > 0) {
          setServicePlaylistsByApp((prev) => ({ ...prev, [selectedAppId]: res.playlists }));
        }
      })
      .catch(() => {})
      .finally(() => setSyncingAppId((cur) => (cur === selectedAppId ? null : cur)));
  }, [selectedAppId, officialSessions, serviceLoginApi, selectedSummary?.meta.name]);

  const handleConfirmPicker = useCallback(
    (selected: ImportablePlaylistCandidate[]) => {
      if (!selected.length) {
        setPickerCandidates(null);
        return;
      }
      let totalTracks = 0;
      for (const pl of selected) {
        createPlaylist({
          name: pl.name,
          description: pl.description,
          coverUrl: pl.coverUrl,
          tracks: pl.tracks,
        });
        totalTracks += pl.tracks.length;
      }
      setPickerCandidates(null);
      showToast(
        selected.length === 1
          ? `«${selected[0].name}» subida a Moodm (${totalTracks} canciones)`
          : `${selected.length} playlists subidas a Moodm (${totalTracks} canciones)`,
      );
    },
    [createPlaylist, showToast],
  );

  const openPickerForAppTop = useCallback(
    (appId: MusicAppId, appName: string): boolean => {
      const det = computeDetailedAppStats(sessions || [], appId, 'all');
      if (!det.topTracks.length) return false;
      const tracks: Track[] = det.topTracks.map((t, i) => ({
        id: `${appId}-top:${i}:${t.title}`,
        title: t.title,
        artists: t.artist,
        coverUrl: t.coverUrl,
        durationMs: t.durationMs || 180_000,
        playCount: t.plays,
      }));
      setPickerCandidates([
        {
          id: `${appId}-top`,
          name: `Top de ${appName}`,
          description: `Exportada desde tus escuchas en ${appName}.`,
          coverUrl: tracks.find((t) => t.coverUrl)?.coverUrl,
          sourceLabel: appName,
          tracks,
        },
      ]);
      return true;
    },
    [sessions],
  );

  const openPickerForSyncedPlaylists = useCallback(
    (appId: MusicAppId, appName: string, syncedList: any[]): boolean => {
      const candidates: ImportablePlaylistCandidate[] = [];
      for (const pl of syncedList || []) {
        if (!pl?.name) continue;
        const tracks: Track[] = Array.isArray(pl.tracks)
          ? pl.tracks.map((t: any, idx: number) => ({
              id: String(t.id || `${appId}:${idx}`),
              title: String(t.title || 'Pista'),
              artists: String(t.artists || appName),
              coverUrl: String(t.coverUrl || pl.coverUrl || ''),
              durationMs: Number(t.durationMs || 180_000),
              playCount: 1,
            }))
          : [];
        candidates.push({
          id: String(pl.id || `${appId}:${candidates.length}`),
          name: `${pl.name} (${appName})`,
          description: pl.description || `Exportada desde ${appName}`,
          coverUrl: pl.coverUrl || undefined,
          sourceLabel: appName,
          tracks,
        });
      }
      if (!candidates.length) return false;
      setPickerCandidates(candidates);
      return true;
    },
    [],
  );

  const handleOfficialLogin = async (appId: MusicAppId, appName: string) => {
    if (!serviceLoginApi) {
      showToast('El inicio de sesión oficial solo está disponible en Moodm Desktop.');
      return;
    }
    setLoggingInAppId(appId);
    try {
      const res = await serviceLoginApi.openLogin(appId);
      if (res?.ok && res?.authenticated) {
        setOfficialSessions((prev) => ({ ...prev, [appId]: true }));
        const next: LinkedAppsMap = {
          ...linkedApps,
          [appId]: {
            linked: true,
            handle: 'Sesión oficial verificada',
            linkedAt: new Date().toISOString(),
          },
        };
        setLinkedApps(next);
        saveLinkedApps(next);

        if (Array.isArray(res.playlists) && res.playlists.length > 0) {
          setServicePlaylistsByApp((prev) => ({ ...prev, [appId]: res.playlists }));
        }
        if (!openPickerForSyncedPlaylists(appId, appName, res.playlists || [])) {
          if (!openPickerForAppTop(appId, appName)) {
            showToast(res?.message || `${appName} enlazada con inicio de sesión oficial`);
          }
        }
      } else if (res?.message) {
        showToast(res.message);
      }
    } finally {
      setLoggingInAppId(null);
    }
  };

  const handleSyncServicePlaylists = async (appId: MusicAppId, appName: string, openModal = true) => {
    if (openModal && servicePlaylistsByApp[appId]?.length) {
      openPickerForSyncedPlaylists(appId, appName, servicePlaylistsByApp[appId]);
      return;
    }
    if (openModal && appId === 'spotify' && spConnected && spPlaylists.length > 0 && spApi) {
      setSyncingAppId(appId);
      try {
        const candidates: ImportablePlaylistCandidate[] = [];
        for (const pl of spPlaylists.slice(0, 15)) {
          const res = await spApi.getPlaylistTracks(pl.id).catch(() => null);
          const tracks: Track[] = Array.isArray(res?.tracks) ? res.tracks.map(toMoodmTrack) : [];
          candidates.push({
            id: pl.id,
            name: pl.name,
            description: pl.description || `Importada desde Spotify (${pl.ownerName})`,
            coverUrl: pl.coverUrl || undefined,
            sourceLabel: 'Spotify',
            tracks,
          });
        }
        if (candidates.length) {
          setPickerCandidates(candidates);
          return;
        }
      } finally {
        setSyncingAppId(null);
      }
    }
    if (!serviceLoginApi) return;
    setSyncingAppId(appId);
    try {
      const res = await serviceLoginApi.syncPlaylists(appId);
      const list = Array.isArray(res?.playlists) ? res.playlists : [];
      if (list.length > 0) {
        setServicePlaylistsByApp((prev) => ({ ...prev, [appId]: list }));
        if (openModal) {
          openPickerForSyncedPlaylists(appId, appName, list);
        } else {
          showToast(`Se cargaron ${list.length} playlists de ${appName}`);
        }
      } else if (openModal) {
        if (!openPickerForAppTop(appId, appName)) {
          showToast(res?.message || `No se encontraron playlists nuevas en ${appName}. Pega el enlace de tu playlist abajo.`);
        }
      } else if (res?.message) {
        showToast(res.message);
      }
    } finally {
      setSyncingAppId(null);
    }
  };

  const handleUnlinkApp = async (appId: MusicAppId) => {
    if (serviceLoginApi) {
      await serviceLoginApi.logout(appId);
    }
    setOfficialSessions((prev) => ({ ...prev, [appId]: false }));
    const next: LinkedAppsMap = { ...linkedApps };
    delete next[appId];
    setLinkedApps(next);
    saveLinkedApps(next);
    showToast('Aplicación desenlazada y sesión cerrada');
  };

  const handleConnectSpotify = async () => {
    if (!spApi) return;
    setSpBusy(true);
    try {
      const res = await spApi.connect(spClientId);
      if (res?.ok) {
        setSpConnected(true);
        setSpProfile(res.profile || null);
        const nextLinked: LinkedAppsMap = {
          ...linkedApps,
          spotify: {
            linked: true,
            handle: res.profile?.displayName || 'Conectado',
            linkedAt: new Date().toISOString(),
          },
        };
        setLinkedApps(nextLinked);
        saveLinkedApps(nextLinked);
        showToast(`Spotify conectado como ${res.profile?.displayName || 'tu cuenta'}`);
        await loadSpotifyData();
      } else {
        showToast(res?.message || 'No se pudo conectar con Spotify.');
      }
    } finally {
      setSpBusy(false);
    }
  };

  const handleDisconnectSpotify = async () => {
    if (!spApi) return;
    await spApi.disconnect();
    setSpConnected(false);
    setSpProfile(null);
    setSpPlaylists([]);
    setSpLiked([]);
    setSpRecent([]);
    setSpTopTracks([]);
    showToast('Spotify desconectado');
  };

  const handleImportSpotifyPlaylist = async (pl: SpotifyPlaylistUI) => {
    if (!spApi) return;
    setImportingId(pl.id);
    try {
      const res = await spApi.getPlaylistTracks(pl.id);
      if (!res?.ok || !res.tracks?.length) {
        showToast(res?.message || 'No se encontraron canciones en esta playlist.');
        return;
      }
      const tracks: Track[] = res.tracks.map(toMoodmTrack);
      setPickerCandidates([
        {
          id: pl.id,
          name: pl.name,
          description: pl.description || `Importada desde Spotify (${pl.ownerName})`,
          coverUrl: pl.coverUrl || undefined,
          sourceLabel: 'Spotify',
          tracks,
        },
      ]);
    } finally {
      setImportingId(null);
    }
  };

  const handleImportCollection = (name: string, desc: string, items: SpotifyTrackUI[]) => {
    if (!items.length) return;
    const tracks = items.map(toMoodmTrack);
    setPickerCandidates([
      {
        id: `sp-col:${name}`,
        name,
        description: desc,
        coverUrl: items.find((t) => t.coverUrl)?.coverUrl,
        sourceLabel: 'Spotify',
        tracks,
      },
    ]);
  };

  const handleImportPublicUrl = async () => {
    if (!spApi || !publicUrl.trim()) return;
    setPublicBusy(true);
    try {
      const res = await spApi.importPublicPlaylist(publicUrl.trim());
      if (!res?.ok || !res.tracks?.length) {
        showToast(res?.message || 'No se pudo importar el enlace de Spotify o YouTube.');
        return;
      }
      const tracks = res.tracks.map(toMoodmTrack);
      setPublicUrl('');
      setPickerCandidates([
        {
          id: `url:${Date.now()}`,
          name: res.name || 'Playlist importada',
          description: res.description || 'Importada por enlace',
          coverUrl: res.coverUrl || undefined,
          sourceLabel: 'Enlace',
          tracks,
        },
      ]);
    } finally {
      setPublicBusy(false);
    }
  };

  const openExternal = (url: string) => {
    if (!url) return;
    const opener = (window as any).moodmElectron?.openExternal;
    if (typeof opener === 'function') {
      void opener(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  // DEDICATED PER-APP VIEW
  if (selectedSummary && selectedDetails) {
    const app = selectedSummary;
    const hasOfficial = Boolean(officialSessions[app.appId]);
    const linked =
      app.appId === 'spotify'
        ? spConnected || hasOfficial || Boolean(linkedApps.spotify?.linked)
        : app.appId === 'moodm'
          ? true
          : hasOfficial || Boolean(linkedApps[app.appId]?.linked);
    const supportsOfficialLogin = app.appId !== 'moodm' && app.appId !== 'other';

    return (
      <section className="conn-shell">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <button type="button" className="conn-btn" onClick={() => setSelectedAppId(null)}>
            <LuArrowLeft size={14} /> Volver a todas las apps
          </button>

          <div className="conn-range-pills" role="tablist">
            {(
              [
                ['today', 'Hoy'],
                ['7d', '7 días'],
                ['30d', '30 días'],
                ['all', 'Todo'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={range === id ? 'is-active' : ''}
                onClick={() => setRange(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Dedicated App Hero */}
        <div
          className="conn-card"
          style={{
            background: `linear-gradient(135deg, color-mix(in srgb, ${app.meta.accent} 22%, transparent), rgba(14,16,22,0.82) 55%)`,
            borderColor: `color-mix(in srgb, ${app.meta.accent} 38%, rgba(255,255,255,0.1))`,
          }}
        >
          <div className="conn-card-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <MusicAppLogo appId={app.appId} size={52} />
              <div>
                <h1 className="conn-title" style={{ margin: 0, fontSize: 28 }}>
                  {app.meta.name}
                </h1>
                <p className="conn-subtitle" style={{ marginTop: 4 }}>
                  {app.meta.description}
                </p>
              </div>
            </div>

            <div className="conn-row-inline" style={{ flexWrap: 'wrap' }}>
              {supportsOfficialLogin && !linked && (
                <button
                  type="button"
                  className="conn-btn is-spotify"
                  style={{ background: app.meta.accent, borderColor: app.meta.accent, color: '#fff' }}
                  disabled={loggingInAppId === app.appId}
                  onClick={() => void handleOfficialLogin(app.appId, app.meta.name)}
                >
                  <LuLogIn size={14} />{' '}
                  {loggingInAppId === app.appId ? 'Iniciando sesión...' : `Iniciar sesión en ${app.meta.name}`}
                </button>
              )}
              {supportsOfficialLogin && linked && (
                <>
                  <button
                    type="button"
                    className="conn-btn"
                    disabled={syncingAppId === app.appId}
                    onClick={() => void handleSyncServicePlaylists(app.appId, app.meta.name)}
                  >
                    <LuRefreshCw size={14} />{' '}
                    {syncingAppId === app.appId ? 'Exportando...' : 'Exportar playlists a Moodm'}
                  </button>
                  <button
                    type="button"
                    className="conn-btn is-danger"
                    onClick={() =>
                      app.appId === 'spotify' && spConnected
                        ? void handleDisconnectSpotify()
                        : void handleUnlinkApp(app.appId)
                    }
                  >
                    <LuUnlink size={14} /> Cerrar sesión
                  </button>
                </>
              )}
              {selectedDetails.topTracks.length > 0 && (
                <button
                  type="button"
                  className="conn-btn"
                  onClick={() => openPickerForAppTop(app.appId, app.meta.name)}
                >
                  <LuListMusic size={14} /> Elegir canciones para Playlist
                </button>
              )}
              {app.meta.launchUrl && (
                <button type="button" className="conn-btn" onClick={() => openExternal(app.meta.launchUrl)}>
                  <LuExternalLink size={14} /> Abrir app
                </button>
              )}
            </div>
          </div>

          {/* 4 App-Specific KPIs */}
          <div className="conn-apps-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
            <div className="conn-subpanel">
              <span className="conn-card-meta">Tiempo usado</span>
              <strong style={{ fontSize: 26 }}>{formatUsageDuration(app.totalMs)}</strong>
              <span className="conn-card-meta">{app.sharePct}% de tu escucha total</span>
            </div>
            <div className="conn-subpanel">
              <span className="conn-card-meta">Reproducciones</span>
              <strong style={{ fontSize: 26 }}>{app.sessionsCount}</strong>
              <span className="conn-card-meta">Promedio: {formatUsageDuration(selectedDetails.avgSessionMs)}</span>
            </div>
            <div className="conn-subpanel">
              <span className="conn-card-meta">Canciones únicas</span>
              <strong style={{ fontSize: 26 }}>{app.uniqueTracks}</strong>
              <span className="conn-card-meta">Detectadas en {app.meta.shortName}</span>
            </div>
            <div className="conn-subpanel">
              <span className="conn-card-meta">Artistas únicos</span>
              <strong style={{ fontSize: 26 }}>{app.uniqueArtists}</strong>
              <span className="conn-card-meta">{linked ? 'Cuenta enlazada' : 'Sin cuenta enlazada'}</span>
            </div>
          </div>
        </div>

        {/* Playlists from this App + Direct URL Importer */}
        <div className="conn-card">
          <div className="conn-card-head">
            <div>
              <h2>Playlists en {app.meta.name}</h2>
              <span className="conn-card-meta">
                Carga las playlists de tu cuenta de {app.meta.name} o pega un enlace para elegir qué canciones subir a Moodm.
              </span>
            </div>
            {supportsOfficialLogin && linked && (
              <button
                type="button"
                className="conn-btn"
                disabled={syncingAppId === app.appId}
                onClick={() => void handleSyncServicePlaylists(app.appId, app.meta.name, false)}
              >
                <LuRefreshCw size={13} /> {syncingAppId === app.appId ? 'Cargando...' : 'Cargar playlists'}
              </button>
            )}
          </div>

          <div className="conn-row-inline">
            <input
              className="conn-input"
              placeholder={`Pega un enlace de playlist de ${app.meta.name} (Spotify, Apple Music o YouTube)...`}
              value={publicUrl}
              onChange={(e) => setPublicUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleImportPublicUrl();
              }}
            />
            <button
              type="button"
              className="conn-btn is-spotify"
              style={{ background: app.meta.accent, borderColor: app.meta.accent, color: '#fff' }}
              disabled={publicBusy || !publicUrl.trim()}
              onClick={() => void handleImportPublicUrl()}
            >
              <LuDownload size={13} /> {publicBusy ? 'Leyendo...' : 'Elegir canciones'}
            </button>
          </div>

          {(servicePlaylistsByApp[app.appId]?.length || 0) > 0 ? (
            <div className="conn-playlists-grid">
              {servicePlaylistsByApp[app.appId].map((pl: any, idx: number) => (
                <div key={`${pl.id}-${idx}`} className="conn-sp-pl">
                  {pl.coverUrl ? (
                    <img src={pl.coverUrl} alt={pl.name} />
                  ) : (
                    <div style={{ width: 52, height: 52, borderRadius: 10, background: 'rgba(255,255,255,0.08)' }} />
                  )}
                  <div className="conn-sp-pl-info">
                    <strong>{pl.name}</strong>
                    <small>{pl.tracks?.length || pl.trackCount || 0} canciones</small>
                  </div>
                  <button
                    type="button"
                    className="conn-btn"
                    onClick={() => openPickerForSyncedPlaylists(app.appId, app.meta.name, [pl])}
                  >
                    Subir
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="conn-card-meta" style={{ margin: 0 }}>
              {linked
                ? `Pulsa «Cargar playlists» para traer las playlists de tu sesión en ${app.meta.name}, o pega un enlace arriba.`
                : `Inicia sesión en ${app.meta.name} o pega el enlace de una playlist arriba para elegir qué canciones pasar a Moodm.`}
            </p>
          )}
        </div>

        {/* Top Tracks & Top Artists for this specific App */}
        <div className="conn-spotify-grid">
          <div className="conn-card">
            <div className="conn-card-head">
              <h2>Top canciones en {app.meta.name}</h2>
              <span className="conn-card-meta">{selectedDetails.topTracks.length} pistas</span>
            </div>
            {selectedDetails.topTracks.length === 0 ? (
              <p className="conn-card-meta">
                Aún no hay canciones registradas en {app.meta.name} para este rango. Reproduce música en{' '}
                {app.meta.name} y Moodm las contará automáticamente.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {selectedDetails.topTracks.slice(0, 10).map((t, idx) => (
                  <div
                    key={`${t.title}-${t.artist}-${idx}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '8px 10px',
                      borderRadius: 12,
                      background: 'rgba(255,255,255,0.04)',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block', fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {idx + 1}. {t.title}
                      </strong>
                      <small style={{ color: 'rgba(255,255,255,0.6)' }}>{t.artist}</small>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0, fontSize: 12, color: 'rgba(255,255,255,0.72)' }}>
                      <div>{formatUsageDuration(t.totalMs)}</div>
                      <small style={{ color: 'rgba(255,255,255,0.5)' }}>{t.plays}x</small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="conn-card">
            <div className="conn-card-head">
              <h2>Top artistas en {app.meta.name}</h2>
              <span className="conn-card-meta">{selectedDetails.topArtists.length} artistas</span>
            </div>
            {selectedDetails.topArtists.length === 0 ? (
              <p className="conn-card-meta">Sin artistas registrados en este periodo.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {selectedDetails.topArtists.map((a, idx) => (
                  <div
                    key={`${a.artist}-${idx}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '8px 10px',
                      borderRadius: 12,
                      background: 'rgba(255,255,255,0.04)',
                    }}
                  >
                    <strong style={{ fontSize: 13.5 }}>
                      {idx + 1}. {a.artist}
                    </strong>
                    <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.72)' }}>
                      {formatUsageDuration(a.totalMs)} · {a.plays}x
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {pickerCandidates && (
          <PlaylistImportPickerModal
            candidates={pickerCandidates}
            onClose={() => setPickerCandidates(null)}
            onConfirm={handleConfirmPicker}
          />
        )}
        {toast && <div className="conn-toast">{toast}</div>}
      </section>
    );
  }

  return (
    <section className="conn-shell">
      <header className="conn-header">
        <div>
          <span className="conn-eyebrow">Ecosistema & Tiempo de escucha</span>
          <h1 className="conn-title">Apps conectadas y contador por plataforma</h1>
          <p className="conn-subtitle">
            Entra al apartado de cualquier app para ver sus estadísticas, iniciar sesión oficial y exportar sus
            playlists directo a Moodm.
          </p>
        </div>

        <div className="conn-range-pills" role="tablist" aria-label="Rango de tiempo">
          {(
            [
              ['today', 'Hoy'],
              ['7d', '7 días'],
              ['30d', '30 días'],
              ['all', 'Todo'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={range === id ? 'is-active' : ''}
              onClick={() => setRange(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {/* 1. PER-APP USAGE COUNTER & DEDICATED HUBS */}
      <div className="conn-card">
        <div className="conn-card-head">
          <div>
            <h2>Tiempo usado por aplicación</h2>
            <span className="conn-card-meta">
              Total registrado: <strong>{formatUsageDuration(usage.totalMs)}</strong> · {usage.totalSessions}{' '}
              reproducciones
            </span>
          </div>
        </div>

        <div className="conn-dist-bar" aria-label="Distribución de tiempo por aplicación">
          {usage.apps
            .filter((a) => a.totalMs > 0)
            .map((a) => (
              <div
                key={a.appId}
                className="conn-dist-seg"
                title={`${a.meta.name}: ${formatUsageDuration(a.totalMs)} (${a.sharePct}%)`}
                style={{
                  width: `${Math.max(a.sharePct, 2)}%`,
                  background: a.meta.accent,
                }}
              />
            ))}
        </div>

        <div className="conn-apps-grid">
          {usage.apps.map((item) => {
            const hasOfficial = Boolean(officialSessions[item.appId]);
            const linked =
              item.appId === 'spotify'
                ? spConnected || hasOfficial || Boolean(linkedApps.spotify?.linked)
                : item.appId === 'moodm'
                  ? true
                  : hasOfficial || Boolean(linkedApps[item.appId]?.linked);
            const supportsOfficialLogin = item.appId !== 'moodm' && item.appId !== 'other';

            return (
              <article
                key={item.appId}
                className={`conn-app-tile ${item.isLive ? 'is-live' : ''}`}
                style={{ ['--app-accent' as any]: item.meta.accent, cursor: 'pointer' }}
                onClick={() => setSelectedAppId(item.appId)}
              >
                <div className="conn-app-top">
                  <div className="conn-app-brand">
                    <MusicAppLogo appId={item.appId} size={30} />
                    <span className="conn-app-name">{item.meta.name}</span>
                  </div>
                  {item.isLive ? (
                    <span className="conn-badge-live">En vivo</span>
                  ) : linked ? (
                    <span className="conn-badge-linked">
                      <LuCheck size={11} style={{ marginRight: 3, verticalAlign: '-1px' }} />
                      Enlazada
                    </span>
                  ) : null}
                </div>

                <div className="conn-app-time">{formatUsageDuration(item.totalMs)}</div>

                <div className="conn-app-progress">
                  <span style={{ width: `${Math.min(100, item.sharePct)}%` }} />
                </div>

                <div className="conn-app-stats">
                  <span>{item.sessionsCount} escuchas</span>
                  <span>{item.sharePct}% del total</span>
                </div>

                <div className="conn-app-actions" onClick={(e) => e.stopPropagation()}>
                  {supportsOfficialLogin ? (
                    linked ? (
                      <button
                        type="button"
                        className="conn-btn"
                        disabled={syncingAppId === item.appId}
                        onClick={() => void handleSyncServicePlaylists(item.appId, item.meta.name)}
                      >
                        <LuRefreshCw size={13} /> {syncingAppId === item.appId ? '...' : 'Exportar'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="conn-btn"
                        disabled={loggingInAppId === item.appId}
                        onClick={() => void handleOfficialLogin(item.appId, item.meta.name)}
                      >
                        <LuLogIn size={13} />{' '}
                        {loggingInAppId === item.appId ? 'Abriendo...' : 'Iniciar sesión'}
                      </button>
                    )
                  ) : null}
                  <button
                    type="button"
                    className="conn-btn"
                    style={{ marginLeft: 'auto' }}
                    onClick={() => setSelectedAppId(item.appId)}
                  >
                    Ver <LuChevronRight size={13} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* 2. SPOTIFY CONNECT & PLAYLIST TRANSFER */}
      <div className="conn-card conn-spotify-hero">
        <div className="conn-card-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <MusicAppLogo appId="spotify" size={32} />
            <div>
              <h2>Conectar con Spotify</h2>
              <span className="conn-card-meta">
                Pasa tus playlists, canciones que te gustan y lista de escucha reciente directo a Moodm.
              </span>
            </div>
          </div>
          {spConnected && (
            <div className="conn-row-inline">
              <button type="button" className="conn-btn" onClick={loadSpotifyData} disabled={spBusy}>
                <LuRefreshCw size={13} /> Sincronizar
              </button>
              <button type="button" className="conn-btn is-danger" onClick={handleDisconnectSpotify}>
                <LuUnlink size={13} /> Desconectar
              </button>
            </div>
          )}
        </div>

        <div className="conn-spotify-grid">
          <div className="conn-subpanel">
            <h3>
              <LuDownload size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
              Importar playlist por enlace (Spotify o YouTube)
            </h3>
            <p>
              Pega el enlace de cualquier playlist pública de Spotify, YouTube o YouTube Music y Moodm la copiará al
              instante a tus Playlists.
            </p>
            <div className="conn-row-inline">
              <input
                className="conn-input"
                placeholder="https://open.spotify.com/playlist/... o https://youtube.com/playlist?list=..."
                value={publicUrl}
                onChange={(e) => setPublicUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleImportPublicUrl();
                }}
              />
              <button
                type="button"
                className="conn-btn is-spotify"
                disabled={publicBusy || !publicUrl.trim()}
                onClick={() => void handleImportPublicUrl()}
              >
                {publicBusy ? 'Importando...' : 'Importar'}
              </button>
            </div>
          </div>

          <div className="conn-subpanel">
            <h3>
              <LuSparkles size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
              {spConnected && spProfile
                ? `Conectado como ${spProfile.displayName}`
                : 'Conexión completa con tu cuenta de Spotify'}
            </h3>
            {spConnected && spProfile ? (
              <>
                <p>
                  {spProfile.email ? `${spProfile.email} · ` : ''}
                  {spProfile.product ? `Plan ${spProfile.product} · ` : ''}
                  {spProfile.followers} seguidores · {spPlaylists.length} playlists disponibles.
                </p>
                <div className="conn-row-inline" style={{ flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="conn-btn is-spotify"
                    disabled={!spLiked.length}
                    onClick={() =>
                      handleImportCollection(
                        'Liked Songs (Spotify)',
                        'Tus canciones guardadas importadas desde Spotify.',
                        spLiked,
                      )
                    }
                  >
                    <LuListMusic size={13} /> Pasar Liked Songs ({spLiked.length})
                  </button>
                  <button
                    type="button"
                    className="conn-btn"
                    disabled={!spRecent.length}
                    onClick={() =>
                      handleImportCollection(
                        'Escuchado recientemente (Spotify)',
                        'Tu lista de escucha reciente sincronizada desde Spotify.',
                        spRecent,
                      )
                    }
                  >
                    Pasar Recientes ({spRecent.length})
                  </button>
                  <button
                    type="button"
                    className="conn-btn"
                    disabled={!spTopTracks.length}
                    onClick={() =>
                      handleImportCollection(
                        'Top Canciones (Spotify)',
                        'Tus canciones más escuchadas en Spotify.',
                        spTopTracks,
                      )
                    }
                  >
                    Pasar Top ({spTopTracks.length})
                  </button>
                </div>
              </>
            ) : (
              <>
                <p>
                  Usa tu Client ID de{' '}
                  <a
                    href="https://developer.spotify.com/dashboard"
                    onClick={(e) => {
                      e.preventDefault();
                      openExternal('https://developer.spotify.com/dashboard');
                    }}
                    style={{ color: '#1db954' }}
                  >
                    Spotify Developers
                  </a>{' '}
                  y añade esta Redirect URI:
                </p>
                <div className="conn-row-inline">
                  <code className="conn-code-chip" style={{ flex: 1 }}>
                    {spRedirectUri}
                  </code>
                  <button
                    type="button"
                    className="conn-btn"
                    title="Copiar Redirect URI"
                    onClick={() => {
                      void navigator.clipboard?.writeText(spRedirectUri);
                      showToast('Redirect URI copiada');
                    }}
                  >
                    <LuCopy size={13} />
                  </button>
                </div>
                <div className="conn-row-inline">
                  <input
                    className="conn-input"
                    placeholder="Pega tu Spotify Client ID"
                    value={spClientId}
                    onChange={(e) => setSpClientId(e.target.value)}
                  />
                  <button
                    type="button"
                    className="conn-btn is-spotify"
                    disabled={spBusy || !spClientId.trim()}
                    onClick={() => void handleConnectSpotify()}
                  >
                    {spBusy ? 'Conectando...' : 'Conectar'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {spConnected && spPlaylists.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 style={{ margin: 0, fontSize: 15 }}>Tus playlists de Spotify ({spPlaylists.length})</h3>
            <div className="conn-playlists-grid">
              {spPlaylists.map((pl) => (
                <div key={pl.id} className="conn-sp-pl">
                  {pl.coverUrl ? (
                    <img src={pl.coverUrl} alt={pl.name} />
                  ) : (
                    <div style={{ width: 52, height: 52, borderRadius: 10, background: 'rgba(255,255,255,0.08)' }} />
                  )}
                  <div className="conn-sp-pl-info">
                    <strong>{pl.name}</strong>
                    <small>
                      {pl.trackCount} canciones · {pl.ownerName}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="conn-btn"
                    disabled={importingId === pl.id}
                    onClick={() => void handleImportSpotifyPlaylist(pl)}
                  >
                    {importingId === pl.id ? '...' : 'Pasar'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {pickerCandidates && (
        <PlaylistImportPickerModal
          candidates={pickerCandidates}
          onClose={() => setPickerCandidates(null)}
          onConfirm={handleConfirmPicker}
        />
      )}
      {toast && <div className="conn-toast">{toast}</div>}
    </section>
  );
}

export default ConnectionsPage;
