export interface LyricLine {
  timeMs: number;
  text: string;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  coverUrl: string;
  audioUrl: string;
  lyrics: LyricLine[];
  genre: string;
  year: number;
  bitrate?: string;
  isVaulted?: boolean;
}

export function parseLrc(lrcText: string): LyricLine[] {
  const lines = lrcText.split("\n");
  const result: LyricLine[] = [];
  const timeRegex = /\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\](.*)/;

  for (const raw of lines) {
    const match = timeRegex.exec(raw.trim());
    if (match) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      const frac = match[3]
        ? parseInt(match[3].padEnd(3, "0").slice(0, 3), 10)
        : 0;
      const timeMs = minutes * 60000 + seconds * 1000 + frac;
      const text = match[4].trim();
      if (text) {
        result.push({ timeMs, text });
      }
    }
  }

  return result.sort((a, b) => a.timeMs - b.timeMs);
}

export const CATALOGUE: Track[] = [
  {
    id: "track-nights-ocean",
    title: "Nights",
    artist: "Frank Ocean",
    album: "Blonde",
    durationMs: 307000,
    coverUrl:
      "https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=600&auto=format&fit=crop&q=80",
    audioUrl:
      "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4",
    genre: "R&B / Neo Soul",
    year: 2016,
    bitrate: "320 kbps AAC",
    lyrics: parseLrc(`
[00:01.00]Round the city, round the clock
[00:04.20]Everybody needs you
[00:07.50]No, you can't make everybody think like you
[00:11.80]Every night shit, every night shit
[00:17.40]Did you call me from a seance?
[00:21.00]You are from my past life
[00:24.30]Hope you're doing well, bruh
[00:27.50]I been working on my vibe
[00:32.00]Rolling marijuana, that's a cheap vacation
[00:36.50]My everyday shit, every night shit
[00:42.20]All my night, been keeping it together
[00:47.80]New beginnings, wake up in the morning
[00:54.00]Looking for a better day, yeah
[01:00.00]To the left, to the right
[01:06.00]Now and then you miss it, sounds beside you
[01:14.00]Did you call me from a seance?
[01:21.00]Stay on this side of the line
`),
  },
  {
    id: "track-starboy",
    title: "Starboy",
    artist: "The Weeknd ft. Daft Punk",
    album: "Starboy",
    durationMs: 230000,
    coverUrl:
      "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&auto=format&fit=crop&q=80",
    audioUrl:
      "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4",
    genre: "Electropop",
    year: 2016,
    bitrate: "320 kbps FLAC",
    lyrics: parseLrc(`
[00:02.00]I'm tryna put you in the worst mood, ah
[00:06.00]P1 cleaner than your church shoes, ah
[00:10.50]Milli point two just to hurt you, ah
[00:15.00]All red Lamb' just to tease you, ah
[00:19.80]None of these toys on lease too, ah
[00:24.00]Made your whole year in a week too, yah
[00:28.50]Main bitch out your league too, ah
[00:33.00]Side bitch out of your league too, ah
[00:37.20]Look what you've done
[00:41.50]I'm a motherfuckin' starboy
[00:46.00]Look what you've done
[00:50.00]I'm a motherfuckin' starboy
`),
  },
  {
    id: "track-brent-gravity",
    title: "Gravity",
    artist: "Brent Faiyaz & DJ Dahi ft. Tyler, The Creator",
    album: "Wasteland",
    durationMs: 214000,
    coverUrl:
      "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=600&auto=format&fit=crop&q=80",
    audioUrl:
      "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
    genre: "Contemporary R&B",
    year: 2021,
    bitrate: "320 kbps AAC",
    lyrics: parseLrc(`
[00:03.00]I'm on and on, I'm out of here
[00:07.50]You know I hold you down
[00:11.80]She said, "You're constantly moving"
[00:15.50]Gravity keeps pulling me back
[00:20.00]Just be here when I come through
[00:25.00]You're the only one who really gets it
[00:31.00]All these voices in my head turn to whisper
[00:37.00]When the beat drops slow
`),
  },
  {
    id: "track-kendrick-dna",
    title: "DNA.",
    artist: "Kendrick Lamar",
    album: "DAMN.",
    durationMs: 185000,
    coverUrl:
      "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=600&auto=format&fit=crop&q=80",
    audioUrl:
      "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4",
    genre: "Hip Hop",
    year: 2017,
    bitrate: "320 kbps Hi-Res",
    lyrics: parseLrc(`
[00:01.00]I got, I got, I got, I got
[00:03.00]Loyalty, got royalty inside my DNA
[00:06.50]Cocaine quarter piece, got war and peace inside my DNA
[00:11.00]I got power, poison, pain and joy inside my DNA
[00:15.50]I got hustle though, ambition, flow, inside my DNA
[00:20.00]I was born like this, since one like this, immaculate conception
[00:24.50]I transform like this, perform like this, Was Yeshua's new weapon
[00:30.00]I don't contemplate, I meditate, then take your fucking precinct
[00:35.00]Tell me something, you motherfuckers can't tell me nothing
`),
  },
  {
    id: "track-arctic-505",
    title: "505",
    artist: "Arctic Monkeys",
    album: "Favourite Worst Nightmare",
    durationMs: 253000,
    coverUrl:
      "https://images.unsplash.com/photo-1498038432885-c6f3f1b912ee?w=600&auto=format&fit=crop&q=80",
    audioUrl:
      "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4",
    genre: "Indie Rock",
    year: 2007,
    bitrate: "320 kbps Master",
    lyrics: parseLrc(`
[00:10.00]I'm going back to 505
[00:17.50]If it's a seven hour flight or a forty-five minute drive
[00:26.00]In my imagination, you're waitin' lyin' on your side
[00:35.00]With your hands between your thighs
[00:44.00]Stop and wait a sec
[00:48.00]When you look at me like that, my darlin', what did you expect?
[00:58.00]I'd probably still adore you with your hands around my neck
[01:07.00]Or I did last time I checked
[01:16.00]Not shy of a spark
[01:21.00]A knife twists at the thought that I should fall short of the mark
`),
  },
  {
    id: "track-rosalia-saoko",
    title: "SAOKO",
    artist: "ROSALÍA",
    album: "MOTOMAMI",
    durationMs: 137000,
    coverUrl:
      "https://images.unsplash.com/photo-1518609878373-06d740f60d8b?w=600&auto=format&fit=crop&q=80",
    audioUrl:
      "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyBlazes.mp4",
    genre: "Experimental Latin",
    year: 2022,
    bitrate: "320 kbps Lossless",
    lyrics: parseLrc(`
[00:01.00]¡Chica, qué dices!
[00:03.00]Saoko, papi, saoko
[00:05.50]Saoko, papi, saoko
[00:08.00]Cuando el caballo entra a Troya, tú te confías y yo te quito la joya
[00:12.50]Soy muy mía, yo me transformo
[00:15.00]Una mariposa, yo me transformo
[00:17.50]Rainbow y las olas, yo me transformo
[00:20.00]Estrella de mar, yo me transformo
[00:23.00]Pasado y futuro, yo me transformo
[00:26.00]Sé quién soy y a dónde voy, ya nunca se me olvida
`),
  },
  {
    id: "track-pink-floyd-time",
    title: "Time",
    artist: "Pink Floyd",
    album: "The Dark Side of the Moon",
    durationMs: 413000,
    coverUrl:
      "https://images.unsplash.com/photo-1509114397022-ed747cca3f65?w=600&auto=format&fit=crop&q=80",
    audioUrl:
      "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4",
    genre: "Progressive Rock",
    year: 1973,
    bitrate: "DSD Hi-Res Master",
    lyrics: parseLrc(`
[00:20.00]Ticking away the moments that make up a dull day
[00:28.00]Fritter and waste the hours in an offhand way
[00:36.00]Kicking around on a piece of ground in your hometown
[00:44.00]Waiting for someone or something to show you the way
[00:52.00]Tired of lying in the sunshine, staying home to watch the rain
[01:00.00]You are young and life is long, and there is time to kill today
[01:08.00]And then one day you find ten years have got behind you
[01:16.00]No one told you when to run, you missed the starting gun
`),
  },
];

export function searchCatalogue(query: string): Track[] {
  const q = query.trim().toLowerCase();
  if (!q) return CATALOGUE;
  return CATALOGUE.filter(
    (t) =>
      t.title.toLowerCase().includes(q) ||
      t.artist.toLowerCase().includes(q) ||
      t.album.toLowerCase().includes(q) ||
      t.genre.toLowerCase().includes(q),
  );
}
