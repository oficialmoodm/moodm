import type { PronunciationPart } from '../src/shared/contracts/pronunciation';
import { contextBridge, ipcRenderer } from "electron";
import type { MainNetResult } from "./netdiag";
import type {
  NemotronEnhanceLyricsInput,
  NemotronEnhanceLyricsResult,
  NemotronPublicConfig,
  NemotronSyncRecommendation,
  NemotronSyncTelemetryInput,
} from "./nemotron-lyrics";
import type {
  AuditCategory,
  AuditReport,
  AuditSeverity,
  AuditStatus,
} from "./mesh-nemotron-audits";
import type {
  SpotifyArtistItem,
  SpotifyPlaylistSummary,
  SpotifyProfile,
  SpotifyStatusResponse,
  SpotifyTrackItem,
} from "./spotify-bridge";

export type DeeplinkTarget = { type: "artist" | "album" | "playlist" | "track"; id: string } | { type: "auth"; code: string };

export interface ElectronCacheStats {
  cacheSize: number;
  httpCacheSize: number;
  codeCacheSize: number;
  serviceWorkerSize: number;
  indexedDbSize: number;
  localStorageSize: number;
  blobStorageSize: number;
  cachePath: string;
}

export interface UpdateInfo {
  version: string;
  releaseNotes?: string;
  releaseDate?: string;
}

export interface UpdateDownloadProgress {
  percent: number;
  transferred: number;
  total: number;
  bytesPerSecond: number;
}

export interface WindowState {
  isMaximized: boolean;
  isFullScreen: boolean;
}

export interface VaultTrack {
  trackId: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  savedAt: string;
  coverData?: string;
  hasLyrics: boolean;
  sizeBytes: number;
  filePath: string;
}

export interface UnpackedVaultTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  coverUrl?: string;
  lyrics?: { syncedLyrics?: string | null; plainLyrics?: string | null; instrumental?: boolean };
  localPlayUrl: string;
  mimeType: string;
}

export interface MoodmElectronApi {
  isElectron?: boolean;
  moodmPronunciation: (text:string)=>Promise<{parts?:PronunciationPart[];error?:string}>;
  moodmTranslate: (text: string, source: string, target: string) => Promise<{text?: string; error?: string}>;
  moodmImageProxy?: (url: string) => Promise<string | null>;
  moodmAccount: (request: {
    action:
      | "session"
      | "login"
      | "register"
      | "logout"
      | "recover"
      | "resend-email"
      | "complete-email-reset"
      | "send-verification-email"
      | "verify-email-code"
      | "recovery-key-get"
      | "recovery-key-regenerate"
      | "change-password"
      | "revoke-other-sessions"
      | "oauth-start"
      | "providers"
      | "export-data"
      | "delete-account"
      | "sync"
      | "profile-get"
      | "profile-save"
      | "people-search"
      | "person-get"
      | "person-follow"
      | "accounts-list"
      | "switch-account"
      | "remove-saved-account";
    [key: string]: any;
  }) => Promise<{ ok: boolean; status: number; [key: string]: any }>;
  onOAuthCompleted: (cb: (result: { ok: boolean; user?: any; message?: string }) => void) => () => void;
  moodmAgent: (command: string, options?: { revision?: string }) => Promise<any>;
  moodmLyrics: (title: string, artist: string, duration: number, options?: { force?: boolean }) => Promise<{ syncedLyrics: string | null; plainLyrics: string | null; instrumental: boolean; reason?: 'ok' | 'not_found' | 'network' | 'invalid' } | null>;
  moodmSpotify?: {
    getStatus: () => Promise<SpotifyStatusResponse>;
    connect: (clientId: string) => Promise<{ ok: boolean; profile?: SpotifyProfile | null; message?: string }>;
    disconnect: () => Promise<{ ok: true }>;
    getPlaylists: () => Promise<{ ok: boolean; playlists: SpotifyPlaylistSummary[]; message?: string }>;
    getPlaylistTracks: (playlistId: string) => Promise<{ ok: boolean; tracks: SpotifyTrackItem[]; message?: string }>;
    getLibrary: () => Promise<{
      ok: boolean;
      liked: SpotifyTrackItem[];
      recent: SpotifyTrackItem[];
      topTracks: SpotifyTrackItem[];
      topArtists: SpotifyArtistItem[];
      message?: string;
    }>;
    importPublicPlaylist: (rawUrl: string) => Promise<{
      ok: boolean;
      name?: string;
      description?: string;
      coverUrl?: string;
      tracks?: SpotifyTrackItem[];
      message?: string;
    }>;
  };
  moodmServiceLogin?: {
    getStatus: () => Promise<Record<string, boolean>>;
    openLogin: (appId: string) => Promise<{ ok: boolean; authenticated: boolean; playlists?: any[]; message?: string }>;
    logout: (appId: string) => Promise<{ ok: boolean }>;
    syncPlaylists: (appId: string) => Promise<{ ok: boolean; playlists: any[]; message?: string }>;
  };
  moodmLyricsAsr?: {
    getStatus: (force?: boolean) => Promise<any>;
    loadGenerated: (trackKey: string, title?: string, artist?: string) => Promise<{ ok: boolean; lrc?: string; meta?: any }>;
    saveGenerated: (payload: any) => Promise<{ ok: boolean; meta?: any; error?: string }>;
    deleteGenerated: (trackKey: string, title?: string, artist?: string) => Promise<{ ok: boolean }>;
    pickAudioFile: () => Promise<{ ok: boolean; filePath?: string; fileName?: string }>;
    openFolder: () => Promise<{ ok: boolean; dir?: string }>;
    transcribe: (req: any) => Promise<{ ok: boolean; lrc?: string; meta?: any; segmentsCount?: number; error?: string }>;
    cancel: () => Promise<{ ok: boolean }>;
    onProgress: (cb: (info: { stage: string; percent: number; detail: string }) => void) => () => void;
  };
  moodmNemotron?: {
    getConfig: () => Promise<NemotronPublicConfig | null>;
    saveConfig: (patch: {
      enabled?: boolean;
      continuousSync?: boolean;
      autoEnhanceLyrics?: boolean;
      model?: string;
      baseUrl?: string;
      apiKey?: string;
      clearApiKey?: boolean;
    }) => Promise<NemotronPublicConfig | null>;
    testConnection: () => Promise<{ ok: boolean; latencyMs?: number; model?: string; message?: string; error?: string }>;
    analyzeSync: (input: NemotronSyncTelemetryInput) => Promise<NemotronSyncRecommendation>;
    enhanceLyrics: (input: NemotronEnhanceLyricsInput) => Promise<NemotronEnhanceLyricsResult>;
    monolithTeach: (input: {
      question: string;
      trackTitle?: string;
      trackArtist?: string;
      lyricSample?: string;
    }) => Promise<{ ok: boolean; answer: string; model: string; latencyMs: number; error?: string }>;
  };
  moodmAudits?: {
    list: () => Promise<{
      reports: AuditReport[];
      meshStatus: any;
      dbSummary: string;
      nemotronConnected: boolean;
      nemotronModel: string;
      stats: { total: number; open: number; p0: number; p1: number };
    } | null>;
    runNow: () => Promise<AuditReport | null>;
    reportIssue: (payload: {
      category?: AuditCategory;
      severity?: AuditSeverity;
      title: string;
      description: string;
    }) => Promise<AuditReport | null>;
    setStatus: (input: { id: string; status: AuditStatus }) => Promise<boolean>;
    clearResolved: () => Promise<number>;
    onUpdated: (cb: (info: { count: number }) => void) => () => void;
  };
  moodmArtwork: (filename: string) => Promise<string | null>;
  moodmExternalTrackInfo: (title: string, artist: string) => Promise<{
    artworkUrl?: string;
    album?: string;
    artist?: string;
    title?: string;
    tags?: string[];
    summary?: string;
    url?: string;
  } | null>;
  moodmAcoustIdLookup: (fingerprint: string, durationSec: number) => Promise<{
    title?: string;
    artist?: string;
    recordingId?: string;
  } | null>;
  moodmExternalApisStatus: () => Promise<Record<string, unknown> | null>;
  getAppCacheSize: () => Promise<{ ok: boolean; bytes: number }>;
  clearAppCache: () => Promise<{ ok: boolean; clearedBytes: number; message?: string }>;
  moodmMesh: (request: {
    action:
      | "status"
      | "pollChallenges"
      | "startLoginChallenge"
      | "pollLoginChallenge"
      | "enroll"
      | "resolveChallenge"
      | "getOverview"
      | "generateRecoveryCodes"
      | "revokeDevice"
      | "revokeSession"
      | "revokeOtherSessions";
    email?: string;
    password?: string;
    challengeId?: string;
    challengeNonce?: string;
    pollingToken?: string;
    decision?: "approve" | "deny";
    matchCode?: string;
    deviceId?: string;
    sessionId?: string;
  }) => Promise<{
    ok: boolean;
    status: number;
    enrolled?: boolean;
    deviceId?: string | null;
    deviceName?: string | null;
    localDeviceId?: string | null;
    localDeviceName?: string | null;
    portalUrl?: string;
    user?: any;
    meshStatus?: any;
    devices?: any[];
    passkeys?: any[];
    sessions?: any[];
    recoveryStatus?: any;
    recoveryCodes?: string[];
    entropyBitsPerCode?: number;
    trustedDevices?: number;
    challenge?: {
      challengeId: string;
      matchCode: string;
      pollingToken: string;
      expiresAt: string;
    };
    challenges?: Array<{
      id: string;
      kind: string;
      requestingPlatform: string;
      requestingDeviceLabel: string;
      locationHint: string;
      challengeNonce: string;
      expiresAt: string;
      createdAt: string;
    }>;
    challengeStatus?: string;
    code?: string;
    message?: string;
  }>;
  undertoneGetAnalysis: (trackKey: string) => Promise<{
    analysis: Record<string, any> | null;
    overrides: Record<string, any> | null;
    corrections?: Record<string, any> | null;
    notes?: Array<Record<string, any>>;
    snapshots?: Array<Record<string, any>>;
    practicePresets?: Array<Record<string, any>>;
    updatedAt?: string;
  }>;
  undertoneSaveAnalysis: (input: {
    trackKey: string;
    title: string;
    artist: string;
    album?: string;
    durationSec?: number;
    bpm?: number;
    keyLabel?: string;
    energyPct?: number;
    analysis: Record<string, any>;
    overrides?: Record<string, any> | null;
  }) => Promise<{ ok: boolean }>;
  undertoneSaveOverrides: (trackKey: string, overrides: Record<string, any>) => Promise<{ ok: boolean }>;
  undertoneSaveCorrections: (input: Record<string, any>) => Promise<{ ok: boolean }>;
  undertoneSaveNote: (input: Record<string, any>) => Promise<{ ok: boolean }>;
  undertoneDeleteNote: (id: string) => Promise<{ ok: boolean }>;
  undertoneSaveSnapshot: (input: Record<string, any>) => Promise<{ ok: boolean }>;
  undertoneDeleteSnapshot: (id: string) => Promise<{ ok: boolean }>;
  undertoneSavePracticePreset: (input: Record<string, any>) => Promise<{ ok: boolean }>;
  undertoneDeletePracticePreset: (id: string) => Promise<{ ok: boolean }>;
  undertonePlaySaveSession: (input: Record<string, any>) => Promise<{ ok: boolean; id?: string }>;
  undertonePlayListSessions: (trackKey?: string) => Promise<Array<Record<string, any>>>;
  undertonePlaySaveCalibration: (input: {
    deviceKey: string;
    inputSource: string;
    noiseFloorDb: number;
    latencyMs: number;
    referenceHz: number;
  }) => Promise<{ ok: boolean }>;
  undertonePlayGetCalibration: (deviceKey?: string) => Promise<{
    deviceKey: string;
    inputSource: string;
    noiseFloorDb: number;
    latencyMs: number;
    referenceHz: number;
    updatedAt?: string;
  }>;
  undertonePlayReadScoreFile: (filePath: string) => Promise<{
    ok: boolean;
    fileName?: string;
    ext?: string;
    base64?: string;
    sizeBytes?: number;
    error?: string;
  }>;
  pickScoreFile: () => Promise<Array<{ path: string; name: string; ext: string }>>;
  undertoneListAnalyses: () => Promise<
    Array<{
      trackKey: string;
      title: string;
      artist: string;
      album: string;
      durationSec: number;
      bpm: number;
      keyLabel: string;
      energyPct: number;
      updatedAt: string;
    }>
  >;
  undertoneFetchCredits: (title: string, artist: string, album?: string) => Promise<Record<string, any>>;
  undertoneReadLocalAudio: (filePath: string) => Promise<{
    ok: boolean;
    fileName?: string;
    format?: string;
    mimeType?: string;
    base64?: string;
    sizeBytes?: number;
    error?: string;
  }>;
  pulseGetState: () => Promise<{
    settings: { enabled: boolean; publicPortrait: boolean; ollamaModel: string };
    journal: Array<{ id: string; createdAt: string; declaredMood: string; note: string; musicSummary: string }>;
    cachedTrackCount: number;
  }>;
  pulseSetSettings: (partial: { enabled?: boolean; publicPortrait?: boolean; ollamaModel?: string }) => Promise<{
    enabled: boolean;
    publicPortrait: boolean;
    ollamaModel: string;
  }>;
  pulseSaveTrackScores: (entry: Record<string, any>) => Promise<{ ok: boolean }>;
  pulseAddJournal: (input: { declaredMood: string; note: string; musicSummary: string }) => Promise<any>;
  pulseDeleteJournal: (id: string) => Promise<{ ok: boolean }>;
  pulseClearHistory: () => Promise<{ ok: boolean }>;
  pulseGenerateOllamaInsight: (payload: Record<string, any>) => Promise<{ ok: boolean; source: "ollama" | "local"; model?: string; fallbackReason?: "offline" | "timeout" | "model_missing" | "error"; text: string }>;
  moodmHistory: (action: "inspect" | "import" | "summary") => Promise<any>;
  platform: string;
  isHyprland: boolean;
  minimize: () => Promise<void>;
  toggleMaximize: () => Promise<void>;
  toggleFullScreen: () => Promise<void>;
  close: () => Promise<void>;
  isMaximized: () => Promise<boolean>;
  isFullScreen: () => Promise<boolean>;
  onWindowStateChange: (cb: (state: WindowState) => void) => () => void;
  dragStart: () => void;
  dragMove: (deltaX: number, deltaY: number) => void;
  dragEnd: () => void;
  signRequest: (input: { method: string; path: string; body?: string | null; timestamp?: number }) => Promise<{
    signature?: string;
    timestamp?: number;
    nonce?: string;
    error?: string;
  }>;
  signMonitorRequest: (input: { method: string; path: string; body?: string | null; timestamp?: number }) => Promise<{
    signature?: string;
    timestamp?: number;
    nonce?: string;
    error?: string;
  }>;
  syncServerTime: (dateHeaderOrMs: string | number) => Promise<number>;
  getServerTimeOffset: () => Promise<number>;
  signCoverUrl: (payload: string) => Promise<string>;
  signRawPayload: (payload: number[] | Uint8Array) => Promise<string>;
  onDeeplink: (cb: (target: Exclude<DeeplinkTarget, { type: "auth" }>) => void) => () => void;
  diagnoseNetwork: (hosts: string[]) => Promise<MainNetResult>;
  openDownloads: (customPath?: string) => Promise<boolean>;
  pickMediaFiles: () => Promise<Array<{ path: string; url: string; name: string }>>;
  openExportFolder: (customPath?: string) => Promise<boolean>;
  saveDump: (input: { filename: string; content: string }) => Promise<{
    success: boolean;
    filePath?: string;
    canceled?: boolean;
    error?: string;
  }>;
  setAppIcon: (dataUrl: string) => Promise<void>;
  getAppVersion: () => Promise<string>;
  getCacheStats: () => Promise<ElectronCacheStats>;
  openCacheFolder: () => Promise<boolean>;
  clearCoversCache: () => Promise<boolean>;
  clearAudioCache: (clearEntireDb?: boolean) => Promise<boolean>;
  clearHttpCache: () => Promise<boolean>;
  checkForUpdates: () => Promise<{ available: boolean; version?: string; releaseNotes?: string; error?: string }>;
  downloadUpdate: () => Promise<{ success: boolean; error?: string }>;
  quitAndInstall: () => Promise<boolean>;
  onUpdateAvailable: (cb: (info: UpdateInfo) => void) => () => void;
  onUpdateDownloadProgress: (cb: (progress: UpdateDownloadProgress) => void) => () => void;
  onUpdateDownloaded: (cb: (info: { version: string }) => void) => () => void;
  onUpdateError: (cb: (err: { message: string }) => void) => () => void;
  // OTA Frontend Bundle Updater
  bundleCheck: () => Promise<{ available: boolean; manifest?: any; reason?: string }>;
  bundleDownloadAndInstall: (manifest: any) => Promise<{ success: boolean; error?: string }>;
  bundleHotSwap: () => Promise<boolean>;
  bundleRollback: () => Promise<boolean>;
  bundleGetStatus: () => Promise<{
    appVersion: string;
    bundleVersion: string;
    isOta: boolean;
    sha256: string | null;
    effectivePath: string;
  }>;
  onBundleAvailable: (cb: (manifest: any) => void) => () => void;
  onBundleDownloadProgress: (cb: (progress: { percent: number; transferred: number; total: number }) => void) => () => void;
  onBundleReady: (cb: (state: any) => void) => () => void;
  touchbarUpdateState: (state: any) => void;
  onTouchBarAction: (cb: (action: any) => void) => () => void;
  sendTouchBarAction: (action: any) => void;
  getTouchBarInitialState: () => Promise<any>;
  onTouchBarRequestSync: (cb: () => void) => () => void;
  overlayUpdateState: (state: any) => void;
  onOverlayAction: (cb: (action: any) => void) => () => void;
  sendOverlayAction: (action: any) => void;
  toggleOverlay: () => Promise<boolean>;
  setOverlayExpanded: (expanded: boolean, options?: any) => void;
  isOverlayOpen: () => Promise<boolean>;
  closeOverlay: () => void;
  onOverlayState: (cb: (state: any) => void) => () => void;
  getOverlayInitialState: () => Promise<any>;
  updateOverlaySettings: (settings: any) => void;
  onOverlaySettingsChanged: (cb: (settings: any) => void) => () => void;
  onOverlayToggleMode?: (cb: () => void) => () => void;
  onOverlayVisibility: (cb: (visible: boolean) => void) => () => void;
  novaUpdateState?: (state: any) => void;
  sendNovaAction?: (action: any) => void;
  setNovaExpanded?: (expanded: boolean) => void;
  toggleNova?: () => Promise<boolean>;
  isNovaOpen?: () => Promise<boolean>;
  closeNova?: () => void;
  onNovaState?: (cb: (state: any) => void) => () => void;
  getNovaInitialState?: () => Promise<any>;
  onNovaAction?: (cb: (action: any) => void) => () => void;
  updateNovaSettings?: (settings: any) => void;
  getNovaSettings?: () => Promise<any>;
  onNovaSettingsChanged?: (cb: (settings: any) => void) => () => void;
  inspectNovaTaskbar?: () => Promise<any>;
  captureNovaTaskbar?: () => Promise<any>;
  getNovaPreviewBounds?: () => Promise<any>;
  vaultSaveTrack: (params: {
    trackId: string;
    title: string;
    artist: string;
    album?: string;
    durationMs?: number;
    coverData?: string;
    lyrics?: { syncedLyrics?: string | null; plainLyrics?: string | null; instrumental?: boolean };
    audioBase64?: string;
    audioMime?: string;
  }) => Promise<{ ok: boolean; path?: string; alreadyExisted?: boolean; error?: string }>;
  vaultListTracks: () => Promise<VaultTrack[]>;
  vaultUnpackForPlay: (trackId: string) => Promise<{ ok: boolean; track?: UnpackedVaultTrack; error?: string }>;
  vaultCleanupPlay: (trackId?: string) => Promise<{ ok: boolean }>;
  onVaultSaved: (cb: (info: VaultTrack) => void) => () => void;
  // MOODM MESH 0.7 Native Bridge IPC
  meshGetStatus: () => Promise<any>;
  meshSetConfig: (patch: { enabled?: boolean; readOnly?: boolean; fallback?: boolean }) => Promise<any>;
  meshControl: (action: "toggle" | "next" | "previous") => Promise<{ ok: boolean; code: string; detail?: string }>;
  onMeshStatus: (cb: (status: any) => void) => () => void;
}

export function detectIsHyprland(
  platform: string | undefined,
  env: Record<string, string | undefined> | undefined,
  sendSyncFn: (channel: string) => unknown,
): boolean {
  if (platform !== "linux") return false;
  if (
    env?.HYPRLAND_INSTANCE_SIGNATURE ||
    env?.XDG_CURRENT_DESKTOP?.toLowerCase().includes("hyprland") ||
    env?.XDG_SESSION_DESKTOP?.toLowerCase().includes("hyprland")
  ) {
    return true;
  }
  try {
    return Boolean(sendSyncFn("window:is-hyprland"));
  } catch {
    return false;
  }
}

const isHyprland = detectIsHyprland(
  typeof process !== "undefined" ? process.platform : undefined,
  typeof process !== "undefined" ? (process as { env?: Record<string, string | undefined> }).env : undefined,
  (channel) => ipcRenderer.sendSync(channel),
);

const api: MoodmElectronApi = {
  isElectron: true,
  moodmPronunciation: (text)=>ipcRenderer.invoke("moodm:pronunciation",text),
  moodmTranslate: (text, source, target) => ipcRenderer.invoke("moodm:translate", text, source, target),
  moodmAccount: (request) => ipcRenderer.invoke("moodm:account", request),
  moodmAgent: (command, options) => ipcRenderer.invoke("moodm:agent", command, options),
  moodmLyrics: (title, artist, duration, options) => ipcRenderer.invoke("moodm:lyrics", title, artist, duration, options),
  moodmArtwork: (filename) => ipcRenderer.invoke("moodm:artwork", filename),
  moodmImageProxy: (url) => ipcRenderer.invoke("moodm:image-proxy", url),
  moodmExternalTrackInfo: (title, artist) => ipcRenderer.invoke("moodm:external-track-info", title, artist),
  moodmAcoustIdLookup: (fingerprint, durationSec) => ipcRenderer.invoke("moodm:external-acoustid", fingerprint, durationSec),
  moodmExternalApisStatus: () => ipcRenderer.invoke("moodm:external-apis-status"),
  getAppCacheSize: () => ipcRenderer.invoke("moodm:cache-size"),
  clearAppCache: () => ipcRenderer.invoke("moodm:clear-cache"),
  moodmMesh: (request) => ipcRenderer.invoke("moodm:mesh", request),
  undertoneGetAnalysis: (trackKey: string) => ipcRenderer.invoke("moodm:undertone-get", trackKey),
  undertoneSaveAnalysis: (input) => ipcRenderer.invoke("moodm:undertone-save", input),
  undertoneSaveOverrides: (trackKey: string, overrides) =>
    ipcRenderer.invoke("moodm:undertone-overrides", trackKey, overrides),
  undertoneListAnalyses: () => ipcRenderer.invoke("moodm:undertone-list"),
  undertoneFetchCredits: (title: string, artist: string, album?: string) =>
    ipcRenderer.invoke("moodm:undertone-credits", title, artist, album),
  undertoneReadLocalAudio: (filePath: string) => ipcRenderer.invoke("moodm:undertone-read-audio", filePath),
  undertoneSaveCorrections: (input) => ipcRenderer.invoke("moodm:undertone-save-corrections", input),
  undertoneSaveNote: (input) => ipcRenderer.invoke("moodm:undertone-save-note", input),
  undertoneDeleteNote: (id: string) => ipcRenderer.invoke("moodm:undertone-delete-note", id),
  undertoneSaveSnapshot: (input) => ipcRenderer.invoke("moodm:undertone-save-snapshot", input),
  undertoneDeleteSnapshot: (id: string) => ipcRenderer.invoke("moodm:undertone-delete-snapshot", id),
  undertoneSavePracticePreset: (input) => ipcRenderer.invoke("moodm:undertone-save-practice", input),
  undertoneDeletePracticePreset: (id: string) => ipcRenderer.invoke("moodm:undertone-delete-practice", id),
  undertonePlaySaveSession: (input) => ipcRenderer.invoke("moodm:undertone-play-save-session", input),
  undertonePlayListSessions: (trackKey?: string) => ipcRenderer.invoke("moodm:undertone-play-list-sessions", trackKey),
  undertonePlaySaveCalibration: (input) => ipcRenderer.invoke("moodm:undertone-play-save-calibration", input),
  undertonePlayGetCalibration: (deviceKey?: string) => ipcRenderer.invoke("moodm:undertone-play-get-calibration", deviceKey),
  undertonePlayReadScoreFile: (filePath: string) => ipcRenderer.invoke("moodm:undertone-play-read-score", filePath),
  pickScoreFile: () => ipcRenderer.invoke("dialog:pick-score-file"),
  pulseGetState: () => ipcRenderer.invoke("moodm:pulse-get-state"),
  pulseSetSettings: (partial) => ipcRenderer.invoke("moodm:pulse-set-settings", partial),
  pulseSaveTrackScores: (entry) => ipcRenderer.invoke("moodm:pulse-save-track-scores", entry),
  pulseAddJournal: (input) => ipcRenderer.invoke("moodm:pulse-add-journal", input),
  pulseDeleteJournal: (id: string) => ipcRenderer.invoke("moodm:pulse-delete-journal", id),
  pulseClearHistory: () => ipcRenderer.invoke("moodm:pulse-clear-history"),
  pulseGenerateOllamaInsight: (payload) => ipcRenderer.invoke("moodm:pulse-ollama-insight", payload),
  moodmHistory: (action) => ipcRenderer.invoke("moodm:history", action),
  platform: process.platform,
  isHyprland,
  minimize: () => ipcRenderer.invoke("window:minimize"),
  toggleMaximize: () => ipcRenderer.invoke("window:toggle-maximize"),
  toggleFullScreen: () => ipcRenderer.invoke("window:toggle-fullscreen"),
  close: () => ipcRenderer.invoke("window:close"),
  isMaximized: () => ipcRenderer.invoke("window:is-maximized"),
  isFullScreen: () => ipcRenderer.invoke("window:is-fullscreen"),
  onWindowStateChange: (cb) => {
    const listener = (_event: unknown, state: WindowState) => cb(state);
    ipcRenderer.on("window:state-changed", listener);
    return () => {
      ipcRenderer.removeListener("window:state-changed", listener);
    };
  },
  dragStart: () => {
    ipcRenderer.send("window:drag-start");
  },
  dragMove: (deltaX: number, deltaY: number) => {
    ipcRenderer.send("window:drag-move", { deltaX, deltaY });
  },
  dragEnd: () => {
    ipcRenderer.send("window:drag-end");
  },
  signRequest: (input) => ipcRenderer.invoke("signer:sign-request", input),
  signMonitorRequest: (input) => ipcRenderer.invoke("signer:sign-monitor-request", input),
  syncServerTime: (dateHeaderOrMs) => ipcRenderer.invoke("signer:sync-time", dateHeaderOrMs),
  getServerTimeOffset: () => ipcRenderer.invoke("signer:get-time-offset"),
  signCoverUrl: (payload) => ipcRenderer.invoke("signer:sign-cover-url", payload),
  signRawPayload: (payload) => ipcRenderer.invoke("signer:sign-raw-payload", payload),
  diagnoseNetwork: (hosts) => ipcRenderer.invoke("net:diagnose", hosts),
  openDownloads: (customPath) => ipcRenderer.invoke("shell:open-downloads", customPath),
  pickMediaFiles: () => ipcRenderer.invoke("dialog:pick-media-files"),
  openExportFolder: (customPath) => ipcRenderer.invoke("shell:open-export-folder", customPath),
  saveDump: (input) => ipcRenderer.invoke("dialog:save-dump", input),
  setAppIcon: (dataUrl) => ipcRenderer.invoke("app:set-icon", dataUrl),
  getAppVersion: () => ipcRenderer.invoke("app:get-version"),
  getCacheStats: () => ipcRenderer.invoke("storage:get-cache-stats"),
  openCacheFolder: () => ipcRenderer.invoke("shell:open-cache-folder"),
  clearCoversCache: () => ipcRenderer.invoke("storage:clear-covers-cache"),
  clearAudioCache: (clearEntireDb?: boolean) => ipcRenderer.invoke("storage:clear-audio-cache", clearEntireDb),
  clearHttpCache: () => ipcRenderer.invoke("storage:clear-http-cache"),
  checkForUpdates: () => ipcRenderer.invoke("updater:check-for-updates"),
  downloadUpdate: () => ipcRenderer.invoke("updater:download-update"),
  quitAndInstall: () => ipcRenderer.invoke("updater:quit-and-install"),
  onUpdateAvailable: (cb) => {
    const listener = (_event: unknown, info: UpdateInfo) => cb(info);
    ipcRenderer.on("updater:update-available", listener);
    return () => {
      ipcRenderer.removeListener("updater:update-available", listener);
    };
  },
  onUpdateDownloadProgress: (cb) => {
    const listener = (_event: unknown, progress: UpdateDownloadProgress) => cb(progress);
    ipcRenderer.on("updater:download-progress", listener);
    return () => {
      ipcRenderer.removeListener("updater:download-progress", listener);
    };
  },
  onUpdateDownloaded: (cb) => {
    const listener = (_event: unknown, info: { version: string }) => cb(info);
    ipcRenderer.on("updater:update-downloaded", listener);
    return () => {
      ipcRenderer.removeListener("updater:update-downloaded", listener);
    };
  },
  onUpdateError: (cb) => {
    const listener = (_event: unknown, err: { message: string }) => cb(err);
    ipcRenderer.on("updater:error", listener);
    return () => {
      ipcRenderer.removeListener("updater:error", listener);
    };
  },
  // OTA Frontend Bundle Updater
  bundleCheck: () => ipcRenderer.invoke("bundle:check"),
  bundleDownloadAndInstall: (manifest) => ipcRenderer.invoke("bundle:download-and-install", manifest),
  bundleHotSwap: () => ipcRenderer.invoke("bundle:hot-swap"),
  bundleRollback: () => ipcRenderer.invoke("bundle:rollback"),
  bundleGetStatus: () => ipcRenderer.invoke("bundle:get-status"),
  onBundleAvailable: (cb) => {
    const listener = (_event: unknown, manifest: any) => cb(manifest);
    ipcRenderer.on("bundle:available", listener);
    return () => {
      ipcRenderer.removeListener("bundle:available", listener);
    };
  },
  onBundleDownloadProgress: (cb) => {
    const listener = (_event: unknown, progress: any) => cb(progress);
    ipcRenderer.on("bundle:download-progress", listener);
    return () => {
      ipcRenderer.removeListener("bundle:download-progress", listener);
    };
  },
  onBundleReady: (cb) => {
    const listener = (_event: unknown, state: any) => cb(state);
    ipcRenderer.on("bundle:ready", listener);
    return () => {
      ipcRenderer.removeListener("bundle:ready", listener);
    };
  },
  onOAuthCompleted: (cb) => { const l = (_e: unknown, r: { ok: boolean; user?: any; message?: string }) => cb(r); ipcRenderer.on("account:oauth-completed", l); return () => ipcRenderer.removeListener("account:oauth-completed", l); },
  onDeeplink: (cb) => {
    const listener = (_event: unknown, target: Exclude<DeeplinkTarget, { type: "auth" }>) => cb(target);
    ipcRenderer.on("deeplink:open", listener);
    return () => {
      ipcRenderer.removeListener("deeplink:open", listener);
    };
  },
  touchbarUpdateState: (state) => {
    ipcRenderer.send("touchbar:update-state", state);
  },
  onTouchBarAction: (cb) => {
    const listener = (_event: unknown, action: any) => cb(action);
    ipcRenderer.on("touchbar:action", listener);
    return () => {
      ipcRenderer.removeListener("touchbar:action", listener);
    };
  },
  sendTouchBarAction: (action) => {
    ipcRenderer.send("touchbar:send-action", action);
  },
  getTouchBarInitialState: () => ipcRenderer.invoke("touchbar:get-initial-state"),
  onTouchBarRequestSync: (cb) => {
    const listener = () => cb();
    ipcRenderer.on("touchbar:request-sync", listener);
    return () => {
      ipcRenderer.removeListener("touchbar:request-sync", listener);
    };
  },
  overlayUpdateState: (state) => {
    ipcRenderer.send("overlay:update-state", state);
  },
  onOverlayAction: (cb) => {
    const listener = (_event: unknown, action: any) => cb(action);
    ipcRenderer.on("overlay:action", listener);
    return () => {
      ipcRenderer.removeListener("overlay:action", listener);
    };
  },
  sendOverlayAction: (action) => {
    ipcRenderer.send("overlay:send-action", action);
  },
  toggleOverlay: () => ipcRenderer.invoke("overlay:toggle"),
  setOverlayExpanded: (expanded, options) => ipcRenderer.send("overlay:set-expanded", expanded, options),
  isOverlayOpen: () => ipcRenderer.invoke("overlay:is-open"),
  closeOverlay: () => {
    ipcRenderer.send("overlay:close");
  },
  onOverlayState: (cb) => {
    const listener = (_event: unknown, state: any) => cb(state);
    ipcRenderer.on("overlay:state", listener);
    return () => {
      ipcRenderer.removeListener("overlay:state", listener);
    };
  },
  getOverlayInitialState: () => ipcRenderer.invoke("overlay:get-initial-state"),
  updateOverlaySettings: (settings) => {
    ipcRenderer.send("overlay:update-settings", settings);
  },
  onOverlaySettingsChanged: (cb) => {
    const listener = (_event: unknown, settings: any) => cb(settings);
    ipcRenderer.on("overlay:settings-changed", listener);
    return () => {
      ipcRenderer.removeListener("overlay:settings-changed", listener);
    };
  },
  novaUpdateState: (state) => {
    ipcRenderer.send("nova:update-state", state);
  },
  sendNovaAction: (action) => {
    ipcRenderer.send("nova:send-action", action);
  },
  setNovaExpanded: (expanded) => {
    ipcRenderer.send("nova:set-expanded", expanded);
  },
  toggleNova: () => ipcRenderer.invoke("nova:toggle"),
  isNovaOpen: () => ipcRenderer.invoke("nova:is-open"),
  closeNova: () => {
    ipcRenderer.send("nova:close");
  },
  onNovaState: (cb) => {
    const listener = (_event: unknown, state: any) => cb(state);
    ipcRenderer.on("nova:state", listener);
    return () => {
      ipcRenderer.removeListener("nova:state", listener);
    };
  },
  getNovaInitialState: () => ipcRenderer.invoke("nova:get-initial-state"),
  onNovaAction: (cb) => {
    const listener = (_event: unknown, action: any) => cb(action);
    ipcRenderer.on("nova:action", listener);
    return () => {
      ipcRenderer.removeListener("nova:action", listener);
    };
  },
  inspectNovaTaskbar: () => ipcRenderer.invoke("nova:inspect-taskbar"),
  captureNovaTaskbar: () => ipcRenderer.invoke("nova:capture-taskbar"),
  getNovaPreviewBounds: () => ipcRenderer.invoke("nova:get-preview-bounds"),
  updateNovaSettings: (settings) => {
    ipcRenderer.send("nova:update-settings", settings);
  },
  getNovaSettings: () => ipcRenderer.invoke("nova:get-settings"),
  onNovaSettingsChanged: (cb) => {
    const listener = (_event: unknown, settings: any) => cb(settings);
    ipcRenderer.on("nova:settings-changed", listener);
    return () => {
      ipcRenderer.removeListener("nova:settings-changed", listener);
    };
  },
  onOverlayVisibility: (cb) => {
    const listener = (_event: unknown, visible: boolean) => cb(visible);
    ipcRenderer.on("overlay:visibility", listener);
    return () => {
      ipcRenderer.removeListener("overlay:visibility", listener);
    };
  },
  vaultSaveTrack: (params) => ipcRenderer.invoke("vault:save-track", params),
  onOverlayToggleMode: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on("overlay:toggle-mode", listener);
    return () => {
      ipcRenderer.removeListener("overlay:toggle-mode", listener);
    };
  },
  vaultListTracks: () => ipcRenderer.invoke("vault:list-tracks"),
  vaultUnpackForPlay: (trackId) => ipcRenderer.invoke("vault:unpack-for-play", trackId),
  vaultCleanupPlay: (trackId) => ipcRenderer.invoke("vault:cleanup-play", trackId),
  onVaultSaved: (cb) => {
    const listener = (_event: unknown, info: VaultTrack) => cb(info);
    ipcRenderer.on("vault:saved", listener);
    return () => {
      ipcRenderer.removeListener("vault:saved", listener);
    };
  },
  meshGetStatus: () => ipcRenderer.invoke("mesh:get-status"),
  meshSetConfig: (patch) => ipcRenderer.invoke("mesh:set-config", patch),
  meshControl: (action) => ipcRenderer.invoke("mesh:control", action),
  moodmNemotron: {
    getConfig: () => ipcRenderer.invoke("nemotron:get-config"),
    saveConfig: (patch) => ipcRenderer.invoke("nemotron:save-config", patch),
    testConnection: () => ipcRenderer.invoke("nemotron:test-connection"),
    analyzeSync: (input) => ipcRenderer.invoke("nemotron:analyze-sync", input),
    enhanceLyrics: (input) => ipcRenderer.invoke("nemotron:enhance-lyrics", input),
    monolithTeach: (input) => ipcRenderer.invoke("nemotron:monolith-teach", input),
  },
  moodmSpotify: {
    getStatus: () => ipcRenderer.invoke("spotify:status"),
    connect: (clientId) => ipcRenderer.invoke("spotify:connect", clientId),
    disconnect: () => ipcRenderer.invoke("spotify:disconnect"),
    getPlaylists: () => ipcRenderer.invoke("spotify:playlists"),
    getPlaylistTracks: (playlistId) => ipcRenderer.invoke("spotify:playlist-tracks", playlistId),
    getLibrary: () => ipcRenderer.invoke("spotify:library"),
    importPublicPlaylist: (rawUrl) => ipcRenderer.invoke("spotify:import-public", rawUrl),
  },
  moodmServiceLogin: {
    getStatus: () => ipcRenderer.invoke("service-login:status"),
    openLogin: (appId) => ipcRenderer.invoke("service-login:open", appId),
    logout: (appId) => ipcRenderer.invoke("service-login:logout", appId),
    syncPlaylists: (appId) => ipcRenderer.invoke("service-login:sync-playlists", appId),
  },
  moodmLyricsAsr: {
    getStatus: (force?: boolean) => ipcRenderer.invoke("lyrics-asr:status", force),
    loadGenerated: (trackKey: string, title?: string, artist?: string) => ipcRenderer.invoke("lyrics-asr:load", trackKey, title, artist),
    saveGenerated: (payload: any) => ipcRenderer.invoke("lyrics-asr:save", payload),
    deleteGenerated: (trackKey: string, title?: string, artist?: string) => ipcRenderer.invoke("lyrics-asr:delete", trackKey, title, artist),
    pickAudioFile: () => ipcRenderer.invoke("lyrics-asr:pick-audio"),
    openFolder: () => ipcRenderer.invoke("lyrics-asr:open-folder"),
    transcribe: (req: any) => ipcRenderer.invoke("lyrics-asr:transcribe", req),
    cancel: () => ipcRenderer.invoke("lyrics-asr:cancel"),
    onProgress: (cb) => {
      const listener = (_event: unknown, info: { stage: string; percent: number; detail: string }) => cb(info);
      ipcRenderer.on("lyrics-asr:progress", listener);
      return () => {
        ipcRenderer.removeListener("lyrics-asr:progress", listener);
      };
    },
  },
  moodmAudits: {
    list: () => ipcRenderer.invoke("audits:list"),
    runNow: () => ipcRenderer.invoke("audits:run-now"),
    reportIssue: (payload) => ipcRenderer.invoke("audits:report-issue", payload),
    setStatus: (input) => ipcRenderer.invoke("audits:set-status", input),
    clearResolved: () => ipcRenderer.invoke("audits:clear-resolved"),
    onUpdated: (cb) => {
      const listener = (_event: unknown, info: { count: number }) => cb(info);
      ipcRenderer.on("audits:updated", listener);
      return () => {
        ipcRenderer.removeListener("audits:updated", listener);
      };
    },
  },
  onMeshStatus: (cb) => {
    const listener = (_event: unknown, status: any) => cb(status);
    ipcRenderer.on("mesh:status", listener);
    return () => {
      ipcRenderer.removeListener("mesh:status", listener);
    };
  },
};

contextBridge.exposeInMainWorld("moodmElectron", api);
