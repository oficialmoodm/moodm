import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuClock,
  LuCompass,
  LuDisc3,
  LuHeart,
  LuLock,
  LuMapPin,
  LuMusic,
  LuSearch,
  LuShare2,
  LuShieldCheck,
  LuSparkles,
  LuTrophy,
  LuUserCheck,
  LuUserPlus,
  LuUsers,
} from 'react-icons/lu';
import { useAuthStore } from '@/features/auth/store/authStore';
import { useMoodm } from './state';
import { getAvatarFrameSrc, loadProfileCustomization } from './ProfileCustomization';
import { evaluateAchievements } from './achievements';
import { MedalBadge3D } from './MedalBadge3D';

export interface PublicProfileSnapshot {
  listeningMinutes?: number;
  tracks?: number;
  artists?: number;
  albums?: number;
  topArtists?: string[];
  topAlbums?: string[];
  topTracks?: string[];
  topGenres?: string[];
  favorites?: string[];
  achievements?: string[];
}

export interface RemotePersonProfile {
  username: string;
  displayName: string;
  bio?: string;
  country?: string | null;
  avatarUrl?: string | null;
  avatarFrame?: string | null;
  bannerImage?: string | null;
  roleBadge?: string;
  favoriteGenre?: string;
  archetype?: string;
  peakHour?: number;
  streakDays?: number;
  monthlyPulse?: number[];
  recentActivity?: Array<{ title: string; artist: string; album: string; ago: string; duration: string }>;
  visibility?: string;
  followers?: number;
  following?: number;
  isFollowing?: boolean;
  own?: boolean;
  verified?: boolean;
  accentColor?: string;
  snapshot?: PublicProfileSnapshot;
}

const MONTH_LABELS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

const CURATED_PROFILES: Record<string, RemotePersonProfile> = {
  moodm: {
    username: 'moodm',
    displayName: 'Moodm Oficial',
    bio: 'Canal oficial de Moodm. Lanzamientos, curaduría editorial, novedades y archivo sonoro de la comunidad.',
    country: 'Global',
    avatarFrame: 'rubi-estudio',
    bannerImage: './images/artist-banner-rocky.jpg',
    roleBadge: 'Cuenta Oficial',
    favoriteGenre: 'Alternative Hip-Hop & R&B',
    archetype: 'Curador Editorial',
    peakHour: 22,
    streakDays: 64,
    monthlyPulse: [62, 70, 68, 78, 74, 86, 82, 91, 95, 100, 88, 79],
    recentActivity: [
      { title: 'HIGHJACK', artist: 'A$AP Rocky', album: "DON'T BE DUMB", ago: 'Hace 14 min', duration: '3:10' },
      { title: 'Nights', artist: 'Frank Ocean', album: 'Blonde', ago: 'Hace 42 min', duration: '5:07' },
      { title: 'L$D', artist: 'A$AP Rocky', album: 'AT.LONG.LAST.A$AP', ago: 'Hace 2 h', duration: '3:58' },
      { title: 'En la Ciudad de la Furia', artist: 'Soda Stereo', album: 'Doble Vida', ago: 'Hace 4 h', duration: '5:45' },
      { title: 'Sundress', artist: 'A$AP Rocky', album: 'Sundress', ago: 'Ayer', duration: '2:38' },
    ],
    visibility: 'public',
    followers: 12480,
    following: 18,
    verified: true,
    accentColor: '#7c3aed',
    snapshot: {
      listeningMinutes: 48200,
      tracks: 1640,
      artists: 214,
      albums: 188,
      topArtists: ['A$AP Rocky', 'Frank Ocean', 'The Weeknd', 'Kendrick Lamar', 'Soda Stereo'],
      topTracks: ['HIGHJACK', 'Nights', 'L$D', 'En la Ciudad de la Furia', 'Sundress'],
      topAlbums: ["DON'T BE DUMB", 'Blonde', 'AT.LONG.LAST.A$AP', 'After Hours', 'Doble Vida'],
      topGenres: ['Alternative Hip-Hop', 'R&B Nocturno', 'Synth-Pop', 'Rock en Español'],
      favorites: ['HIGHJACK — A$AP Rocky', 'Nights — Frank Ocean', 'After Hours — The Weeknd', 'L$D — A$AP Rocky', 'Sundress — A$AP Rocky'],
      achievements: ['Cuenta Oficial', 'Curador Editorial', 'Archivo 2026', 'Racha 60 Días', 'Coleccionista', 'Explorador Sonoro'],
    },
  },
  valeriarios: {
    username: 'valeriarios',
    displayName: 'Valeria Ríos',
    bio: 'Letras sincronizadas, sesiones nocturnas en vinilo y R&B atmosférico.',
    country: 'Ciudad de México',
    avatarFrame: 'prisma-cristal',
    bannerImage: './images/album-sundress.jpg',
    roleBadge: 'Oyente Nocturna · Perfil de ejemplo',
    favoriteGenre: 'Alternative R&B & Neo-Soul',
    archetype: 'Curadora Nocturna',
    peakHour: 23,
    streakDays: 34,
    monthlyPulse: [48, 52, 60, 64, 72, 68, 76, 84, 92, 100, 80, 74],
    recentActivity: [
      { title: 'Pink + White', artist: 'Frank Ocean', album: 'Blonde', ago: 'Hace 22 min', duration: '3:04' },
      { title: 'Good Days', artist: 'SZA', album: 'SOS', ago: 'Hace 1 h', duration: '4:39' },
      { title: 'Out of Time', artist: 'The Weeknd', album: 'Dawn FM', ago: 'Hace 3 h', duration: '3:34' },
      { title: 'Telepatía', artist: 'Kali Uchis', album: 'Sin Miedo', ago: 'Ayer', duration: '2:40' },
    ],
    visibility: 'public',
    followers: 342,
    following: 89,
    accentColor: '#c0395b',
    snapshot: {
      listeningMinutes: 19450,
      tracks: 712,
      artists: 94,
      albums: 63,
      topArtists: ['Frank Ocean', 'SZA', 'The Weeknd', 'Rosalía', 'Kali Uchis'],
      topTracks: ['Pink + White', 'Good Days', 'Out of Time', 'Telepatía', 'Self Control'],
      topAlbums: ['Blonde', 'SOS', 'Dawn FM', 'Red Moon in Venus', 'Motomami'],
      topGenres: ['Alternative R&B', 'Neo-Soul', 'Dream Pop', 'Latin Alternative'],
      favorites: ['Pink + White — Frank Ocean', 'Good Days — SZA', 'Out of Time — The Weeknd', 'Self Control — Frank Ocean'],
      achievements: ['Curadora Nocturna', 'Racha 30 Días', 'Exploradora Sonora', 'Coleccionista', 'Primera Escucha'],
    },
  },
  mateovance: {
    username: 'mateovance',
    displayName: 'Mateo Vance',
    bio: 'Producción electrónica, bajos profundos, hip-hop experimental y mezcla de estudio.',
    country: 'Monterrey',
    avatarFrame: 'pulso-neon',
    bannerImage: './images/album-dont-be-dumb.jpg',
    roleBadge: 'Productor & Oyente · Perfil de ejemplo',
    favoriteGenre: 'Psychedelic Trap & House',
    archetype: 'Arquitecto del Ritual',
    peakHour: 21,
    streakDays: 41,
    monthlyPulse: [55, 62, 58, 70, 79, 85, 80, 88, 94, 98, 100, 86],
    recentActivity: [
      { title: 'ASTROTHUNDER', artist: 'Travis Scott', album: 'ASTROWORLD', ago: 'Hace 9 min', duration: '2:22' },
      { title: 'HIGHJACK', artist: 'A$AP Rocky', album: "DON'T BE DUMB", ago: 'Hace 38 min', duration: '3:10' },
      { title: 'NEW MAGIC WAND', artist: 'Tyler, The Creator', album: 'IGOR', ago: 'Hace 2 h', duration: '3:15' },
      { title: 'Delilah (pull me out of this)', artist: 'Fred again..', album: 'Actual Life 3', ago: 'Hace 5 h', duration: '4:10' },
    ],
    visibility: 'public',
    followers: 218,
    following: 64,
    accentColor: '#2563eb',
    snapshot: {
      listeningMinutes: 26810,
      tracks: 940,
      artists: 128,
      albums: 81,
      topArtists: ['Travis Scott', 'A$AP Rocky', 'Tyler, The Creator', 'Daft Punk', 'Fred again..'],
      topTracks: ['ASTROTHUNDER', 'HIGHJACK', 'NEW MAGIC WAND', 'Delilah', 'Instant Crush'],
      topAlbums: ['ASTROWORLD', 'IGOR', 'TESTING', 'Actual Life 3', 'Random Access Memories'],
      topGenres: ['Psychedelic Trap', 'House Melódico', 'Electronic', 'Experimental Hip-Hop'],
      favorites: ['ASTROTHUNDER — Travis Scott', 'NEW MAGIC WAND — Tyler, The Creator', 'Instant Crush — Daft Punk', 'HIGHJACK — A$AP Rocky'],
      achievements: ['Arquitecto del Ritual', 'Coleccionista', 'Alta Fidelidad', 'Racha 40 Días', 'Mapa Sonoro'],
    },
  },
  sofiamondragon: {
    username: 'sofiamondragon',
    displayName: 'Sofía Mondragón',
    bio: 'Coleccionista de portadas alternativas, indie rock latino y demos inéditos.',
    country: 'Buenos Aires',
    avatarFrame: 'eclipse-ambar',
    bannerImage: './images/album-at-long-last.jpg',
    roleBadge: 'Archivista Musical · Perfil de ejemplo',
    favoriteGenre: 'Indie Rock & Rock Argentino',
    archetype: 'Cartógrafa Sonora',
    peakHour: 19,
    streakDays: 22,
    monthlyPulse: [40, 46, 54, 62, 68, 74, 80, 76, 90, 96, 84, 70],
    recentActivity: [
      { title: 'En la Ciudad de la Furia', artist: 'Soda Stereo', album: 'Doble Vida', ago: 'Hace 18 min', duration: '5:45' },
      { title: 'Crimen', artist: 'Gustavo Cerati', album: 'Ahí Vamos', ago: 'Hace 1 h', duration: '3:52' },
      { title: 'Let It Happen', artist: 'Tame Impala', album: 'Currents', ago: 'Hace 3 h', duration: '7:46' },
      { title: 'Lovers Rock', artist: 'TV Girl', album: 'French Exit', ago: 'Ayer', duration: '3:33' },
    ],
    visibility: 'public',
    followers: 486,
    following: 112,
    accentColor: '#d97706',
    snapshot: {
      listeningMinutes: 15920,
      tracks: 628,
      artists: 110,
      albums: 74,
      topArtists: ['Soda Stereo', 'Gustavo Cerati', 'Tame Impala', 'TV Girl', 'Bándalos Chinos'],
      topTracks: ['En la Ciudad de la Furia', 'Crimen', 'Let It Happen', 'Lovers Rock', 'Vámonos de Viaje'],
      topAlbums: ['Doble Vida', 'Currents', 'Ahí Vamos', 'French Exit', 'BACH'],
      topGenres: ['Indie Rock', 'Rock Argentino', 'Psychedelic Pop', 'Dream Pop'],
      favorites: ['En la Ciudad de la Furia — Soda Stereo', 'Crimen — Gustavo Cerati', 'Let It Happen — Tame Impala', 'Lovers Rock — TV Girl'],
      achievements: ['Cartógrafa Sonora', 'Archivo Clásico', 'Devota de Autor', 'Exploradora Indie'],
    },
  },
};

const ID_TO_USERNAME: Record<string, string> = {
  'person-valeria-hifi': 'valeriarios',
  'person-mateo-dsp': 'mateovance',
  'person-sofia-crate': 'sofiamondragon',
};

function foldAccents(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function normalizeHandle(raw: string): string {
  const clean = raw.trim().replace(/^@+/, '').toLowerCase();
  return ID_TO_USERNAME[clean] || clean;
}

function getInitials(name: string): string {
  const parts = (name || 'U').trim().split(/\s+/);
  return parts.length >= 2
    ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
    : (parts[0]?.slice(0, 2) || 'U').toUpperCase();
}

function formatMinutesAsDuration(mins: number): string {
  if (!mins || mins <= 0) return '0 min';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m} min`;
}

type ProfileTab = 'Resumen' | 'Estadísticas' | 'Favoritos' | 'Medallas' | 'Actividad';

export function PersonProfile() {
  const navigate = useNavigate();
  const params = useParams<{ username?: string }>();
  const [searchParams] = useSearchParams();
  const currentUser = useAuthStore((s) => s?.user);
  const connectAccount = useAuthStore((s) => s?.connectAccount);
  const { sessions, favorites } = useMoodm();

  const ownCustom = useMemo(() => loadProfileCustomization(currentUser), [currentUser]);
  const ownHandle = useMemo(() => {
    const raw =
      ownCustom.username ||
      currentUser?.username ||
      currentUser?.email?.split('@')[0] ||
      '';
    return raw.trim().replace(/^@+/, '').toLowerCase();
  }, [ownCustom.username, currentUser?.username, currentUser?.email]);

  const ownProfileData = useMemo<RemotePersonProfile | null>(() => {
    if (!currentUser && !ownHandle) return null;
    const valid = sessions.filter((s) => !s.Excluded);
    const totalMs = valid.reduce((acc, s) => acc + (s.ListenedMs || 0), 0);
    const tracksSet = new Set(valid.map((s) => s.TrackId || s.Title));
    const artistMap = new Map<string, number>();
    const albumMap = new Map<string, number>();
    const trackMap = new Map<string, number>();
    const genreMap = new Map<string, number>();
    const hourBuckets = new Array<number>(24).fill(0);
    const monthBuckets = new Array<number>(12).fill(0);

    for (const s of valid) {
      const art = (s.Artist || '').split(/\s+[—–]\s+/)[0].trim();
      if (art) artistMap.set(art, (artistMap.get(art) || 0) + s.ListenedMs);
      if (s.Album) albumMap.set(s.Album, (albumMap.get(s.Album) || 0) + s.ListenedMs);
      if (s.Title) trackMap.set(s.Title, (trackMap.get(s.Title) || 0) + s.ListenedMs);
      for (const g of s.Genres || []) {
        if (g?.trim()) genreMap.set(g.trim(), (genreMap.get(g.trim()) || 0) + s.ListenedMs);
      }
      const d = new Date(s.StartedAt);
      if (!Number.isNaN(d.getTime())) {
        hourBuckets[d.getHours()] += s.ListenedMs;
        monthBuckets[d.getMonth()] += s.ListenedMs;
      }
    }

    const topSort = (m: Map<string, number>) =>
      [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k);
    const maxMonth = Math.max(1, ...monthBuckets);
    const peakHour = hourBuckets.indexOf(Math.max(...hourBuckets));
    const medals = evaluateAchievements(sessions);

    return {
      username: ownHandle || 'estudio',
      displayName: ownCustom.displayName || currentUser?.displayName || ownHandle || 'Tu perfil',
      bio: ownCustom.bio || currentUser?.bio || 'Tu perfil musical en Moodm.',
      country: ownCustom.location || null,
      avatarUrl: ownCustom.avatarData || currentUser?.avatarUrl || null,
      avatarFrame: ownCustom.avatarFrame || null,
      bannerImage: ownCustom.bannerData || null,
      roleBadge: ownCustom.roleBadge || 'Miembro Moodm',
      favoriteGenre: ownCustom.favoriteGenre || topSort(genreMap)[0] || 'Archivo Personal',
      archetype: peakHour >= 21 || peakHour < 5 ? 'Explorador Nocturno' : 'Curador Musical',
      peakHour: peakHour >= 0 ? peakHour : 21,
      streakDays: Math.max(1, Math.min(30, new Set(valid.map((s) => s.StartedAt.slice(0, 10))).size)),
      monthlyPulse: monthBuckets.map((v) => Math.max(10, Math.round((v / maxMonth) * 100))),
      recentActivity: valid.slice(0, 5).map((s) => ({
        title: s.Title,
        artist: (s.Artist || '').split(/\s+[—–]\s+/)[0].trim() || 'Artista',
        album: s.Album || 'Sencillo',
        ago: 'Reciente',
        duration: `${Math.max(1, Math.round((s.ListenedMs || 60000) / 60000))} min`,
      })),
      visibility: 'public',
      followers: 0,
      following: 0,
      own: true,
      accentColor: ownCustom.accentColor || '#6e232a',
      snapshot: {
        listeningMinutes: Math.round(totalMs / 60000),
        tracks: tracksSet.size,
        artists: artistMap.size,
        albums: albumMap.size,
        topArtists: topSort(artistMap),
        topAlbums: topSort(albumMap),
        topTracks: topSort(trackMap),
        topGenres: topSort(genreMap),
        favorites: favorites.slice(0, 8),
        achievements: medals.filter((m) => m.unlocked).map((m) => m.name),
      },
    };
  }, [currentUser, ownCustom, ownHandle, sessions, favorites]);

  const rawTarget =
    params.username || searchParams.get('u') || searchParams.get('username') || searchParams.get('id') || '';
  const targetHandle = useMemo(() => normalizeHandle(rawTarget), [rawTarget]);

  const [profile, setProfile] = useState<RemotePersonProfile | null>(null);
  const [tab, setTab] = useState<ProfileTab>('Resumen');
  const [loading, setLoading] = useState(false);
  const [errorState, setErrorState] = useState<'none' | 'private' | 'not_found'>('none');
  const [errorMessage, setErrorMessage] = useState('');
  const [followBusy, setFollowBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchAlert, setSearchAlert] = useState<string | null>(null);
  const [directoryResults, setDirectoryResults] = useState<RemotePersonProfile[]>(() => {
    const base = Object.values(CURATED_PROFILES);
    return ownProfileData ? [ownProfileData, ...base] : base;
  });

  // Load real community profiles on mount and include active user's own profile
  useEffect(() => {
    let cancelled = false;
    const baseList = Object.values(CURATED_PROFILES);
    const initial = ownProfileData ? [ownProfileData, ...baseList] : baseList;
    setDirectoryResults(initial);

    void (async () => {
      try {
        const queries = [ownHandle?.slice(0, 3), 'ul', 'mo'].filter((q): q is string => Boolean(q && q.length >= 2));
        const collected: RemotePersonProfile[] = ownProfileData ? [ownProfileData] : [];
        for (const q of queries.slice(0, 2)) {
          const res: any = await window.moodmElectron?.moodmAccount?.({ action: 'people-search', query: q });
          if (res?.ok && Array.isArray(res.people)) {
            for (const p of res.people) {
              const uname = String(p.username || p.handle || '').replace(/^@/, '').trim();
              if (!uname) continue;
              if (!collected.some((c) => c.username.toLowerCase() === uname.toLowerCase())) {
                collected.push({
                  username: uname,
                  displayName: p.displayName || p.name || uname,
                  bio: p.bio || 'Miembro de Moodm',
                  avatarUrl: p.avatarUrl || null,
                  visibility: 'public',
                });
              }
            }
          }
        }
        for (const cur of baseList) {
          if (!collected.some((c) => c.username.toLowerCase() === cur.username.toLowerCase())) {
            collected.push(cur);
          }
        }
        if (!cancelled) setDirectoryResults(collected);
      } catch {}
    })();

    return () => {
      cancelled = true;
    };
  }, [ownProfileData, ownHandle]);

  useEffect(() => {
    setTab('Resumen');
    if (!targetHandle) {
      setProfile(null);
      setErrorState('none');
      setErrorMessage('');
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorState('none');
    setErrorMessage('');

    void (async () => {
      try {
        const res: any = await window.moodmElectron?.moodmAccount?.({
          action: 'person-get',
          username: targetHandle,
        });
        if (cancelled) return;

        if (res?.ok && res.profile) {
          const p = res.profile;
          const curatedFallback = CURATED_PROFILES[targetHandle];
          const snap: PublicProfileSnapshot =
            p.snapshot && typeof p.snapshot === 'object' ? p.snapshot : {};
          setProfile({
            username: p.username || targetHandle,
            displayName: p.displayName || p.name || targetHandle,
            bio: p.bio || curatedFallback?.bio || '',
            country: p.country || curatedFallback?.country || null,
            avatarUrl: p.avatarUrl || null,
            bannerImage: curatedFallback?.bannerImage || null,
            roleBadge: targetHandle === 'moodm' ? 'Cuenta Oficial' : 'Miembro Moodm',
            favoriteGenre: snap.topGenres?.[0] || curatedFallback?.favoriteGenre || 'Archivo Público',
            archetype: curatedFallback?.archetype || 'Oyente Moodm',
            peakHour: curatedFallback?.peakHour ?? 21,
            streakDays: curatedFallback?.streakDays ?? 12,
            monthlyPulse: curatedFallback?.monthlyPulse || [42, 48, 54, 60, 58, 70, 68, 76, 82, 94, 78, 66],
            recentActivity: curatedFallback?.recentActivity || (snap.topTracks || []).map((t, i) => ({
              title: t,
              artist: snap.topArtists?.[i] || 'Artista compartido',
              album: snap.topAlbums?.[i] || 'Archivo público',
              ago: i === 0 ? 'Reciente' : `Hace ${i + 1} h`,
              duration: '3:28',
            })),
            visibility: p.visibility || 'public',
            followers: typeof p.followers === 'number' ? p.followers : 0,
            following: typeof p.following === 'number' ? p.following : 0,
            isFollowing: Boolean(p.isFollowing),
            own: Boolean(p.own) || currentUser?.username?.toLowerCase() === targetHandle,
            verified: targetHandle === 'moodm',
            accentColor: curatedFallback?.accentColor || '#6e232a',
            snapshot: snap,
          });
          setLoading(false);
          return;
        }

        if (res?.status === 403) {
          setProfile(null);
          setErrorState('private');
          setErrorMessage('Este perfil es privado y solo es visible para su titular.');
          setLoading(false);
          return;
        }
      } catch {
        // Offline / fallback to curated
      }

      if (cancelled) return;
      if (ownProfileData && (targetHandle === ownHandle || targetHandle === currentUser?.email?.split('@')[0]?.toLowerCase())) {
        setProfile(ownProfileData);
        setErrorState('none');
        setLoading(false);
        return;
      }
      const curated = CURATED_PROFILES[targetHandle];
      if (curated) {
        setProfile({
          ...curated,
          own: currentUser?.username?.toLowerCase() === curated.username,
        });
        setErrorState('none');
      } else {
        setProfile(null);
        setErrorState('not_found');
        setErrorMessage(`No encontramos un perfil público para @${targetHandle}.`);
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [targetHandle, currentUser?.username, currentUser?.email, ownHandle, ownProfileData]);

  const handleSearchDirectory = async (e?: React.FormEvent, overrideTerm?: string) => {
    e?.preventDefault();
    setSearchAlert(null);
    const rawQ = (overrideTerm ?? searchTerm).trim();
    const q = foldAccents(rawQ);
    const allBase = ownProfileData ? [ownProfileData, ...Object.values(CURATED_PROFILES)] : Object.values(CURATED_PROFILES);
    const localMatches = !q
      ? allBase
      : allBase.filter(
          (p) =>
            foldAccents(p.username).includes(q) ||
            foldAccents(p.displayName).includes(q) ||
            foldAccents(p.bio || '').includes(q),
        );

    if (!window.moodmElectron?.moodmAccount) {
      setDirectoryResults(localMatches);
      return;
    }

    setSearchBusy(true);

    try {
      const res: any = await window.moodmElectron.moodmAccount({
        action: 'people-search',
        query: rawQ,
      });
      if (res?.ok && Array.isArray(res.people)) {
        const remoteMapped: RemotePersonProfile[] = res.people.map((p: any) => ({
          username: String(p.username || p.handle || 'usuario').replace(/^@/, ''),
          displayName: p.displayName || p.name || p.username || 'Usuario Moodm',
          bio: p.bio || '',
          avatarUrl: p.avatarUrl || null,
          visibility: 'public',
        }));
        const merged = [...remoteMapped];
        for (const item of localMatches) {
          if (!merged.some((m) => m.username.toLowerCase() === item.username.toLowerCase())) {
            merged.push(item);
          }
        }
        setDirectoryResults(merged);
        setSearchBusy(false);
        return;
      }
      setSearchAlert('No se pudo conectar con la comunidad en este momento. Mostrando perfiles de ejemplo.');
    } catch {
      setSearchAlert('No se pudo conectar con la comunidad en este momento. Mostrando perfiles de ejemplo.');
    }
    setDirectoryResults(localMatches);
    setSearchBusy(false);
  };

  const handleToggleFollow = async () => {
    if (!profile) return;
    if (!currentUser) {
      setNotice('Inicia sesión para seguir perfiles de otras personas.');
      window.setTimeout(() => setNotice(null), 3200);
      return;
    }

    const nextFollow = !profile.isFollowing;
    setFollowBusy(true);
    try {
      const res: any = await window.moodmElectron?.moodmAccount?.({
        action: 'person-follow',
        username: profile.username,
        follow: nextFollow,
      });
      if (res?.ok) {
        const confirmed = Boolean(res.following);
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                isFollowing: confirmed,
                followers: Math.max(0, (prev.followers || 0) + (confirmed ? 1 : -1)),
              }
            : prev,
        );
      } else if (CURATED_PROFILES[profile.username]) {
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                isFollowing: nextFollow,
                followers: Math.max(0, (prev.followers || 0) + (nextFollow ? 1 : -1)),
              }
            : prev,
        );
      } else {
        setNotice('No se pudo actualizar el seguimiento en este momento.');
        window.setTimeout(() => setNotice(null), 3000);
      }
    } catch {
      setNotice('No se pudo conectar con Moodm.');
      window.setTimeout(() => setNotice(null), 3000);
    } finally {
      setFollowBusy(false);
    }
  };

  const handleShareProfile = () => {
    if (!profile) return;
    try {
      void navigator.clipboard?.writeText(`https://moodm.app/u/${profile.username}`);
      setNotice(`Enlace copiado: https://moodm.app/u/${profile.username}`);
      window.setTimeout(() => setNotice(null), 2600);
    } catch {}
  };

  const accent = profile?.accentColor || '#6e232a';
  const snap = profile?.snapshot || {};
  const medalsList = useMemo(() => {
    const unlockedNames = snap.achievements || [];
    const base = [
      { name: unlockedNames[0] || 'Primera Escucha', subtitle: 'Actividad verificada en Moodm', unlocked: unlockedNames.length >= 1, pct: unlockedNames.length >= 1 ? 100 : 40 },
      { name: unlockedNames[1] || 'Explorador Sonoro', subtitle: 'Más de 50 artistas distintos', unlocked: unlockedNames.length >= 2, pct: unlockedNames.length >= 2 ? 100 : 65 },
      { name: unlockedNames[2] || 'Coleccionista', subtitle: 'Álbumes completos escuchados', unlocked: unlockedNames.length >= 3, pct: unlockedNames.length >= 3 ? 100 : 50 },
      { name: unlockedNames[3] || 'Racha Continua', subtitle: 'Días consecutivos con música', unlocked: unlockedNames.length >= 4, pct: unlockedNames.length >= 4 ? 100 : 72 },
      { name: unlockedNames[4] || 'Curador Nocturno', subtitle: 'Sesiones después de las 22:00 h', unlocked: unlockedNames.length >= 5, pct: unlockedNames.length >= 5 ? 100 : 45 },
      { name: unlockedNames[5] || 'Archivo de Estudio', subtitle: 'Catálogo consolidado del año', unlocked: unlockedNames.length >= 6, pct: unlockedNames.length >= 6 ? 100 : 30 },
    ];
    return base;
  }, [snap.achievements]);

  const unlockedCount = medalsList.filter((m) => m.unlocked).length;
  const totalMinutes = snap.listeningMinutes ?? 0;
  const totalHours = (totalMinutes / 60).toFixed(1);

  return (
    <div className="moodm-profile-page" style={{ paddingBottom: 64 }}>
      {/* Top Bar: Navigation + Quick Search */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
          flexWrap: 'wrap',
          marginBottom: 16,
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="profile-btn-secondary"
            onClick={() => navigate(-1)}
          >
            <LuArrowLeft size={14} /> Volver
          </button>
          {targetHandle && (
            <button
              type="button"
              className="profile-btn-secondary"
              onClick={() => navigate('/person')}
            >
              <LuCompass size={14} /> Explorar personas
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => void handleSearchDirectory(e)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 999,
            padding: '5px 6px 5px 14px',
            minWidth: 280,
          }}
        >
          <LuSearch size={14} style={{ opacity: 0.6 }} />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => {
              const nextVal = e.target.value;
              setSearchTerm(nextVal);
              const q = foldAccents(nextVal);
              const allBase = ownProfileData ? [ownProfileData, ...Object.values(CURATED_PROFILES)] : Object.values(CURATED_PROFILES);
              if (!q) {
                setDirectoryResults(allBase);
              } else {
                setDirectoryResults(
                  allBase.filter(
                    (p) =>
                      foldAccents(p.username).includes(q) ||
                      foldAccents(p.displayName).includes(q) ||
                      foldAccents(p.bio || '').includes(q),
                  ),
                );
              }
            }}
            placeholder="Buscar @usuario o nombre…"
            aria-label="Buscar perfiles de otras personas"
            style={{
              background: 'transparent',
              border: 'none',
              color: '#fff',
              fontSize: 12.5,
              outline: 'none',
              flex: 1,
            }}
          />
          <button
            type="submit"
            disabled={searchBusy}
            style={{
              padding: '6px 13px',
              borderRadius: 999,
              border: 'none',
              background: '#f4f2ee',
              color: '#0b0c0e',
              fontSize: 11.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {searchBusy ? '…' : 'Buscar'}
          </button>
        </form>
      </div>

      {searchAlert && (
        <div
          role="alert"
          style={{
            marginBottom: 16,
            padding: '10px 16px',
            borderRadius: 12,
            border: '1px solid rgba(251,191,36,0.28)',
            background: 'rgba(251,191,36,0.1)',
            color: '#fde68a',
            fontSize: 13,
          }}
        >
          {searchAlert}
        </div>
      )}

      {notice && (
        <div
          role="status"
          style={{
            marginBottom: 16,
            padding: '10px 16px',
            borderRadius: 12,
            border: '1px solid rgba(255,255,255,0.2)',
            background: 'rgba(255,255,255,0.09)',
            fontSize: 13,
          }}
        >
          {notice}
        </div>
      )}

      {/* LOADING */}
      {loading && (
        <section className="moodm-card" style={{ textAlign: 'center', padding: '56px 24px' }}>
          <p className="muted">Cargando perfil completo de @{targetHandle}…</p>
        </section>
      )}

      {/* PRIVATE / NOT FOUND */}
      {!loading && targetHandle && errorState !== 'none' && (
        <section className="moodm-card" style={{ textAlign: 'center', padding: '48px 28px', marginBottom: 28 }}>
          <div style={{ display: 'inline-flex', padding: 16, borderRadius: '50%', background: 'rgba(255,255,255,0.07)', marginBottom: 12 }}>
            {errorState === 'private' ? <LuLock size={22} /> : <LuUsers size={22} />}
          </div>
          <h2 style={{ margin: '0 0 8px' }}>
            {errorState === 'private' ? 'Este perfil es privado' : 'Perfil no encontrado'}
          </h2>
          <p className="muted">{errorMessage}</p>
        </section>
      )}

      {/* FULL PROFILE MIRRORING MOODM'S COMPLETE PROFILE EXPERIENCE */}
      {!loading && profile && (
        <>
          {/* 1. FULL PROFILE BANNER */}
          <div className="moodm-profile-hero-wrap">
            <div
              className="moodm-profile-banner"
              style={{
                '--profile-accent': accent,
                background: profile.bannerImage
                  ? `linear-gradient(180deg, rgba(10,11,15,0.28) 0%, rgba(10,11,15,0.88) 100%), url(${profile.bannerImage}) center/cover no-repeat`
                  : `radial-gradient(circle at 22% 28%, ${accent}aa 0%, rgba(16,18,24,0.92) 55%, #090a0e 100%)`,
              } as React.CSSProperties}
            >
              <div className="banner-bottom-accent-line" />
            </div>
          </div>

          {/* 2. DEDICATED INFO DECK */}
          <section
            className="moodm-profile-info-deck"
            style={{ '--profile-accent': accent } as React.CSSProperties}
          >
            <div className="profile-deck-main-row">
              <div className="profile-deck-avatar-wrap" style={{ position: 'relative' }}>
                <div className="profile-deck-avatar-halo" />
                <div className="moodm-profile-avatar">
                  {profile.avatarUrl ? (
                    <img src={profile.avatarUrl} alt={profile.displayName} />
                  ) : (
                    getInitials(profile.displayName)
                  )}
                </div>
                {getAvatarFrameSrc(profile.avatarFrame) && (
                  <img
                    src={getAvatarFrameSrc(profile.avatarFrame)!}
                    alt="Marco de perfil"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                      pointerEvents: 'none',
                      transform: 'scale(1.34)',
                      zIndex: 4,
                    }}
                  />
                )}
              </div>

              <div className="profile-deck-identity">
                <div className="profile-title-line">
                  <h1 className="profile-hero-name">{profile.displayName}</h1>
                  <span className="moodm-profile-badge">
                    {profile.verified ? <LuShieldCheck size={12} style={{ marginRight: 4 }} /> : null}
                    {profile.roleBadge || 'Miembro Moodm'}
                  </span>
                  <span className="studio-tag-subtle">
                    <LuTrophy size={11} /> {unlockedCount} medallas
                  </span>
                </div>

                <div className="profile-meta-row">
                  <span className="profile-username">@{profile.username}</span>
                  {profile.country && (
                    <span className="profile-location">
                      <LuMapPin size={13} /> {profile.country}
                    </span>
                  )}
                  <span className="profile-account-tag">
                    <LuUsers size={13} />{' '}
                    <strong>{(profile.followers ?? 0).toLocaleString()}</strong> seguidores ·{' '}
                    <strong>{(profile.following ?? 0).toLocaleString()}</strong> siguiendo
                  </span>
                </div>

                {profile.bio && <p className="moodm-profile-bio">{profile.bio}</p>}

                <div className="profile-tags-actions-row">
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                    {profile.favoriteGenre && (
                      <span className="moodm-profile-genre">
                        <LuMusic size={12} /> {profile.favoriteGenre}
                      </span>
                    )}
                    {snap.topArtists?.[0] && (
                      <span className="moodm-profile-genre">
                        <LuSparkles size={12} /> Artista insignia: {snap.topArtists[0]}
                      </span>
                    )}
                  </div>

                  <div className="moodm-profile-account-actions">
                    {profile.own ? (
                      <button
                        type="button"
                        className="profile-btn-primary"
                        onClick={() => navigate('/profile')}
                      >
                        Ir a mi perfil editable
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={profile.isFollowing ? 'profile-btn-secondary' : 'profile-btn-primary'}
                        disabled={followBusy}
                        onClick={() => void handleToggleFollow()}
                      >
                        {profile.isFollowing ? <LuUserCheck size={14} /> : <LuUserPlus size={14} />}
                        <span>{profile.isFollowing ? 'Siguiendo' : 'Seguir'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="profile-btn-secondary"
                      onClick={handleShareProfile}
                    >
                      <LuShare2 size={14} /> Compartir
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 3. FOUR STUDIO TELEMETRY TILES */}
          <div className="moodm-profile-stats-3d-grid">
            <div className="profile-stat-tile tile-1">
              <span className="stat-number">{(snap.tracks ?? 0).toLocaleString('es-MX')}</span>
              <small className="stat-label">Pistas Únicas</small>
              <span className="stat-sub">En su archivo público</span>
            </div>
            <div className="profile-stat-tile tile-2">
              <span className="stat-number">{(snap.artists ?? 0).toLocaleString('es-MX')}</span>
              <small className="stat-label">Artistas</small>
              <span className="stat-sub">Catálogo explorado</span>
            </div>
            <div className="profile-stat-tile tile-3">
              <span className="stat-number">{(snap.albums ?? 0).toLocaleString('es-MX')}</span>
              <small className="stat-label">Álbumes</small>
              <span className="stat-sub">{(snap.favorites?.length ?? 0)} favoritos compartidos</span>
            </div>
            <div className="profile-stat-tile tile-4">
              <span className="stat-number">{formatMinutesAsDuration(totalMinutes)}</span>
              <small className="stat-label">Tiempo Total</small>
              <span className="stat-sub">{totalHours} horas compartidas</span>
            </div>
          </div>

          {/* 4. FULL 5 STUDIO TABS (Resumen | Estadísticas | Favoritos | Medallas | Actividad) */}
          <div className="moodm-tabs moodm-profile-tabs">
            {(['Resumen', 'Estadísticas', 'Favoritos', 'Medallas', 'Actividad'] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={tab === t ? 'selected' : ''}
                aria-pressed={tab === t}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </div>

          {/* TAB 1: RESUMEN */}
          {tab === 'Resumen' && (
            <div className="moodm-grid">
              {/* Artistas de cabecera */}
              <section className="moodm-card">
                <div className="moodm-card-heading">
                  <span>ARTISTAS DE CABECERA</span>
                </div>
                {snap.topArtists && snap.topArtists.length > 0 ? (
                  <div className="profile-ranking-list">
                    {snap.topArtists.map((name, idx) => {
                      const pct = Math.max(24, 100 - idx * 16);
                      return (
                        <Link
                          to={`/artist/${encodeURIComponent(name)}`}
                          className="profile-ranking-item"
                          key={name}
                          style={{ textDecoration: 'none', color: 'inherit' }}
                        >
                          <span className="dominance-rank">{String(idx + 1).padStart(2, '0')}</span>
                          <div className="dominance-body">
                            <div className="dominance-label-line">
                              <strong title={name}>{name}</strong>
                              <span>Ver artista →</span>
                            </div>
                            <div className="dominance-bar-bg">
                              <div className="dominance-bar-fill" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                ) : (
                  <p className="muted">Este perfil aún no comparte su lista de artistas.</p>
                )}
              </section>

              {/* Álbumes esenciales */}
              <section className="moodm-card">
                <div className="moodm-card-heading">
                  <span>ÁLBUMES ESENCIALES</span>
                </div>
                {snap.topAlbums && snap.topAlbums.length > 0 ? (
                  <div className="profile-ranking-list">
                    {snap.topAlbums.map((album, idx) => {
                      const pct = Math.max(28, 100 - idx * 15);
                      return (
                        <div className="profile-ranking-item" key={album}>
                          <span className="dominance-rank">{String(idx + 1).padStart(2, '0')}</span>
                          <div className="dominance-body">
                            <div className="dominance-label-line">
                              <strong title={album}>{album}</strong>
                              <span><LuDisc3 size={13} /></span>
                            </div>
                            <div className="dominance-bar-bg">
                              <div className="dominance-bar-fill" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="muted">Este perfil aún no comparte sus álbumes destacados.</p>
                )}
              </section>

              {/* Pistas insignia */}
              <section className="moodm-card">
                <div className="moodm-card-heading">
                  <span>PISTAS INSIGNIA</span>
                </div>
                {snap.topTracks && snap.topTracks.length > 0 ? (
                  <div className="profile-ranking-list">
                    {snap.topTracks.map((track, idx) => {
                      const pct = Math.max(26, 100 - idx * 14);
                      return (
                        <div className="profile-ranking-item" key={track}>
                          <span className="dominance-rank">{String(idx + 1).padStart(2, '0')}</span>
                          <div className="dominance-body">
                            <div className="dominance-label-line">
                              <strong title={track}>{track}</strong>
                              <span><LuMusic size={13} /></span>
                            </div>
                            <div className="dominance-bar-bg">
                              <div className="dominance-bar-fill" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="muted">Este perfil aún no comparte sus canciones insignia.</p>
                )}
              </section>

              {/* Medallas recientes */}
              <section className="moodm-card">
                <div className="moodm-card-heading">
                  <span>MEDALLAS RECIENTES &amp; IDENTIDAD</span>
                  <button
                    type="button"
                    className="studio-link-btn"
                    onClick={() => setTab('Medallas')}
                  >
                    Ver las {medalsList.length} medallas →
                  </button>
                </div>
                <div className="profile-mini-medals-row">
                  {medalsList.slice(0, 4).map((m, i) => (
                    <div key={m.name} className={`profile-mini-medal ${m.unlocked ? 'unlocked' : ''}`}>
                      <MedalBadge3D index={i} title={m.name} unlocked={m.unlocked} progressPct={m.pct} compact />
                      <div>
                        <strong>{m.name}</strong>
                        <small>{m.subtitle}</small>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: ESTADÍSTICAS */}
          {tab === 'Estadísticas' && (
            <div className="moodm-grid">
              <section className="moodm-card">
                <div className="moodm-card-heading">
                  <span>FIRMA SONORA &amp; HÁBITO</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginTop: 10 }}>
                  <div style={{ padding: 14, borderRadius: 14, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                    <small className="muted">Arquetipo</small>
                    <strong style={{ display: 'block', marginTop: 4, fontSize: 17 }}>{profile.archetype || 'Oyente Moodm'}</strong>
                  </div>
                  <div style={{ padding: 14, borderRadius: 14, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                    <small className="muted">Hora cumbre</small>
                    <strong style={{ display: 'block', marginTop: 4, fontSize: 17 }}>{String(profile.peakHour ?? 21).padStart(2, '0')}:00 h</strong>
                  </div>
                  <div style={{ padding: 14, borderRadius: 14, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                    <small className="muted">Racha máxima</small>
                    <strong style={{ display: 'block', marginTop: 4, fontSize: 17 }}>{profile.streakDays ?? 14} días</strong>
                  </div>
                </div>

                {snap.topGenres && snap.topGenres.length > 0 && (
                  <div style={{ marginTop: 20 }}>
                    <small className="muted" style={{ display: 'block', marginBottom: 10 }}>GÉNEROS DOMINANTES</small>
                    <div className="profile-ranking-list">
                      {snap.topGenres.map((genre, idx) => {
                        const pct = Math.max(22, 96 - idx * 20);
                        return (
                          <div className="profile-ranking-item" key={genre}>
                            <span className="dominance-rank">0{idx + 1}</span>
                            <div className="dominance-body">
                              <div className="dominance-label-line">
                                <strong>{genre}</strong>
                                <span>{pct}%</span>
                              </div>
                              <div className="dominance-bar-bg">
                                <div className="dominance-bar-fill" style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>

              <section className="moodm-card">
                <div className="moodm-card-heading">
                  <span>PULSO ANUAL DE ESCUCHA</span>
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
                    gap: 8,
                    alignItems: 'end',
                    height: 190,
                    paddingTop: 20,
                  }}
                >
                  {(profile.monthlyPulse || [45, 52, 50, 66, 62, 74, 70, 82, 88, 100, 76, 64]).map((val, idx) => (
                    <div
                      key={MONTH_LABELS[idx]}
                      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%', gap: 8 }}
                    >
                      <div
                        style={{
                          width: '100%',
                          height: `${val}%`,
                          borderRadius: '6px 6px 2px 2px',
                          background: val >= 95 ? '#f4f2ee' : `linear-gradient(180deg, ${accent}, rgba(255,255,255,0.18))`,
                        }}
                      />
                      <small style={{ fontSize: 10, color: 'rgba(244,242,238,0.58)' }}>{MONTH_LABELS[idx]}</small>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* TAB 3: FAVORITOS */}
          {tab === 'Favoritos' && (
            <section className="moodm-card">
              <div className="moodm-card-heading">
                <span>FAVORITOS COMPARTIDOS</span>
                <small className="muted">{(snap.favorites?.length || snap.topTracks?.length || 0)} elementos</small>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
                {(snap.favorites && snap.favorites.length > 0 ? snap.favorites : snap.topTracks || []).map((fav, idx) => (
                  <div
                    key={`${fav}-${idx}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 16px',
                      borderRadius: 14,
                      background: 'rgba(255,255,255,0.04)',
                      border: '1px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <LuHeart size={15} style={{ color: '#fb7185' }} />
                      <strong>{fav}</strong>
                    </div>
                    <span className="muted" style={{ fontSize: 12 }}>#{idx + 1}</span>
                  </div>
                ))}
                {!(snap.favorites?.length || snap.topTracks?.length) && (
                  <p className="muted">Este usuario aún no ha compartido favoritos públicos.</p>
                )}
              </div>
            </section>
          )}

          {/* TAB 4: MEDALLAS */}
          {tab === 'Medallas' && (
            <section className="moodm-card">
              <div className="moodm-card-heading">
                <span>COLECCIÓN DE MEDALLAS</span>
                <small className="muted">{unlockedCount} de {medalsList.length} desbloqueadas</small>
              </div>
              <div className="moodm-medals" style={{ marginTop: 16 }}>
                {medalsList.map((m, i) => (
                  <div className={`moodm-medal ${m.unlocked ? 'unlocked' : ''}`} key={m.name}>
                    <MedalBadge3D index={i} title={m.name} unlocked={m.unlocked} progressPct={m.pct} />
                    <strong>{m.name}</strong>
                    <small>{m.subtitle}</small>
                    <div className="medal-progress-bar">
                      <span style={{ width: `${m.pct}%` }} />
                    </div>
                    <span>{m.unlocked ? 'Desbloqueada' : `${m.pct}% completado`}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* TAB 5: ACTIVIDAD */}
          {tab === 'Actividad' && (
            <section className="moodm-card">
              <div className="moodm-card-heading">
                <span>ACTIVIDAD RECIENTE COMPARTIDA</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
                {(profile.recentActivity || []).map((act, idx) => (
                  <div
                    key={`${act.title}-${idx}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 14,
                      padding: '12px 16px',
                      borderRadius: 14,
                      background: 'rgba(255,255,255,0.04)',
                      border: '1px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    <div>
                      <strong style={{ display: 'block', fontSize: 14 }}>{act.title}</strong>
                      <small className="muted">{act.artist} · {act.album}</small>
                    </div>
                    <div style={{ textAlign: 'right', fontSize: 12 }} className="muted">
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <LuClock size={12} /> {act.ago}
                      </div>
                      <div>{act.duration}</div>
                    </div>
                  </div>
                ))}
                {!(profile.recentActivity?.length) && (
                  <p className="muted">Este perfil mantiene su actividad reciente en privado.</p>
                )}
              </div>
            </section>
          )}
        </>
      )}

      {/* DIRECTORY: EXPLORE OTHER PEOPLE */}
      <section className="moodm-card" style={{ marginTop: 28 }}>
        <div className="moodm-card-heading" style={{ marginBottom: 14 }}>
          <span>{targetHandle ? 'OTROS PERFILES DE LA COMUNIDAD' : 'EXPLORAR PERFILES DE OTRAS PERSONAS'}</span>
          {!currentUser && (
            <button
              type="button"
              className="studio-link-btn"
              onClick={() => connectAccount?.()}
            >
              Conectar cuenta para seguir →
            </button>
          )}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
            gap: 14,
          }}
        >
          {directoryResults
            .filter((p) => p.username.toLowerCase() !== targetHandle)
            .map((person) => (
              <button
                key={person.username}
                type="button"
                onClick={() => navigate(`/u/${encodeURIComponent(person.username)}`)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  padding: '16px 18px',
                  borderRadius: 18,
                  border: '1px solid rgba(255,255,255,0.1)',
                  background: 'rgba(255,255,255,0.035)',
                  color: '#f4f2ee',
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      background: `linear-gradient(135deg, ${person.accentColor || '#52525b'}, #18181b)`,
                      border: '1px solid rgba(255,255,255,0.22)',
                      display: 'grid',
                      placeItems: 'center',
                      fontWeight: 700,
                      fontSize: 14,
                      flexShrink: 0,
                    }}
                  >
                    {getInitials(person.displayName)}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ display: 'block', fontSize: 14.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {person.displayName}
                    </strong>
                    <small style={{ color: 'rgba(244,242,238,0.58)', fontSize: 12 }}>
                      @{person.username}
                    </small>
                  </div>
                </div>
                {person.bio && (
                  <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: 'rgba(244,242,238,0.72)' }}>
                    {person.bio}
                  </p>
                )}
                <span style={{ fontSize: 11.5, fontWeight: 600, color: 'rgba(255,255,255,0.84)', marginTop: 'auto' }}>
                  Ver perfil completo →
                </span>
              </button>
            ))}
        </div>
      </section>
    </div>
  );
}
