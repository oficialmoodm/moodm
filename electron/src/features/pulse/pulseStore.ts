import { useEffect, useState } from 'react';
import { useAuthStore } from '@/features/auth/store/authStore';
import type {
  PulseJournalEntry,
  PulseSettingsState,
  PulseUndertoneHint,
} from './types';

interface PulseRuntimeSnapshot {
  loaded: boolean;
  settings: PulseSettingsState;
  journal: PulseJournalEntry[];
  cachedTrackCount: number;
  undertoneHints: Record<string, PulseUndertoneHint>;
}

const DEFAULT_SETTINGS: PulseSettingsState = {
  enabled: false,
  publicPortrait: false,
  ollamaModel: 'llama3.2',
};

const STORAGE_FALLBACK_PREFIX = 'moodm_pulse_state_v1';

function getScopedFallbackKey(): string {
  const user = useAuthStore.getState().user;
  const scope = user?.id || user?.username || 'local';
  return `${STORAGE_FALLBACK_PREFIX}::${scope}`;
}

let state: PulseRuntimeSnapshot = {
  loaded: false,
  settings: { ...DEFAULT_SETTINGS },
  journal: [],
  cachedTrackCount: 0,
  undertoneHints: {},
};

const listeners = new Set<() => void>();
let initPromise: Promise<void> | null = null;

function notify() {
  for (const fn of listeners) fn();
}

function sanitizeJournalEntries(rawList: unknown): PulseJournalEntry[] {
  if (!Array.isArray(rawList)) return [];
  const valid: PulseJournalEntry[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<PulseJournalEntry>;
    const declaredMood = typeof obj.declaredMood === 'string' && obj.declaredMood.trim() ? obj.declaredMood.trim() : '';
    if (!declaredMood) continue;
    const createdAt =
      typeof obj.createdAt === 'string' && !Number.isNaN(Date.parse(obj.createdAt))
        ? obj.createdAt
        : new Date().toISOString();
    valid.push({
      id: typeof obj.id === 'string' && obj.id ? obj.id : `pj-${Date.now()}-${valid.length}`,
      createdAt,
      declaredMood,
      note: typeof obj.note === 'string' ? obj.note : '',
      musicSummary: typeof obj.musicSummary === 'string' && obj.musicSummary ? obj.musicSummary : 'Registro local',
    });
  }
  return valid;
}

function readLocalFallback(): {
  settings: PulseSettingsState;
  journal: PulseJournalEntry[];
} {
  try {
    const raw = localStorage.getItem(getScopedFallbackKey());
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        settings: { ...DEFAULT_SETTINGS, ...(parsed?.settings || {}) },
        journal: sanitizeJournalEntries(parsed?.journal),
      };
    }
  } catch {}
  return { settings: { ...DEFAULT_SETTINGS }, journal: [] };
}

function writeLocalFallback() {
  try {
    // Persist settings + journal in localStorage when running in browser mode or when IPC SQLite backend is unavailable,
    // always scoped by active account id to prevent cross-account data leaks.
    if (window.moodmElectron?.isElectron && typeof window.moodmElectron.pulseGetState === 'function') return;
    localStorage.setItem(
      getScopedFallbackKey(),
      JSON.stringify({ settings: state.settings, journal: state.journal }),
    );
  } catch {}
}

export async function refreshPulseState(): Promise<void> {
  const api = window.moodmElectron;
  try {
    const [pulseRes, utList] = await Promise.all([
      api?.pulseGetState?.().catch(() => null),
      api?.undertoneListAnalyses?.().catch(() => []),
    ]);

    const hints: Record<string, PulseUndertoneHint> = {};
    if (Array.isArray(utList)) {
      for (const item of utList) {
        if (!item?.title) continue;
        const cleanArtist = (item.artist || '').split(/\s+[—–]\s+/)[0].trim().toLowerCase();
        const normKey = `${item.title.trim().toLowerCase()}::${cleanArtist}`;
        const keyLower = (item.keyLabel || '').toLowerCase();
        hints[normKey] = {
          bpm: item.bpm || undefined,
          keyLabel: item.keyLabel || undefined,
          mode: keyLower.includes('mayor') ? 'Mayor' : keyLower.includes('menor') ? 'menor' : undefined,
          energyPct: item.energyPct || undefined,
        };
      }
    }

    if (pulseRes && typeof pulseRes === 'object' && (Array.isArray(pulseRes.journal) || pulseRes.settings)) {
      state = {
        loaded: true,
        settings: { ...DEFAULT_SETTINGS, ...(pulseRes.settings || {}) },
        journal: sanitizeJournalEntries(pulseRes.journal),
        cachedTrackCount: Number(pulseRes.cachedTrackCount || 0),
        undertoneHints: hints,
      };
    } else {
      const fb = readLocalFallback();
      state = {
        loaded: true,
        settings: fb.settings,
        journal: fb.journal,
        cachedTrackCount: Object.keys(hints).length,
        undertoneHints: hints,
      };
    }
  } catch {
    const fb = readLocalFallback();
    state = { ...state, loaded: true, settings: fb.settings, journal: fb.journal };
  }
  notify();
}

export async function updatePulseSettings(partial: Partial<PulseSettingsState>): Promise<void> {
  const optimistic = { ...state.settings, ...partial };
  state = { ...state, settings: optimistic };
  writeLocalFallback();
  notify();

  try {
    const saved = await window.moodmElectron?.pulseSetSettings?.(partial);
    if (saved && typeof saved === 'object' && 'enabled' in saved) {
      state = { ...state, settings: { ...DEFAULT_SETTINGS, ...saved } };
      writeLocalFallback();
      notify();
    }
  } catch {}
}

export async function addPulseJournalEntry(input: {
  declaredMood: string;
  note: string;
  musicSummary: string;
}): Promise<void> {
  const localItem: PulseJournalEntry = {
    id: `pj-${Date.now()}`,
    createdAt: new Date().toISOString(),
    declaredMood: input.declaredMood,
    note: input.note,
    musicSummary: input.musicSummary,
  };
  try {
    const saved = await window.moodmElectron?.pulseAddJournal?.(input);
    const isValidSaved =
      saved &&
      typeof saved === 'object' &&
      typeof saved.id === 'string' &&
      typeof saved.createdAt === 'string' &&
      !Number.isNaN(Date.parse(saved.createdAt)) &&
      typeof saved.declaredMood === 'string';
    const entry = isValidSaved ? saved : localItem;
    state = { ...state, journal: [entry, ...state.journal].slice(0, 60) };
  } catch {
    state = { ...state, journal: [localItem, ...state.journal].slice(0, 60) };
  }
  writeLocalFallback();
  notify();
}

export async function deletePulseJournalEntry(id: string): Promise<void> {
  state = { ...state, journal: state.journal.filter((j) => j.id !== id) };
  writeLocalFallback();
  notify();
  try {
    await window.moodmElectron?.pulseDeleteJournal?.(id);
  } catch {}
}

export async function clearPulseHistoryOnly(): Promise<void> {
  state = { ...state, journal: [], cachedTrackCount: 0 };
  writeLocalFallback();
  notify();
  try {
    await window.moodmElectron?.pulseClearHistory?.();
  } catch {}
}

export function usePulseStore() {
  const [, setTick] = useState(0);

  useEffect(() => {
    const cb = () => setTick((t) => t + 1);
    listeners.add(cb);
    if (!state.loaded && !initPromise) {
      initPromise = refreshPulseState().finally(() => {
        initPromise = null;
      });
    }
    return () => {
      listeners.delete(cb);
    };
  }, []);

  return {
    ...state,
    updateSettings: updatePulseSettings,
    addJournal: addPulseJournalEntry,
    deleteJournal: deletePulseJournalEntry,
    clearHistory: clearPulseHistoryOnly,
    refresh: refreshPulseState,
  };
}
