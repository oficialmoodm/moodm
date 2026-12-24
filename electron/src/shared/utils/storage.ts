const pendingWrites = new Map<string, string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function flushPendingWrites() {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (typeof localStorage === "undefined" || pendingWrites.size === 0) return;
  for (const [name, value] of pendingWrites.entries()) {
    try {
      localStorage.setItem(name, value);
    } catch {}
  }
  pendingWrites.clear();
}

function scheduleFlush() {
  if (typeof window === "undefined" || flushTimer !== null) return;
  flushTimer = setTimeout(flushPendingWrites, 1000);
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", flushPendingWrites);
  window.addEventListener("pagehide", flushPendingWrites);
}

export const debouncedStorage = {
  getItem: (name: string) => {
    if (typeof window === "undefined" || typeof localStorage === "undefined") return null;
    if (pendingWrites.has(name)) {
      return pendingWrites.get(name)!;
    }
    return localStorage.getItem(name);
  },
  setItem: (name: string, value: string) => {
    if (typeof window === "undefined") return;
    pendingWrites.set(name, value);
    scheduleFlush();
  },
  removeItem: (name: string) => {
    if (typeof window === "undefined") return;
    pendingWrites.delete(name);
    if (pendingWrites.size === 0 && flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(name);
    }
  },
  flush: flushPendingWrites,
};
