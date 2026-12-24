/**
 * Centralized service origin resolution for Moodm desktop.
 * Allows env overrides while defaulting to Moodm production domains.
 */

export const DEFAULT_ACCOUNTS_URL = "https://moodm-accounts.societext.workers.dev";
export const DEFAULT_WEB_URL = "https://moodm-winui-preview-20260924.societext.workers.dev";
export const DEFAULT_UPDATER_URL = "https://updates.moodm.app";

function resolveOrigin(envValue: string | undefined, fallback: string): string {
  const candidate = (envValue || "").trim().replace(/\/+$/, "");
  if (!candidate) return fallback;
  try {
    const parsed = new URL(candidate);
    const isLocal = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (parsed.protocol === "https:" || isLocal) {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed overrides
  }
  return fallback;
}

export function getAccountsOrigin(): string {
  const configured = resolveOrigin(process.env.MOODM_AUTH_URL || process.env.VITE_ACCOUNTS_URL, DEFAULT_ACCOUNTS_URL);
  // Older installations point at this custom host, which has no DNS record yet.
  return configured === "https://auth.moodm.app" ? DEFAULT_ACCOUNTS_URL : configured;
}

export function getWebOrigin(): string {
  return resolveOrigin(process.env.MOODM_WEB_URL || process.env.VITE_WEB_URL, DEFAULT_WEB_URL);
}

export function getUpdaterOrigin(): string {
  return resolveOrigin(process.env.MOODM_UPDATER_URL, DEFAULT_UPDATER_URL);
}
