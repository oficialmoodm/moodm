import asapRockyPortrait from '@/assets/asap-rocky-login.jpg';

export type RGB = readonly [number, number, number];

export interface TrackPreset {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  quote?: string;
  audioPreviewUrl?: string;
}

export interface AlbumTheme {
  id: string;
  name: string;
  artist: string;
  year: string;
  primaryColor: RGB;
  secondaryColor: RGB;
  accentHex: string;
  smokeTintHex: string;
  borderHex: string;
  badge: string;
  coverImage?: string;
  tracks: TrackPreset[];
  quote: {
    text: string;
    source: string;
  };
}

export const ALBUM_THEMES: AlbumTheme[] = [
  {
    id: 'long-live-asap',
    name: 'LONG.LIVE.A$AP',
    artist: 'A$AP Rocky',
    year: '2013',
    primaryColor: [132, 28, 38],
    secondaryColor: [16, 16, 18],
    accentHex: '#b63a46',
    smokeTintHex: 'rgba(132, 28, 38, 0.24)',
    borderHex: 'rgba(182, 58, 70, 0.42)',
    badge: 'LONG.LIVE',
    coverImage: asapRockyPortrait,
    quote: {
      text: 'A mood is a place you can return to.',
      source: 'ARCHIVE 01',
    },
    tracks: [
      { id: 'asap-goldie', title: 'Goldie', artist: 'A$AP Rocky', album: 'LONG.LIVE.A$AP', durationMs: 192000, quote: 'Moodm archive: chapter one.' },
      { id: 'asap-wild-for-the-night', title: 'Wild for the Night', artist: 'A$AP Rocky', album: 'LONG.LIVE.A$AP', durationMs: 209000, quote: 'Keep the night in context.' },
      { id: 'asap-fashion-killa', title: 'Fashion Killa', artist: 'A$AP Rocky', album: 'LONG.LIVE.A$AP', durationMs: 240000, quote: 'Sound, image, memory.' },
      { id: 'asap-peso', title: 'Peso', artist: 'A$AP Rocky', album: 'LONG.LIVE.A$AP', durationMs: 170000, quote: 'Every listen leaves a trace.' },
    ],
  },
  {
    id: 'at-long-last-asap',
    name: 'AT.LONG.LAST.A$AP',
    artist: 'A$AP Rocky',
    year: '2015',
    primaryColor: [50, 58, 34],
    secondaryColor: [105, 44, 57],
    accentHex: '#a36a76',
    smokeTintHex: 'rgba(105, 44, 57, 0.20)',
    borderHex: 'rgba(163, 106, 118, 0.42)',
    badge: 'ALLA',
    coverImage: asapRockyPortrait,
    quote: {
      text: 'The collection keeps moving after the song ends.',
      source: 'ARCHIVE 02',
    },
    tracks: [
      { id: 'asap-lsd', title: 'L$D', artist: 'A$AP Rocky', album: 'AT.LONG.LAST.A$AP', durationMs: 238000, quote: 'A different colour for each memory.' },
      { id: 'asap-everyday', title: 'Everyday', artist: 'A$AP Rocky', album: 'AT.LONG.LAST.A$AP', durationMs: 261000, quote: 'Your listening history, kept close.' },
      { id: 'asap-jukebox-joints', title: 'Jukebox Joints', artist: 'A$AP Rocky', album: 'AT.LONG.LAST.A$AP', durationMs: 322000, quote: 'A record is never just data.' },
      { id: 'asap-electric-body', title: 'Electric Body', artist: 'A$AP Rocky', album: 'AT.LONG.LAST.A$AP', durationMs: 255000, quote: 'Find the signal in the noise.' },
    ],
  },
  {
    id: 'testing',
    name: 'TESTING',
    artist: 'A$AP Rocky',
    year: '2018',
    primaryColor: [74, 76, 78],
    secondaryColor: [148, 108, 100],
    accentHex: '#c49d94',
    smokeTintHex: 'rgba(148, 108, 100, 0.20)',
    borderHex: 'rgba(196, 157, 148, 0.42)',
    badge: 'TESTING',
    coverImage: asapRockyPortrait,
    quote: {
      text: 'Make a listening space that feels like yours.',
      source: 'ARCHIVE 03',
    },
    tracks: [
      { id: 'asap-praise-the-lord', title: 'Praise the Lord', artist: 'A$AP Rocky', album: 'TESTING', durationMs: 205000, quote: 'The room changes with the record.' },
      { id: 'asap-tons-of-guns', title: 'Tony Tone', artist: 'A$AP Rocky', album: 'TESTING', durationMs: 168000, quote: 'Save the chapter, not just the stream.' },
      { id: 'asap-purity', title: 'Purity', artist: 'A$AP Rocky', album: 'TESTING', durationMs: 262000, quote: 'Slow down, and let the details land.' },
      { id: 'asap-gunz-n-butter', title: 'Gunz N Butter', artist: 'A$AP Rocky', album: 'TESTING', durationMs: 214000, quote: 'The pulse belongs to the listener.' },
    ],
  },
  {
    id: 'live',
    name: 'Detección en vivo',
    artist: 'Spotify y Windows',
    year: 'Auto',
    primaryColor: [120, 175, 230],
    secondaryColor: [160, 130, 210],
    accentHex: '#78afe6',
    smokeTintHex: 'rgba(120, 175, 230, 0.20)',
    borderHex: 'rgba(120, 175, 230, 0.45)',
    badge: 'EN VIVO',
    quote: {
      text: 'Tu música, con contexto.',
      source: 'MOODM',
    },
    tracks: [],
  },
];

const STORAGE_KEY = 'moodm_selected_album';

export function getSelectedAlbumId(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) || 'long-live-asap';
  } catch {
    return 'long-live-asap';
  }
}

export function setSelectedAlbumId(id: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, id);
    window.dispatchEvent(new CustomEvent('moodm:album-changed', { detail: { albumId: id } }));
  } catch {}
}

export function getAlbumById(id: string): AlbumTheme {
  return ALBUM_THEMES.find(a => a.id === id) || ALBUM_THEMES[0];
}
