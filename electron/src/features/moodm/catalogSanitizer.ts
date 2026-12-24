import type { ListeningSession } from './state';

const NON_MUSIC_BRAND_PATTERNS: RegExp[] = [
  /^(spotify|youtube|youtube music|apple music|amazon music|deezer|tidal)$/i,
  /^(telcel|movistar|at&t|att|izzi|totalplay|megacable)$/i,
  /^(mattel|airbnb|bbva|bbva m[eé]xico|banamex|citibanamex|santander|banorte|hsbc|nu m[eé]xico)$/i,
  /^(nike|adidas|puma|h&m|zara|bershka|pull\s*&\s*bear|shein)$/i,
  /^(starbucks|mcdonald'?s|burger king|kfc|domino'?s|coca[\s-]?cola|pepsi)$/i,
  /^(mercado\s*libre|mercadopago|amazon|coppel|liverpool|walmart|oxxo|uber|uber\s*eats|didi|rappi)$/i,
  /^(instituto nacional electoral|ine|gobierno de m[eé]xico|imss|sat)$/i,
  /^(advertisement|anuncio|publicidad|sponsored|patrocinado|audio ad)$/i,
];

const PROMO_TITLE_PATTERNS: RegExp[] = [
  /^descubre con qu[eé] te obsesionaste/i,
  /^enjoy the next \d+ minutes/i,
  /^disfruta los pr[oó]ximos \d+ minutos/i,
  /^gracias por escuchar spotify/i,
  /^thanks for listening to spotify/i,
  /^(advertisement|anuncio publicitario|espacio publicitario|spotify wrapped promo)$/i,
];

const PHONE_LIKE_ARTIST_RE = /^\+?[\d\s\-().]{7,}$/;

export function cleanPrimaryArtist(raw?: string | null): string {
  if (!raw) return '';
  return raw.split(/\s+[—–]\s+/)[0].trim();
}

export function isNonMusicArtistName(rawArtist?: string | null): boolean {
  const clean = cleanPrimaryArtist(rawArtist);
  if (!clean) return true;
  if (PHONE_LIKE_ARTIST_RE.test(clean)) return true;
  return NON_MUSIC_BRAND_PATTERNS.some((re) => re.test(clean));
}

export function isPromotionalOrNonMusicSession(session?: Partial<ListeningSession> | null): boolean {
  if (!session) return true;
  const title = (session.Title || '').trim();
  const artist = cleanPrimaryArtist(session.Artist);
  if (!title) return true;
  if (PROMO_TITLE_PATTERNS.some((re) => re.test(title))) return true;
  if (artist && isNonMusicArtistName(artist)) {
    // Allow real songs where artist might accidentally be missing, except explicit ad brands/Spotify clips
    return true;
  }
  return false;
}

const EDITION_SUFFIX_RE =
  /\s*(?:[\(\[\-–—]\s*(?:deluxe(?:\s+edition|\s+version)?|expanded(?:\s+edition|\s+version)?|standard(?:\s+edition|\s+version)?|special\s+edition|collector'?s\s+edition|anniversary\s+edition|bonus\s+track\s+version|remastered(?:\s+\d{4})?|explicit\s+version|clean\s+version|edici[oó]n\s+deluxe)\s*[\)\]]?)\s*$/i;

export function normalizeAlbumBaseTitle(rawAlbum?: string | null): string {
  if (!rawAlbum) return '';
  let cleaned = rawAlbum.trim().replace(/\s+/g, ' ');
  // Strip repeated edition suffixes like "(Deluxe Version)" vs "(Deluxe Edition)"
  let prev = '';
  while (cleaned && cleaned !== prev) {
    prev = cleaned;
    cleaned = cleaned.replace(EDITION_SUFFIX_RE, '').trim();
  }
  return cleaned || rawAlbum.trim();
}

export function normalizeAlbumCanonicalKey(rawArtist?: string | null, rawAlbum?: string | null): string {
  const artist = cleanPrimaryArtist(rawArtist)
    .toLowerCase()
    .replace(/\.\s+/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
  const baseAlbum = normalizeAlbumBaseTitle(rawAlbum)
    .toLowerCase()
    .replace(/\.\s+/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
  if (!baseAlbum) return '';
  return `${artist}\u001f${baseAlbum}`;
}

export function choosePreferredAlbumTitle(existingTitle: string, candidateTitle: string): string {
  const a = existingTitle.trim();
  const b = candidateTitle.trim();
  if (!a) return b;
  if (!b) return a;
  const aBase = normalizeAlbumBaseTitle(a);
  const bBase = normalizeAlbumBaseTitle(b);
  // Prefer cleaner base title without redundant "(Deluxe Version)"/"(Deluxe Edition)" suffix
  const aHasSuffix = a.length > aBase.length;
  const bHasSuffix = b.length > bBase.length;
  if (aHasSuffix && !bHasSuffix) return b;
  if (!aHasSuffix && bHasSuffix) return a;
  // Prefer canonical stylized uppercase when one is uppercase acronym/stylized (e.g. TESTING, LIVE.LOVE.A$AP)
  if (b === b.toUpperCase() && a !== a.toUpperCase() && b.length <= 24) return b;
  return a;
}

export function getSpanishGreeting(
  date: Date = new Date(),
  locale: string = 'es',
): string {
  const hour = date.getHours();
  const bucket: 'morning' | 'afternoon' | 'night' =
    hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 19 ? 'afternoon' : 'night';
  const lang = (locale || 'es').slice(0, 2).toLowerCase();
  const table: Record<string, { morning: string; afternoon: string; night: string }> = {
    es: { morning: 'Buenos días', afternoon: 'Buenas tardes', night: 'Buenas noches' },
    en: { morning: 'Good morning', afternoon: 'Good afternoon', night: 'Good evening' },
    pt: { morning: 'Bom dia', afternoon: 'Boa tarde', night: 'Boa noite' },
    it: { morning: 'Buongiorno', afternoon: 'Buon pomeriggio', night: 'Buonasera' },
    fr: { morning: 'Bonjour', afternoon: 'Bon après-midi', night: 'Bonsoir' },
    de: { morning: 'Guten Morgen', afternoon: 'Guten Tag', night: 'Guten Abend' },
    ko: { morning: '좋은 아침입니다', afternoon: '좋은 오후입니다', night: '좋은 밤입니다' },
    ja: { morning: 'おはようございます', afternoon: 'こんにちは', night: 'こんばんは' },
  };
  return (table[lang] ?? table.es)[bucket];
}

export function formatCountWithUnit(
  value: number | string,
  singular: string,
  plural: string = `${singular}s`,
): string {
  const num = typeof value === 'number' ? value : Number(value);
  const formatted =
    typeof value === 'number' && Number.isFinite(value)
      ? Number.isInteger(value)
        ? value.toLocaleString('es-MX')
        : value.toFixed(1)
      : String(value).trim();
  const label = num === 1 ? singular : plural;
  return `${formatted} ${label}`;
}

export function sessionsToCsvWithBom(sessions: ListeningSession[]): string {
  const escapeCsv = (val: unknown): string => {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'Id',
    'StartedAt',
    'EndedAt',
    'Title',
    'Artist',
    'Album',
    'Source',
    'ListenedMs',
    'DurationMs',
    'Completed',
    'Excluded',
  ];
  const lines = [headers.join(',')];
  for (const s of sessions) {
    if (!s) continue;
    lines.push(
      [
        s.Id,
        s.StartedAt,
        s.EndedAt || '',
        s.Title,
        cleanPrimaryArtist(s.Artist),
        s.Album || '',
        s.Source || '',
        Math.round(s.ListenedMs || 0),
        Math.round(s.DurationMs || 0),
        Boolean(s.Completed),
        Boolean(s.Excluded),
      ]
        .map(escapeCsv)
        .join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}
