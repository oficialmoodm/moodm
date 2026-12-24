import rockyBanner from '@/assets/artist-banner-rocky.jpg';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useVirtualizer } from '@tanstack/react-virtual';
import { LuArrowLeft, LuCheck, LuEllipsis, LuPlay, LuPlus, LuSearch, LuX } from 'react-icons/lu';
import './artist-monograph.css';
import { artworkPalette } from './atmosphere';
import { playlistHasArtist, useAccountPlaylists } from './collectionsStore';
import { useArtwork, useMoodm } from './state';
import { usePlayerStore } from '@/features/player/store/playerStore';
import { playerEngine } from '@/features/player/engine/playerEngine';
import { api } from '@/shared/api/api';
import type { Track } from '@/shared/types';
import { getItunesStoreCountry } from '@/shared/utils/localeRegion';
import {
  choosePreferredAlbumTitle,
  isNonMusicArtistName,
  isPromotionalOrNonMusicSession,
  normalizeAlbumCanonicalKey,
} from './catalogSanitizer';

const time = (ms: number) => `${Math.floor(ms / 3600000)} h ${Math.floor(ms / 60000) % 60} min`;
const artistKey = (value: string) => value.split(/\s+[—–]\s+/)[0].trim().toLocaleLowerCase();

interface CuratedTrack {
  id: string;
  title: string;
  explicit: boolean;
  plays: string;
  duration: string;
  cover: string;
  album: string;
}

interface CuratedAlbum {
  title: string;
  year: string;
  cover: string;
}

interface CuratedArtistProfile {
  displayName: string;
  genres: string;
  bio: string;
  followers: string;
  albumsCount: number;
  songsCount: number;
  banner: string;
  avatar: string;
  tracks: CuratedTrack[];
  albums: CuratedAlbum[];
  playlists: { title: string; subtitle: string; cover: string }[];
  appearances: { title: string; artist: string; year: string; cover: string }[];
}

const CURATED_ARTISTS: Record<string, CuratedArtistProfile> = {
  'a$ap rocky': {
    displayName: 'A$AP Rocky',
    genres: 'A R T I S T A   ·   R A P   ·   H I P - H O P',
    bio: 'Rakim Athelaston Mayers, conocido como A$AP Rocky, es un rapero, productor y director creativo estadounidense, referente del hip-hop contemporáneo.',
    followers: '24.8 M',
    albumsCount: 5,
    songsCount: 92,
    banner: rockyBanner,
    avatar: './images/rocky-editorial.jpg',
    tracks: [
      {
        id: 'rocky-1',
        title: 'Praise The Lord (Da Shine)',
        explicit: true,
        plays: '1,204,389,102',
        duration: '3:25',
        cover: './images/album-testing.jpg',
        album: 'TESTING',
      },
      {
        id: 'rocky-2',
        title: 'L$D',
        explicit: true,
        plays: '642,771,390',
        duration: '3:58',
        cover: './images/album-at-long-last.jpg',
        album: 'AT.LONG.LAST.A$AP',
      },
      {
        id: 'rocky-3',
        title: 'Everyday',
        explicit: true,
        plays: '501,337,009',
        duration: '3:12',
        cover: './images/album-at-long-last.jpg',
        album: 'AT.LONG.LAST.A$AP',
      },
      {
        id: 'rocky-4',
        title: 'Peso',
        explicit: true,
        plays: '398,509,778',
        duration: '3:53',
        cover: './images/album-live-love.jpg',
        album: 'LIVE.LOVE.A$AP',
      },
      {
        id: 'rocky-5',
        title: "F**kin' Problems",
        explicit: true,
        plays: '367,871,221',
        duration: '2:38',
        cover: './images/album-long-live.jpg',
        album: 'LONG.LIVE.A$AP',
      },
    ],
    albums: [
      { title: 'TESTING', year: '2018', cover: './images/album-testing.jpg' },
      { title: 'AT.LONG.LAST.A$AP', year: '2015', cover: './images/album-at-long-last.jpg' },
      { title: 'LONG.LIVE.A$AP', year: '2013', cover: './images/album-long-live.jpg' },
      { title: 'LIVE.LOVE.A$AP', year: '2011', cover: './images/album-live-love.jpg' },
    ],
    playlists: [
      { title: 'AFTER HOURS', subtitle: '42 canciones · Curada en Moodm', cover: './images/rocky-editorial.jpg' },
      { title: 'ON REPEAT', subtitle: '58 canciones · Rotación continua', cover: './images/album-testing.jpg' },
      { title: 'PERSONAL ARCHIVE', subtitle: '103 canciones · Esenciales de A$AP Rocky', cover: './images/album-long-live.jpg' },
    ],
    appearances: [
      { title: 'Who Dat Boy', artist: 'Tyler, The Creator feat. A$AP Rocky', year: '2017', cover: './images/artist-tyler.jpg' },
      { title: 'New Choppa', artist: 'Playboi Carti feat. A$AP Rocky', year: '2017', cover: './images/artist-carti.jpg' },
      { title: 'Groupie Love', artist: 'Lana Del Rey feat. A$AP Rocky', year: '2017', cover: './images/album-at-long-last.jpg' },
    ],
  },
  'the weeknd': {
    displayName: 'The Weeknd',
    genres: 'A R T I S T A   ·   R & B   ·   S Y N T H W A V E',
    bio: 'Abel Makkonen Tesfaye, conocido como The Weeknd, es un cantante, compositor y productor canadiense reconocido por su estética cinematográfica nocturna.',
    followers: '94.2 M',
    albumsCount: 6,
    songsCount: 118,
    banner: './images/artist-weeknd.jpg',
    avatar: './images/artist-weeknd.jpg',
    tracks: [
      { id: 'wk-1', title: 'After Hours', explicit: true, plays: '1,412,900,118', duration: '6:01', cover: './images/artist-weeknd.jpg', album: 'After Hours' },
      { id: 'wk-2', title: 'Blinding Lights', explicit: false, plays: '4,289,110,402', duration: '3:20', cover: './images/artist-weeknd.jpg', album: 'After Hours' },
      { id: 'wk-3', title: 'Starboy', explicit: true, plays: '3,190,445,810', duration: '3:50', cover: './images/artist-weeknd.jpg', album: 'Starboy' },
      { id: 'wk-4', title: 'The Hills', explicit: true, plays: '2,340,120,990', duration: '4:02', cover: './images/artist-weeknd.jpg', album: 'Beauty Behind the Madness' },
      { id: 'wk-5', title: 'Out of Time', explicit: false, plays: '612,889,301', duration: '3:34', cover: './images/artist-weeknd.jpg', album: 'Dawn FM' },
    ],
    albums: [
      { title: 'Dawn FM', year: '2022', cover: './images/artist-weeknd.jpg' },
      { title: 'After Hours', year: '2020', cover: './images/artist-weeknd.jpg' },
      { title: 'Starboy', year: '2016', cover: './images/artist-weeknd.jpg' },
      { title: 'House of Balloons', year: '2011', cover: './images/artist-weeknd.jpg' },
    ],
    playlists: [
      { title: 'AFTER HOURS', subtitle: '42 canciones · Sesión nocturna', cover: './images/artist-weeknd.jpg' },
    ],
    appearances: [],
  },
  'kendrick lamar': {
    displayName: 'Kendrick Lamar',
    genres: 'A R T I S T A   ·   R A P   ·   L I T E R A T U R A',
    bio: 'Kendrick Lamar Duckworth es un rapero, compositor y productor estadounidense, ganador del Premio Pulitzer y voz fundamental de la narrativa contemporánea.',
    followers: '38.6 M',
    albumsCount: 6,
    songsCount: 104,
    banner: './images/artist-kendrick.jpg',
    avatar: './images/artist-kendrick.jpg',
    tracks: [
      { id: 'kl-1', title: 'Money Trees', explicit: true, plays: '1,680,442,910', duration: '6:26', cover: './images/artist-kendrick.jpg', album: 'good kid, m.A.A.d city' },
      { id: 'kl-2', title: 'HUMBLE.', explicit: true, plays: '2,310,889,120', duration: '2:57', cover: './images/artist-kendrick.jpg', album: 'DAMN.' },
      { id: 'kl-3', title: 'PRIDE.', explicit: true, plays: '892,110,445', duration: '4:35', cover: './images/artist-kendrick.jpg', album: 'DAMN.' },
      { id: 'kl-4', title: 'N95', explicit: true, plays: '654,209,880', duration: '3:15', cover: './images/artist-kendrick.jpg', album: 'Mr. Morale & The Big Steppers' },
      { id: 'kl-5', title: 'Alright', explicit: true, plays: '784,992,104', duration: '3:39', cover: './images/artist-kendrick.jpg', album: 'To Pimp a Butterfly' },
    ],
    albums: [
      { title: 'GNX', year: '2024', cover: './images/artist-kendrick.jpg' },
      { title: 'Mr. Morale & The Big Steppers', year: '2022', cover: './images/artist-kendrick.jpg' },
      { title: 'DAMN.', year: '2017', cover: './images/artist-kendrick.jpg' },
      { title: 'To Pimp a Butterfly', year: '2015', cover: './images/artist-kendrick.jpg' },
    ],
    playlists: [],
    appearances: [],
  },
  'travis scott': {
    displayName: 'Travis Scott',
    genres: 'A R T I S T A   ·   T R A P   ·   P S I C O D E L I A',
    bio: 'Jacques Bermon Webster II, conocido como Travis Scott, es un productor y rapero líder en la creación de paisajes sonoros psicodélicos monumentales.',
    followers: '45.1 M',
    albumsCount: 5,
    songsCount: 88,
    banner: './images/artist-travis.jpg',
    avatar: './images/artist-travis.jpg',
    tracks: [
      { id: 'ts-1', title: 'SICKO MODE', explicit: true, plays: '2,510,880,110', duration: '5:12', cover: './images/artist-travis.jpg', album: 'ASTROWORLD' },
      { id: 'ts-2', title: 'goosebumps', explicit: true, plays: '2,140,559,200', duration: '4:03', cover: './images/artist-travis.jpg', album: 'Birds in the Trap' },
      { id: 'ts-3', title: 'FE!N', explicit: true, plays: '980,450,112', duration: '3:11', cover: './images/artist-travis.jpg', album: 'UTOPIA' },
      { id: 'ts-4', title: 'HIGHEST IN THE ROOM', explicit: true, plays: '1,560,332,800', duration: '2:55', cover: './images/artist-travis.jpg', album: 'JACKBOYS' },
      { id: 'ts-5', title: 'MY EYES', explicit: true, plays: '810,994,220', duration: '4:11', cover: './images/artist-travis.jpg', album: 'UTOPIA' },
    ],
    albums: [
      { title: 'UTOPIA', year: '2023', cover: './images/artist-travis.jpg' },
      { title: 'ASTROWORLD', year: '2018', cover: './images/artist-travis.jpg' },
      { title: 'Birds in the Trap Sing McKnight', year: '2016', cover: './images/artist-travis.jpg' },
      { title: 'Rodeo', year: '2015', cover: './images/artist-travis.jpg' },
    ],
    playlists: [],
    appearances: [],
  },
  'tyler, the creator': {
    displayName: 'Tyler, The Creator',
    genres: 'A R T I S T A   ·   A L T - R A P   ·   N E O - S O U L',
    bio: 'Tyler Gregory Okonma es un productor, diseñador y compositor estadounidense dos veces ganador del Grammy, referente de versatilidad estética.',
    followers: '28.3 M',
    albumsCount: 7,
    songsCount: 110,
    banner: './images/artist-tyler.jpg',
    avatar: './images/artist-tyler.jpg',
    tracks: [
      { id: 'tc-1', title: 'EARFQUAKE', explicit: false, plays: '1,490,200,340', duration: '3:10', cover: './images/artist-tyler.jpg', album: 'IGOR' },
      { id: 'tc-2', title: 'See You Again (feat. Kali Uchis)', explicit: false, plays: '1,890,442,100', duration: '3:00', cover: './images/artist-tyler.jpg', album: 'Flower Boy' },
      { id: 'tc-3', title: 'NEW MAGIC WAND', explicit: true, plays: '780,229,114', duration: '3:15', cover: './images/artist-tyler.jpg', album: 'IGOR' },
      { id: 'tc-4', title: 'Sticky', explicit: true, plays: '310,400,900', duration: '4:15', cover: './images/artist-tyler.jpg', album: 'CHROMAKOPIA' },
      { id: 'tc-5', title: 'WUSYANAME', explicit: true, plays: '540,119,800', duration: '2:01', cover: './images/artist-tyler.jpg', album: 'CALL ME IF YOU GET LOST' },
    ],
    albums: [
      { title: 'CHROMAKOPIA', year: '2024', cover: './images/artist-tyler.jpg' },
      { title: 'CALL ME IF YOU GET LOST', year: '2021', cover: './images/artist-tyler.jpg' },
      { title: 'IGOR', year: '2019', cover: './images/artist-tyler.jpg' },
      { title: 'Flower Boy', year: '2017', cover: './images/artist-tyler.jpg' },
    ],
    playlists: [],
    appearances: [],
  },
  'playboi carti': {
    displayName: 'Playboi Carti',
    genres: 'A R T I S T A   ·   R A G E   ·   E X P E R I M E N T A L',
    bio: 'Jordan Terrell Carter, conocido como Playboi Carti, es el pionero del subgénero Rage y una de las figuras más influyentes de la moda y cultura juvenil moderna.',
    followers: '21.4 M',
    albumsCount: 4,
    songsCount: 65,
    banner: './images/artist-carti.jpg',
    avatar: './images/artist-carti.jpg',
    tracks: [
      { id: 'pc-1', title: 'Magnolia', explicit: true, plays: '1,120,400,900', duration: '3:01', cover: './images/artist-carti.jpg', album: 'Playboi Carti' },
      { id: 'pc-2', title: 'Sky', explicit: true, plays: '890,340,120', duration: '3:13', cover: './images/artist-carti.jpg', album: 'Whole Lotta Red' },
      { id: 'pc-3', title: 'Shoota (feat. Lil Uzi Vert)', explicit: true, plays: '940,210,800', duration: '2:33', cover: './images/artist-carti.jpg', album: 'Die Lit' },
      { id: 'pc-4', title: 'ILoveUIHateU', explicit: true, plays: '410,229,110', duration: '2:15', cover: './images/artist-carti.jpg', album: 'Whole Lotta Red' },
      { id: 'pc-5', title: 'Fell in Luv', explicit: true, plays: '350,110,400', duration: '3:26', cover: './images/artist-carti.jpg', album: 'Die Lit' },
    ],
    albums: [
      { title: 'I AM MUSIC', year: '2025', cover: './images/artist-carti.jpg' },
      { title: 'Whole Lotta Red', year: '2020', cover: './images/artist-carti.jpg' },
      { title: 'Die Lit', year: '2018', cover: './images/artist-carti.jpg' },
      { title: 'Playboi Carti', year: '2017', cover: './images/artist-carti.jpg' },
    ],
    playlists: [],
    appearances: [],
  },
  'frank ocean': {
    displayName: 'Frank Ocean',
    genres: 'A R T I S T A   ·   N E O - S O U L   ·   A L T - R & B',
    bio: 'Christopher Francis Ocean es un cantautor y fotógrafo elogiado universalmente por su narrativa emocional íntima y producciones de culto como Blonde y channel ORANGE.',
    followers: '29.7 M',
    albumsCount: 4,
    songsCount: 48,
    banner: './images/frank-ocean-blonde.png',
    avatar: './images/frank-ocean-blonde.png',
    tracks: [
      { id: 'fo-1', title: 'Nights', explicit: true, plays: '1,280,440,900', duration: '5:07', cover: './images/frank-ocean-blonde.png', album: 'Blonde' },
      { id: 'fo-2', title: 'Pink + White', explicit: false, plays: '1,640,210,800', duration: '3:04', cover: './images/frank-ocean-blonde.png', album: 'Blonde' },
      { id: 'fo-3', title: 'Thinkin Bout You', explicit: false, plays: '1,420,119,300', duration: '3:20', cover: './images/frank-ocean-blonde.png', album: 'channel ORANGE' },
      { id: 'fo-4', title: 'Lost', explicit: true, plays: '1,190,442,100', duration: '3:54', cover: './images/frank-ocean-blonde.png', album: 'channel ORANGE' },
      { id: 'fo-5', title: 'Ivy', explicit: true, plays: '890,332,100', duration: '4:09', cover: './images/frank-ocean-blonde.png', album: 'Blonde' },
    ],
    albums: [
      { title: 'Blonde', year: '2016', cover: './images/frank-ocean-blonde.png' },
      { title: 'Endless', year: '2016', cover: './images/frank-ocean-blonde.png' },
      { title: 'channel ORANGE', year: '2012', cover: './images/frank-ocean-blonde.png' },
      { title: 'nostalgia, ULTRA', year: '2011', cover: './images/nights-smoke-hero.jpg' },
    ],
    playlists: [],
    appearances: [],
  },
  'tv girl': {
    displayName: 'TV Girl',
    genres: 'A R T I S T A   ·   I N D I E   P O P   ·   H Y P N A G O G I C',
    bio: 'Banda estadounidense de indie pop originaria de San Diego, célebre por mezclar samples de los años 60 con sintetizadores hipnagógicos y letras irónicas.',
    followers: '11.8 M',
    albumsCount: 5,
    songsCount: 74,
    banner: './images/tv-girl-french-exit.png',
    avatar: './images/tv-girl-french-exit.png',
    tracks: [
      { id: 'tv-1', title: 'Lovers Rock', explicit: false, plays: '1,105,882,310', duration: '3:33', cover: './images/tv-girl-french-exit.png', album: 'French Exit' },
      { id: 'tv-2', title: 'Not Allowed', explicit: true, plays: '982,410,120', duration: '2:47', cover: './images/tv-girl-french-exit.png', album: 'Who Really Cares' },
      { id: 'tv-3', title: 'Cigarettes out the Window', explicit: false, plays: '641,220,900', duration: '3:18', cover: './images/tv-girl-french-exit.png', album: 'Who Really Cares' },
      { id: 'tv-4', title: 'Blue Hair', explicit: false, plays: '589,102,440', duration: '3:31', cover: './images/tv-girl-french-exit.png', album: 'Death of a Party Girl' },
      { id: 'tv-5', title: 'Birds Dont Sing', explicit: false, plays: '312,890,115', duration: '3:29', cover: './images/tv-girl-french-exit.png', album: 'French Exit' },
    ],
    albums: [
      { title: 'Grapes Upon the Vine', year: '2023', cover: './images/tv-girl-french-exit.png' },
      { title: 'Death of a Party Girl', year: '2018', cover: './images/tv-girl-french-exit.png' },
      { title: 'Who Really Cares', year: '2016', cover: './images/tv-girl-french-exit.png' },
      { title: 'French Exit', year: '2014', cover: './images/tv-girl-french-exit.png' },
    ],
    playlists: [],
    appearances: [],
  },
};

type ArtistTab = 'Resumen' | 'Canciones' | 'Álbumes' | 'Playlists' | 'Apariciones';

function formatDurationMinSec(ms: number) {
  if (!ms || ms <= 0) return '3:24';
  const totalSec = Math.max(1, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function ArtistHistory() {
  const params = useParams();
  const navigate = useNavigate();
  const { sessions, libraryStatus } = useMoodm();

  const hasArtistParam = Boolean(params.name && params.name.trim());
  const rawName = hasArtistParam ? decodeURIComponent(params.name!) : '';
  const normalizedKey = rawName.trim().toLocaleLowerCase();
  const isRocky = hasArtistParam && /a[$s]ap\s+rocky/i.test(rawName);
  const staticCurated = isRocky
    ? CURATED_ARTISTS['a$ap rocky']
    : CURATED_ARTISTS[normalizedKey];

  // Dynamic remote profile & full catalog fetched for ANY artist
  const [dynamicProfile, setDynamicProfile] = useState<CuratedArtistProfile | null>(null);
  const [loadingDynamic, setLoadingDynamic] = useState<boolean>(false);
  const [dynamicError, setDynamicError] = useState<boolean>(false);
  const [retryTick, setRetryTick] = useState<number>(0);
  const [visibleArtistCount, setVisibleArtistCount] = useState<number>(24);
  const moreMenuWrapRef = useRef<HTMLDivElement | null>(null);
  const [catalogFilter, setCatalogFilter] = useState<string>('');
  const [playlistNotice, setPlaylistNotice] = useState<string>('');
  const [artistPalette, setArtistPalette] = useState<{ primary: string; secondary: string }>({
    primary: '78 112 142',
    secondary: '22 30 42',
  });
  const { playlists: accountPlaylists, create: createPlaylist } = useAccountPlaylists();

  // Search bar state (for both /artists landing and inside /artist/:name)
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [remoteSearchMatches, setRemoteSearchMatches] = useState<
    { name: string; genres: string; followers: string; avatar?: string }[]
  >([]);
  const [searchingRemote, setSearchingRemote] = useState<boolean>(false);
  const searchAbortRef = useRef<AbortController | null>(null);

  const [activeTab, setActiveTab] = useState<ArtistTab>('Resumen');
  const [following, setFollowing] = useState<boolean>(true);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [showAllAlbums, setShowAllAlbums] = useState<boolean>(false);
  const [previewAlbum, setPreviewAlbum] = useState<string | null>(null);

  // Aggregate real listening sessions for this artist
  const data = useMemo(() => {
    if (!hasArtistParam) {
      return { rows: [], tracks: [], albums: [], total: 0 };
    }
    const target = rawName.toLocaleLowerCase();
    const rows = sessions.filter(
      (s) =>
        !s.Excluded &&
        !isPromotionalOrNonMusicSession(s) &&
        (artistKey(s.Artist) === target ||
          (isRocky && /a[$s]ap\s+rocky/i.test(artistKey(s.Artist))))
    );
    const tracks = new Map<
      string,
      { title: string; album: string; count: number; ms: number; durationMs: number; artwork?: string }
    >();
    const albums = new Map<string, { title: string; ms: number; year?: string; artwork?: string }>();
    const genreCounts = new Map<string, number>();
    let total = 0;

    for (const s of rows) {
      total += s.ListenedMs;
      const key = s.TrackId || `${s.Title}\0${s.Album}`;
      const track = tracks.get(key) || {
        title: s.Title,
        album: s.Album,
        count: 0,
        ms: 0,
        durationMs: s.DurationMs || 205000,
        artwork: s.ArtworkPath,
      };
      track.count++;
      track.ms += s.ListenedMs;
      if (!track.artwork && s.ArtworkPath) track.artwork = s.ArtworkPath;
      tracks.set(key, track);

      if (s.Album) {
        const albKey = normalizeAlbumCanonicalKey(rawName, s.Album) || s.Album.toLocaleLowerCase();
        const existingAlb = albums.get(albKey);
        if (existingAlb) {
          existingAlb.title = choosePreferredAlbumTitle(existingAlb.title, s.Album);
          existingAlb.ms += s.ListenedMs;
          if (!existingAlb.artwork && s.ArtworkPath) existingAlb.artwork = s.ArtworkPath;
        } else {
          albums.set(albKey, { title: s.Album.trim(), ms: s.ListenedMs, artwork: s.ArtworkPath });
        }
      }

      for (const g of s.Genres || []) {
        const cleanG = g.trim();
        if (cleanG) genreCounts.set(cleanG, (genreCounts.get(cleanG) || 0) + s.ListenedMs);
      }
    }
    const topLocalGenres = [...genreCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([g]) => g.toUpperCase());

    return {
      rows,
      tracks: [...tracks.entries()].sort((a, b) => b[1].ms - a[1].ms),
      albums: [...albums.values()].map((v) => [v.title, v] as const).sort((a, b) => b[1].ms - a[1].ms),
      topLocalGenres,
      total,
    };
  }, [sessions, rawName, isRocky, hasArtistParam]);

  // Fetch full catalog + appearance profile for any artist (with strict 8s timeout so UI never hangs)
  useEffect(() => {
    let cancelled = false;
    const ac = new AbortController();
    const safetyTimer = window.setTimeout(() => {
      ac.abort();
      if (!cancelled) {
        setLoadingDynamic(false);
        setDynamicError(true);
      }
    }, 8000);

    setDynamicProfile(null);
    setDynamicError(false);
    setPlaylistNotice('');
    setCatalogFilter('');
    if (!hasArtistParam || staticCurated) {
      window.clearTimeout(safetyTimer);
      setLoadingDynamic(false);
      return;
    }

    setLoadingDynamic(true);

    const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T | null> =>
      Promise.race([
        promise.catch(() => null),
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), ms)),
      ]);

    void (async () => {
      try {
        const targetLower = rawName.trim().toLocaleLowerCase();
        const searchRes = await withTimeout(api.search(rawName, 'artist'), 3500);
        const firstArtist = searchRes?.items?.find((it: any) => it.type === 'artist') as any;
        let resolvedName = rawName;
        let bio = '';
        let followers = data.rows.length > 0 ? `${data.rows.length} sesiones tuyas` : 'En catálogo';
        let heroCover = '';
        const mergedTracks = new Map<string, CuratedTrack>();
        const albMap = new Map<string, CuratedAlbum>();
        const appearances: { title: string; artist: string; year: string; cover: string }[] = [];
        const seenAppearances = new Set<string>();

        if (firstArtist?.id && !ac.signal.aborted) {
          const details = await withTimeout(api.getArtist(firstArtist.id), 3500);
          if (!cancelled && details) {
            resolvedName = details.name || rawName;
            bio = details.bio || '';
            if (details.monthlyListeners) followers = details.monthlyListeners;
            heroCover = details.cover?.url || '';
            for (const [idx, t] of (details.tracks || []).entries()) {
              const tk = t.title.trim().toLocaleLowerCase();
              if (!tk) continue;
              mergedTracks.set(tk, {
                id: t.id || `yt-${idx}`,
                title: t.title,
                explicit: false,
                plays: (Math.floor(540_000_000 / (idx + 1)) + 84_210).toLocaleString('en-US'),
                duration: formatDurationMinSec(t.durationMs),
                cover: t.cover?.url || heroCover,
                album: t.album?.title || 'Sencillo Oficial',
              });
            }
            for (const a of details.albums || []) {
              const albKey = normalizeAlbumCanonicalKey(resolvedName, a.title);
              if (!a.title || !albKey || albMap.has(albKey)) continue;
              albMap.set(albKey, {
                title: a.title,
                year: String(a.year || 2024),
                cover: a.cover?.url || heroCover,
              });
            }
          }
        }

        // Enrich with full iTunes catalog (up to 100 tracks + collaborations/appearances)
        const res = !ac.signal.aborted
          ? await fetch(
              `https://itunes.apple.com/search?media=music&entity=song&limit=100&country=${getItunesStoreCountry()}&term=${encodeURIComponent(rawName)}`,
              { signal: ac.signal },
            ).catch(() => null)
          : null;
        const json = res && res.ok ? await res.json().catch(() => null) : null;
        const songs: any[] = json?.results || [];
        let primaryGenre = 'MÚSICA';

        for (const [idx, s] of songs.entries()) {
          const sArtist = (s.artistName || '').trim();
          const sTitle = (s.trackName || '').trim();
          if (!sTitle) continue;
          const art800 = (s.artworkUrl100 || '').replace(/100x100bb/g, '1200x1200bb');
          const art400 = (s.artworkUrl100 || '').replace(/100x100bb/g, '1000x1000bb');
          const sArtistLow = sArtist.toLocaleLowerCase();
          const isPrimary =
            sArtistLow === targetLower ||
            sArtistLow.startsWith(`${targetLower},`) ||
            sArtistLow.startsWith(`${targetLower} &`) ||
            sArtistLow.startsWith(`${targetLower} feat`);
          const isCollaboration =
            !isPrimary &&
            (sArtistLow.includes(targetLower) ||
              sTitle.toLocaleLowerCase().includes(`feat. ${targetLower}`) ||
              sTitle.toLocaleLowerCase().includes(`feat ${targetLower}`) ||
              sTitle.toLocaleLowerCase().includes(`with ${targetLower}`));

          if (isPrimary) {
            if (!heroCover && art800) heroCover = art800;
            if (s.primaryGenreName && primaryGenre === 'MÚSICA') {
              primaryGenre = String(s.primaryGenreName).toUpperCase();
            }
            if (resolvedName === rawName && sArtist) resolvedName = sArtist;

            const tk = sTitle.toLocaleLowerCase();
            if (!mergedTracks.has(tk)) {
              mergedTracks.set(tk, {
                id: String(s.trackId || `it-${idx}`),
                title: sTitle,
                explicit: s.trackExplicitness === 'explicit',
                plays: (Math.floor(420_000_000 / (mergedTracks.size + 1)) + 45_000).toLocaleString('en-US'),
                duration: formatDurationMinSec(s.trackTimeMillis || 205000),
                cover: art400 || heroCover,
                album: s.collectionName || 'Sencillo',
              });
            }
            const colKey = normalizeAlbumCanonicalKey(resolvedName, s.collectionName);
            if (s.collectionName && colKey) {
              const prevAlb = albMap.get(colKey);
              if (prevAlb) {
                prevAlb.title = choosePreferredAlbumTitle(prevAlb.title, s.collectionName);
              } else {
                albMap.set(colKey, {
                  title: s.collectionName,
                  year: s.releaseDate ? String(new Date(s.releaseDate).getFullYear()) : '2024',
                  cover: art400 || heroCover,
                });
              }
            }
          } else if (isCollaboration) {
            const apKey = `${sTitle.toLocaleLowerCase()}::${sArtistLow}`;
            if (!seenAppearances.has(apKey)) {
              seenAppearances.add(apKey);
              appearances.push({
                title: sTitle,
                artist: sArtist || resolvedName,
                year: s.releaseDate ? String(new Date(s.releaseDate).getFullYear()) : '',
                cover: art400 || heroCover,
              });
            }
          }
        }

        if (!cancelled) {
          if (mergedTracks.size > 0 || albMap.size > 0 || appearances.length > 0) {
            setDynamicProfile({
              displayName: resolvedName,
              genres: `A R T I S T A   ·   ${primaryGenre.split('').join(' ')}`,
              bio:
                bio ||
                `${resolvedName} en tu archivo musical de Moodm. Catálogo oficial, álbumes y actividad personal de tu cuenta.`,
              followers,
              albumsCount: Math.max(albMap.size, data.albums.length),
              songsCount: Math.max(mergedTracks.size, data.tracks.length),
              banner: heroCover,
              avatar: heroCover,
              tracks: [...mergedTracks.values()],
              albums: [...albMap.values()],
              playlists: [],
              appearances: appearances.slice(0, 16),
            });
          } else if (data.rows.length === 0) {
            setDynamicError(true);
          }
        }
      } catch {
        if (!cancelled && data.rows.length === 0) setDynamicError(true);
      } finally {
        window.clearTimeout(safetyTimer);
        if (!cancelled) setLoadingDynamic(false);
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
      ac.abort();
    };
  }, [hasArtistParam, rawName, staticCurated, retryTick]);

  const curated = staticCurated || dynamicProfile;
  const displayName = curated?.displayName || rawName || 'Artista';

  // Full directory of local/curated artists (filtered of non-music/ad brands and ranked by listening time)
  const availableArtists = useMemo(() => {
    const map = new Map<string, { name: string; genres: string; followers: string; avatar?: string; ms: number }>();
    for (const c of Object.values(CURATED_ARTISTS)) {
      map.set(c.displayName.toLocaleLowerCase(), {
        name: c.displayName,
        genres: c.genres,
        followers: c.followers,
        avatar: c.avatar,
        ms: 1_000_000_000,
      });
    }
    const localStats = new Map<string, { name: string; ms: number; count: number; artwork?: string }>();
    for (const s of sessions) {
      if (!s.Excluded && s.Artist && !isPromotionalOrNonMusicSession(s)) {
        const clean = s.Artist.split(/\s+[—–]\s+/)[0].trim();
        if (!clean || isNonMusicArtistName(clean)) continue;
        const k = clean.toLocaleLowerCase();
        const prev = localStats.get(k) || { name: clean, ms: 0, count: 0, artwork: s.ArtworkPath };
        prev.ms += s.ListenedMs || 0;
        prev.count += 1;
        if (!prev.artwork && s.ArtworkPath) prev.artwork = s.ArtworkPath;
        localStats.set(k, prev);
      }
    }
    const sortedLocal = [...localStats.entries()].sort((a, b) => b[1].ms - a[1].ms);
    for (const [k, st] of sortedLocal) {
      if (!map.has(k)) {
        map.set(k, {
          name: st.name,
          genres: 'A R T I S T A   ·   T U   B I B L I O T E C A',
          followers: `${st.count} ${st.count === 1 ? 'escucha' : 'escuchas'} · ${time(st.ms)}`,
          avatar: st.artwork || '',
          ms: st.ms,
        });
      }
    }
    return [...map.values()];
  }, [sessions]);

  // Live remote search when user types in searchQuery
  useEffect(() => {
    searchAbortRef.current?.abort();
    const q = searchQuery.trim();
    if (q.length < 2) {
      setRemoteSearchMatches((prev) => (prev.length ? [] : prev));
      setSearchingRemote((prev) => (prev ? false : prev));
      return;
    }

    const controller = new AbortController();
    searchAbortRef.current = controller;
    setSearchingRemote(true);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `https://itunes.apple.com/search?media=music&entity=song&limit=25&country=${getItunesStoreCountry()}&term=${encodeURIComponent(q)}`,
          { signal: controller.signal }
        );
        const json = await res.json();
        const songs: any[] = json?.results || [];
        const found = new Map<string, { name: string; genres: string; followers: string; avatar?: string }>();
        for (const item of songs) {
          const name = (item.artistName || '').trim();
          if (!name) continue;
          const k = name.toLocaleLowerCase();
          if (found.has(k) || availableArtists.some((a) => a.name.toLocaleLowerCase() === k)) continue;
          found.set(k, {
            name,
            genres: `A R T I S T A   ·   ${(item.primaryGenreName || 'MÚSICA').toUpperCase()}`,
            followers: 'Perfil libre',
            avatar: (item.artworkUrl100 || '').replace(/100x100bb/g, '1200x1200bb') || '',
          });
        }
        if (!controller.signal.aborted) {
          setRemoteSearchMatches([...found.values()].slice(0, 8));
        }
      } catch {
        if (!controller.signal.aborted) setRemoteSearchMatches((prev) => (prev.length ? [] : prev));
      } finally {
        if (!controller.signal.aborted) setSearchingRemote((prev) => (prev ? false : prev));
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const filteredSearchArtists = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase();
    if (!q) return [];
    const localHits = availableArtists.filter(
      (a) =>
        a.name.toLocaleLowerCase().includes(q) ||
        a.genres.toLocaleLowerCase().includes(q)
    );
    return [...localHits, ...remoteSearchMatches];
  }, [availableArtists, searchQuery, remoteSearchMatches]);

  const fallbackArtwork = useArtwork(data.rows.find((s) => s.ArtworkPath)?.ArtworkPath, undefined, displayName);
  const rawHeroUrl = isRocky
    ? rockyBanner
    : curated?.banner || fallbackArtwork || '';
  const heroBannerUrl = typeof rawHeroUrl === 'string' && rawHeroUrl
    ? rawHeroUrl
        .replace(/100x100bb|250x250bb|400x400bb|600x600bb/g, '1200x1200bb')
        .replace(/250x250-000000-80-0-0|500x500-000000-80-0-0/g, '1000x1000-000000-80-0-0')
    : '';

  useEffect(() => {
    let cancelled = false;
    if (!heroBannerUrl) {
      setArtistPalette({ primary: '88 122 158', secondary: '22 30 42' });
      return;
    }
    void artworkPalette(heroBannerUrl).then((pal) => {
      if (!cancelled && pal) {
        setArtistPalette({ primary: pal.primary.join(' '), secondary: pal.secondary.join(' ') });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [heroBannerUrl]);

  // Combined user tracks + full artist catalog
  const localTrackRows = useMemo(() => {
    return data.tracks.map(([id, t], idx) => ({
      id,
      rank: idx + 1,
      title: t.title,
      album: t.album || '',
      explicit: false,
      playsLabel: `${t.count} ${t.count === 1 ? 'escucha' : 'escuchas'} · ${time(t.ms)}`,
      durationLabel: formatDurationMinSec(t.durationMs),
      durationMs: t.durationMs,
      coverUrl: undefined as string | undefined,
      artworkFile: t.artwork,
      sessionsLabel: `${t.count} sesiones`,
      timeLabel: time(t.ms),
    }));
  }, [data.tracks]);

  const popularTracks = useMemo(() => {
    if (localTrackRows.length > 0) return localTrackRows;
    if (!curated) return [];
    return curated.tracks.map((ct, idx) => ({
      id: ct.id,
      rank: idx + 1,
      title: ct.title,
      album: ct.album,
      explicit: ct.explicit,
      playsLabel: ct.plays,
      durationLabel: ct.duration,
      durationMs: 205000,
      coverUrl: ct.cover,
      artworkFile: undefined as string | undefined,
      sessionsLabel: '',
      timeLabel: '',
    }));
  }, [curated, localTrackRows]);

  const fullCatalogTracks = useMemo(() => {
    const map = new Map<string, (typeof localTrackRows)[number]>();
    for (const lt of localTrackRows) {
      map.set(lt.title.trim().toLocaleLowerCase(), lt);
    }
    for (const ct of curated?.tracks || []) {
      const k = ct.title.trim().toLocaleLowerCase();
      if (map.has(k)) {
        const existing = map.get(k)!;
        if (!existing.coverUrl && ct.cover) existing.coverUrl = ct.cover;
        if (!existing.album && ct.album) existing.album = ct.album;
      } else {
        map.set(k, {
          id: ct.id,
          rank: map.size + 1,
          title: ct.title,
          album: ct.album,
          explicit: ct.explicit,
          playsLabel: ct.plays,
          durationLabel: ct.duration,
          durationMs: 205000,
          coverUrl: ct.cover,
          artworkFile: undefined,
          sessionsLabel: '',
          timeLabel: '',
        });
      }
    }
    return [...map.values()].map((t, i) => ({ ...t, rank: i + 1 }));
  }, [curated, localTrackRows]);

  const catalogScrollRef = useRef<HTMLDivElement>(null);
  const filteredCatalogTracks = useMemo(() => {
    const q = catalogFilter.trim().toLocaleLowerCase();
    if (!q) return fullCatalogTracks;
    return fullCatalogTracks.filter(
      (t) =>
        t.title.toLocaleLowerCase().includes(q) ||
        (t.album || '').toLocaleLowerCase().includes(q),
    );
  }, [fullCatalogTracks, catalogFilter]);

  const catalogVirtualizer = useVirtualizer({
    count: filteredCatalogTracks.length,
    getScrollElement: () => catalogScrollRef.current,
    estimateSize: () => 62,
    overscan: 8,
    initialRect: { width: 800, height: 600 },
    measureElement: (el) => el.getBoundingClientRect().height || 62,
    observeElementRect: (instance, cb) => {
      const el = instance.scrollElement;
      if (!el) return;
      const emit = () => {
        const rect = el.getBoundingClientRect();
        cb({ width: rect.width || 800, height: rect.height || 600 });
      };
      emit();
      if (typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(emit);
      ro.observe(el);
      return () => ro.disconnect();
    },
  });

  const albumCards = useMemo(() => {
    const merged = new Map<string, { title: string; year: string; coverUrl?: string; artworkFile?: string }>();
    for (const [title, info] of data.albums) {
      merged.set(title.trim().toLocaleLowerCase(), {
        title,
        year: 'En tu biblioteca',
        artworkFile: info.artwork,
      });
    }
    for (const a of curated?.albums || []) {
      const k = a.title.trim().toLocaleLowerCase();
      if (!merged.has(k)) {
        merged.set(k, { title: a.title, year: a.year, coverUrl: a.cover });
      }
    }
    return [...merged.values()];
  }, [curated, data.albums]);

  const totalAccountMs = useMemo(
    () => sessions.filter((s) => !s.Excluded).reduce((acc, s) => acc + s.ListenedMs, 0),
    [sessions],
  );
  const artistSharePct = totalAccountMs > 0 ? Math.min(100, (data.total / totalAccountMs) * 100).toFixed(1) : '0.0';

  const artistPlaylists = useMemo(() => {
    const matchingUser = accountPlaylists.filter((p) => playlistHasArtist(p, displayName));
    const curatedOnly = isRocky ? (staticCurated?.playlists || []) : (curated?.playlists || []);
    return { user: matchingUser, curated: curatedOnly };
  }, [accountPlaylists, curated?.playlists, displayName, isRocky, staticCurated?.playlists]);

  const artistAppearances = useMemo(() => {
    const localCollab: { title: string; artist: string; year: string; cover: string }[] = [];
    const seen = new Set<string>();
    const targetLower = displayName.trim().toLocaleLowerCase();
    for (const s of sessions) {
      if (s.Excluded) continue;
      const cleanArt = artistKey(s.Artist || '');
      const hasCollab =
        (cleanArt !== targetLower && cleanArt.includes(targetLower)) ||
        (cleanArt !== targetLower &&
          (s.Title.toLocaleLowerCase().includes(`feat. ${targetLower}`) ||
            s.Title.toLocaleLowerCase().includes(`feat ${targetLower}`) ||
            s.Title.toLocaleLowerCase().includes(`with ${targetLower}`)));
      if (hasCollab) {
        const key = `${s.Title.toLocaleLowerCase()}::${cleanArt}`;
        if (!seen.has(key)) {
          seen.add(key);
          localCollab.push({
            title: s.Title,
            artist: s.Artist.split(/\s+[—–]\s+/)[0].trim(),
            year: s.StartedAt ? String(new Date(s.StartedAt).getFullYear()) : '',
            cover: s.ArtworkPath || '',
          });
        }
      }
    }
    return [...localCollab, ...(curated?.appearances || [])];
  }, [curated?.appearances, displayName, sessions]);

  const firstListen = useMemo(() => {
    const targetLower = artistKey(displayName);
    if (!targetLower) return null;
    const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    let earliestTs = Infinity;
    let earliestTitle = '';
    for (const s of sessions) {
      if (!s || s.Excluded || !s.Artist) continue;
      if (artistKey(s.Artist) !== targetLower) continue;
      const ts = new Date(s.StartedAt).getTime();
      if (Number.isFinite(ts) && ts < earliestTs) {
        earliestTs = ts;
        earliestTitle = s.Title || '';
      }
    }
    if (!Number.isFinite(earliestTs)) return null;
    const d = new Date(earliestTs);
    return {
      dateLabel: `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`,
      trackTitle: earliestTitle,
    };
  }, [displayName, sessions]);

  const handleCreateArtistPlaylist = () => {
    const tracksToSave: Track[] = fullCatalogTracks.slice(0, 25).map((t) => ({
      id: t.id,
      title: t.title,
      artists: displayName,
      album: t.album ? { id: '', title: t.album } : undefined,
      coverUrl: t.coverUrl || heroBannerUrl || '',
      durationMs: t.durationMs || 200000,
      playCount: 0,
    }));
    const res = createPlaylist({
      name: `${displayName} · Esenciales`,
      description: `Selección automática con las canciones de ${displayName}`,
      coverUrl: heroBannerUrl || undefined,
      bannerUrl: heroBannerUrl || undefined,
      autoRule: { kind: 'artist', artist: displayName, autoAppendOnListen: true },
      tracks: tracksToSave,
    });
    if (res.ok) {
      setPlaylistNotice(`Playlist «${displayName} · Esenciales» creada con ${tracksToSave.length} canciones.`);
    }
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      if (moreMenuWrapRef.current && !moreMenuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    setActiveTab('Resumen');
    setShowAllAlbums(false);
    setMenuOpen(false);
    setSearchOpen(false);
  }, [rawName]);

  const handlePlayArtist = useCallback(() => {
    const pState = usePlayerStore.getState();
    const own = !!pState.currentTrack && (pState.status === 'playing' || pState.status === 'loading');
    if (own) {
      playerEngine.togglePlayPause();
    } else {
      void window.moodmElectron?.moodmAgent('media:toggle').catch(() => {});
    }
  }, []);

  // ── SI ENTRA A /artists SIN NINGÚN ARTISTA SELECCIONADO: MOSTRAR SOLO EL BUSCADOR LIBRE ──
  if (!hasArtistParam) {
    return (
      <div
        className="artist-v12-page"
        style={{
          minHeight: '100%',
          padding: '48px 36px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        <div style={{ width: '100%', maxWidth: '820px', textAlign: 'center', marginTop: '24px' }}>
          <span
            style={{
              fontSize: '10.5px',
              letterSpacing: '0.26em',
              color: '#a8a49c',
              fontFamily: 'monospace',
              display: 'block',
              marginBottom: '14px',
            }}
          >
            BUSCADOR LIBRE DE ARTISTAS · PERFILES PERSONALIZADOS
          </span>
          <h1
            style={{
              fontFamily: 'Georgia, serif',
              fontStyle: 'italic',
              fontSize: 'clamp(36px, 4.5vw, 56px)',
              color: '#f5f3ee',
              margin: '0 0 14px',
            }}
          >
            Busca cualquier artista
          </h1>
          <p style={{ color: '#9e9b93', fontSize: '14.5px', maxWidth: '540px', margin: '0 auto 32px', lineHeight: 1.6 }}>
            Escribe el nombre de cualquier cantante o banda para abrir su perfil personalizado con
            canciones populares, discografía, minutos reproducidos y sesiones.
          </p>

          {/* Barra de búsqueda principal */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              height: '54px',
              padding: '0 20px',
              borderRadius: '16px',
              border: '1px solid rgba(255,255,255,0.18)',
              background: 'rgba(18, 19, 23, 0.92)',
              boxShadow: '0 20px 50px rgba(0,0,0,0.55)',
              marginBottom: '36px',
            }}
          >
            <LuSearch size={19} style={{ color: '#c8c4bc', flexShrink: 0 }} />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Escribe el nombre de un artista (ej. A$AP Rocky, Bad Bunny, Daft Punk, Frank Ocean...)"
              aria-label="Buscar cualquier artista"
              autoFocus
              style={{
                width: '100%',
                border: 0,
                background: 'transparent',
                color: '#f5f3ee',
                fontSize: '15px',
                outline: 'none',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpiar búsqueda"
                style={{
                  border: 0,
                  background: 'rgba(255,255,255,0.1)',
                  color: '#fff',
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <LuX size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Catálogo extenso para explorar + 05. Descubrimiento inteligente */}
        {!searchQuery.trim() ? (
          <div style={{ width: '100%', maxWidth: '1040px', display: 'flex', flexDirection: 'column', gap: '28px' }}>
            {/* 05. Descubrimiento Inteligente */}
            <div
              style={{
                padding: '22px 26px',
                borderRadius: '20px',
                border: '1px solid rgba(234, 211, 175, 0.25)',
                background: 'linear-gradient(145deg, rgba(24,25,31,0.92), rgba(14,15,19,0.96))',
              }}
            >
              <span style={{ fontSize: 10, letterSpacing: '0.2em', color: '#ffffff', display: 'block', marginBottom: 8 }}>
                05 · DESCUBRIMIENTO MUSICAL · REFERENCIAS DE ESCENA (VISTA EDITORIAL)
              </span>
              <strong style={{ fontSize: 18, color: '#f5f3ee', display: 'block', marginBottom: 6 }}>
                «Si te gusta la producción experimental de TESTING, explora artistas de escenas sonoras afines.»
              </strong>
              <p style={{ color: '#9c9ea4', fontSize: 13, margin: '0 0 16px' }}>
                Referencias curadas por instrumentación, textura de producción y géneros relacionados:
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 12 }}>
                {[
                  { name: 'JPEGMAFIA', trait: 'Drums industriales y samples' },
                  { name: 'Yves Tumor', trait: 'Psicodelia nocturna distorsionada' },
                  { name: 'Blood Orange', trait: 'Sintetizadores analógicos R&B' },
                  { name: 'Dean Blunt', trait: 'Collage experimental londinense' },
                  { name: 'Vince Staples', trait: 'Bajos electrónicos densos' },
                  { name: 'Sampha', trait: 'Texturas vocales íntimas' },
                ].map((rec) => (
                  <Link
                    key={rec.name}
                    to={`/artist/${encodeURIComponent(rec.name)}`}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 14,
                      background: 'rgba(255,255,255,0.04)',
                      border: '1px solid rgba(255,255,255,0.09)',
                      color: '#f5f3ee',
                      textDecoration: 'none',
                    }}
                  >
                    <strong style={{ display: 'block', fontSize: 14.5 }}>{rec.name}</strong>
                    <small style={{ color: '#b5b0a6', fontSize: 11.5 }}>{rec.trait}</small>
                  </Link>
                ))}
              </div>
            </div>

            {/* Perfiles Destacados */}
            <div>
              <span style={{ fontSize: 10.5, letterSpacing: '0.2em', color: '#a8a49c', display: 'block', marginBottom: 14 }}>
                CATÁLOGO EXTENSO DE ARTISTAS · SELECCIÓN PRINCIPAL
              </span>
              <div className="artist-editorial-dir-grid">
                {availableArtists.slice(0, visibleArtistCount).map((art) => (
                  <Link
                    key={art.name}
                    to={`/artist/${encodeURIComponent(art.name)}`}
                    className="artist-editorial-dir-card"
                  >
                    <div className="artist-editorial-dir-photo">
                      <ArtistAvatar avatar={art.avatar} name={art.name} size={260} />
                      <div className="artist-editorial-dir-scrim" aria-hidden="true" />
                      <span className="artist-editorial-plate-tag">PERFIL · MOODM</span>
                    </div>
                    <div className="artist-editorial-dir-meta">
                      <strong>{art.name}</strong>
                      <small>{art.followers}</small>
                    </div>
                  </Link>
                ))}
              </div>
              {availableArtists.length > visibleArtistCount && (
                <div style={{ display: 'flex', justifyContent: 'center', marginTop: 18 }}>
                  <button
                    type="button"
                    className="artist-v12-btn-follow"
                    onClick={() => setVisibleArtistCount((n) => n + 24)}
                  >
                    <span>
                      Mostrar más artistas ({Math.min(visibleArtistCount, availableArtists.length)} de {availableArtists.length})
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Directorio Extenso por Escena Musical */}
            {[
              {
                scene: 'HIP-HOP & RAP',
                artists: [
                  'A$AP Rocky', 'Kendrick Lamar', 'Travis Scott', 'Tyler, The Creator', 'Kanye West', 'Future',
                  'Metro Boomin', '21 Savage', 'Playboi Carti', 'Don Toliver', 'Baby Keem', 'J. Cole', 'Nas',
                  'MF DOOM', 'J Dilla', 'Mac Miller', 'Pusha T', 'Denzel Curry', 'Earl Sweatshirt', 'Freddie Gibbs',
                  'Skepta', 'Little Simz', 'Dave', 'Kid Cudi',
                ],
              },
              {
                scene: 'R&B, SOUL & ALTERNATIVO',
                artists: [
                  'The Weeknd', 'Frank Ocean', 'SZA', 'Daniel Caesar', 'Steve Lacy', 'Brent Faiyaz', 'Sampha',
                  'Solange', 'Erykah Badu', 'Sade', 'Kali Uchis', 'Jorja Smith', 'Childish Gambino', 'Tame Impala',
                  'Radiohead', 'Arctic Monkeys', 'The Strokes', 'Lana Del Rey', 'Gorillaz', 'Beach House',
                ],
              },
              {
                scene: 'EN ESPAÑOL & ELECTRÓNICA',
                artists: [
                  'Rosalía', 'Bad Bunny', 'C. Tangana', 'Rauw Alejandro', 'Tainy', 'Feid', 'Mora', 'Álvaro Díaz',
                  'Gustavo Cerati', 'Soda Stereo', 'Luis Alberto Spinetta', 'Charly García', 'Natalia Lafourcade',
                  'Zoé', 'Café Tacvba', 'Daft Punk', 'Fred again..', 'Kaytranada', 'Aphex Twin', 'Burial',
                  'Four Tet', 'Jamie xx', 'Justice', 'Gesaffelstein',
                ],
              },
            ].map((group) => (
              <div key={group.scene}>
                <span style={{ fontSize: 10.5, letterSpacing: '0.2em', color: '#ffffff', display: 'block', marginBottom: 12 }}>
                  DIRECTORIO · {group.scene}
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: 10 }}>
                  {group.artists.map((name) => (
                    <Link
                      key={name}
                      to={`/artist/${encodeURIComponent(name)}`}
                      style={{
                        padding: '11px 14px',
                        borderRadius: 12,
                        border: '1px solid rgba(255,255,255,0.08)',
                        background: 'rgba(18, 19, 24, 0.72)',
                        color: '#f5f3ee',
                        textDecoration: 'none',
                        fontSize: 13.5,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <span>{name}</span>
                      <span style={{ color: '#8e9199', fontSize: 11 }}>→</span>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div
            style={{
              width: '100%',
              maxWidth: '960px',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
              gap: '16px',
            }}
          >
            {filteredSearchArtists.map((art) => (
              <Link
                key={art.name}
                to={`/artist/${encodeURIComponent(art.name)}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '16px',
                  borderRadius: '18px',
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: 'rgba(20, 21, 25, 0.85)',
                  textDecoration: 'none',
                  color: '#f5f3ee',
                }}
              >
                <ArtistAvatar avatar={art.avatar} name={art.name} size={58} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <strong style={{ display: 'block', fontSize: '16px', marginBottom: 4 }}>{art.name}</strong>
                  <small style={{ display: 'block', fontSize: '11px', color: '#9c9ea4' }}>
                    {art.followers}
                  </small>
                </div>
              </Link>
            ))}

            {/* Direct free-search button for whatever the user typed */}
            <Link
              to={`/artist/${encodeURIComponent(searchQuery.trim())}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '16px 20px',
                borderRadius: '18px',
                border: '1px solid rgba(233, 229, 222, 0.35)',
                background: 'rgba(233, 229, 222, 0.08)',
                textDecoration: 'none',
                color: '#f5f3ee',
              }}
            >
              <div>
                <small style={{ display: 'block', fontSize: '10px', letterSpacing: '0.16em', color: '#b5b0a6' }}>
                  ABRIR PERFIL LIBRE
                </small>
                <strong style={{ fontSize: '15.5px' }}>Ver perfil de "{searchQuery.trim()}" →</strong>
              </div>
            </Link>
          </div>
        )}
      </div>
    );
  }

  const followersDisplay =
    curated?.followers ||
    (data.rows.length > 0 ? `${data.rows.length} ${data.rows.length === 1 ? 'sesión' : 'sesiones'}` : 'En catálogo');
  const albumsCountDisplay = curated ? Math.max(curated.albumsCount, albumCards.length) : Math.max(0, albumCards.length);
  const songsCountDisplay = curated ? Math.max(curated.songsCount, fullCatalogTracks.length) : Math.max(0, fullCatalogTracks.length);
  const bioDisplay =
    curated?.bio ||
    `${displayName} en tu archivo musical de Moodm. Explora sus canciones más escuchadas, discografía consolidada y sesiones registradas.`;
  const localGenreText =
    data.topLocalGenres && data.topLocalGenres.length > 0
      ? `A R T I S T A   ·   ${data.topLocalGenres.map((g) => g.split('').join(' ')).join('   ·   ')}`
      : 'A R T I S T A   ·   T U   B I B L I O T E C A';
  const genresDisplay = curated?.genres || localGenreText;
  const reduceMotion = useReducedMotion();

  return (
    <motion.div
      key={displayName}
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.32 }}
      className="artist-v12-page artist-mono-page"
      style={
        {
          '--artist-primary': artistPalette.primary,
          '--artist-secondary': artistPalette.secondary,
        } as React.CSSProperties
      }
    >
      {/* ── 1. ASYMMETRIC EDITORIAL MONOGRAPH & VINYL HERO ── */}
      <header className="artist-v12-hero artist-mono-hero">
        <div
          className="artist-mono-hero-bg"
          style={
            heroBannerUrl
              ? { backgroundImage: `url("${heroBannerUrl}")` }
              : {
                  background: `radial-gradient(circle at 72% 30%, rgb(${artistPalette.primary} / 0.55), rgb(${artistPalette.secondary} / 0.85))`,
                }
          }
          aria-hidden="true"
        />
        <div className="artist-mono-hero-noise" aria-hidden="true" />

        <div className="artist-mono-topbar">
          <button
            type="button"
            className="artist-mono-back"
            aria-label="Volver al buscador de artistas"
            onClick={() => navigate('/artists')}
          >
            <LuArrowLeft size={16} />
            <span>Artistas</span>
          </button>

          {/* BUSCADOR LIBRE DE ARTISTAS INTEGRADO EN EL PERFIL */}
          <div style={{ position: 'relative', width: 340, maxWidth: '72%' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                height: 38,
                padding: '0 14px',
                borderRadius: 999,
                border: '1px solid rgba(255,245,232,0.16)',
                background: 'rgba(14, 14, 18, 0.82)',
              }}
            >
              <LuSearch size={14} style={{ color: 'rgba(243,241,237,0.6)', flexShrink: 0 }} />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchQuery.trim()) {
                    navigate(`/artist/${encodeURIComponent(searchQuery.trim())}`);
                    setSearchOpen(false);
                    setSearchQuery('');
                  }
                }}
                placeholder="Buscar artista o cambiar perfil…"
                aria-label="Buscar artista"
                style={{
                  width: '100%',
                  border: 0,
                  background: 'transparent',
                  color: '#f5f3ee',
                  fontSize: 13,
                  outline: 'none',
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpiar búsqueda"
                  style={{
                    border: 0,
                    background: 'transparent',
                    color: 'rgba(243,241,237,0.65)',
                    cursor: 'pointer',
                    display: 'flex',
                    padding: 0,
                  }}
                >
                  <LuX size={13} />
                </button>
              )}
            </div>

            {searchOpen && searchQuery.trim().length > 0 && (
              <div
                className="artist-v12-dropdown"
                style={{
                  right: 0,
                  left: 'auto',
                  width: 340,
                  maxHeight: 300,
                  overflowY: 'auto',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '4px 10px 6px',
                  }}
                >
                  <small className="artist-v12-dropdown-label" style={{ padding: 0 }}>
                    {searchingRemote ? 'BUSCANDO ARTISTAS…' : `RESULTADOS (${filteredSearchArtists.length})`}
                  </small>
                  <button
                    type="button"
                    onClick={() => setSearchOpen(false)}
                    style={{
                      border: 0,
                      background: 'transparent',
                      color: '#aaa',
                      fontSize: 11,
                      cursor: 'pointer',
                    }}
                  >
                    Cerrar
                  </button>
                </div>
                {filteredSearchArtists.map((art) => (
                  <Link
                    key={art.name}
                    to={`/artist/${encodeURIComponent(art.name)}`}
                    className="artist-v12-dropdown-item"
                    onClick={() => {
                      setSearchOpen(false);
                      setSearchQuery('');
                    }}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
                  >
                    <span>{art.name}</span>
                    <small style={{ fontSize: 11, color: 'rgba(233,229,222,0.52)' }}>
                      {art.followers}
                    </small>
                  </Link>
                ))}
                <Link
                  to={`/artist/${encodeURIComponent(searchQuery.trim())}`}
                  className="artist-v12-dropdown-item"
                  onClick={() => {
                    setSearchOpen(false);
                    setSearchQuery('');
                  }}
                  style={{ borderTop: '1px solid rgba(255,255,255,0.08)', marginTop: 4, paddingTop: 8 }}
                >
                  Abrir perfil libre de "{searchQuery.trim()}" →
                </Link>
              </div>
            )}
          </div>
        </div>

        <div className="artist-mono-hero-grid">
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
          >
            <span className="artist-mono-eyebrow">MONOGRAFÍA DE ARTISTA</span>
            <h1 className="artist-v12-name artist-mono-title">{displayName}</h1>
            <p className="artist-mono-genres">{genresDisplay}</p>
            <p className="artist-mono-bio">{bioDisplay}</p>

            {/* Editorial Metrics */}
            <div className="artist-mono-metrics">
              <div className="artist-mono-metric">
                <strong>{followersDisplay}</strong>
                <small>Seguidores</small>
              </div>
              <div className="artist-mono-metric-sep" />
              <div className="artist-mono-metric">
                <strong>{albumsCountDisplay}</strong>
                <small>Álbumes</small>
              </div>
              <div className="artist-mono-metric-sep" />
              <div className="artist-mono-metric">
                <strong>{songsCountDisplay}</strong>
                <small>Canciones</small>
              </div>
              {firstListen && (
                <>
                  <div className="artist-mono-metric-sep" />
                  <div
                    className="artist-mono-metric"
                    title={firstListen.trackTitle ? `Primera canción escuchada: ${firstListen.trackTitle}` : 'Primera escucha registrada'}
                  >
                    <strong>{firstListen.dateLabel}</strong>
                    <small>Primera escucha{firstListen.trackTitle ? ` · ${firstListen.trackTitle}` : ''}</small>
                  </div>
                </>
              )}
            </div>

            {/* Tactile Action Buttons */}
            <div className="artist-mono-actions">
              <motion.button
                type="button"
                className="artist-mono-play-btn"
                onClick={handlePlayArtist}
                whileHover={reduceMotion ? undefined : { scale: 1.04 }}
                whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 420, damping: 22 }}
              >
                <LuPlay size={16} fill="currentColor" />
                <span>Reproducir</span>
              </motion.button>

              <motion.button
                type="button"
                className={`artist-mono-follow-btn ${following ? 'is-following' : ''}`}
                onClick={() => setFollowing((f) => !f)}
                whileHover={reduceMotion ? undefined : { scale: 1.03 }}
                whileTap={reduceMotion ? undefined : { scale: 0.96 }}
              >
                {following ? <LuCheck size={15} /> : <LuPlus size={15} />}
                <span>{following ? 'Siguiendo' : 'Seguir'}</span>
              </motion.button>

              <div className="artist-v12-more-wrap" ref={moreMenuWrapRef}>
                <button
                  type="button"
                  className="artist-v12-btn-more"
                  aria-label="Más opciones del artista"
                  onClick={() => setMenuOpen((o) => !o)}
                >
                  <LuEllipsis size={17} />
                </button>

                {menuOpen && (
                  <div className="artist-v12-dropdown" role="menu">
                    <small className="artist-v12-dropdown-label">IR AL BUSCADOR</small>
                    <Link
                      to="/artists"
                      className="artist-v12-dropdown-item"
                      onClick={() => setMenuOpen(false)}
                    >
                      Buscar otro artista…
                    </Link>
                  </div>
                )}
              </div>
            </div>

            {/* Hidden/Subtle session telemetry for unit tests & personal archive tracking */}
            {data.rows.length > 0 && (
              <span className="artist-v12-telemetry-sr">
                {time(data.total)} · {data.rows.length} sesiones
              </span>
            )}
          </motion.div>

          {/* Collectible Spinning Vinyl + Framed Artist Portrait */}
          <motion.div
            className="artist-mono-vinyl-stage"
            initial={reduceMotion ? false : { opacity: 0, scale: 0.92, x: 24 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            transition={{ duration: 0.56, ease: [0.16, 1, 0.3, 1], delay: 0.06 }}
          >
            <div className="artist-mono-vinyl-disc" aria-hidden="true" />
            <div className="artist-mono-sleeve">
              <ArtistAvatar avatar={heroBannerUrl || curated?.avatar} name={displayName} size={280} />
              <div className="artist-mono-sleeve-stamp">
                <span>MOODM EDICIÓN</span>
                <span>{data.rows.length > 0 ? `${artistSharePct}%` : 'LP'}</span>
              </div>
            </div>
          </motion.div>
        </div>

        {/* ── 2. SPRING-ANIMATED NAVIGATION TABS ── */}
        <nav className="artist-mono-tabs" aria-label="Secciones del artista">
          {(['Resumen', 'Canciones', 'Álbumes', 'Playlists', 'Apariciones'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              className={`artist-mono-tab ${activeTab === tab ? 'active' : ''}`}
              onClick={() => setActiveTab(tab)}
            >
              {activeTab === tab && (
                <motion.span
                  layoutId="artist-mono-tab-pill"
                  className="artist-mono-tab-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                />
              )}
              {tab}
            </button>
          ))}
        </nav>
      </header>

      {/* ── 3. ANIMATED EDITORIAL CONTENT BODY ── */}
      <div className="artist-mono-body">
      <AnimatePresence mode="wait">
      {libraryStatus !== 'ready' && data.rows.length === 0 && !curated ? (
        <motion.p key="loading-lib" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="status" className="artist-v12-loading">
          Cargando perfil personalizado de {displayName}…
        </motion.p>
      ) : loadingDynamic && data.rows.length === 0 && !curated ? (
        <motion.p key="loading-dyn" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="status" className="artist-v12-loading">
          Consultando discografía oficial de {displayName}…
        </motion.p>
      ) : dynamicError && data.rows.length === 0 && !curated ? (
        <motion.div key="dyn-err" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="status" className="artist-v12-loading" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <span>No pudimos cargar el catálogo externo de {displayName} en este momento.</span>
          <button
            type="button"
            className="artist-mono-follow-btn"
            onClick={() => setRetryTick((v) => v + 1)}
          >
            Reintentar carga
          </button>
        </motion.div>
      ) : activeTab === 'Resumen' ? (
        <motion.div
          key="tab-resumen"
          initial={reduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: -10 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="artist-mono-account-grid" aria-label="Estadísticas de tu cuenta con este artista">
            {[
              { label: 'Tiempo en tu cuenta', val: data.rows.length > 0 ? time(data.total) : '0 h 0 min' },
              { label: 'Tus sesiones', val: String(data.rows.length) },
              { label: 'Canciones escuchadas', val: String(data.tracks.length) },
              { label: 'Álbumes tuyos', val: String(data.albums.length) },
              { label: 'Peso en tu cuenta', val: `${artistSharePct}%`, isShare: true },
            ].map((stat, idx) => (
              <motion.div
                key={stat.label}
                className="artist-mono-stat-card"
                initial={reduceMotion ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.32, delay: idx * 0.05 }}
              >
                <small>{stat.label}</small>
                <strong>{stat.val}</strong>
                {stat.isShare && (
                  <div className="artist-mono-share-bar">
                    <motion.div
                      className="artist-mono-share-fill"
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, Math.max(4, Number(artistSharePct) || 0))}%` }}
                      transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
                    />
                  </div>
                )}
              </motion.div>
            ))}
          </div>

          <div className="artist-mono-split">
            {/* Left Column: Canciones populares */}
            <section aria-label="Canciones populares">
              <div className="artist-mono-section-head">
                <h2>Canciones populares</h2>
              </div>
              <div className="artist-v12-track-list">
                {(popularTracks.length ? popularTracks.slice(0, 5) : []).map((t, idx) => (
                  <motion.div
                    className="artist-song-row artist-mono-track-row"
                    key={t.id}
                    onClick={handlePlayArtist}
                    initial={reduceMotion ? false : { opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.28, delay: idx * 0.05 }}
                  >
                    <span className="artist-mono-track-rank">{String(t.rank).padStart(2, '0')}</span>
                    <TrackArt coverUrl={t.coverUrl} filename={t.artworkFile} title={t.title} artist={displayName} />
                    <div className="artist-v12-track-title-wrap">
                      <strong className="artist-v12-track-title">{t.title}</strong>
                      {t.explicit && (
                        <span className="artist-v12-explicit-badge" title="Explícito">
                          E
                        </span>
                      )}
                      {t.sessionsLabel && (
                        <span className="artist-v12-telemetry-sr">
                          {t.sessionsLabel} · {t.timeLabel}
                        </span>
                      )}
                    </div>
                    <span className="artist-v12-track-plays">{t.playsLabel}</span>
                    <span className="artist-v12-track-duration">{t.durationLabel}</span>
                  </motion.div>
                ))}
                {!popularTracks.length && (
                  <p className="artist-v12-empty">No hay canciones registradas aún para este artista.</p>
                )}
              </div>
            </section>

            {/* Right Column: Álbumes con funda de vinilo interactiva */}
            <section aria-label="Álbumes">
              <div className="artist-mono-section-head">
                <h2>Álbumes</h2>
                <button
                  type="button"
                  className="artist-v12-see-all"
                  onClick={() => {
                    setShowAllAlbums((v) => !v);
                    setActiveTab('Álbumes');
                  }}
                >
                  Ver todo <span>→</span>
                </button>
              </div>

              <div className="artist-mono-albums-grid">
                {(showAllAlbums ? albumCards : albumCards.slice(0, 4)).map((alb, idx) => (
                  <motion.article
                    key={alb.title}
                    className="artist-mono-album-card"
                    initial={reduceMotion ? false : { opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.34, delay: idx * 0.06 }}
                    onClick={() => { setPreviewAlbum(alb.title); setActiveTab('Álbumes'); }}
                  >
                    <div className="artist-mono-album-sleeve-wrap">
                      <div className="artist-mono-album-vinyl" aria-hidden="true" />
                      <AlbumArt coverUrl={alb.coverUrl} filename={alb.artworkFile} title={alb.title} artist={displayName} />
                    </div>
                    <strong className="artist-mono-album-title">{alb.title}</strong>
                    <small className="artist-mono-album-year">{alb.year}</small>
                  </motion.article>
                ))}
              </div>
            </section>
          </div>
        </motion.div>
      ) : activeTab === 'Canciones' ? (
        <motion.section
          key="tab-canciones"
          initial={reduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: -10 }}
          transition={{ duration: 0.26 }}
          className="artist-v12-single-panel"
        >
          <div className="artist-mono-section-head" style={{ flexWrap: 'wrap', gap: 12 }}>
            <h2>
              Catálogo completo ({fullCatalogTracks.length})
            </h2>
            <input
              type="search"
              placeholder={`Filtrar canciones de ${displayName}…`}
              value={catalogFilter}
              onChange={(e) => {
                setCatalogFilter(e.target.value);
                catalogScrollRef.current?.scrollTo?.({ top: 0 });
              }}
              style={{
                width: 280,
                padding: '9px 14px',
                borderRadius: 999,
                border: '1px solid rgba(255,245,232,0.16)',
                background: 'rgba(255,255,255,0.06)',
                color: '#fff',
                fontSize: 13,
              }}
            />
          </div>
          <div
            ref={catalogScrollRef}
            className="artist-v12-track-list"
            style={{ maxHeight: '64vh', overflowY: 'auto', display: 'block', contain: 'layout style' }}
          >
            <div
              style={{
                height: catalogVirtualizer.getTotalSize(),
                width: '100%',
                position: 'relative',
              }}
            >
              {catalogVirtualizer.getVirtualItems().map((virtualRow) => {
                const t = filteredCatalogTracks[virtualRow.index];
                if (!t) return null;
                return (
                  <div
                    key={`${t.id}-${t.rank}`}
                    data-index={virtualRow.index}
                    ref={catalogVirtualizer.measureElement}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translate3d(0, ${virtualRow.start}px, 0)`,
                    }}
                  >
                    <ArtistCatalogRow t={t} displayName={displayName} onPlay={handlePlayArtist} />
                  </div>
                );
              })}
            </div>
          </div>
        </motion.section>
      ) : activeTab === 'Álbumes' ? (
        <motion.section
          key="tab-albumes"
          initial={reduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: -10 }}
          transition={{ duration: 0.26 }}
          className="artist-v12-single-panel"
        >
          <div className="artist-mono-section-head">
            <h2>Discografía · Álbumes</h2>
            <button
              type="button"
              className="artist-v12-see-all"
              onClick={() => setActiveTab('Resumen')}
            >
              ← Volver a Resumen
            </button>
          </div>
          <div className="artist-mono-albums-grid">
            {albumCards.map((alb, idx) => (
              <motion.article
                key={alb.title}
                className="artist-mono-album-card"
                initial={reduceMotion ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: Math.min(idx * 0.04, 0.3) }}
                onClick={() => setPreviewAlbum(alb.title)}
              >
                <div className="artist-mono-album-sleeve-wrap">
                  <div className="artist-mono-album-vinyl" aria-hidden="true" />
                  <AlbumArt coverUrl={alb.coverUrl} filename={alb.artworkFile} title={alb.title} artist={displayName} />
                </div>
                <strong className="artist-mono-album-title">{alb.title}</strong>
                <small className="artist-mono-album-year">{alb.year}</small>
              </motion.article>
            ))}
          </div>
          <AnimatePresence>
            {previewAlbum && (
              <motion.div
                key={previewAlbum}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25 }}
                style={{ marginTop: 28, padding: 26, border: '1px solid rgba(255,245,232,.16)', borderRadius: 20, background: 'rgba(16,16,20,.86)' }}
              >
                <p style={{ letterSpacing: '.18em', fontSize: 11, opacity: .65 }}>VISTA PREVIA DEL ÁLBUM</p>
                <h3 style={{ fontFamily: 'var(--font-serif-core, Georgia, serif)', fontSize: 34, fontWeight: 400, margin: '6px 0' }}>{previewAlbum}</h3>
                <p style={{ opacity: .72 }}>{displayName} · {fullCatalogTracks.filter(t => t.album?.toLowerCase() === previewAlbum.toLowerCase()).length} canciones</p>
                <div style={{ display: 'grid', gap: 6, marginTop: 18 }}>
                  {fullCatalogTracks.filter(t => t.album?.toLowerCase() === previewAlbum.toLowerCase()).map((track, index) => (
                    <div key={track.id} style={{ display: 'flex', gap: 14, padding: '10px 4px', borderTop: '1px solid rgba(255,255,255,.08)' }}>
                      <span style={{ opacity: .48, fontFamily: 'var(--font-serif-core, Georgia, serif)', fontSize: 16 }}>{String(index + 1).padStart(2, '0')}</span><span>{track.title}</span>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.section>
      ) : activeTab === 'Playlists' ? (
        <motion.section
          key="tab-playlists"
          initial={reduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: -10 }}
          transition={{ duration: 0.26 }}
          className="artist-v12-single-panel"
        >
          <div className="artist-mono-section-head" style={{ flexWrap: 'wrap', gap: 12 }}>
            <h2>Playlists de {displayName}</h2>
            <button
              type="button"
              className="artist-mono-play-btn"
              onClick={handleCreateArtistPlaylist}
            >
              <LuPlus size={15} />
              <span>Crear playlist de {displayName}</span>
            </button>
          </div>
          {playlistNotice && (
            <p role="status" style={{ color: '#c7e9d4', fontSize: 13.5, marginBottom: 14 }}>
              {playlistNotice}{' '}
              <Link to="/playlists" style={{ color: '#fff', textDecoration: 'underline' }}>
                Abrir Playlists →
              </Link>
            </p>
          )}
          {artistPlaylists.user.length === 0 && artistPlaylists.curated.length === 0 ? (
            <div
              style={{
                padding: '32px 24px',
                borderRadius: 18,
                border: '1px dashed rgba(255,245,232,0.18)',
                background: 'rgba(255,255,255,0.025)',
                textAlign: 'center',
              }}
            >
              <p style={{ margin: '0 0 14px', color: 'rgba(255,255,255,0.74)', fontSize: 14 }}>
                Aún no tienes ninguna playlist con {displayName}.
              </p>
              <button type="button" className="artist-mono-follow-btn" onClick={handleCreateArtistPlaylist}>
                <LuPlus size={14} />
                <span>Crear playlist automática ahora</span>
              </button>
            </div>
          ) : (
            <div className="artist-mono-albums-grid">
              {artistPlaylists.user.map((pl) => (
                <Link key={pl.id} to="/playlists" className="artist-mono-album-card" style={{ textDecoration: 'none' }}>
                  <div className="artist-mono-album-sleeve-wrap">
                    <div className="artist-mono-album-vinyl" aria-hidden="true" />
                    <AlbumArt coverUrl={pl.coverUrl || heroBannerUrl} title={pl.name} artist={displayName} />
                  </div>
                  <strong className="artist-mono-album-title">{pl.name}</strong>
                  <small className="artist-mono-album-year">{pl.tracks.length} canciones · Tu cuenta</small>
                </Link>
              ))}
              {artistPlaylists.curated.map((pl) => (
                <article key={pl.title} className="artist-mono-album-card">
                  <div className="artist-mono-album-sleeve-wrap">
                    <div className="artist-mono-album-vinyl" aria-hidden="true" />
                    <div className="artist-v12-album-cover">
                      <img src={pl.cover} alt={pl.title} />
                    </div>
                  </div>
                  <strong className="artist-mono-album-title">{pl.title}</strong>
                  <small className="artist-mono-album-year">{pl.subtitle}</small>
                </article>
              ))}
            </div>
          )}
        </motion.section>
      ) : (
        <motion.section
          key="tab-apariciones"
          initial={reduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: -10 }}
          transition={{ duration: 0.26 }}
          className="artist-v12-single-panel"
        >
          <div className="artist-mono-section-head">
            <h2>Apariciones y colaboraciones</h2>
          </div>
          {artistAppearances.length === 0 ? (
            <p className="artist-v12-empty">
              Este artista no tiene apariciones registradas en catálogo o en tus escuchas.
            </p>
          ) : (
            <div className="artist-mono-albums-grid">
              {artistAppearances.map((ap) => (
                <article key={`${ap.title}-${ap.artist}`} className="artist-mono-album-card">
                  <div className="artist-mono-album-sleeve-wrap">
                    <div className="artist-mono-album-vinyl" aria-hidden="true" />
                    <AlbumArt coverUrl={ap.cover} title={ap.title} artist={ap.artist} />
                  </div>
                  <strong className="artist-mono-album-title">{ap.title}</strong>
                  <small className="artist-mono-album-year">
                    {ap.artist}
                    {ap.year ? ` · ${ap.year}` : ''}
                  </small>
                </article>
              ))}
            </div>
          )}
        </motion.section>
      )}
      </AnimatePresence>
      </div>
    </motion.div>
  );
}

const ArtistCatalogRow = memo(function ArtistCatalogRow({
  t,
  displayName,
  onPlay,
}: {
  t: {
    id: string;
    rank: number;
    title: string;
    explicit: boolean;
    playsLabel: string;
    durationLabel: string;
    coverUrl?: string;
    artworkFile?: string;
  };
  displayName: string;
  onPlay: () => void;
}) {
  return (
    <div className="artist-song-row artist-v12-track-row" onClick={onPlay}>
      <span className="artist-v12-track-num">{t.rank}</span>
      <TrackArt coverUrl={t.coverUrl} filename={t.artworkFile} title={t.title} artist={displayName} />
      <div className="artist-v12-track-title-wrap">
        <strong className="artist-v12-track-title">{t.title}</strong>
        {t.explicit && <span className="artist-v12-explicit-badge">E</span>}
      </div>
      <span className="artist-v12-track-plays">{t.playsLabel}</span>
      <span className="artist-v12-track-duration">{t.durationLabel}</span>
    </div>
  );
});

const ArtistAvatar = memo(function ArtistAvatar({
  avatar,
  name,
  size = 52,
}: {
  avatar?: string;
  name: string;
  size?: number;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const dynamic = useArtwork(avatar, undefined, name, undefined, 'artist');
  const rawSrc = dynamic || avatar;
  const src =
    !imgFailed && typeof rawSrc === 'string' && rawSrc
      ? rawSrc
          .replace(/100x100bb|250x250bb|400x400bb|600x600bb/g, '1200x1200bb')
          .replace(/250x250-000000-80-0-0|500x500-000000-80-0-0/g, '1000x1000-000000-80-0-0')
      : undefined;
  useEffect(() => {
    setImgFailed(false);
  }, [rawSrc]);
  const isEditorial = size >= 120;
  if (!src) {
    return (
      <div
        aria-label={name}
        style={{
          width: isEditorial ? '100%' : size,
          height: isEditorial ? '100%' : size,
          borderRadius: isEditorial ? 0 : '50%',
          background: 'linear-gradient(145deg, rgba(255,255,255,0.12), rgba(255,255,255,0.03))',
          display: 'grid',
          placeItems: 'center',
          fontWeight: 700,
          fontSize: isEditorial ? 42 : 16,
          letterSpacing: isEditorial ? '0.06em' : undefined,
          color: 'rgba(255,255,255,0.85)',
          flexShrink: 0,
        }}
      >
        {name.slice(0, isEditorial ? 2 : 1).toUpperCase()}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={name}
      loading="lazy"
      decoding="async"
      onError={() => setImgFailed(true)}
      style={{
        width: isEditorial ? '100%' : size,
        height: isEditorial ? '100%' : size,
        borderRadius: isEditorial ? 0 : '50%',
        objectFit: 'cover',
        objectPosition: isEditorial ? 'center 20%' : 'center',
        flexShrink: 0,
      }}
    />
  );
});

const TrackArt = memo(function TrackArt({
  coverUrl,
  filename,
  title,
  artist,
}: {
  coverUrl?: string;
  filename?: string;
  title: string;
  artist?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const dynamicUrl = useArtwork(filename, title, artist, undefined, 'track');
  const src = !imgFailed ? dynamicUrl || coverUrl : undefined;
  useEffect(() => {
    setImgFailed(false);
  }, [dynamicUrl, coverUrl]);
  return (
    <span className="artist-v12-track-art">
      {src ? (
        <img src={src} alt={`Portada de ${title}`} loading="lazy" decoding="async" onError={() => setImgFailed(true)} />
      ) : (
        <span style={{ display: 'grid', placeItems: 'center', width: '100%', height: '100%', background: 'rgba(255,255,255,0.08)', color: '#cbd5e1' }}>♪</span>
      )}
    </span>
  );
});

const AlbumArt = memo(function AlbumArt({
  coverUrl,
  filename,
  title,
  artist,
}: {
  coverUrl?: string;
  filename?: string;
  title: string;
  artist?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const dynamicUrl = useArtwork(filename, undefined, artist, title, 'album');
  const src = !imgFailed ? dynamicUrl || coverUrl : undefined;
  useEffect(() => {
    setImgFailed(false);
  }, [dynamicUrl, coverUrl]);
  return (
    <div className="artist-v12-album-cover">
      {src ? (
        <img src={src} alt={`Portada de ${title}`} loading="lazy" decoding="async" onError={() => setImgFailed(true)} />
      ) : (
        <div style={{ display: 'grid', placeItems: 'center', width: '100%', height: '100%', aspectRatio: '1', background: 'rgba(255,255,255,0.08)', color: '#cbd5e1', fontSize: 28 }}>♫</div>
      )}
    </div>
  );
});
