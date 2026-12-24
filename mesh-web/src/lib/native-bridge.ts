export interface NativeLiveMediaInfo {
  title: string;
  artist: string;
  album: string;
  source: string;
  playback: string;
  pipeUsed: string;
}

export interface NativeSystemSnapshot {
  platform: string;
  appVersion: string;
  hostname: string;
  username: string;
  windowsVersion: string;
  dpapiVaultReady: boolean;
  hasSavedSession: boolean;
  autostartEnabled: boolean;
  minimizeToTray: boolean;
  moodmRunning: boolean;
  moodmAgentRunning: boolean;
  meshDaemonRunning: boolean;
  moodmDbSizeMb: number;
  moodmInstalled: boolean;
  liveMedia: NativeLiveMediaInfo | null;
}

interface TauriWindowLike {
  __TAURI_INTERNALS__?: {
    invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  };
  __TAURI__?: {
    core?: {
      invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
    };
    event?: {
      listen?: <T = unknown>(
        event: string,
        handler: (ev: { payload: T }) => void,
      ) => Promise<() => void>;
    };
  };
}

export function isNativeWindowsDesktop(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as TauriWindowLike;
  return Boolean(w.__TAURI_INTERNALS__?.invoke || w.__TAURI__?.core?.invoke);
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T | null> {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as TauriWindowLike;
  const fn = w.__TAURI__?.core?.invoke || w.__TAURI_INTERNALS__?.invoke;
  if (!fn) return null;
  return fn<T>(cmd, args);
}

export interface NativeHttpResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export async function nativeHttpRequest(opts: {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}): Promise<NativeHttpResponse> {
  const res = await tauriInvoke<NativeHttpResponse>('mesh_http_request', {
    url: opts.url,
    method: opts.method || 'GET',
    headers: opts.headers || {},
    body: opts.body ?? null,
  });
  if (!res) {
    throw new Error('Puente HTTP nativo no disponible');
  }
  return res;
}

export async function nativeVaultLoadToken(): Promise<string | null> {
  try {
    return (await tauriInvoke<string | null>('mesh_vault_load_token')) ?? null;
  } catch {
    return null;
  }
}

export async function nativeVaultSaveToken(token: string): Promise<void> {
  try {
    await tauriInvoke<boolean>('mesh_vault_save_token', { token });
  } catch {
    // Fallback to browser storage if DPAPI is unavailable
  }
}

export async function nativeVaultClearToken(): Promise<void> {
  try {
    await tauriInvoke<boolean>('mesh_vault_clear_token');
  } catch {
    // ignore
  }
}

export async function nativeGetSystemSnapshot(): Promise<NativeSystemSnapshot | null> {
  try {
    return await tauriInvoke<NativeSystemSnapshot>('mesh_native_snapshot');
  } catch {
    return null;
  }
}

export async function nativeSetAutostart(enabled: boolean): Promise<boolean> {
  const res = await tauriInvoke<boolean>('mesh_set_autostart', { enabled });
  return Boolean(res);
}

export async function nativeSetMinimizeToTray(enabled: boolean): Promise<boolean> {
  const res = await tauriInvoke<boolean>('mesh_set_minimize_to_tray', { enabled });
  return Boolean(res);
}

export async function nativeHideToTray(): Promise<void> {
  await tauriInvoke('mesh_hide_to_tray');
}

export async function nativeLaunchMoodm(): Promise<boolean> {
  const res = await tauriInvoke<boolean>('mesh_launch_moodm');
  return Boolean(res);
}

export async function nativeNotifyChallenge(count: number, summary?: string): Promise<void> {
  try {
    await tauriInvoke('mesh_notify_challenge', { count, summary: summary ?? null });
  } catch {
    // ignore
  }
}

export async function listenNativeNavigation(
  onNavigate: (tab: string) => void,
): Promise<(() => void) | null> {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as TauriWindowLike;
  const listen = w.__TAURI__?.event?.listen;
  if (!listen) return null;
  try {
    return await listen<string>('mesh://navigate', (ev) => {
      if (typeof ev.payload === 'string') {
        onNavigate(ev.payload);
      }
    });
  } catch {
    return null;
  }
}
