export {
  parseRawLyrics,
  applyLyricsOffset,
  type ParsedLyrics,
  type WordData,
} from "./engine/lyricsParser";
export { braccatoThemeCss } from "./engine/braccatoTheme";
export {
  useLyricsStore,
  hasSyncedLyricsSources,
  scoreLyricsProviderOption,
  selectOptimalLyricsProvider,
  type LyricsProviderOption,
} from "./store/lyricsStore";
export {
  lyricsCache,
  shouldCacheLyricsCandidate,
  compareLyricsCandidates,
  isBetterLyricsCandidate,
  isWordLevelSync,
  type CachedLyricsItem,
} from "./store/lyricsCache";
export {
  useLyricsAnimator,
  type LyricsWord,
  type SyncedLine,
  type LyricsSyncTelemetry,
} from "./hooks/useLyricsAnimator";
export {
  PlaybackClock,
  readOutputLatencyMs,
  readLiveAudioPipelineDelayMs,
  type ClockConfidence,
  type DelayStatus,
} from "./engine/playbackClock";
export {
  sharedLyricsClock,
  SharedLyricsClock,
  MAX_AUTO_OUTPUT_LATENCY_MS,
} from "./engine/lyricsClock";
export {
  VocalSyncEngine,
  analyzeVocalSpectrum,
  type VocalSpectralFeatures,
  type VocalSyncState,
} from "./engine/vocalSyncEngine";
export { LyricsProviderIsland } from "./ui/LyricsProviderIsland";
export {
  LYRICS_LEAD_MS,
  LYRICS_LINE_SWITCH_LEAD_MS,
  LYRICS_WORD_LEAD_MS,
  cleanLyricsTitle,
  cleanLyricsArtist,
  extractPrimaryLyricsArtist,
  makeLyricsKey,
  findActiveLyricIndex,
  getCachedLyricsEntry,
  fetchLyricsUnified,
  subscribeLyricsService,
  setActiveLyricsTrackContext,
  clearLyricsServiceCacheForTests,
  type LyricsServiceStatus,
  type UnifiedLyricsEntry,
  type FetchLyricsUnifiedParams,
} from "./lyricsService";
