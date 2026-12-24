const normalizeOrigin = (value: string | undefined, fallback: string): string => {
  const raw = (value || "").trim().replace(/\/+$/, "");
  if (!raw || raw === "https://auth.moodm.app" || raw === "https://api.moodm.app") return fallback;
  return raw;
};

const isLocalBrowser =
  typeof window !== "undefined" &&
  (window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1" ||
    window.location.hostname.endsWith(".local"));

const DEFAULT_ACCOUNTS = isLocalBrowser
  ? window.location.origin
  : "https://moodm-accounts.societext.workers.dev";

export const MOODM_WEB_ORIGIN = normalizeOrigin(
  import.meta.env.VITE_WEB_URL,
  "https://moodm-winui-preview-20260924.societext.workers.dev",
);
export const MOODM_ACCOUNTS_ORIGIN = normalizeOrigin(
  import.meta.env.VITE_ACCOUNTS_URL,
  DEFAULT_ACCOUNTS,
);
export const MOODM_API_ORIGIN = normalizeOrigin(
  import.meta.env.VITE_API_URL,
  DEFAULT_ACCOUNTS,
);
export const MOODM_COVERS_ORIGIN = normalizeOrigin(import.meta.env.VITE_COVERS_PROXY_URL, "https://covers.moodm.app");
export const MOODM_IMPORT_WS_ORIGIN = normalizeOrigin(
  import.meta.env.VITE_IMPORT_WS_URL,
  "wss://import.moodm.app/v1/ws",
);
