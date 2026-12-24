import type { Track } from '@/shared/types';
import frankOceanDither from '@/assets/frank-ocean-dither.jpg';

export interface CatalogSong {
  id: string;
  title: string;
  artist: string;
  album: string;
  category: 'Blonde' | 'Channel Orange' | 'nostalgia, ULTRA' | 'Sencillos';
  durationMs: number;
  coverUrl: string;
  accentColor: string;
  quote?: string;
}

export const CATALOG_CATEGORIES = [
  'Todos',
  'Blonde',
  'Channel Orange',
  'nostalgia, ULTRA',
  'Sencillos',
] as const;

export type CatalogCategory = typeof CATALOG_CATEGORIES[number];

export const CATALOG_SONGS: CatalogSong[] = [
  // --- BLONDE (2016) ---
  {
    id: 'aKkXEaoSFlw',
    title: 'Nights',
    artist: 'Frank Ocean',
    album: 'Blonde',
    category: 'Blonde',
    durationMs: 307000,
    coverUrl: 'https://i.ytimg.com/vi/aKkXEaoSFlw/hqdefault.jpg',
    accentColor: '#dca05a',
    quote: 'I thought I saw you somewhere',
  },
  {
    id: '4xZV9WkNHhA',
    title: 'Pink + White',
    artist: 'Frank Ocean',
    album: 'Blonde',
    category: 'Blonde',
    durationMs: 184000,
    coverUrl: 'https://i.ytimg.com/vi/4xZV9WkNHhA/hqdefault.jpg',
    accentColor: '#e89da2',
    quote: 'If the sky is pink and white',
  },
  {
    id: 'hq_Mp8c4B_E',
    title: 'Ivy',
    artist: 'Frank Ocean',
    album: 'Blonde',
    category: 'Blonde',
    durationMs: 249000,
    coverUrl: 'https://i.ytimg.com/vi/hq_Mp8c4B_E/hqdefault.jpg',
    accentColor: '#6e9b82',
    quote: 'I thought that I was dreaming when you said you loved me',
  },
  {
    id: 'wKsMt5YazE0',
    title: 'White Ferrari',
    artist: 'Frank Ocean',
    album: 'Blonde',
    category: 'Blonde',
    durationMs: 248000,
    coverUrl: 'https://i.ytimg.com/vi/wKsMt5YazE0/hqdefault.jpg',
    accentColor: '#e2e8f0',
    quote: 'Bad luck to talk on these rides',
  },
  {
    id: 'k6p54v6H27w',
    title: 'Self Control',
    artist: 'Frank Ocean',
    album: 'Blonde',
    category: 'Blonde',
    durationMs: 249000,
    coverUrl: 'https://i.ytimg.com/vi/k6p54v6H27w/hqdefault.jpg',
    accentColor: '#d4a373',
    quote: 'Keep a place for me, for me',
  },
  {
    id: 'tczOgzJJwOA',
    title: 'Godspeed',
    artist: 'Frank Ocean',
    album: 'Blonde',
    category: 'Blonde',
    durationMs: 177000,
    coverUrl: 'https://i.ytimg.com/vi/tczOgzJJwOA/hqdefault.jpg',
    accentColor: '#fcd34d',
    quote: 'I will always love you how I do',
  },

  // --- CHANNEL ORANGE (2012) ---
  {
    id: 'aWUWC21_HE8',
    title: 'Thinkin Bout You',
    artist: 'Frank Ocean',
    album: 'Channel Orange',
    category: 'Channel Orange',
    durationMs: 200000,
    coverUrl: 'https://i.ytimg.com/vi/aWUWC21_HE8/hqdefault.jpg',
    accentColor: '#eb732d',
    quote: 'A tornado flew around my room before you came',
  },
  {
    id: 'midVwDF2ko8',
    title: 'Pyramids',
    artist: 'Frank Ocean',
    album: 'Channel Orange',
    category: 'Channel Orange',
    durationMs: 592000,
    coverUrl: 'https://i.ytimg.com/vi/midVwDF2ko8/hqdefault.jpg',
    accentColor: '#f59e0b',
    quote: 'Set the jewel at your feet',
  },
  {
    id: 'P7fKBeRUC3g',
    title: 'Lost',
    artist: 'Frank Ocean',
    album: 'Channel Orange',
    category: 'Channel Orange',
    durationMs: 234000,
    coverUrl: 'https://i.ytimg.com/vi/P7fKBeRUC3g/hqdefault.jpg',
    accentColor: '#fb923c',
    quote: 'Lost in the heat of it all',
  },
  {
    id: 'H0c0yo7NXq4',
    title: 'Super Rich Kids',
    artist: 'Frank Ocean',
    album: 'Channel Orange',
    category: 'Channel Orange',
    durationMs: 304000,
    coverUrl: 'https://i.ytimg.com/vi/H0c0yo7NXq4/hqdefault.jpg',
    accentColor: '#ea580c',
    quote: "Too many bottles of this wine we can't pronounce",
  },
  {
    id: 'R1_2K0q4wps',
    title: 'Bad Religion',
    artist: 'Frank Ocean',
    album: 'Channel Orange',
    category: 'Channel Orange',
    durationMs: 175000,
    coverUrl: 'https://i.ytimg.com/vi/R1_2K0q4wps/hqdefault.jpg',
    accentColor: '#dc2626',
    quote: "This unrequited love, to me it's nothing but a one-man cult",
  },

  // --- NOSTALGIA, ULTRA (2011) ---
  {
    id: 'oD1oABXiuqQ',
    title: 'Novacane',
    artist: 'Frank Ocean',
    album: 'nostalgia, ULTRA',
    category: 'nostalgia, ULTRA',
    durationMs: 302000,
    coverUrl: 'https://i.ytimg.com/vi/oD1oABXiuqQ/hqdefault.jpg',
    accentColor: '#f25c27',
    quote: "Can't feel my face, what am I on? Just novacane",
  },
  {
    id: 'u52hdZMzTWw',
    title: 'Swim Good',
    artist: 'Frank Ocean',
    album: 'nostalgia, ULTRA',
    category: 'nostalgia, ULTRA',
    durationMs: 257000,
    coverUrl: 'https://i.ytimg.com/vi/u52hdZMzTWw/hqdefault.jpg',
    accentColor: '#38bdf8',
    quote: "I'm about to drive in the ocean",
  },
  {
    id: 'h7pU3v4Q9-s',
    title: 'Strawberry Swing',
    artist: 'Frank Ocean',
    album: 'nostalgia, ULTRA',
    category: 'nostalgia, ULTRA',
    durationMs: 236000,
    coverUrl: 'https://i.ytimg.com/vi/h7pU3v4Q9-s/hqdefault.jpg',
    accentColor: '#f43f5e',
    quote: 'When we were every part of the star',
  },

  // --- SENCILLOS & HITS ---
  {
    id: 'bHugxNlAbtM',
    title: 'Chanel',
    artist: 'Frank Ocean',
    album: 'Chanel (Single)',
    category: 'Sencillos',
    durationMs: 210000,
    coverUrl: 'https://i.ytimg.com/vi/bHugxNlAbtM/hqdefault.jpg',
    accentColor: '#cbd5e1',
    quote: 'My guy pretty like a girl',
  },
  {
    id: 'pB9H14q7B-4',
    title: 'In My Room',
    artist: 'Frank Ocean',
    album: 'In My Room (Single)',
    category: 'Sencillos',
    durationMs: 133000,
    coverUrl: 'https://i.ytimg.com/vi/pB9H14q7B-4/hqdefault.jpg',
    accentColor: '#a855f7',
    quote: 'No fake love, show me what you got',
  },
  {
    id: 'zX7Xn8f7s2g',
    title: 'DHL',
    artist: 'Frank Ocean',
    album: 'DHL (Single)',
    category: 'Sencillos',
    durationMs: 268000,
    coverUrl: 'https://i.ytimg.com/vi/zX7Xn8f7s2g/hqdefault.jpg',
    accentColor: '#facc15',
    quote: 'Just got a pack coming from the DHL',
  },
];

export function toTrack(song: CatalogSong): Track {
  return {
    id: song.id,
    title: song.title,
    artists: song.artist,
    album: {
      id: song.album.toLowerCase().replace(/\s+/g, '-'),
      title: song.album,
    },
    coverUrl: song.coverUrl,
    durationMs: song.durationMs,
    playCount: 1,
  };
}
