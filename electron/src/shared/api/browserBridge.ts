import { MOODM_ACCOUNTS_ORIGIN } from "./endpoints";
import { APP_VERSION } from "../config/version";

export function installBrowserBridge(): void {
  if (typeof window === "undefined") return;
  if ((window as any).moodmElectron) return;

  const origin =
    typeof window !== "undefined" && window.location.protocol.startsWith("http")
      ? ""
      : MOODM_ACCOUNTS_ORIGIN.replace(/\/+$/, "");

  let lastBrowserStatus: { data: any; at: number } | null = null;

  const baseBridge: Record<string, any> = {
    isElectron: false,
    moodmAccount: async (input: any) => {
      const action = input?.action;
      try {
        if (action === "providers") {
          const res = await fetch(`${origin}/v1/auth/providers`, {
            signal: AbortSignal.timeout(10000),
          });
          const data: any = await res.json().catch(() => null);
          return {
            ok: res.ok,
            status: res.status,
            providers: Array.isArray(data?.providers) ? data.providers : [],
            emailResetAvailable: Boolean(data?.emailResetAvailable ?? true),
          };
        }

        if (action === "resend-email") {
          const res = await fetch(`${origin}/v1/auth/resend-recovery-email`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: input.email }),
            signal: AbortSignal.timeout(15000),
          });
          const data: any = await res.json().catch(() => ({}));
          return {
            ok: res.ok,
            status: res.status,
            message: data?.message,
            code: data?.code,
          };
        }

        if (action === "complete-email-reset") {
          const res = await fetch(`${origin}/v1/auth/complete-email-reset`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: input.email,
              code: input.code,
              newPassword: input.newPassword,
            }),
            signal: AbortSignal.timeout(15000),
          });
          const data: any = await res.json().catch(() => ({}));
          return {
            ok: res.ok,
            status: res.status,
            message: data?.message,
            code: data?.code,
          };
        }

        if (action === "login") {
          const res = await fetch(`${origin}/api/auth/sign-in/email`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: input.email,
              password: input.password,
              rememberMe: input.remember !== false,
            }),
            signal: AbortSignal.timeout(15000),
          });
          const data: any = await res.json().catch(() => ({}));
          const tok = res.headers.get("set-auth-token") || data?.token;
          if (res.ok && tok) {
            try {
              localStorage.setItem("moodm_token", tok);
              if (data?.user) localStorage.setItem("moodm_user_cache", JSON.stringify(data.user));
            } catch {}
            if (typeof window !== "undefined" && window.location.protocol.startsWith("http")) {
              void fetch("/_preview/session", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token: tok, user: data?.user || null }),
              }).catch(() => {});
            }
          }
          return {
            ok: res.ok,
            status: res.status,
            user: data?.user,
            token: tok,
            message: data?.message,
            code: data?.code,
          };
        }

        if (action === "register") {
          const res = await fetch(`${origin}/api/auth/sign-up/email`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: input.email,
              password: input.password,
              name: input.displayName || input.name || input.username,
              username: input.username,
            }),
            signal: AbortSignal.timeout(15000),
          });
          const data: any = await res.json().catch(() => ({}));
          const tok = res.headers.get("set-auth-token") || data?.token;
          if (res.ok && tok) {
            try {
              localStorage.setItem("moodm_token", tok);
              if (data?.user) localStorage.setItem("moodm_user_cache", JSON.stringify(data.user));
            } catch {}
            if (typeof window !== "undefined" && window.location.protocol.startsWith("http")) {
              void fetch("/_preview/session", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token: tok, user: data?.user || null }),
              }).catch(() => {});
            }
          }
          return {
            ok: res.ok,
            status: res.status,
            user: data?.user,
            token: tok,
            message: data?.message,
            code: data?.code,
          };
        }

        if (action === "recover") {
          const res = await fetch(`${origin}/v1/auth/reset-password`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: input.email,
              recoveryKey: input.recoveryKey,
              newPassword: input.newPassword,
            }),
            signal: AbortSignal.timeout(15000),
          });
          const data: any = await res.json().catch(() => ({}));
          return {
            ok: res.ok,
            status: res.status,
            message: data?.message,
            code: data?.code,
            rotatedRecoveryKey: data?.rotatedRecoveryKey,
          };
        }

        if (action === "session") {
          let token = localStorage.getItem("moodm_token");
          let cachedUser: any = null;
          try {
            const rawUser = localStorage.getItem("moodm_user_cache");
            if (rawUser) cachedUser = JSON.parse(rawUser);
          } catch {}

          if (!token && typeof window !== "undefined" && window.location.protocol.startsWith("http")) {
            try {
              const persisted = await fetch("/_preview/session", { signal: AbortSignal.timeout(5000) });
              if (persisted.ok) {
                const pData: any = await persisted.json().catch(() => null);
                if (pData?.token) {
                  token = pData.token;
                  try {
                    localStorage.setItem("moodm_token", pData.token);
                    if (pData.user) localStorage.setItem("moodm_user_cache", JSON.stringify(pData.user));
                  } catch {}
                  if (pData.user) cachedUser = pData.user;
                }
              }
            } catch {}
          }

          if (!token) return { ok: false, status: 401 };
          try {
            const res = await fetch(`${origin}/api/auth/get-session`, {
              headers: { Authorization: `Bearer ${token}` },
              signal: AbortSignal.timeout(10000),
            });
            const data: any = await res.json().catch(() => ({}));
            if (res.ok && data?.user) {
              try {
                localStorage.setItem("moodm_user_cache", JSON.stringify(data.user));
              } catch {}
              return {
                ok: true,
                status: res.status,
                user: data.user,
                session: data?.session,
              };
            }
            if (res.status === 401) {
              try {
                localStorage.removeItem("moodm_token");
                localStorage.removeItem("moodm_user_cache");
              } catch {}
              return { ok: false, status: 401 };
            }
          } catch {}

          if (cachedUser) {
            return { ok: true, status: 200, user: cachedUser };
          }
          return { ok: false, status: 401 };
        }

        if (action === "logout") {
          try {
            localStorage.removeItem("moodm_token");
            localStorage.removeItem("moodm_user_cache");
          } catch {}
          if (typeof window !== "undefined" && window.location.protocol.startsWith("http")) {
            void fetch("/_preview/session", { method: "DELETE" }).catch(() => {});
          }
          return { ok: true, status: 200 };
        }

        if (action === "profile-get" || action === "sync") {
          const token = localStorage.getItem("moodm_token");
          if (!token) return { ok: false, status: 401, code: "NOT_AUTHENTICATED" };
          const res = await fetch(`${origin}/v1/social/me`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(15000),
          });
          const data: any = await res.json().catch(() => null);
          return { ok: res.ok, status: res.status, profile: data, user: data };
        }

        if (action === "profile-save") {
          const token = localStorage.getItem("moodm_token");
          if (!token || !input?.profile) return { ok: false, status: 401, code: "NOT_AUTHENTICATED" };
          const res = await fetch(`${origin}/v1/social/me`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify(input.profile),
            signal: AbortSignal.timeout(15000),
          });
          const data: any = await res.json().catch(() => null);
          return { ok: res.ok, status: res.status, profile: data, message: data?.message };
        }

        if (action === "people-search") {
          const token = localStorage.getItem("moodm_token");
          const q = encodeURIComponent(String(input?.query || "ul").trim());
          const res = await fetch(`${origin}/v1/social/people?q=${q}`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            signal: AbortSignal.timeout(15000),
          });
          const data: any = await res.json().catch(() => []);
          return { ok: res.ok, status: res.status, people: Array.isArray(data) ? data : [] };
        }

        if (action === "person-get") {
          const token = localStorage.getItem("moodm_token");
          const u = encodeURIComponent(String(input?.username || "").trim());
          if (!u) return { ok: false, status: 400 };
          const res = await fetch(`${origin}/v1/social/users/${u}`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            signal: AbortSignal.timeout(15000),
          });
          const data: any = await res.json().catch(() => null);
          return { ok: res.ok, status: res.status, profile: data };
        }

        if (action === "person-follow") {
          const token = localStorage.getItem("moodm_token");
          const u = encodeURIComponent(String(input?.username || "").trim());
          if (!token || !u) return { ok: false, status: 401 };
          const res = await fetch(`${origin}/v1/social/users/${u}/follow`, {
            method: input?.follow === false ? "DELETE" : "POST",
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(15000),
          });
          const data: any = await res.json().catch(() => null);
          return { ok: res.ok, status: res.status, following: data?.following };
        }

        return { ok: false, status: 400, message: "Action not supported in browser mode." };
      } catch (err: any) {
        return {
          ok: false,
          status: 0,
          code: "NETWORK_ERROR",
          message: err?.message || "Error de red con el servidor de cuentas.",
        };
      }
    },
    moodmAgent: async (command: string, options?: { revision?: string }) => {
      if (typeof window === "undefined" || !window.location.protocol.startsWith("http")) {
        throw new Error("Motor no disponible");
      }
      const reqStart = performance.now();
      try {
        const res = await fetch("/_preview/agent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ command, options }),
          signal: AbortSignal.timeout(command === "status" ? 6000 : 25000),
        });
        if (!res.ok) throw new Error(`Agent HTTP ${res.status}`);
        const data = await res.json();
        if (command === "status" && data && typeof data === "object") {
          const halfRtt = Math.round((performance.now() - reqStart) * 0.5);
          const baseDelay = typeof data.TransportDelayMs === "number" ? data.TransportDelayMs : 0;
          data.TransportDelayMs = Math.min(1500, baseDelay + halfRtt);
          lastBrowserStatus = { data, at: Date.now() };
        }
        return data;
      } catch (err) {
        if (command === "status" && lastBrowserStatus && Date.now() - lastBrowserStatus.at < 20000) {
          return lastBrowserStatus.data;
        }
        throw err;
      }
    },
    moodmLyrics: async (title: string, artist: string, durationMs?: number) => {
      if (typeof window === "undefined" || !window.location.protocol.startsWith("http")) {
        return { syncedLyrics: null, plainLyrics: null, instrumental: false, reason: "network" };
      }
      try {
        const res = await fetch("/_preview/lyrics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, artist, durationMs }),
          signal: AbortSignal.timeout(12000),
        });
        if (!res.ok) return { syncedLyrics: null, plainLyrics: null, instrumental: false, reason: "network" };
        return res.json();
      } catch {
        return { syncedLyrics: null, plainLyrics: null, instrumental: false, reason: "network" };
      }
    },
    moodmArtwork: async (filename: string) => {
      if (typeof window === "undefined" || !window.location.protocol.startsWith("http") || !filename) {
        return null;
      }
      try {
        const res = await fetch(`/_preview/artwork?file=${encodeURIComponent(filename)}`, {
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) return null;
        const data: any = await res.json().catch(() => null);
        return typeof data?.dataUrl === "string" ? data.dataUrl : null;
      } catch {
        return null;
      }
    },
    onOAuthCompleted: () => () => {},
    onDeeplink: () => () => {},
    getAppVersion: async () => APP_VERSION,
    bundleGetStatus: async () => null,
    getAppCacheSize: async () => ({ ok: true, bytes: 0 }),
    clearAppCache: async () => ({ ok: true, clearedBytes: 0 }),
    isFullScreen: async () => Boolean(document.fullscreenElement),
    toggleFullScreen: async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {}
      return Boolean(document.fullscreenElement);
    },
  };

  (window as any).moodmElectron = new Proxy(baseBridge, {
    get(target, prop: string | symbol) {
      if (typeof prop === "string" && prop in target) {
        return target[prop];
      }
      if (typeof prop === "string" && prop.startsWith("on")) {
        return () => () => {};
      }
      return () => Promise.resolve(undefined);
    },
  });
}
