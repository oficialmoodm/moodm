import React, { useEffect, useRef, useState } from "react";
import { useAuthStore } from "../store/authStore";

interface PendingChallenge {
  id: string;
  kind: string;
  requestingPlatform: string;
  requestingDeviceLabel: string;
  locationHint: string;
  challengeNonce: string;
  expiresAt: string;
  createdAt: string;
}

export default function MeshChallengeOverlay() {
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);

  const [enrolled, setEnrolled] = useState(false);
  const [challenges, setChallenges] = useState<PendingChallenge[]>([]);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [matchCode, setMatchCode] = useState("");
  const [stepUpPassword, setStepUpPassword] = useState("");
  const [needsEnrollmentPassword, setNeedsEnrollmentPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(180);

  const digitRefs = useRef<Array<HTMLInputElement | null>>([]);
  const activeChallenge = challenges.find((c) => !dismissedIds.includes(c.id)) || null;

  useEffect(() => {
    if (status !== "authenticated" || !user?.id || !window.moodmElectron?.moodmMesh) {
      setChallenges([]);
      return;
    }

    let cancelled = false;
    const poll = async () => {
      try {
        const res = await window.moodmElectron?.moodmMesh({ action: "pollChallenges" });
        if (cancelled || !res?.ok) return;
        setEnrolled(Boolean(res.enrolled));
        const nextList = Array.isArray(res.challenges) ? res.challenges : [];
        setChallenges(nextList);
      } catch {
        // Keep polling silently
      }
    };

    void poll();
    const timer = setInterval(poll, 3500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [status, user?.id]);

  useEffect(() => {
    if (!activeChallenge) {
      setMatchCode("");
      setStepUpPassword("");
      setNeedsEnrollmentPassword(false);
      setError(null);
      return;
    }
    const updateTimer = () => {
      const rem = Math.max(0, Math.floor((Date.parse(activeChallenge.expiresAt) - Date.now()) / 1000));
      setSecondsLeft(rem);
    };
    updateTimer();
    const t = setInterval(updateTimer, 1000);
    return () => clearInterval(t);
  }, [activeChallenge?.id, activeChallenge?.expiresAt]);

  if (status !== "authenticated" || !activeChallenge) {
    return null;
  }

  const chars = Array.from({ length: 6 }, (_, i) => matchCode[i] || "");

  const handleDigit = (idx: number, raw: string) => {
    const digitsOnly = raw.replace(/\D/g, "");
    if (digitsOnly.length > 1) {
      const merged = digitsOnly.slice(0, 6);
      setMatchCode(merged);
      digitRefs.current[Math.min(merged.length, 5)]?.focus();
      return;
    }
    const next = [...chars];
    next[idx] = digitsOnly;
    setMatchCode(next.join(""));
    if (digitsOnly && idx < 5) {
      digitRefs.current[idx + 1]?.focus();
    }
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !chars[idx] && idx > 0) {
      digitRefs.current[idx - 1]?.focus();
    } else if (e.key === "ArrowLeft" && idx > 0) {
      e.preventDefault();
      digitRefs.current[idx - 1]?.focus();
    } else if (e.key === "ArrowRight" && idx < 5) {
      e.preventDefault();
      digitRefs.current[idx + 1]?.focus();
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.moodmElectron?.moodmMesh || matchCode.length !== 6) return;

    setBusy(true);
    setError(null);
    try {
      let isEnrolledNow = enrolled;
      if (!isEnrolledNow) {
        const enrollRes = await window.moodmElectron.moodmMesh({
          action: "enroll",
          ...(stepUpPassword ? { password: stepUpPassword } : {}),
        });
        if (!enrollRes.ok) {
          if (enrollRes.code === "STEP_UP_REQUIRED") {
            setNeedsEnrollmentPassword(true);
            setError("Para vincular este Moodm Desktop como dispositivo de confianza, ingresa tu contraseña una vez.");
            return;
          }
          setError(enrollRes.message || "No se pudo vincular este dispositivo.");
          return;
        }
        isEnrolledNow = true;
        setEnrolled(true);
        setNeedsEnrollmentPassword(false);
      }

      const res = await window.moodmElectron.moodmMesh({
        action: "resolveChallenge",
        challengeId: activeChallenge.id,
        challengeNonce: activeChallenge.challengeNonce,
        decision: "approve",
        matchCode,
      });

      if (!res.ok) {
        if (res.code === "DEVICE_NOT_ENROLLED" || res.code === "INVALID_DEVICE") {
          setEnrolled(false);
          setNeedsEnrollmentPassword(true);
          setError("Vincula este equipo con tu contraseña para aprobar la solicitud.");
          return;
        }
        setError(res.message || "El código no coincide o la solicitud expiró.");
        return;
      }

      setChallenges((prev) => prev.filter((c) => c.id !== activeChallenge.id));
    } finally {
      setBusy(false);
    }
  };

  const handleDeny = async () => {
    if (!window.moodmElectron?.moodmMesh) return;
    setBusy(true);
    setError(null);
    try {
      if (enrolled) {
        await window.moodmElectron.moodmMesh({
          action: "resolveChallenge",
          challengeId: activeChallenge.id,
          challengeNonce: activeChallenge.challengeNonce,
          decision: "deny",
        });
      }
      setDismissedIds((prev) => [...prev, activeChallenge.id]);
      setChallenges((prev) => prev.filter((c) => c.id !== activeChallenge.id));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Confirmación de inicio de sesión MESH"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 99999,
        background: "rgba(10, 10, 12, 0.72)",
        backdropFilter: "blur(10px)",
        display: "grid",
        placeItems: "center",
        padding: 24,
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 440,
          background: "#141416",
          color: "#f5f4f0",
          border: "1px solid rgba(255,255,255,0.12)",
          borderRadius: 22,
          padding: 28,
          boxShadow: "0 28px 80px rgba(0,0,0,0.55)",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
          <div>
            <div style={{ fontSize: 22, fontStyle: "italic", fontWeight: 600, letterSpacing: "-0.02em" }}>
              mesh.
            </div>
            <div style={{ fontSize: 10, letterSpacing: "0.22em", color: "#9c9a92", marginTop: 2 }}>
              BY MOODM · DISPOSITIVO DE CONFIANZA
            </div>
          </div>
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              padding: "4px 10px",
              borderRadius: 999,
              background: "rgba(245, 158, 11, 0.16)",
              color: "#fbbf24",
              border: "1px solid rgba(245, 158, 11, 0.3)",
            }}
          >
            {secondsLeft}s
          </span>
        </div>

        <h2 style={{ fontSize: 22, fontWeight: 700, margin: "0 0 8px" }}>
          ¿Aprobar inicio de sesión?
        </h2>
        <p style={{ fontSize: 13.5, color: "#b6b3aa", margin: "0 0 18px", lineHeight: 1.5 }}>
          Se solicitó acceso a tu cuenta <strong>{user?.email}</strong>. Introduce el código de 6 dígitos que aparece en la otra pantalla.
        </p>

        <div
          style={{
            background: "rgba(255,255,255,0.05)",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: 14,
            padding: "12px 14px",
            marginBottom: 20,
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 600 }}>{activeChallenge.requestingDeviceLabel}</div>
          <div style={{ fontSize: 12, color: "#9c9a92", marginTop: 3 }}>
            {activeChallenge.requestingPlatform.toUpperCase()} · {activeChallenge.locationHint}
          </div>
        </div>

        <form onSubmit={handleConfirm}>
          <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.14em", color: "#9c9a92", textAlign: "center", marginBottom: 10 }}>
            Código de coincidencia (6 dígitos)
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(6, minmax(0, 1fr))",
              gap: 10,
              width: "100%",
              marginBottom: 16,
            }}
          >
            {chars.map((c, idx) => (
              <input
                key={idx}
                ref={(el) => {
                  digitRefs.current[idx] = el;
                }}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus={idx === 0}
                size={1}
                maxLength={6}
                value={c}
                aria-label={`Dígito ${idx + 1}`}
                onChange={(e) => handleDigit(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDown(idx, e)}
                style={{
                  width: "100%",
                  minWidth: 0,
                  height: 54,
                  padding: 0,
                  boxSizing: "border-box",
                  textAlign: "center",
                  fontSize: 22,
                  fontWeight: 700,
                  fontFamily: "ui-monospace, SFMono-Regular, monospace",
                  borderRadius: 12,
                  border: c ? "1px solid rgba(255,255,255,0.45)" : "1px solid rgba(255,255,255,0.2)",
                  background: "#0b0b0c",
                  color: "#ffffff",
                  outline: "none",
                }}
              />
            ))}
          </div>

          {needsEnrollmentPassword && (
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: "block", fontSize: 12, color: "#d6d3cb", marginBottom: 6 }}>
                Contraseña de Moodm (vinculación única de este equipo)
              </label>
              <input
                type="password"
                required
                value={stepUpPassword}
                onChange={(e) => setStepUpPassword(e.target.value)}
                placeholder="Tu contraseña de Moodm"
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid rgba(255,255,255,0.2)",
                  background: "#0b0b0c",
                  color: "#ffffff",
                  fontSize: 13.5,
                  boxSizing: "border-box",
                }}
              />
            </div>
          )}

          {error && (
            <div
              style={{
                background: "rgba(239, 68, 68, 0.14)",
                border: "1px solid rgba(239, 68, 68, 0.35)",
                color: "#fca5a5",
                padding: "10px 12px",
                borderRadius: 10,
                fontSize: 12.5,
                marginBottom: 14,
              }}
            >
              {error}
            </div>
          )}

          <div style={{ display: "flex", gap: 10 }}>
            <button
              type="submit"
              disabled={busy || matchCode.length !== 6 || secondsLeft <= 0}
              style={{
                flex: 1,
                padding: "12px 16px",
                borderRadius: 12,
                border: "none",
                background: busy || matchCode.length !== 6 ? "rgba(255,255,255,0.18)" : "#ffffff",
                color: busy || matchCode.length !== 6 ? "#9c9a92" : "#0e0e0d",
                fontWeight: 700,
                fontSize: 13.5,
                cursor: busy || matchCode.length !== 6 ? "not-allowed" : "pointer",
              }}
            >
              {busy ? "Confirmando…" : "Confirmar solicitud"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDeny}
              style={{
                padding: "12px 14px",
                borderRadius: 12,
                border: "1px solid rgba(239, 68, 68, 0.35)",
                background: "rgba(239, 68, 68, 0.12)",
                color: "#fca5a5",
                fontWeight: 600,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              Rechazar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
