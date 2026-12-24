import type { AuthTokens, AuthUser } from "../contracts";
import { signApiRequest, syncServerTime } from "./requestSigner";
import { getApiBaseUrl } from "./baseUrl";

export type { AuthTokens, AuthUser };

const LEGACY_STORAGE_KEY = "moodm_catalog_session_v10";

let session: AuthTokens | null = null;
let refreshPromise: Promise<AuthTokens | null> | null = null;

function clearLegacyLocalStorage(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
}

export function getAuthSession(): AuthTokens | null {
  clearLegacyLocalStorage();
  return session;
}

export function setAuthSession(next: AuthTokens | null): void {
  clearLegacyLocalStorage();
  if (next?.accessToken === "old" || next?.user?.id === "old" || (next && !next.accessTokenExpiresAt && !next.expiresAt)) {
    session = null;
    return;
  }
  session = next;
}

export function getAccessToken(): string | null {
  return getAuthSession()?.accessToken ?? null;
}

export function getSessionExpiryMs(s: AuthTokens | null): number | null {
  if (!s) return null;
  if (s.accessTokenExpiresAt) {
    const t =
      typeof s.accessTokenExpiresAt === "number"
        ? s.accessTokenExpiresAt
        : new Date(s.accessTokenExpiresAt).getTime();
    if (!isNaN(t) && t > 0) {
      return t < 10_000_000_000 ? t * 1000 : t;
    }
  }
  if (s.expiresAt) {
    const t =
      typeof s.expiresAt === "number"
        ? s.expiresAt < 10_000_000_000
          ? s.expiresAt * 1000
          : s.expiresAt
        : new Date(s.expiresAt).getTime();
    if (!isNaN(t) && t > 0) return t;
  }
  return null;
}

export async function getValidAccessToken(): Promise<string | null> {
  if (refreshPromise) {
    const refreshed = await refreshPromise;
    return refreshed?.accessToken ?? getAuthSession()?.accessToken ?? null;
  }

  let current = getAuthSession();
  if (!current?.accessToken) {
    return null;
  }

  const expiresAtMs = getSessionExpiryMs(current);
  if (expiresAtMs !== null && expiresAtMs - Date.now() < 120_000) {
    const refreshed = await refreshAuthSession();
    if (refreshed?.accessToken) return refreshed.accessToken;
    if (expiresAtMs > Date.now()) return current.accessToken;
    return null;
  }

  return current.accessToken;
}

export function refreshAuthSession(): Promise<AuthTokens | null> {
  if (refreshPromise) return refreshPromise;
  const current = getAuthSession();
  if (!current?.refreshToken) {
    return Promise.resolve(null);
  }

  refreshPromise = (async () => {
    try {
      const body = JSON.stringify({ refreshToken: current.refreshToken });
      const signedHeaders = await signApiRequest("POST", "/v1/auth/refresh", body);
      const response = await fetch(`${getApiBaseUrl()}/v1/auth/refresh`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...signedHeaders,
        },
        body,
      });
      const dateHeader = response.headers?.get?.("date");
      if (dateHeader) syncServerTime(dateHeader);
      if (!response.ok) {
        setAuthSession(null);
        return null;
      }
      const next = (await response.json()) as AuthTokens;
      const merged: AuthTokens = {
        ...current,
        ...next,
        user: next.user || current.user,
      };
      setAuthSession(merged);
      return merged;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function clearAuthSession(): Promise<void> {
  setAuthSession(null);
}
