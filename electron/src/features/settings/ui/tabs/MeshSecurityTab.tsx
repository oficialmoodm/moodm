import { useCallback, useEffect, useState } from "react";
import { useAuthStore } from "@/features/auth";

interface MeshOverviewData {
  enrolled: boolean;
  localDeviceId: string | null;
  localDeviceName: string | null;
  portalUrl: string;
  meshStatus: {
    rpId?: string;
    policy?: { protectionEnabled?: boolean; blockNewEnrollments?: boolean };
    counts?: {
      trustedDevices?: number;
      pendingRequests?: number;
      passkeys?: number;
      unusedRecoveryCodes?: number;
    };
  } | null;
  devices: Array<{
    id: string;
    displayName: string;
    platform: string;
    keyAlgorithm: string;
    lastSeenAt: string;
    revokedAt: string | null;
  }>;
  passkeys: Array<{
    id: string;
    name: string;
    deviceType: string;
    revokedAt: string | null;
  }>;
  sessions: Array<{
    id: string;
    isCurrent: boolean;
    userAgent: string;
    createdAt: string;
    expiresAt: string;
    authMethod: string;
    deviceName: string | null;
  }>;
  recoveryStatus: {
    total: number;
    unused: number;
    used: number;
    lastGeneratedAt: string | null;
    codes: Array<{ id: string; hint: string; usedAt: string | null }>;
  } | null;
}

function formatShortUa(ua: string): string {
  if (/MoodmDesktop/i.test(ua)) return "Moodm Desktop";
  if (/Edg\//.test(ua)) return "Microsoft Edge";
  if (/Chrome\//.test(ua)) return "Google Chrome";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (/Safari\//.test(ua)) return "Safari";
  return ua.slice(0, 32) || "Cliente Moodm";
}

export function MeshSecurityTab({ searchQuery: _searchQuery }: { searchQuery?: string }) {
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [data, setData] = useState<MeshOverviewData | null>(null);

  const [stepUpPrompt, setStepUpPrompt] = useState<{
    title: string;
    action: (password: string) => Promise<void>;
  } | null>(null);
  const [stepUpPassword, setStepUpPassword] = useState("");
  const [generatedCodes, setGeneratedCodes] = useState<string[] | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);

  const loadOverview = useCallback(async () => {
    if (status !== "authenticated" || !window.moodmElectron?.moodmMesh) {
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const res = await window.moodmElectron.moodmMesh({ action: "getOverview" });
      if (!res?.ok) {
        setError(res?.message || "No se pudo sincronizar con MESH Identity.");
      } else {
        setData({
          enrolled: Boolean(res.enrolled),
          localDeviceId: res.localDeviceId || null,
          localDeviceName: res.localDeviceName || null,
          portalUrl: res.portalUrl || "https://mesh.moodm.app",
          meshStatus: res.meshStatus || null,
          devices: res.devices || [],
          passkeys: res.passkeys || [],
          sessions: res.sessions || [],
          recoveryStatus: res.recoveryStatus || null,
        });
      }
    } catch {
      setError("Error de conexión con la autoridad MESH.");
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const runProtected = async (
    title: string,
    fn: (password?: string) => Promise<{ ok: boolean; code?: string; message?: string }>,
    onSuccessMsg: string,
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fn(undefined);
      if (!res.ok) {
        if (res.code === "STEP_UP_REQUIRED") {
          setStepUpPassword("");
          setStepUpPrompt({
            title,
            action: async (pw: string) => {
              const retry = await fn(pw);
              if (!retry.ok) {
                throw new Error(retry.message || "Contraseña incorrecta o verificación rechazada.");
              }
              setNotice(onSuccessMsg);
              await loadOverview();
            },
          });
          return;
        }
        setError(res.message || "No se pudo completar la operación.");
        return;
      }
      setNotice(onSuccessMsg);
      await loadOverview();
    } finally {
      setBusy(false);
    }
  };

  if (status !== "authenticated" || !user) {
    return (
      <div className="py-6 text-text-secondary text-[13px]">
        Inicia sesión con tu cuenta de Moodm para gestionar dispositivos confiables, sesiones y códigos de recuperación MESH.
      </div>
    );
  }

  if (loading) {
    return <div className="py-6 text-text-tertiary text-[13px]">Sincronizando con MESH Identity…</div>;
  }

  const activeDevices = (data?.devices || []).filter((d) => !d.revokedAt);
  const activePasskeys = (data?.passkeys || []).filter((p) => !p.revokedAt);
  const sessions = data?.sessions || [];
  const unusedCodes = data?.recoveryStatus?.unused ?? data?.meshStatus?.counts?.unusedRecoveryCodes ?? 0;

  return (
    <div className="flex flex-col gap-4 pb-6 text-text-primary">
      {/* Status Banner */}
      <div className="rounded-xl border border-border-primary bg-bg-secondary/60 p-4 flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[15px] font-semibold italic">mesh.</span>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                data?.meshStatus?.policy?.protectionEnabled
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "bg-amber-500/15 text-amber-400"
              }`}
            >
              {data?.meshStatus?.policy?.protectionEnabled ? "Protección activa" : "Lista para activar"}
            </span>
            {data?.enrolled && (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white/10 text-text-secondary">
                Este PC es dispositivo de confianza
              </span>
            )}
          </div>
          <p className="text-[12.5px] text-text-tertiary mt-1 mb-0">
            Cuenta conectada: <strong>{user.email}</strong> · Sincronizado en tiempo real con MESH Web y MESH Mobile.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!data?.enrolled && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runProtected(
                  "Vincular este Moodm Desktop como dispositivo de confianza",
                  (pw) => window.moodmElectron!.moodmMesh({ action: "enroll", password: pw }),
                  "Moodm Desktop vinculado como dispositivo de confianza (ECDSA P-256).",
                )
              }
              className="px-3 py-1.5 rounded-lg bg-white text-black text-[12px] font-semibold border-0 cursor-pointer"
            >
              Vincular este PC
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const url = data?.portalUrl || "http://localhost:3001";
              window.open(url, "_blank", "noopener,noreferrer");
            }}
            className="px-3 py-1.5 rounded-lg bg-border-alpha-14 text-text-primary text-[12px] font-medium border border-border-primary cursor-pointer"
          >
            Abrir MESH Web
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void loadOverview()}
            className="px-2.5 py-1.5 rounded-lg bg-transparent text-text-secondary hover:text-text-primary text-[12px] border border-border-primary cursor-pointer"
          >
            Sincronizar
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-4 gap-2.5">
        {[
          { label: "Dispositivos", val: activeDevices.length },
          { label: "Sesiones", val: sessions.length },
          { label: "Passkeys", val: activePasskeys.length },
          { label: "Códigos NIST", val: unusedCodes },
        ].map((item) => (
          <div key={item.label} className="rounded-xl border border-border-primary bg-bg-secondary/40 p-3">
            <div className="text-[20px] font-bold leading-none">{String(item.val).padStart(2, "0")}</div>
            <div className="text-[11px] text-text-tertiary mt-1">{item.label}</div>
          </div>
        ))}
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 text-red-300 px-3 py-2 text-[12.5px]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 px-3 py-2 text-[12.5px]">
          {notice}
        </div>
      )}

      {/* Inline Step-Up Password Prompt */}
      {stepUpPrompt && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!stepUpPassword) return;
            setBusy(true);
            setError(null);
            try {
              await stepUpPrompt.action(stepUpPassword);
              setStepUpPrompt(null);
              setStepUpPassword("");
            } catch (err) {
              setError((err as Error).message || "Contraseña incorrecta.");
            } finally {
              setBusy(false);
            }
          }}
          className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex flex-col gap-2.5"
        >
          <div className="text-[12.5px] font-semibold text-amber-200">
            Reautenticación Step-Up requerida · {stepUpPrompt.title}
          </div>
          <div className="flex gap-2">
            <input
              type="password"
              required
              value={stepUpPassword}
              onChange={(e) => setStepUpPassword(e.target.value)}
              placeholder="Introduce tu contraseña actual de Moodm"
              className="flex-1 rounded-lg border border-border-primary bg-bg-primary px-3 py-1.5 text-[12.5px] text-text-primary outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-3 py-1.5 rounded-lg bg-white text-black text-[12px] font-semibold border-0 cursor-pointer"
            >
              Confirmar
            </button>
            <button
              type="button"
              onClick={() => setStepUpPrompt(null)}
              className="px-3 py-1.5 rounded-lg bg-transparent text-text-secondary text-[12px] border border-border-primary cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      {/* Newly Generated 100-bit Recovery Codes */}
      {generatedCodes && (
        <div className="rounded-xl border border-emerald-500/35 bg-bg-secondary p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[13.5px] font-semibold">Nuevos códigos de recuperación MESH (100 bits)</div>
              <div className="text-[11.5px] text-text-tertiary">
                Guárdalos en un lugar seguro. Sirven tanto para recuperar tu cuenta en Moodm Desktop como en MESH Web.
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(generatedCodes.join("\n"));
                setCopiedCodes(true);
                setTimeout(() => setCopiedCodes(false), 2000);
              }}
              className="px-3 py-1.5 rounded-lg bg-white text-black text-[12px] font-semibold border-0 cursor-pointer"
            >
              {copiedCodes ? "Copiados" : "Copiar todos"}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5 font-mono text-[11.5px]">
            {generatedCodes.map((c) => (
              <div key={c} className="rounded-md bg-bg-primary border border-border-primary px-2.5 py-1.5 select-all">
                {c}
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setGeneratedCodes(null)}
            className="self-end text-[11.5px] text-text-tertiary hover:text-text-primary bg-transparent border-0 cursor-pointer"
          >
            Ya los guardé, ocultar
          </button>
        </div>
      )}

      {/* Active Sessions */}
      <div className="rounded-xl border border-border-primary bg-bg-secondary/30 p-3.5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[13.5px] font-semibold">Sesiones activas ({sessions.length})</div>
            <div className="text-[11.5px] text-text-tertiary">Equipos y navegadores con acceso actual a tu cuenta de Moodm.</div>
          </div>
          {sessions.filter((s) => !s.isCurrent).length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runProtected(
                  "Cerrar todas las demás sesiones",
                  (pw) => window.moodmElectron!.moodmMesh({ action: "revokeOtherSessions", password: pw }),
                  "Todas las demás sesiones fueron cerradas.",
                )
              }
              className="px-2.5 py-1 rounded-lg bg-red-500/15 text-red-300 border border-red-500/30 text-[11.5px] font-medium cursor-pointer"
            >
              Cerrar otras sesiones
            </button>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          {sessions.map((s) => (
            <div
              key={s.id}
              className="rounded-lg border border-border-primary bg-bg-primary/70 px-3 py-2 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium flex items-center gap-1.5 flex-wrap">
                  <span>{formatShortUa(s.userAgent)}</span>
                  {s.isCurrent && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-semibold">
                      Sesión actual
                    </span>
                  )}
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-text-tertiary">{s.authMethod}</span>
                </div>
                <div className="text-[11px] text-text-tertiary truncate">
                  {s.deviceName ? `${s.deviceName} · ` : ""}Expira {new Date(s.expiresAt).toLocaleDateString()}
                </div>
              </div>
              {!s.isCurrent && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runProtected(
                      "Cerrar sesión remota",
                      (pw) => window.moodmElectron!.moodmMesh({ action: "revokeSession", sessionId: s.id, password: pw }),
                      "Sesión cerrada correctamente.",
                    )
                  }
                  className="px-2.5 py-1 rounded-md bg-red-500/10 text-red-300 border border-red-500/25 text-[11px] cursor-pointer shrink-0"
                >
                  Cerrar
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Trusted Devices */}
      <div className="rounded-xl border border-border-primary bg-bg-secondary/30 p-3.5 flex flex-col gap-2.5">
        <div>
          <div className="text-[13.5px] font-semibold">Dispositivos de confianza ({activeDevices.length})</div>
          <div className="text-[11.5px] text-text-tertiary">Equipos con llave criptográfica autorizados para aprobar accesos con código de 6 dígitos.</div>
        </div>
        {activeDevices.length === 0 ? (
          <div className="text-[12px] text-text-tertiary">Ningún dispositivo vinculado aún.</div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {activeDevices.map((d) => (
              <div
                key={d.id}
                className="rounded-lg border border-border-primary bg-bg-primary/70 px-3 py-2 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="text-[12.5px] font-medium flex items-center gap-1.5">
                    <span>{d.displayName}</span>
                    {d.id === data?.localDeviceId && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-semibold">
                        Este PC
                      </span>
                    )}
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-text-tertiary">{d.keyAlgorithm}</span>
                  </div>
                  <div className="text-[11px] text-text-tertiary">
                    {d.platform.toUpperCase()} · Última actividad {new Date(d.lastSeenAt).toLocaleString()}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runProtected(
                      `Revocar ${d.displayName}`,
                      (pw) => window.moodmElectron!.moodmMesh({ action: "revokeDevice", deviceId: d.id, password: pw }),
                      "Dispositivo revocado y sesiones asociadas cerradas.",
                    )
                  }
                  className="px-2.5 py-1 rounded-md bg-red-500/10 text-red-300 border border-red-500/25 text-[11px] cursor-pointer"
                >
                  Revocar
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recovery Codes Section */}
      <div className="rounded-xl border border-border-primary bg-bg-secondary/30 p-3.5 flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div className="text-[13.5px] font-semibold">Códigos de recuperación MESH ({unusedCodes} disponibles)</div>
          <div className="text-[11.5px] text-text-tertiary">
            Códigos de 100 bits compartidos entre Moodm Desktop y MESH Web para recuperar tu cuenta sin bloqueos.
          </div>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            runProtected(
              "Regenerar lote de 8 códigos NIST (100 bits)",
              async (pw) => {
                const res = await window.moodmElectron!.moodmMesh({ action: "generateRecoveryCodes", password: pw });
                if (res.ok && Array.isArray(res.recoveryCodes)) {
                  setGeneratedCodes(res.recoveryCodes);
                }
                return res;
              },
              "Nuevo lote de 8 códigos de recuperación generado.",
            )
          }
          className="px-3 py-1.5 rounded-lg bg-white text-black text-[12px] font-semibold border-0 cursor-pointer"
        >
          Generar 8 códigos
        </button>
      </div>
    </div>
  );
}
