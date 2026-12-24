import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { App, BrowserWindow, IpcMain, IpcMainInvokeEvent, SafeStorage } from "electron";
import type { MeshBridge, MeshBridgeStatus } from "./meshBridge.js";
import { DEFAULT_NEMOTRON_BASE_URL, DEFAULT_NEMOTRON_MODEL } from "./nemotron-lyrics.js";

export type AuditSeverity = "P0" | "P1" | "P2";
export type AuditCategory = "infraestructura" | "mesh" | "interno" | "usuario" | "letras";
export type AuditStatus = "open" | "sent" | "resolved";

export interface AuditReport {
  id: string;
  createdAt: string;
  severity: AuditSeverity;
  category: AuditCategory;
  status: AuditStatus;
  source: "mesh+nemotron-4" | "mesh-local";
  model: string;
  title: string;
  summary: string;
  rootCause: string;
  recommendedFix: string;
  affectedFiles: string[];
  evidence: string;
  meshSnapshot: {
    status: string;
    pid: number | null;
    latencyMs: number | null;
    restartCount: number;
    lastError: string | null;
  };
  antigravityPacket: string;
}

interface StoredNemotronConfig {
  enabled?: boolean;
  model?: string;
  baseUrl?: string;
  apiKeyEncrypted?: string;
  apiKeyPlain?: string;
}

const MAX_AUDIT_REPORTS = 150;
const DEDUP_WINDOW_MS = 10 * 60_000;
const LOG_POLL_INTERVAL_MS = 35_000;

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function buildAntigravityPacket(report: Omit<AuditReport, "antigravityPacket">): string {
  const filesBlock =
    report.affectedFiles.length > 0 ? report.affectedFiles.map((f) => `- \`${f}\``).join("\n") : "- Por confirmar";
  return [
    `## [MOODM AUDIT ${report.id}] ${report.severity} · ${report.category.toUpperCase()} — ${report.title}`,
    `- **Fecha:** ${report.createdAt}`,
    `- **Motor:** ${report.source === "mesh+nemotron-4" ? `MESH × NVIDIA Nemotron 4 (${report.model})` : "MESH Telemetría Local"}`,
    `- **Estado MESH:** status=\`${report.meshSnapshot.status}\` | pid=\`${report.meshSnapshot.pid ?? "n/a"}\` | latencia=\`${report.meshSnapshot.latencyMs ?? "n/a"} ms\` | reinicios=\`${report.meshSnapshot.restartCount}\``,
    "",
    `### Resumen`,
    report.summary,
    "",
    `### Causa raíz`,
    report.rootCause,
    "",
    `### Archivos / módulos implicados`,
    filesBlock,
    "",
    `### Parche recomendado`,
    report.recommendedFix,
    "",
    `### Evidencia técnica`,
    "```text",
    report.evidence.slice(0, 1800),
    "```",
  ].join("\n");
}

export function registerMeshNemotronAuditsIpc(deps: {
  ipcMain: IpcMain;
  isTrustedMainSender: (event: IpcMainInvokeEvent) => boolean;
  app: App;
  safeStorage: SafeStorage;
  meshBridge: MeshBridge;
  getMainWindow: () => BrowserWindow | null;
}): { dispose: () => void } {
  const { ipcMain, isTrustedMainSender, app, safeStorage, meshBridge, getMainWindow } = deps;
  const userDataDir = app.getPath("userData");
  const auditsPath = path.join(userDataDir, "moodm-ai-audits.json");
  const nemotronConfigPath = path.join(userDataDir, "nemotron-lyrics-config.json");
  const mvpDir = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "Moodm", "WindowsMvp");
  const agentLogPath = path.join(mvpDir, "moodm.log");

  let reports: AuditReport[] = loadReports();
  const recentSignatures = new Map<string, number>();
  let lastLogSize = getFileSizeSafe(agentLogPath);
  let lastMeshErrorSig = "";
  let lastMeshRestarts = meshBridge.getStatus().restartCount;

  function getFileSizeSafe(filePath: string): number {
    try {
      return fs.existsSync(filePath) ? fs.statSync(filePath).size : 0;
    } catch {
      return 0;
    }
  }

  function loadReports(): AuditReport[] {
    try {
      if (fs.existsSync(auditsPath)) {
        const parsed = JSON.parse(fs.readFileSync(auditsPath, "utf8"));
        if (Array.isArray(parsed)) return parsed.slice(0, MAX_AUDIT_REPORTS);
      }
    } catch {
      // ignore
    }
    return [];
  }

  function saveReports(): void {
    try {
      fs.mkdirSync(path.dirname(auditsPath), { recursive: true });
      fs.writeFileSync(auditsPath, JSON.stringify(reports.slice(0, MAX_AUDIT_REPORTS), null, 2), "utf8");
    } catch {
      // non-fatal
    }
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send("audits:updated", { count: reports.length });
    }
  }

  function resolveNemotronCredentials(): { apiKey: string; model: string; baseUrl: string; enabled: boolean } {
    let cfg: StoredNemotronConfig = {};
    try {
      if (fs.existsSync(nemotronConfigPath)) {
        cfg = JSON.parse(fs.readFileSync(nemotronConfigPath, "utf8")) as StoredNemotronConfig;
      }
    } catch {
      // ignore
    }
    let apiKey = (process.env.NVIDIA_API_KEY || process.env.NEMOTRON_API_KEY || "").trim();
    if (cfg.apiKeyEncrypted) {
      try {
        if (safeStorage.isEncryptionAvailable()) {
          const dec = safeStorage.decryptString(Buffer.from(cfg.apiKeyEncrypted, "base64")).trim();
          if (dec) apiKey = dec;
        }
      } catch {
        // ignore
      }
    } else if (cfg.apiKeyPlain?.trim()) {
      apiKey = cfg.apiKeyPlain.trim();
    }
    return {
      apiKey,
      model: cfg.model?.trim() || DEFAULT_NEMOTRON_MODEL,
      baseUrl: cfg.baseUrl?.trim() || DEFAULT_NEMOTRON_BASE_URL,
      enabled: Boolean(apiKey) && cfg.enabled !== false,
    };
  }

  function collectInfraSnapshot(): { dbSummary: string; recentLogErrors: string[]; mesh: MeshBridgeStatus } {
    const mesh = meshBridge.getStatus();
    const dbPath = path.join(mvpDir, "moodm.db");
    const walPath = dbPath + "-wal";
    const shmPath = dbPath + "-shm";
    const dbMb = (getFileSizeSafe(dbPath) / (1024 * 1024)).toFixed(2);
    const walMb = (getFileSizeSafe(walPath) / (1024 * 1024)).toFixed(2);
    const hasShm = fs.existsSync(shmPath);
    const dbSummary = `moodm.db=${dbMb} MB | -wal=${walMb} MB | -shm=${hasShm ? "presente" : "ausente"} | RAM_main=${Math.round(process.memoryUsage().rss / (1024 * 1024))} MB`;

    let recentLogErrors: string[] = [];
    try {
      if (fs.existsSync(agentLogPath)) {
        const content = fs.readFileSync(agentLogPath, "utf8");
        const lines = content.split(/\r?\n/).filter(Boolean).slice(-60);
        recentLogErrors = lines
          .filter((l) => /AGENT_FATAL|OBSERVATION_ERROR|IPC_CMD_ERROR|Exception|Error/i.test(l))
          .slice(-10);
      }
    } catch {
      // ignore
    }

    return { dbSummary, recentLogErrors, mesh };
  }

  async function generateAuditReport(input: {
    signature: string;
    category: AuditCategory;
    defaultSeverity: AuditSeverity;
    title: string;
    evidence: string;
    bypassDedup?: boolean;
  }): Promise<AuditReport | null> {
    const now = Date.now();
    if (!input.bypassDedup) {
      const prev = recentSignatures.get(input.signature);
      if (prev && now - prev < DEDUP_WINDOW_MS) return null;
      recentSignatures.set(input.signature, now);
    }

    const infra = collectInfraSnapshot();
    const creds = resolveNemotronCredentials();
    const latencyMs =
      typeof infra.mesh.lastLatencyUs === "number" ? Math.round((infra.mesh.lastLatencyUs / 1000) * 10) / 10 : null;

    const meshSnapshot = {
      status: infra.mesh.status,
      pid: infra.mesh.pid,
      latencyMs,
      restartCount: infra.mesh.restartCount,
      lastError: infra.mesh.lastError,
    };

    const fullEvidence = [
      input.evidence.trim(),
      `--- TELEMETRÍA MESH & INFRA ---`,
      `MESH: status=${infra.mesh.status}, pid=${infra.mesh.pid ?? "n/a"}, latency=${latencyMs ?? "n/a"}ms, restarts=${infra.mesh.restartCount}, lastError=${infra.mesh.lastError ?? "none"}`,
      infra.dbSummary,
      infra.recentLogErrors.length ? `Últimos errores moodm.log:\n${infra.recentLogErrors.slice(-5).join("\n")}` : "moodm.log: sin errores recientes",
    ]
      .filter(Boolean)
      .join("\n");

    let severity: AuditSeverity = input.defaultSeverity;
    let category: AuditCategory = input.category;
    let title = input.title;
    let summary = `Incidente detectado en ${input.category} y capturado por el nodo MESH.`;
    let rootCause = "Pendiente de análisis profundo (configura tu NVIDIA API Key de Nemotron 4 para diagnóstico neuronal automático).";
    let recommendedFix = "Revisa la evidencia adjunta y envía este reporte a Antigravity para aplicar el parche.";
    let affectedFiles: string[] = [];
    let source: AuditReport["source"] = "mesh-local";

    if (creds.enabled && creds.apiKey) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 24_000);
      try {
        const prompt = [
          "Eres el auditor técnico autónomo de Moodm (arquitectura MESH + NVIDIA Nemotron 4).",
          "Analiza este incidente real de producción en Moodm (Electron + React + .NET Moodm.Agent + Rust mesh.exe + SQLite) y genera un reporte técnico preciso en español para enviarlo al ingeniero Antigravity.",
          `Categoría inicial: ${input.category} | Severidad inicial: ${input.defaultSeverity}`,
          `Título preliminar: ${input.title}`,
          `Evidencia:\n${fullEvidence.slice(0, 2600)}`,
          "Responde EXCLUSIVAMENTE con JSON válido:",
          '{"severity":"P0"|"P1"|"P2","category":"infraestructura"|"mesh"|"interno"|"usuario"|"letras","title":"título conciso","summary":"resumen de 1-2 frases","rootCause":"causa raíz técnica concreta","recommendedFix":"pasos exactos del parche","affectedFiles":["ruta/relativa.ts"]}',
        ].join("\n");

        const res = await fetch(creds.baseUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${creds.apiKey}`,
          },
          body: JSON.stringify({
            model: creds.model,
            messages: [
              {
                role: "system",
                content:
                  "Eres NVIDIA Nemotron 4 conectado al nodo MOODM MESH como auditor de ingeniería en tiempo real. Devuelve solo JSON estricto.",
              },
              { role: "user", content: prompt },
            ],
            temperature: 0.12,
            max_tokens: 900,
            stream: false,
            chat_template_kwargs: { enable_thinking: false },
          }),
          signal: controller.signal,
        });

        if (res.ok) {
          const data = (await res.json()) as {
            choices?: Array<{ message?: { content?: string | null; reasoning_content?: string | null } }>;
          };
          const msg = data?.choices?.[0]?.message;
          const content = (msg?.content || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim() || (msg?.reasoning_content || "").trim();
          const parsed = extractJsonObject(content);
          if (parsed) {
            source = "mesh+nemotron-4";
            if (parsed.severity === "P0" || parsed.severity === "P1" || parsed.severity === "P2") {
              severity = parsed.severity;
            }
            if (
              parsed.category === "infraestructura" ||
              parsed.category === "mesh" ||
              parsed.category === "interno" ||
              parsed.category === "usuario" ||
              parsed.category === "letras"
            ) {
              category = parsed.category;
            }
            if (typeof parsed.title === "string" && parsed.title.trim()) title = parsed.title.trim().slice(0, 120);
            if (typeof parsed.summary === "string" && parsed.summary.trim()) summary = parsed.summary.trim().slice(0, 400);
            if (typeof parsed.rootCause === "string" && parsed.rootCause.trim()) rootCause = parsed.rootCause.trim().slice(0, 500);
            if (typeof parsed.recommendedFix === "string" && parsed.recommendedFix.trim()) {
              recommendedFix = parsed.recommendedFix.trim().slice(0, 600);
            }
            if (Array.isArray(parsed.affectedFiles)) {
              affectedFiles = parsed.affectedFiles
                .map((x) => String(x || "").trim())
                .filter(Boolean)
                .slice(0, 8);
            }
          }
        }
      } catch {
        // Keep local mesh report if network/API fails
      } finally {
        clearTimeout(timer);
      }
    }

    const id = `AUD-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    const base: Omit<AuditReport, "antigravityPacket"> = {
      id,
      createdAt: new Date().toISOString(),
      severity,
      category,
      status: "open",
      source,
      model: creds.model,
      title,
      summary,
      rootCause,
      recommendedFix,
      affectedFiles,
      evidence: fullEvidence,
      meshSnapshot,
    };

    const report: AuditReport = {
      ...base,
      antigravityPacket: buildAntigravityPacket(base),
    };

    reports = [report, ...reports].slice(0, MAX_AUDIT_REPORTS);
    saveReports();
    return report;
  }

  // 1. Live subscription to MESH bridge anomalies
  const unsubMesh = meshBridge.subscribe((st) => {
    if (st.status === "error" || st.status === "fallback") {
      const sig = `mesh:${st.status}:${st.lastError || "none"}`;
      if (sig !== lastMeshErrorSig) {
        lastMeshErrorSig = sig;
        void generateAuditReport({
          signature: sig,
          category: "mesh",
          defaultSeverity: st.status === "error" ? "P0" : "P1",
          title: `Anomalía en nodo MOODM MESH (${st.status})`,
          evidence: `MESH entró en estado '${st.status}'. Último error: ${st.lastError || "sin detalle"}. Reinicios: ${st.restartCount}.`,
        });
      }
    } else if (st.restartCount > lastMeshRestarts) {
      lastMeshRestarts = st.restartCount;
      void generateAuditReport({
        signature: `mesh:restart:${st.restartCount}`,
        category: "mesh",
        defaultSeverity: "P1",
        title: `Reinicio automático de mesh.exe (#${st.restartCount})`,
        evidence: `mesh.exe se reinició automáticamente. Último error: ${st.lastError || "desconocido"}.`,
      });
    } else if (typeof st.lastLatencyUs === "number" && st.lastLatencyUs > 180_000) {
      void generateAuditReport({
        signature: "mesh:high_latency",
        category: "mesh",
        defaultSeverity: "P2",
        title: `Latencia alta en Named Pipe MESH (${Math.round(st.lastLatencyUs / 1000)} ms)`,
        evidence: `MESH registró una latencia de ${(st.lastLatencyUs / 1000).toFixed(1)} ms en ${st.pipeName}.`,
      });
    }
  });

  // 2. Periodic lightweight watcher for moodm.log infrastructure errors
  const logTimer = setInterval(() => {
    try {
      const size = getFileSizeSafe(agentLogPath);
      if (size <= lastLogSize) {
        lastLogSize = size;
        return;
      }
      const start = Math.max(0, size - 4096);
      const fd = fs.openSync(agentLogPath, "r");
      const buf = Buffer.alloc(size - start);
      fs.readSync(fd, buf, 0, buf.length, start);
      fs.closeSync(fd);
      lastLogSize = size;

      const deltaLines = buf
        .toString("utf8")
        .split(/\r?\n/)
        .filter((l) => /AGENT_FATAL|SqliteException|IPC_CMD_ERROR|OBSERVATION_ERROR/i.test(l));

      if (deltaLines.length > 0) {
        const sample = deltaLines.slice(-5).join("\n");
        const isFatal = /AGENT_FATAL|SqliteException/i.test(sample);
        void generateAuditReport({
          signature: `agent-log:${isFatal ? "fatal" : "obs"}:${deltaLines[deltaLines.length - 1].slice(34, 80)}`,
          category: "infraestructura",
          defaultSeverity: isFatal ? "P0" : "P1",
          title: isFatal ? "Fallo crítico en Moodm.Agent / SQLite" : "Error recurrente detectado en Moodm.Agent",
          evidence: sample,
        });
      }
    } catch {
      // ignore read races
    }
  }, LOG_POLL_INTERVAL_MS);

  // 3. Process-level uncaught errors
  const onUnhandled = (reason: unknown) => {
    const msg = reason instanceof Error ? `${reason.message}\n${reason.stack || ""}` : String(reason);
    void generateAuditReport({
      signature: `internal:unhandled:${msg.slice(0, 80)}`,
      category: "interno",
      defaultSeverity: "P1",
      title: "Excepción interna no controlada en Electron Main",
      evidence: msg.slice(0, 1400),
    });
  };
  process.on("unhandledRejection", onUnhandled);

  // IPC Handlers (owner UI guarded + trusted main sender)
  ipcMain.handle("audits:list", (event) => {
    if (!isTrustedMainSender(event)) return null;
    const creds = resolveNemotronCredentials();
    const infra = collectInfraSnapshot();
    return {
      reports,
      meshStatus: infra.mesh,
      dbSummary: infra.dbSummary,
      nemotronConnected: creds.enabled && Boolean(creds.apiKey),
      nemotronModel: creds.model,
      stats: {
        total: reports.length,
        open: reports.filter((r) => r.status === "open").length,
        p0: reports.filter((r) => r.status === "open" && r.severity === "P0").length,
        p1: reports.filter((r) => r.status === "open" && r.severity === "P1").length,
      },
    };
  });

  ipcMain.handle("audits:run-now", async (event) => {
    if (!isTrustedMainSender(event)) return null;
    const infra = collectInfraSnapshot();
    const hasFatal = infra.recentLogErrors.some((l) => /AGENT_FATAL|SqliteException/i.test(l));
    const hasMeshErr = infra.mesh.status === "error" || infra.mesh.status === "fallback";
    const severity: AuditSeverity = hasFatal || hasMeshErr ? "P0" : infra.recentLogErrors.length > 0 ? "P1" : "P2";
    return generateAuditReport({
      signature: `manual-scan:${Date.now()}`,
      category: hasMeshErr ? "mesh" : "infraestructura",
      defaultSeverity: severity,
      title:
        severity === "P2"
          ? "Auditoría integral del sistema (MESH × Nemotron 4)"
          : "Auditoría integral: anomalías detectadas en vivo",
      evidence: [
        "Auditoría completa disparada manualmente desde el panel personal de Moodm.",
        infra.recentLogErrors.length
          ? `Errores encontrados en moodm.log:\n${infra.recentLogErrors.join("\n")}`
          : "Sin errores recientes en moodm.log.",
      ].join("\n"),
      bypassDedup: true,
    });
  });

  ipcMain.handle(
    "audits:report-issue",
    async (
      event,
      payload: {
        category?: AuditCategory;
        severity?: AuditSeverity;
        title: string;
        description: string;
      },
    ) => {
      if (!isTrustedMainSender(event)) return null;
      const title = String(payload?.title || "").trim().slice(0, 120);
      const description = String(payload?.description || "").trim().slice(0, 2000);
      if (!title && !description) return null;
      return generateAuditReport({
        signature: `user-report:${Date.now()}`,
        category: payload?.category || "usuario",
        defaultSeverity: payload?.severity || "P1",
        title: title || "Reporte manual de usuario / incidente",
        evidence: description || title,
        bypassDedup: true,
      });
    },
  );

  ipcMain.handle("audits:set-status", (event, input: { id: string; status: AuditStatus }) => {
    if (!isTrustedMainSender(event)) return false;
    const target = reports.find((r) => r.id === input?.id);
    if (!target) return false;
    if (input.status === "open" || input.status === "sent" || input.status === "resolved") {
      target.status = input.status;
      saveReports();
      return true;
    }
    return false;
  });

  ipcMain.handle("audits:clear-resolved", (event) => {
    if (!isTrustedMainSender(event)) return 0;
    const before = reports.length;
    reports = reports.filter((r) => r.status !== "resolved");
    saveReports();
    return before - reports.length;
  });

  return {
    dispose: () => {
      unsubMesh();
      clearInterval(logTimer);
      process.off("unhandledRejection", onUnhandled);
    },
  };
}
