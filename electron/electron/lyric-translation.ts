import { app } from 'electron';
import path from 'node:path';
import fs from 'node:fs';

const languages = new Set(['en', 'es', 'fr', 'de', 'it', 'pt', 'ja', 'ko', 'ru', 'zh', 'ar']);
const MAX_LYRIC_LENGTH = 160;
const QUOTA_COOLDOWN_MS = 10 * 60_000;
const memoryCache = new Map<string, string>();
const pending = new Map<string, Promise<string>>();
let quotaBlockedUntil = 0;

function getDiskCachePath(): string {
  try {
    return path.join(app.getPath('userData'), 'lyrics-translations-v2.json');
  } catch {
    return '';
  }
}

function loadDiskCache(): void {
  try {
    const file = getDiskCachePath();
    if (file && fs.existsSync(file)) {
      const raw = fs.readFileSync(file, 'utf8');
      const data = JSON.parse(raw);
      if (data && typeof data === 'object') {
        for (const [k, v] of Object.entries(data)) {
          if (typeof v === 'string') memoryCache.set(k, v);
        }
      }
    }
  } catch {}
}

let saveDiskTimeout: NodeJS.Timeout | null = null;
function scheduleSaveDiskCache(): void {
  if (saveDiskTimeout) return;
  saveDiskTimeout = setTimeout(() => {
    saveDiskTimeout = null;
    try {
      const file = getDiskCachePath();
      if (!file) return;
      const obj: Record<string, string> = {};
      let count = 0;
      for (const [k, v] of memoryCache.entries()) {
        obj[k] = v;
        if (++count > 5000) break;
      }
      fs.writeFileSync(file, JSON.stringify(obj), 'utf8');
    } catch {}
  }, 3000);
}

loadDiskCache();

function cleanHtmlEntities(text: string): string {
  return text
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, code) => {
      const value = code[0].toLowerCase() === 'x' ? parseInt(code.slice(1), 16) : Number(code);
      return value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : '';
    })
    .replace(/&(amp|quot|apos|lt|gt|nbsp);/g, (_, name) => {
      const entities: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
      return entities[name] || '';
    });
}

export async function translateLyric(text: string, source: string, target: string): Promise<string> {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('Texto de letra vacío.');
  }
  const clean = text.trim();
  if (clean.length > MAX_LYRIC_LENGTH) {
    throw new Error('Frase demasiado larga para traducir.');
  }
  if (!languages.has(source) || !languages.has(target)) {
    throw new Error('Idioma de traducción no soportado.');
  }
  if (clean === '♪' || clean === '♫' || source === target) {
    return clean;
  }
  if (Date.now() < quotaBlockedUntil) {
    throw new Error('Se alcanzó el límite temporal del servicio de traducción.');
  }

  const cacheKey = `${source}\u001f${target}\u001f${clean.toLowerCase()}`;
  const hit = memoryCache.get(cacheKey);
  if (hit) return hit;

  const currentTask = pending.get(cacheKey);
  if (currentTask) return currentTask;

  const task = (async () => {
    const url = new URL('https://api.mymemory.translated.net/get');
    url.searchParams.set('q', clean);
    url.searchParams.set('langpair', `${source}|${target}`);
    url.searchParams.set('mt', '1');

    const response = await fetch(url, { signal: AbortSignal.timeout(7000), redirect: 'error' });
    const data: any = await response.json().catch(() => null);

    if (response.status === 429 || Number(data?.responseStatus) === 403 || data?.quotaFinished === true) {
      quotaBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS;
      throw new Error('Se alcanzó el límite temporal del servicio de traducción.');
    }
    if (!response.ok || Number(data?.responseStatus) !== 200 || typeof data?.responseData?.translatedText !== 'string') {
      throw new Error('Servicio de traducción no disponible.');
    }

    const cleaned = cleanHtmlEntities(data.responseData.translatedText.trim());
    if (!cleaned || cleaned.toUpperCase().includes('MYMEMORY WARNING')) {
      if (cleaned.toUpperCase().includes('MYMEMORY WARNING')) {
        quotaBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS;
        throw new Error('Se alcanzó el límite temporal del servicio de traducción.');
      }
      throw new Error('Respuesta de traducción inválida.');
    }

    memoryCache.set(cacheKey, cleaned);
    scheduleSaveDiskCache();
    return cleaned;
  })().finally(() => {
    pending.delete(cacheKey);
  });

  pending.set(cacheKey, task);
  return task;
}
