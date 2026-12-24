import { useCallback, useEffect, useState } from "react";

export interface MeshPlaybackSnapshot {
  sourceId: string;
  sessionId: string;
  sessionEpoch: number;
  trackId: string;
  title: string;
  artist: string;
  album: string;
  artworkPath: string;
  state: "Playing" | "Paused" | "Stopped";
  positionMs: number;
  durationMs: number;
  playbackRate: number;
  observedAtUnixMs: number;
  sequence: number;
}

export interface MeshBridgeStatus {
  version: string;
  status: "disabled" | "starting" | "connected" | "reconnecting" | "fallback" | "error";
  enabled: boolean;
  readOnly: boolean;
  fallback: boolean;
  fallbackActive: boolean;
  pipeName: string;
  binaryPath: string | null;
  pid: number | null;
  restartCount: number;
  maxRestarts: number;
  lastError: string | null;
  lastLatencyUs: number | null;
  lastSeq: number;
  lastUpdatedAt: number | null;
  snapshot: MeshPlaybackSnapshot | null;
  widget: { title?: string; playing?: boolean } | null;
}

export function useMeshBridge() {
  const [meshStatus, setMeshStatus] = useState<MeshBridgeStatus | null>(null);

  useEffect(() => {
    const api = (window as any).moodmElectron;
    if (!api?.meshGetStatus) return;

    let mounted = true;
    void api
      .meshGetStatus()
      .then((s: MeshBridgeStatus) => {
        if (mounted && s) setMeshStatus(s);
      })
      .catch(() => {});

    const unsub = api.onMeshStatus?.((next: MeshBridgeStatus) => {
      if (mounted && next) setMeshStatus(next);
    });

    return () => {
      mounted = false;
      if (typeof unsub === "function") unsub();
    };
  }, []);

  const setMeshConfig = useCallback(
    async (patch: { enabled?: boolean; readOnly?: boolean; fallback?: boolean }) => {
      const api = (window as any).moodmElectron;
      if (!api?.meshSetConfig) return null;
      const next = await api.meshSetConfig(patch);
      if (next) setMeshStatus(next);
      return next as MeshBridgeStatus;
    },
    [],
  );

  const sendMeshControl = useCallback(async (action: "toggle" | "next" | "previous") => {
    const api = (window as any).moodmElectron;
    if (!api?.meshControl) {
      return { ok: false, code: "IPC_UNAVAILABLE", detail: "meshControl IPC unavailable" };
    }
    return api.meshControl(action);
  }, []);

  const isMeshAuthoritative = Boolean(
    meshStatus &&
      meshStatus.enabled &&
      meshStatus.status === "connected" &&
      !meshStatus.fallbackActive &&
      meshStatus.snapshot,
  );

  return {
    meshStatus,
    isMeshAuthoritative,
    setMeshConfig,
    sendMeshControl,
  };
}

export function useMeshLivePosition(snapshot: MeshPlaybackSnapshot | null): number {
  const [pos, setPos] = useState(snapshot?.positionMs ?? 0);

  useEffect(() => {
    if (!snapshot) {
      setPos(0);
      return;
    }
    const basePos = snapshot.positionMs;
    const baseTime = snapshot.observedAtUnixMs || Date.now();
    const rate = snapshot.playbackRate > 0 ? snapshot.playbackRate : 1;
    const duration = snapshot.durationMs || 0;

    const compute = () => {
      if (snapshot.state !== "Playing") return basePos;
      const elapsed = Math.max(0, Date.now() - baseTime) * rate;
      const next = basePos + elapsed;
      return duration > 0 ? Math.min(duration, next) : next;
    };

    setPos(compute());
    if (snapshot.state !== "Playing") return;

    const timer = window.setInterval(() => {
      setPos(compute());
    }, 250);
    return () => window.clearInterval(timer);
  }, [
    snapshot?.trackId,
    snapshot?.state,
    snapshot?.positionMs,
    snapshot?.durationMs,
    snapshot?.observedAtUnixMs,
    snapshot?.playbackRate,
  ]);

  return Math.round(pos);
}
