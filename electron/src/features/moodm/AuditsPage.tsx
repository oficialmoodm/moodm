import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import {
  LuActivity,
  LuCheck,
  LuCopy,
  LuCpu,
  LuRefreshCw,
  LuSend,
  LuShieldAlert,
  LuSparkles,
  LuTrash2,
} from "react-icons/lu";
import { useAuthStore } from "@/features/auth/store/authStore";
import { isOwnerAccount } from "./ownerAccess";
import type {
  AuditCategory,
  AuditReport,
  AuditSeverity,
  AuditStatus,
} from "../../../electron/mesh-nemotron-audits";

type FilterMode = "all" | "open" | "infraestructura" | "mesh" | "interno" | "usuario" | "resolved";

const SEVERITY_STYLE: Record<AuditSeverity, { bg: string; border: string; color: string; label: string }> = {
  P0: { bg: "rgba(255, 82, 82, 0.16)", border: "rgba(255, 82, 82, 0.45)", color: "#ffb4b4", label: "P0 CRÍTICO" },
  P1: { bg: "rgba(245, 178, 72, 0.16)", border: "rgba(245, 178, 72, 0.42)", color: "#ffe0a6", label: "P1 MAYOR" },
  P2: { bg: "rgba(138, 206, 163, 0.14)", border: "rgba(138, 206, 163, 0.36)", color: "#d5f5e3", label: "P2 MEDIO" },
};

export function AuditsPage() {
  const user = useAuthStore((s) => s.user);
  const allowed = isOwnerAccount(user);

  const [reports, setReports] = useState<AuditReport[]>([]);
  const [meshStatus, setMeshStatus] = useState<any>(null);
  const [dbSummary, setDbSummary] = useState("");
  const [nemotronConnected, setNemotronConnected] = useState(false);
  const [nemotronModel, setNemotronModel] = useState("nvidia/nemotron-4-340b-instruct");
  const [stats, setStats] = useState({ total: 0, open: 0, p0: 0, p1: 0 });
  const [filter, setFilter] = useState<FilterMode>("all");
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedEvidence, setExpandedEvidence] = useState<Record<string, boolean>>({});

  // Quick Nemotron key setup right inside Audits
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [keyStatus, setKeyStatus] = useState<string | null>(null);

  // Monolith x Nemotron Professor mode
  const [monolithPrompt, setMonolithPrompt] = useState("");
  const [monolithAnswer, setMonolithAnswer] = useState<string | null>(null);
  const [monolithBusy, setMonolithBusy] = useState(false);

  // Manual / user issue reporter
  const [issueTitle, setIssueTitle] = useState("");
  const [issueDesc, setIssueDesc] = useState("");
  const [issueCategory, setIssueCategory] = useState<AuditCategory>("usuario");
  const [issueSeverity, setIssueSeverity] = useState<AuditSeverity>("P1");

  const loadAudits = useCallback(async () => {
    const api = window.moodmElectron?.moodmAudits;
    if (!api) return;
    const data = await api.list().catch(() => null);
    if (!data) return;
    setReports(data.reports || []);
    setMeshStatus(data.meshStatus || null);
    setDbSummary(data.dbSummary || "");
    setNemotronConnected(Boolean(data.nemotronConnected));
    setNemotronModel(data.nemotronModel || "nvidia/nemotron-4-340b-instruct");
    setStats(data.stats || { total: 0, open: 0, p0: 0, p1: 0 });
  }, []);

  useEffect(() => {
    if (!allowed) return;
    void loadAudits();
    const unsub = window.moodmElectron?.moodmAudits?.onUpdated(() => {
      void loadAudits();
    });
    return () => {
      unsub?.();
    };
  }, [allowed, loadAudits]);

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (filter === "all") return true;
      if (filter === "open") return r.status !== "resolved";
      if (filter === "resolved") return r.status === "resolved";
      return r.category === filter;
    });
  }, [filter, reports]);

  if (!allowed) {
    return <Navigate to="/" replace />;
  }

  const handleRunFullAudit = async () => {
    const api = window.moodmElectron?.moodmAudits;
    if (!api || busy) return;
    setBusy(true);
    try {
      await api.runNow();
      await loadAudits();
    } finally {
      setBusy(false);
    }
  };

  const handleReportIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    const api = window.moodmElectron?.moodmAudits;
    if (!api || busy || (!issueTitle.trim() && !issueDesc.trim())) return;
    setBusy(true);
    try {
      await api.reportIssue({
        category: issueCategory,
        severity: issueSeverity,
        title: issueTitle.trim(),
        description: issueDesc.trim(),
      });
      setIssueTitle("");
      setIssueDesc("");
      await loadAudits();
    } finally {
      setBusy(false);
    }
  };

  const handleCopyForAntigravity = async (report: AuditReport) => {
    try {
      await navigator.clipboard.writeText(report.antigravityPacket);
      setCopiedId(report.id);
      if (report.status === "open") {
        await window.moodmElectron?.moodmAudits?.setStatus({ id: report.id, status: "sent" });
        await loadAudits();
      }
      window.setTimeout(() => setCopiedId((cur) => (cur === report.id ? null : cur)), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSetStatus = async (id: string, status: AuditStatus) => {
    await window.moodmElectron?.moodmAudits?.setStatus({ id, status });
    await loadAudits();
  };

  const handleClearResolved = async () => {
    await window.moodmElectron?.moodmAudits?.clearResolved();
    await loadAudits();
  };

  const handleSaveNemotronKey = async () => {
    const clean = apiKeyInput.trim();
    if (!clean || !window.moodmElectron?.moodmNemotron) return;
    setBusy(true);
    setKeyStatus("Guardando y probando conexión con Nemotron 4...");
    try {
      await window.moodmElectron.moodmNemotron.saveConfig({ apiKey: clean, enabled: true });
      const test = await window.moodmElectron.moodmNemotron.testConnection();
      setApiKeyInput("");
      setKeyStatus(test.ok ? `Conectado: ${test.message}` : `Error: ${test.message || test.error}`);
      await loadAudits();
    } finally {
      setBusy(false);
    }
  };

  const handleAskMonolith = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = monolithPrompt.trim();
    if (!q || monolithBusy || !window.moodmElectron?.moodmNemotron?.monolithTeach) return;
    setMonolithBusy(true);
    try {
      const res = await window.moodmElectron.moodmNemotron.monolithTeach({
        question: q,
        trackTitle: meshStatus?.snapshot?.title,
        trackArtist: meshStatus?.snapshot?.artist,
      });
      setMonolithAnswer(
        res.ok
          ? res.answer
          : `No se pudo consultar a Monolith × Nemotron: ${res.error || "verifica tu API Key."}`,
      );
    } finally {
      setMonolithBusy(false);
    }
  };

  const meshLatencyMs =
    typeof meshStatus?.lastLatencyUs === "number"
      ? `${(meshStatus.lastLatencyUs / 1000).toFixed(1)} ms`
      : "—";

  return (
    <div className="moodm-home-stage" style={{ paddingBottom: 40 }}>
      <div className="moodm-home-hero">
        <div className="moodm-hero-kicker-row">
          <p className="moodm-kicker">CUENTA PERSONAL · AUDITORÍAS AUTÓNOMAS</p>
          <span className="moodm-atmosphere-pill">
            <LuCpu size={12} /> MESH × {nemotronConnected ? "NVIDIA Nemotron 4 Activo" : "Telemetría Local"}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <h1 className="moodm-hero-title">Centro de Auditorías IA</h1>
          <div style={{ display: "flex", gap: 10 }}>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRunFullAudit()}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "10px 16px",
                borderRadius: 12,
                background: "rgb(var(--mood-primary, 138 206 163))",
                color: "#090b10",
                fontWeight: 700,
                fontSize: 13,
                border: "none",
                cursor: busy ? "wait" : "pointer",
              }}
            >
              <LuRefreshCw size={15} />
              {busy ? "Auditando..." : "Ejecutar auditoría completa"}
            </button>
          </div>
        </div>
      </div>

      {/* Top Grid: MESH × Nemotron 4 Link + Quick User/Internal Report */}
      <div className="moodm-grid">
        <section className="moodm-card">
          <div className="moodm-card-heading">
            <span>ENLACE NEURONAL · MESH × NEMOTRON 4</span>
            <span style={{ color: nemotronConnected ? "rgb(var(--mood-primary))" : "#e5b869", fontSize: 11 }}>
              {nemotronConnected ? "CONECTADO" : "FALTA API KEY"}
            </span>
          </div>

          <div className="moodm-pulse-metrics-grid" style={{ marginBottom: 16 }}>
            <div className="moodm-pulse-tile">
              <span className="pulse-icon"><LuActivity size={17} /></span>
              <div className="pulse-text">
                <small>Nodo MOODM MESH</small>
                <strong>{meshStatus?.status || "iniciando"} · {meshLatencyMs}</strong>
              </div>
            </div>
            <div className="moodm-pulse-tile">
              <span className="pulse-icon"><LuSparkles size={17} /></span>
              <div className="pulse-text">
                <small>Motor IA</small>
                <strong>{nemotronModel.split("/").pop()}</strong>
              </div>
            </div>
            <div className="moodm-pulse-tile">
              <span className="pulse-icon"><LuShieldAlert size={17} /></span>
              <div className="pulse-text">
                <small>Incidentes abiertos</small>
                <strong>{stats.open} ({stats.p0} P0 · {stats.p1} P1)</strong>
              </div>
            </div>
            <div className="moodm-pulse-tile">
              <span className="pulse-icon"><LuCpu size={17} /></span>
              <div className="pulse-text">
                <small>PID MESH / Reinicios</small>
                <strong>{meshStatus?.pid ?? "—"} / {meshStatus?.restartCount ?? 0}</strong>
              </div>
            </div>
          </div>

          {dbSummary && (
            <div style={{ fontSize: 11.5, color: "#9ba6a8", fontFamily: "monospace", marginBottom: 14 }}>
              {dbSummary}
            </div>
          )}

          <div style={{ display: "flex", gap: 8 }}>
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder={nemotronConnected ? "Actualizar NVIDIA API Key (nvapi-...)" : "Pega tu NVIDIA API Key (nvapi-...) para activar Nemotron 4"}
              style={{
                flex: 1,
                padding: "9px 12px",
                borderRadius: 10,
                border: "1px solid rgba(255,255,255,0.14)",
                background: "rgba(9,12,16,0.7)",
                color: "#fff",
                fontSize: 12,
              }}
            />
            <button
              type="button"
              disabled={!apiKeyInput.trim() || busy}
              onClick={() => void handleSaveNemotronKey()}
              style={{
                padding: "9px 14px",
                borderRadius: 10,
                border: "1px solid rgba(255,255,255,0.18)",
                background: "rgba(255,255,255,0.08)",
                color: "#fff",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Conectar
            </button>
          </div>
          {keyStatus && (
            <p style={{ margin: "8px 0 0", fontSize: 11.5, color: "#cfe5dc" }}>{keyStatus}</p>
          )}
        </section>

        <section className="moodm-card">
          <div className="moodm-card-heading">
            <span>REGISTRAR PROBLEMA PARA AUDITORÍA IA</span>
            <span>Enviable a Antigravity</span>
          </div>

          <form onSubmit={(e) => void handleReportIssue(e)} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", gap: 8 }}>
              <select
                value={issueCategory}
                onChange={(e) => setIssueCategory(e.target.value as AuditCategory)}
                style={{
                  flex: 1,
                  padding: "8px 10px",
                  borderRadius: 10,
                  border: "1px solid rgba(255,255,255,0.14)",
                  background: "rgba(12,16,22,0.85)",
                  color: "#fff",
                  fontSize: 12,
                }}
              >
                <option value="usuario">Reporte de usuario</option>
                <option value="interno">Fallo interno (App/UI)</option>
                <option value="infraestructura">Infraestructura / SQLite / Agent</option>
                <option value="mesh">MOODM MESH / Named Pipe</option>
                <option value="letras">Letras / Sincronización</option>
              </select>

              <select
                value={issueSeverity}
                onChange={(e) => setIssueSeverity(e.target.value as AuditSeverity)}
                style={{
                  width: 120,
                  padding: "8px 10px",
                  borderRadius: 10,
                  border: "1px solid rgba(255,255,255,0.14)",
                  background: "rgba(12,16,22,0.85)",
                  color: "#fff",
                  fontSize: 12,
                }}
              >
                <option value="P0">P0 Crítico</option>
                <option value="P1">P1 Mayor</option>
                <option value="P2">P2 Medio</option>
              </select>
            </div>

            <input
              type="text"
              value={issueTitle}
              onChange={(e) => setIssueTitle(e.target.value)}
              placeholder="Título breve del fallo (ej. Letras se desfasan al cambiar de pista)"
              style={{
                padding: "9px 12px",
                borderRadius: 10,
                border: "1px solid rgba(255,255,255,0.14)",
                background: "rgba(9,12,16,0.7)",
                color: "#fff",
                fontSize: 12.5,
              }}
            />

            <textarea
              rows={3}
              value={issueDesc}
              onChange={(e) => setIssueDesc(e.target.value)}
              placeholder="Describe qué pasó o pega lo que reportó el usuario. MESH + Nemotron 4 adjuntarán telemetría, causa raíz y paquete listo para Antigravity..."
              style={{
                padding: "9px 12px",
                borderRadius: 10,
                border: "1px solid rgba(255,255,255,0.14)",
                background: "rgba(9,12,16,0.7)",
                color: "#fff",
                fontSize: 12,
                resize: "vertical",
              }}
            />

            <button
              type="submit"
              disabled={busy || (!issueTitle.trim() && !issueDesc.trim())}
              style={{
                alignSelf: "flex-end",
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                padding: "9px 15px",
                borderRadius: 10,
                border: "none",
                background: "#ffffff",
                color: "#090b10",
                fontWeight: 700,
                fontSize: 12.5,
                cursor: "pointer",
              }}
            >
              <LuSend size={14} />
              Auditar con MESH + Nemotron 4
            </button>
          </form>
        </section>
      </div>

      {/* Monolith × Nemotron Professor Card */}
      <section className="moodm-card" style={{ marginBottom: 20 }}>
        <div className="moodm-card-heading">
          <span>MONOLITH × NEMOTRON · MODO PROFESOR (RED NEURONAL MOOD)</span>
          <span>
            {meshStatus?.snapshot?.title
              ? `Contexto en vivo: ${meshStatus.snapshot.title}`
              : "Listo para enseñar"}
          </span>
        </div>
        <form onSubmit={(e) => void handleAskMonolith(e)} style={{ display: "flex", gap: 10, marginBottom: monolithAnswer ? 12 : 0 }}>
          <input
            type="text"
            value={monolithPrompt}
            onChange={(e) => setMonolithPrompt(e.target.value)}
            placeholder="Pregúntale a Monolith × Nemotron (idioma de la canción actual, armonía, pronunciación, arquitectura de Moodm)..."
            style={{
              flex: 1,
              padding: "10px 12px",
              borderRadius: 10,
              border: "1px solid rgba(255,255,255,0.14)",
              background: "rgba(9,12,16,0.72)",
              color: "#fff",
              fontSize: 12.5,
            }}
          />
          <button
            type="submit"
            disabled={monolithBusy || !monolithPrompt.trim()}
            style={{
              padding: "10px 16px",
              borderRadius: 10,
              border: "none",
              background: "rgb(var(--mood-primary, 138 206 163))",
              color: "#090b10",
              fontWeight: 700,
              fontSize: 12.5,
              cursor: monolithBusy ? "wait" : "pointer",
            }}
          >
            {monolithBusy ? "Pensando..." : "Preguntar a Monolith"}
          </button>
        </form>
        {monolithAnswer && (
          <div
            style={{
              padding: 14,
              borderRadius: 12,
              background: "rgba(255,255,255,0.035)",
              border: "1px solid rgba(255,255,255,0.08)",
              color: "#e6f0ee",
              fontSize: 13,
              lineHeight: 1.6,
              whiteSpace: "pre-wrap",
            }}
          >
            {monolithAnswer}
          </div>
        )}
      </section>

      {/* Reports List */}
      <section className="moodm-card">
        <div className="moodm-card-heading">
          <span>REPORTES DE AUDITORÍA ({filteredReports.length})</span>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {(["all", "open", "infraestructura", "mesh", "interno", "usuario", "resolved"] as FilterMode[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                style={{
                  padding: "5px 10px",
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: filter === f ? 700 : 500,
                  background: filter === f ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.04)",
                  color: filter === f ? "#ffffff" : "#a8b4b6",
                  border: "1px solid rgba(255,255,255,0.1)",
                  cursor: "pointer",
                }}
              >
                {f === "all"
                  ? "Todos"
                  : f === "open"
                    ? "Abiertos"
                    : f === "resolved"
                      ? "Resueltos"
                      : f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
            <button
              type="button"
              onClick={() => void handleClearResolved()}
              title="Limpiar reportes resueltos"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "5px 10px",
                borderRadius: 999,
                fontSize: 11,
                background: "transparent",
                color: "#9ba6a8",
                border: "1px solid rgba(255,255,255,0.1)",
                cursor: "pointer",
              }}
            >
              <LuTrash2 size={12} /> Limpiar resueltos
            </button>
          </div>
        </div>

        {filteredReports.length === 0 ? (
          <div style={{ padding: "28px 12px", textAlign: "center", color: "#9ba6a8", fontSize: 13 }}>
            No hay reportes en esta vista. MESH + Nemotron 4 siguen monitoreando en segundo plano, o pulsa{" "}
            <strong style={{ color: "#fff" }}>Ejecutar auditoría completa</strong>.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {filteredReports.map((r) => {
              const sev = SEVERITY_STYLE[r.severity] || SEVERITY_STYLE.P2;
              const isExpanded = Boolean(expandedEvidence[r.id]);
              return (
                <article
                  key={r.id}
                  style={{
                    padding: 18,
                    borderRadius: 16,
                    border: "1px solid rgba(255,255,255,0.1)",
                    background: r.status === "resolved" ? "rgba(255,255,255,0.02)" : "rgba(12,16,22,0.72)",
                    opacity: r.status === "resolved" ? 0.65 : 1,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span
                        style={{
                          padding: "3px 9px",
                          borderRadius: 999,
                          fontSize: 10.5,
                          fontWeight: 700,
                          background: sev.bg,
                          border: `1px solid ${sev.border}`,
                          color: sev.color,
                        }}
                      >
                        {sev.label}
                      </span>
                      <span className="studio-tag-badge">{r.category}</span>
                      <span style={{ fontSize: 11, color: "#9ba6a8", fontFamily: "monospace" }}>
                        {r.id} · {new Date(r.createdAt).toLocaleString()}
                      </span>
                      <span style={{ fontSize: 10.5, color: r.source === "mesh+nemotron-4" ? "rgb(var(--mood-primary))" : "#9ba6a8" }}>
                        {r.source === "mesh+nemotron-4" ? "MESH × Nemotron 4" : "MESH Local"}
                      </span>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <button
                        type="button"
                        onClick={() => void handleCopyForAntigravity(r)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "6px 12px",
                          borderRadius: 9,
                          border: "none",
                          background: copiedId === r.id ? "#8acea3" : "#ffffff",
                          color: "#090b10",
                          fontWeight: 700,
                          fontSize: 11.5,
                          cursor: "pointer",
                        }}
                      >
                        {copiedId === r.id ? <LuCheck size={13} /> : <LuCopy size={13} />}
                        {copiedId === r.id ? "Copiado para Antigravity" : "Enviar fallo a Antigravity"}
                      </button>

                      {r.status !== "resolved" ? (
                        <button
                          type="button"
                          onClick={() => void handleSetStatus(r.id, "resolved")}
                          style={{
                            padding: "6px 10px",
                            borderRadius: 9,
                            border: "1px solid rgba(255,255,255,0.14)",
                            background: "rgba(255,255,255,0.04)",
                            color: "#d6e1e6",
                            fontSize: 11.5,
                            cursor: "pointer",
                          }}
                        >
                          Resolver
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleSetStatus(r.id, "open")}
                          style={{
                            padding: "6px 10px",
                            borderRadius: 9,
                            border: "1px solid rgba(255,255,255,0.14)",
                            background: "transparent",
                            color: "#9ba6a8",
                            fontSize: 11.5,
                            cursor: "pointer",
                          }}
                        >
                          Reabrir
                        </button>
                      )}
                    </div>
                  </div>

                  <h3 style={{ margin: "0 0 6px", fontSize: 16, fontWeight: 650, color: "#ffffff" }}>
                    {r.title}
                  </h3>
                  <p style={{ margin: "0 0 10px", fontSize: 13, color: "#cad6d8", lineHeight: 1.5 }}>{r.summary}</p>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10, marginBottom: 10 }}>
                    <div style={{ padding: 10, borderRadius: 10, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                      <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.1em", color: "#9ba6a8", marginBottom: 4 }}>
                        Causa raíz
                      </div>
                      <div style={{ fontSize: 12, color: "#e8eff0", lineHeight: 1.45 }}>{r.rootCause}</div>
                    </div>
                    <div style={{ padding: 10, borderRadius: 10, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                      <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.1em", color: "#9ba6a8", marginBottom: 4 }}>
                        Parche recomendado
                      </div>
                      <div style={{ fontSize: 12, color: "#e8eff0", lineHeight: 1.45 }}>{r.recommendedFix}</div>
                    </div>
                  </div>

                  {r.affectedFiles.length > 0 && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                      {r.affectedFiles.map((f) => (
                        <code
                          key={f}
                          style={{
                            fontSize: 11,
                            padding: "2px 7px",
                            borderRadius: 6,
                            background: "rgba(255,255,255,0.06)",
                            color: "#c8dfd4",
                          }}
                        >
                          {f}
                        </code>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setExpandedEvidence((prev) => ({ ...prev, [r.id]: !prev[r.id] }))}
                    style={{
                      background: "transparent",
                      border: "none",
                      padding: 0,
                      color: "#9ba6a8",
                      fontSize: 11.5,
                      cursor: "pointer",
                    }}
                  >
                    {isExpanded ? "Ocultar evidencia técnica ▲" : "Ver evidencia técnica y telemetría MESH ▼"}
                  </button>

                  {isExpanded && (
                    <pre
                      style={{
                        marginTop: 8,
                        padding: 12,
                        borderRadius: 10,
                        background: "rgba(6, 8, 12, 0.9)",
                        border: "1px solid rgba(255,255,255,0.08)",
                        color: "#b7c9c6",
                        fontSize: 11,
                        overflowX: "auto",
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {r.evidence}
                    </pre>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
