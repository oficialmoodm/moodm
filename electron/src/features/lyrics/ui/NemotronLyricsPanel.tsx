import { useState } from "react";
import type { NemotronPublicConfig } from "../../../../electron/nemotron-lyrics";
import type { NemotronLiveReport } from "../nemotronSyncService";

const NEMOTRON_MODELS = [
  { id: "nvidia/nemotron-3.5-lightning-30b-a3b", label: "Nemotron 3.5 Lightning 30B (Recomendado · 534ms)" },
  { id: "nvidia/nemotron-3.5-super-vl-120b-a12b", label: "Nemotron 3.5 Super 120B" },
  { id: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning", label: "Nemotron 3 Nano Omni 30B" },
];

export function NemotronLyricsPanel({
  config,
  busy,
  report,
  onSaveConfig,
  onTestConnection,
  onAnalyzeNow,
}: {
  config: NemotronPublicConfig | null;
  busy: boolean;
  report: NemotronLiveReport | null;
  onSaveConfig: (patch: {
    enabled?: boolean;
    continuousSync?: boolean;
    autoEnhanceLyrics?: boolean;
    model?: string;
    apiKey?: string;
    clearApiKey?: boolean;
  }) => Promise<unknown>;
  onTestConnection: () => Promise<unknown>;
  onAnalyzeNow: () => Promise<unknown>;
}) {
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const [expanded, setExpanded] = useState(false);

  if (!config) return null;

  const handleSaveKey = async () => {
    const clean = apiKeyDraft.trim();
    if (!clean) return;
    await onSaveConfig({ apiKey: clean, enabled: true });
    setApiKeyDraft("");
  };

  return (
    <>
      <div className="immersive-more-section-label">
        NVIDIA Nemotron 4 · IA de Letras
      </div>

      <button
        type="button"
        className={`immersive-more-item ${config.enabled ? "active" : ""}`}
        aria-pressed={config.enabled}
        onClick={() => void onSaveConfig({ enabled: !config.enabled })}
        title="Conecta NVIDIA Nemotron 4 para calibrar sincronización y limpiar letras continuamente"
      >
        <span>Nemotron 4 (Sync &amp; Letras)</span>
        <span>
          {busy ? "Analizando…" : config.enabled ? (config.hasApiKey ? "Activo" : "Falta API Key") : "Off"}
        </span>
      </button>

      {config.enabled && (
        <>
          <button
            type="button"
            className={`immersive-more-item ${config.continuousSync ? "active" : ""}`}
            aria-pressed={config.continuousSync}
            onClick={() => void onSaveConfig({ continuousSync: !config.continuousSync })}
          >
            <span>Actualización continua de sync</span>
            <span>{config.continuousSync ? "On" : "Off"}</span>
          </button>

          <button
            type="button"
            className={`immersive-more-item ${config.autoEnhanceLyrics ? "active" : ""}`}
            aria-pressed={config.autoEnhanceLyrics}
            onClick={() => void onSaveConfig({ autoEnhanceLyrics: !config.autoEnhanceLyrics })}
          >
            <span>Mejorar letras y prosodia</span>
            <span>{config.autoEnhanceLyrics ? "On" : "Off"}</span>
          </button>
        </>
      )}

      <button
        type="button"
        className="immersive-more-item"
        onClick={() => setExpanded((v) => !v)}
      >
        <span>Configurar API Key &amp; Modelo</span>
        <span>{config.hasApiKey ? config.maskedKey : "Configurar"}</span>
      </button>

      {expanded && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "6px 2px" }}>
          <div className="immersive-more-select-row">
            <span>Modelo</span>
            <select
              value={config.model}
              onChange={(e) => void onSaveConfig({ model: e.target.value })}
            >
              {NEMOTRON_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: "flex", gap: 6 }}>
            <input
              type="password"
              value={apiKeyDraft}
              onChange={(e) => setApiKeyDraft(e.target.value)}
              placeholder={config.hasApiKey ? "Nueva NVIDIA API Key (nvapi-...)" : "Pega tu NVIDIA API Key (nvapi-...)"}
              style={{
                flex: 1,
                minWidth: 0,
                padding: "6px 8px",
                borderRadius: 8,
                border: "1px solid rgba(255,255,255,0.16)",
                background: "rgba(255,255,255,0.06)",
                color: "#fff",
                fontSize: 11,
              }}
            />
            <button
              type="button"
              className="immersive-more-item"
              style={{ width: "auto", padding: "6px 10px" }}
              disabled={!apiKeyDraft.trim() || busy}
              onClick={() => void handleSaveKey()}
            >
              Guardar
            </button>
          </div>

          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="immersive-more-item"
              style={{ flex: 1, justifyContent: "center" }}
              disabled={!config.hasApiKey || busy}
              onClick={() => void onTestConnection()}
            >
              Probar conexión
            </button>
            <button
              type="button"
              className="immersive-more-item"
              style={{ flex: 1, justifyContent: "center" }}
              disabled={!config.hasApiKey || !config.enabled || busy}
              onClick={() => void onAnalyzeNow()}
            >
              Calibrar ahora
            </button>
          </div>
        </div>
      )}

      {report && (
        <div
          style={{
            fontSize: 10.5,
            lineHeight: 1.4,
            padding: "6px 8px",
            borderRadius: 9,
            background: report.kind === "error" ? "rgba(255,95,95,0.14)" : "rgba(138,206,163,0.12)",
            border: `1px solid ${report.kind === "error" ? "rgba(255,95,95,0.32)" : "rgba(138,206,163,0.28)"}`,
            color: report.kind === "error" ? "#ffd2d2" : "#dcf5e8",
          }}
        >
          <div>{report.message}</div>
          {(report.deltaMs !== undefined && report.deltaMs !== 0) || report.confidence !== undefined ? (
            <div style={{ opacity: 0.78, marginTop: 2 }}>
              {report.deltaMs ? `Ajuste: ${report.deltaMs > 0 ? `+${report.deltaMs}` : report.deltaMs} ms · ` : ""}
              {report.confidence !== undefined ? `Confianza ${Math.round(report.confidence * 100)}%` : ""}
              {report.cached ? " · caché local" : ""}
            </div>
          ) : null}
        </div>
      )}
    </>
  );
}
