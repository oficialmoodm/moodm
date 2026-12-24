export type LyricsLookupReason = 'ok' | 'not_found' | 'network' | 'invalid';
export type LyricsSyncSource = 'lrclib-word' | 'lrclib' | 'netease-yrc' | 'netease-lrc' | 'textyl';

export type Lyrics = {
  syncedLyrics: string | null;
  plainLyrics: string | null;
  instrumental: boolean;
  reason?: LyricsLookupReason;
  source?: LyricsSyncSource;
  autoOffsetAppliedMs?: number;
};

type Candidate = {
  trackName?: unknown;
  artistName?: unknown;
  albumName?: unknown;
  duration?: unknown;
  syncedLyrics?: unknown;
  plainLyrics?: unknown;
  instrumental?: unknown;
};

type CachedLyricsEntry = {
  result: Lyrics;
  expiresAt: number;
};

const NOT_FOUND_TTL_MS = 6 * 60 * 60_000;
const NETWORK_ERROR_TTL_MS = 2 * 60_000;
const MAX_LYRICS_CACHE_ENTRIES = 300;

const lyricsMemoryCache = new Map<string, CachedLyricsEntry>();
const pendingLyrics = new Map<string, Promise<Lyrics>>();

function setLyricsCacheEntry(key: string, entry: CachedLyricsEntry): void {
  const now = Date.now();
  if (lyricsMemoryCache.has(key)) {
    lyricsMemoryCache.delete(key);
  } else if (lyricsMemoryCache.size >= MAX_LYRICS_CACHE_ENTRIES) {
    for (const [k, existing] of lyricsMemoryCache) {
      if (now >= existing.expiresAt) {
        lyricsMemoryCache.delete(k);
      }
    }
    while (lyricsMemoryCache.size >= MAX_LYRICS_CACHE_ENTRIES) {
      const oldest = lyricsMemoryCache.keys().next().value;
      if (!oldest) break;
      lyricsMemoryCache.delete(oldest);
    }
  }
  lyricsMemoryCache.set(key, entry);
}

let resolvedUserAgent: string | null = null;
async function getUserAgent(): Promise<string> {
  if (resolvedUserAgent) return resolvedUserAgent;
  if (process.versions?.electron) {
    try {
      const mod = await import('electron');
      const version = mod?.app?.getVersion?.();
      if (version) {
        resolvedUserAgent = `Moodm/${version} (Windows Studio Edition)`;
        return resolvedUserAgent;
      }
    } catch {}
  }
  const fallback = process.env.npm_package_version || '15.0.4';
  resolvedUserAgent = `Moodm/${fallback} (Windows Studio Edition)`;
  return resolvedUserAgent;
}

export function clearMoodmLyricsCacheForTests(): void {
  lyricsMemoryCache.clear();
  pendingLyrics.clear();
  resolvedUserAgent = null;
}

export function cleanTitle(value: string): string {
  return value
    .replace(
      /\s*[([](?:feat\.?|ft\.?|featuring|prod\.?|with|con|remaster(?:ed)?|official\s*(?:music\s*)?(?:video|audio|lyric\s*video)?|video\s*oficial|audio\s*oficial|explicit|clean|live|en\s*vivo|visualizer|bonus\s*track)[^)\]]*[)\]]/gi,
      '',
    )
    .replace(
      /\s+-\s+(?:remaster(?:ed)?|bonus\s*track|single(?:\s*version)?|official\s*(?:video|audio)|live|en\s*vivo)\b.*$/i,
      '',
    )
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanArtist(value: string): string {
  const withoutAlbum = value.split(/\s+[—–]\s+/)[0].trim();
  return withoutAlbum
    .replace(/\s*[([](?:feat\.?|ft\.?|featuring|with)[^)\]]*[)\]]/gi, '')
    .trim();
}

export function extractPrimaryArtist(value: string): string {
  const cleaned = cleanArtist(value);
  return (
    cleaned
      .split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bfeaturing\b|\bx\b|\by\b|\band\b|\/|;)\s*/i)[0]
      .trim() || cleaned
  );
}

const normalize = (value: string): string =>
  value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const tokenize = (value: string): string[] =>
  normalize(value)
    .split(' ')
    .filter((token) => token.length > 0);

function tokenOverlapRatio(a: string, b: string): number {
  const tokensA = tokenize(a);
  const tokensB = tokenize(b);
  if (!tokensA.length || !tokensB.length) return 0;
  const setB = new Set(tokensB);
  let matches = 0;
  for (const t of tokensA) {
    if (
      setB.has(t) ||
      [...setB].some(
        (bt) => bt.length >= 3 && t.length >= 3 && (bt.includes(t) || t.includes(bt)),
      )
    ) {
      matches++;
    }
  }
  return matches / Math.min(tokensA.length, tokensB.length);
}

function hasWordLevelTimestamps(lrc: string): boolean {
  return /<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/.test(lrc);
}

function formatLrcTimestamp(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const totalSec = Math.floor(clamped / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  const hundredths = Math.floor((clamped % 1000) / 10);
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

/**
 * Si la duración del candidato LRC difiere de la pista real por un corte/intro de edición
 * (ej. versión radio vs videoclip, entre 700 ms y 5000 ms) y el último verso confirma el mismo
 * desplazamiento, corrige automáticamente todos los timestamps para evitar que toda la canción
 * vaya atrasada o adelantada.
 */
export function autoAlignLrcIntroOffset(
  syncedLyrics: string,
  candidateDurationSec: number | undefined,
  targetDurationMs: number,
): { syncedLyrics: string; appliedOffsetMs: number } {
  if (
    !syncedLyrics ||
    !targetDurationMs ||
    targetDurationMs < 30_000 ||
    typeof candidateDurationSec !== 'number' ||
    !Number.isFinite(candidateDurationSec) ||
    candidateDurationSec <= 0
  ) {
    return { syncedLyrics, appliedOffsetMs: 0 };
  }

  const candidateDurationMs = Math.round(candidateDurationSec * 1000);
  const deltaMs = targetDurationMs - candidateDurationMs;
  if (Math.abs(deltaMs) < 750 || Math.abs(deltaMs) > 5000) {
    return { syncedLyrics, appliedOffsetMs: 0 };
  }

  const lineMatches = [...syncedLyrics.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
  if (lineMatches.length < 5) {
    return { syncedLyrics, appliedOffsetMs: 0 };
  }

  const parseMatchMs = (m: RegExpMatchArray): number => {
    const min = Number(m[1]);
    const sec = Number(m[2]);
    const fracRaw = m[3] || '0';
    const fracMs =
      fracRaw.length === 1
        ? Number(fracRaw) * 100
        : fracRaw.length === 2
          ? Number(fracRaw) * 10
          : Number(fracRaw.slice(0, 3));
    return min * 60_000 + sec * 1000 + fracMs;
  };

  const firstMs = parseMatchMs(lineMatches[0]);
  const lastMs = parseMatchMs(lineMatches[lineMatches.length - 1]);

  // Solo desplazar si el primer verso no queda negativo y el último verso no rebasa la duración real
  if (firstMs + deltaMs < 100 || lastMs + deltaMs > targetDurationMs - 500) {
    return { syncedLyrics, appliedOffsetMs: 0 };
  }

  const shifted = syncedLyrics
    .replace(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g, (full, m1, m2, m3) => {
      const origMs = parseMatchMs([full, m1, m2, m3] as unknown as RegExpMatchArray);
      return `[${formatLrcTimestamp(origMs + deltaMs)}]`;
    })
    .replace(/<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g, (full, m1, m2, m3) => {
      const origMs = parseMatchMs([full, m1, m2, m3] as unknown as RegExpMatchArray);
      return `<${formatLrcTimestamp(origMs + deltaMs)}>`;
    });

  return { syncedLyrics: shifted, appliedOffsetMs: deltaMs };
}

/**
 * Convierte el formato YRC palabra por palabra de NetEase Cloud Music:
 * `[12450,3200](12450,400,0)Hello (12850,500,0)world`
 * al formato Enhanced LRC compatible con el parser de Moodm:
 * `[00:12.45]<00:12.45>Hello <00:12.85>world`
 */
export function convertNeteaseYrcToEnhancedLrc(yrc: string): string | null {
  if (!yrc || !yrc.trim()) return null;
  const outLines: string[] = [];

  for (const rawLine of yrc.split(/\r?\n/)) {
    const lineMatch = rawLine.match(/^\[(\d+),(\d+)\](.+)$/);
    if (!lineMatch) continue;
    const lineStartMs = Number(lineMatch[1]);
    const body = lineMatch[3];
    const wordMatches = [...body.matchAll(/\((\d+),(\d+),\d+\)([^\n(]*)/g)];
    if (wordMatches.length === 0) continue;

    let lineBuilder = `[${formatLrcTimestamp(lineStartMs)}]`;
    for (const wm of wordMatches) {
      const wStartMs = Number(wm[1]);
      const wText = wm[3];
      if (!wText) continue;
      lineBuilder += `<${formatLrcTimestamp(wStartMs)}>${wText}`;
    }
    outLines.push(lineBuilder);
  }

  return outLines.length >= 3 ? outLines.join('\n') : null;
}

function toLyrics(item: Candidate, targetDurationMs = 0): Lyrics {
  const rawSynced =
    typeof item.syncedLyrics === 'string' && item.syncedLyrics.trim()
      ? item.syncedLyrics
      : null;
  const candDurationSec =
    typeof item.duration === 'number' && Number.isFinite(item.duration)
      ? item.duration
      : undefined;

  const aligned = rawSynced
    ? autoAlignLrcIntroOffset(rawSynced, candDurationSec, targetDurationMs)
    : { syncedLyrics: null, appliedOffsetMs: 0 };

  return {
    syncedLyrics: aligned.syncedLyrics,
    plainLyrics:
      typeof item.plainLyrics === 'string' && item.plainLyrics.trim()
        ? item.plainLyrics
        : null,
    instrumental: item.instrumental === true,
    reason: 'ok',
    ...(aligned.appliedOffsetMs !== 0
      ? { autoOffsetAppliedMs: aligned.appliedOffsetMs }
      : {}),
  };
}

function emptyLyricsResult(reason: Exclude<LyricsLookupReason, 'ok'>): Lyrics {
  return {
    syncedLyrics: null,
    plainLyrics: null,
    instrumental: false,
    reason,
  };
}

function hasUsableLyrics(item: Candidate): boolean {
  return (
    (typeof item.syncedLyrics === 'string' && item.syncedLyrics.trim().length > 0) ||
    (typeof item.plainLyrics === 'string' && item.plainLyrics.trim().length > 0) ||
    item.instrumental === true
  );
}

function scoreCandidate(
  item: Candidate,
  targetTitle: string,
  fullArtist: string,
  primaryArtist: string,
  durationMs: number,
): number {
  if (!item || typeof item.trackName !== 'string' || typeof item.artistName !== 'string')
    return -1;
  if (!hasUsableLyrics(item)) return -1;

  const candTitle = cleanTitle(item.trackName);
  const normCandTitle = normalize(candTitle);
  const normTargetTitle = normalize(targetTitle);
  const normRawTrack = normalize(item.trackName);

  let titleScore = 0;
  if (normCandTitle === normTargetTitle || normRawTrack === normTargetTitle) {
    titleScore = 60;
  } else if (
    normCandTitle.includes(normTargetTitle) ||
    normTargetTitle.includes(normCandTitle)
  ) {
    titleScore = 48;
  } else {
    const ratio = tokenOverlapRatio(candTitle, targetTitle);
    if (ratio >= 0.75) titleScore = 42;
    else if (ratio >= 0.5) titleScore = 25;
    else return -1;
  }

  const normCandArtist = normalize(item.artistName);
  const normFullArtist = normalize(fullArtist);
  const normPrimaryArtist = normalize(primaryArtist);

  let artistScore = 0;
  if (!normFullArtist) {
    artistScore = 15;
  } else if (normCandArtist === normFullArtist || normCandArtist === normPrimaryArtist) {
    artistScore = 40;
  } else if (
    normCandArtist.includes(normPrimaryArtist) ||
    normPrimaryArtist.includes(normCandArtist) ||
    normFullArtist.includes(normCandArtist) ||
    normCandArtist.includes(normFullArtist)
  ) {
    artistScore = 34;
  } else {
    const artRatio = Math.max(
      tokenOverlapRatio(item.artistName, fullArtist),
      tokenOverlapRatio(item.artistName, primaryArtist),
    );
    if (artRatio >= 0.5) artistScore = 26;
    else if (artRatio > 0) artistScore = 14;
    else return -1;
  }

  const syncedStr =
    typeof item.syncedLyrics === 'string' ? item.syncedLyrics.trim() : '';
  const syncBonus = syncedStr.length > 0 ? (hasWordLevelTimestamps(syncedStr) ? 45 : 30) : 0;

  let durationBonus = 0;
  if (durationMs > 0 && typeof item.duration === 'number' && Number.isFinite(item.duration)) {
    const diffSec = Math.abs(item.duration - durationMs / 1000);
    if (diffSec <= 2) durationBonus = 22;
    else if (diffSec <= 4) durationBonus = 16;
    else if (diffSec <= 8) durationBonus = 10;
    else if (diffSec <= 20) durationBonus = 4;
    else if (diffSec > 60) durationBonus = -12;
  }

  return titleScore + artistScore + syncBonus + durationBonus;
}

/**
 * Proveedor secundario 1: NetEase Cloud Music (soporta YRC palabra por palabra + LRC en milisegundos).
 */
async function fetchNeteaseSyncedLyrics(
  cleanedTitle: string,
  cleanedArtist: string,
  primaryArtist: string,
  safeDurationMs: number,
  request: (url: URL, init?: RequestInit) => Promise<Response | null>,
): Promise<Lyrics | null> {
  try {
    const searchUrl = new URL('https://music.163.com/api/search/get/web');
    searchUrl.searchParams.set('s', `${cleanedTitle} ${primaryArtist}`.trim());
    searchUrl.searchParams.set('type', '1');
    searchUrl.searchParams.set('limit', '6');

    const searchRes = await request(searchUrl, {
      headers: { Referer: 'https://music.163.com' },
    });
    if (!searchRes || !searchRes.ok) return null;

    const searchJson = (await searchRes.json()) as any;
    const songs: any[] = Array.isArray(searchJson?.result?.songs)
      ? searchJson.result.songs
      : [];
    if (songs.length === 0) return null;

    let bestSongId: number | null = null;
    let bestSongScore = -1;
    let bestSongDurationSec: number | undefined;

    for (const song of songs) {
      if (!song?.id || typeof song?.name !== 'string') continue;
      const artistNames = Array.isArray(song.artists)
        ? song.artists.map((a: any) => a?.name).filter(Boolean).join(', ')
        : '';
      const durSec =
        typeof song.duration === 'number' && song.duration > 0
          ? song.duration / 1000
          : undefined;
      const fakeCand: Candidate = {
        trackName: song.name,
        artistName: artistNames,
        duration: durSec,
        syncedLyrics: '[00:01.00]probe',
      };
      const sc = scoreCandidate(
        fakeCand,
        cleanedTitle,
        cleanedArtist,
        primaryArtist,
        safeDurationMs,
      );
      if (sc > bestSongScore) {
        bestSongScore = sc;
        bestSongId = Number(song.id);
        bestSongDurationSec = durSec;
      }
    }

    if (!bestSongId || bestSongScore < 65) return null;

    const lyricUrl = new URL('https://music.163.com/api/song/lyric');
    lyricUrl.searchParams.set('id', String(bestSongId));
    lyricUrl.searchParams.set('lv', '1');
    lyricUrl.searchParams.set('yv', '1');
    lyricUrl.searchParams.set('tv', '-1');

    const lyricRes = await request(lyricUrl, {
      headers: { Referer: 'https://music.163.com' },
    });
    if (!lyricRes || !lyricRes.ok) return null;

    const lyricJson = (await lyricRes.json()) as any;
    const yrcRaw = typeof lyricJson?.yrc?.lyric === 'string' ? lyricJson.yrc.lyric : '';
    const lrcRaw = typeof lyricJson?.lrc?.lyric === 'string' ? lyricJson.lrc.lyric : '';

    const enhancedFromYrc = yrcRaw ? convertNeteaseYrcToEnhancedLrc(yrcRaw) : null;
    if (enhancedFromYrc) {
      const aligned = autoAlignLrcIntroOffset(
        enhancedFromYrc,
        bestSongDurationSec,
        safeDurationMs,
      );
      return {
        syncedLyrics: aligned.syncedLyrics,
        plainLyrics: null,
        instrumental: false,
        reason: 'ok',
        source: 'netease-yrc',
        ...(aligned.appliedOffsetMs !== 0
          ? { autoOffsetAppliedMs: aligned.appliedOffsetMs }
          : {}),
      };
    }

    if (lrcRaw && /\[\d{1,3}:\d{2}/.test(lrcRaw)) {
      const aligned = autoAlignLrcIntroOffset(lrcRaw, bestSongDurationSec, safeDurationMs);
      return {
        syncedLyrics: aligned.syncedLyrics,
        plainLyrics: null,
        instrumental: false,
        reason: 'ok',
        source: 'netease-lrc',
        ...(aligned.appliedOffsetMs !== 0
          ? { autoOffsetAppliedMs: aligned.appliedOffsetMs }
          : {}),
      };
    }
  } catch {}
  return null;
}

/**
 * Proveedor secundario 2: Textyl Synced Lyrics API (devuelve marcas de tiempo por verso en JSON).
 */
async function fetchTextylSyncedLyrics(
  cleanedTitle: string,
  primaryArtist: string,
  request: (url: URL, init?: RequestInit) => Promise<Response | null>,
): Promise<Lyrics | null> {
  if (!primaryArtist) return null;
  try {
    const url = new URL('https://api.textyl.co/api/lyrics');
    url.searchParams.set('q', `${primaryArtist} ${cleanedTitle}`.trim());
    const res = await request(url);
    if (!res || !res.ok) return null;
    const list: unknown = await res.json();
    if (!Array.isArray(list) || list.length < 4) return null;

    const lrcLines: string[] = [];
    for (const item of list) {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as any).seconds === 'number' &&
        typeof (item as any).lyrics === 'string'
      ) {
        const sec = Math.max(0, Number((item as any).seconds));
        const text = String((item as any).lyrics).trim();
        if (text) {
          lrcLines.push(`[${formatLrcTimestamp(sec * 1000)}]${text}`);
        }
      }
    }
    if (lrcLines.length < 4) return null;
    return {
      syncedLyrics: lrcLines.join('\n'),
      plainLyrics: null,
      instrumental: false,
      reason: 'ok',
      source: 'textyl',
    };
  } catch {}
  return null;
}

export async function fetchMoodmLyrics(
  title: string,
  artist: string,
  durationMs: number,
  options?: { force?: boolean },
): Promise<Lyrics> {
  if (
    typeof title !== 'string' ||
    typeof artist !== 'string' ||
    !title.trim() ||
    title.length > 300 ||
    artist.length > 300
  ) {
    return emptyLyricsResult('invalid');
  }

  const safeDurationMs = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0;
  const cleanedTitle = cleanTitle(title) || title.trim();
  const cleanedArtist = cleanArtist(artist);
  const primaryArtist = extractPrimaryArtist(artist);

  const cacheKey = `${normalize(cleanedTitle)}__${normalize(primaryArtist)}`;
  if (options?.force) {
    lyricsMemoryCache.delete(cacheKey);
  } else {
    const cached = lyricsMemoryCache.get(cacheKey);
    if (cached) {
      if (Date.now() < cached.expiresAt) {
        return cached.result;
      }
      lyricsMemoryCache.delete(cacheKey);
    }

    const existingRequest = pendingLyrics.get(cacheKey);
    if (existingRequest) return existingRequest;
  }

  const task = (async (): Promise<Lyrics> => {
    const userAgent = await getUserAgent();
    let hadHttpSuccessOr404 = false;
    let hadNetworkFailure = false;

    const request = async (url: URL, extraInit?: RequestInit): Promise<Response | null> => {
      try {
        const res = await fetch(url, {
          ...extraInit,
          headers: {
            'User-Agent': userAgent,
            ...(extraInit?.headers || {}),
          },
          signal: AbortSignal.timeout(5500),
        });
        if (res.ok || res.status === 404) {
          hadHttpSuccessOr404 = true;
        } else if (res.status >= 500 || res.status === 429) {
          hadNetworkFailure = true;
        }
        return res;
      } catch {
        hadNetworkFailure = true;
        return null;
      }
    };

    // Stage 1: Direct /api/get lookup on LRCLIB
    if (primaryArtist) {
      const direct = new URL('https://lrclib.net/api/get');
      direct.searchParams.set('track_name', cleanedTitle);
      direct.searchParams.set('artist_name', primaryArtist);
      if (safeDurationMs > 0) {
        direct.searchParams.set('duration', String(Math.round(safeDurationMs / 1000)));
      }
      const res = await request(direct);
      if (res && res.ok) {
        try {
          const data = (await res.json()) as Candidate;
          if (hasUsableLyrics(data)) {
            const out = toLyrics(data, safeDurationMs);
            setLyricsCacheEntry(cacheKey, { result: out, expiresAt: Infinity });
            return out;
          }
        } catch {}
      }
    }

    // Stage 2: Multi-query search on LRCLIB with word-level & duration-alignment scoring
    const queries: Array<{ track_name?: string; artist_name?: string; q?: string }> = [];
    if (primaryArtist) {
      queries.push({ track_name: cleanedTitle, artist_name: primaryArtist });
      queries.push({ q: `${cleanedTitle} ${primaryArtist}` });
    }
    if (cleanedArtist && cleanedArtist !== primaryArtist) {
      queries.push({ q: `${cleanedTitle} ${cleanedArtist}` });
    }
    queries.push({ q: cleanedTitle });

    let bestCandidate: Candidate | null = null;
    let bestScore = -1;

    const responses = await Promise.allSettled(
      queries.map(async (qParams) => {
        const searchUrl = new URL('https://lrclib.net/api/search');
        for (const [k, v] of Object.entries(qParams)) {
          if (v) searchUrl.searchParams.set(k, v);
        }

        const res = await request(searchUrl);
        if (!res || !res.ok) return [] as Candidate[];

        try {
          const list: unknown = await res.json();
          return Array.isArray(list) ? (list as Candidate[]) : [];
        } catch {
          return [] as Candidate[];
        }
      }),
    );

    for (const response of responses) {
      if (response.status !== 'fulfilled') continue;
      for (const cand of response.value) {
        const sc = scoreCandidate(
          cand,
          cleanedTitle,
          cleanedArtist,
          primaryArtist,
          safeDurationMs,
        );
        if (sc > bestScore) {
          bestScore = sc;
          bestCandidate = cand;
        }
      }
    }

    const bestHasSynced =
      bestCandidate &&
      bestScore >= 35 &&
      typeof bestCandidate.syncedLyrics === 'string' &&
      bestCandidate.syncedLyrics.trim().length > 0;

    if (bestHasSynced && bestCandidate) {
      const out = toLyrics(bestCandidate, safeDurationMs);
      setLyricsCacheEntry(cacheKey, { result: out, expiresAt: Infinity });
      return out;
    }

    // Stage 3: Secondary Synchronization APIs (NetEase YRC/LRC Word-Level + Textyl)
    // Only queried when LRCLIB had no synced lyrics and network is reachable
    if (hadHttpSuccessOr404) {
      const [neteaseRes, textylRes] = await Promise.all([
        fetchNeteaseSyncedLyrics(
          cleanedTitle,
          cleanedArtist,
          primaryArtist,
          safeDurationMs,
          request,
        ),
        fetchTextylSyncedLyrics(cleanedTitle, primaryArtist, request),
      ]);

      const secondary = neteaseRes || textylRes;
      if (secondary) {
        setLyricsCacheEntry(cacheKey, { result: secondary, expiresAt: Infinity });
        return secondary;
      }
    }

    if (bestCandidate && bestScore >= 35) {
      const out = toLyrics(bestCandidate, safeDurationMs);
      setLyricsCacheEntry(cacheKey, { result: out, expiresAt: Infinity });
      return out;
    }

    if (!hadHttpSuccessOr404 && hadNetworkFailure) {
      const out = emptyLyricsResult('network');
      setLyricsCacheEntry(cacheKey, {
        result: out,
        expiresAt: Date.now() + NETWORK_ERROR_TTL_MS,
      });
      return out;
    }

    const out = emptyLyricsResult('not_found');
    setLyricsCacheEntry(cacheKey, { result: out, expiresAt: Date.now() + NOT_FOUND_TTL_MS });
    return out;
  })();

  pendingLyrics.set(cacheKey, task);
  try {
    return await task;
  } finally {
    if (pendingLyrics.get(cacheKey) === task) pendingLyrics.delete(cacheKey);
  }
}
