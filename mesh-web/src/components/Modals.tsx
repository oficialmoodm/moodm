'use client';

import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Key,
  Lock,
  Monitor,
  ShieldAlert,
  Smartphone,
  X,
  XCircle,
} from 'lucide-react';
import type { MeshEnrollmentStatusResponse, MeshPendingChallenge } from '@/lib/types';

/** Interactive 6-digit segmented OTP/match-code input with auto-advance & paste support. */
function SixDigitInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const chars = Array.from({ length: 6 }, (_, i) => value[i] || '');

  const handleDigit = (idx: number, raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '');
    if (digitsOnly.length > 1) {
      const merged = digitsOnly.slice(0, 6);
      onChange(merged);
      refs.current[Math.min(merged.length, 5)]?.focus();
      return;
    }
    const nextArr = [...chars];
    nextArr[idx] = digitsOnly;
    onChange(nextArr.join(''));
    if (digitsOnly && idx < 5) {
      refs.current[idx + 1]?.focus();
    }
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !chars[idx] && idx > 0) {
      refs.current[idx - 1]?.focus();
    }
  };

  return (
    <div className="otp-grid">
      {chars.map((c, idx) => (
        <input
          key={idx}
          ref={(el) => {
            refs.current[idx] = el;
          }}
          className="otp-cell"
          inputMode="numeric"
          maxLength={6}
          value={c}
          aria-label={`Dígito ${idx + 1}`}
          onChange={(e) => handleDigit(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
        />
      ))}
    </div>
  );
}

/* ── 1. Approval Modal (6-Digit Number Matching + Passkey Ceremony) ── */

export function ApprovalModal({
  challenge,
  onApprove,
  onDeny,
  onClose,
  busy,
  error,
}: {
  challenge: MeshPendingChallenge;
  onApprove: (matchCode: string) => Promise<void>;
  onDeny: () => Promise<void>;
  onClose: () => void;
  busy: boolean;
  error: string | null;
}) {
  const [matchCode, setMatchCode] = useState(challenge.demoHintMatchCode || '');
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(0, Math.floor((Date.parse(challenge.expiresAt) - Date.now()) / 1000)),
  );

  useEffect(() => {
    const t = setInterval(() => {
      setSecondsLeft(Math.max(0, Math.floor((Date.parse(challenge.expiresAt) - Date.now()) / 1000)));
    }, 1000);
    return () => clearInterval(t);
  }, [challenge.expiresAt]);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-sheet">
        <button
          onClick={onClose}
          aria-label="Cerrar"
          style={{ position: 'absolute', top: 22, right: 22, background: 'none', border: 'none', color: 'var(--ink-muted)' }}
        >
          <X size={20} />
        </button>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
          <div>
            <div style={{ fontFamily: 'var(--display)', fontStyle: 'italic', fontSize: 28, lineHeight: 1 }}>mesh.</div>
            <div style={{ fontSize: 9.5, letterSpacing: '0.24em', textTransform: 'uppercase', color: 'var(--ink-muted)', marginTop: 3 }}>
              BY MOODM
            </div>
          </div>
          <span className="pill pill-warn">
            <span className="pulse-dot amber" /> {secondsLeft}s restantes
          </span>
        </div>

        <h2 className="card-heading" style={{ fontSize: 34 }}>
          ¿Aprobar este dispositivo?
        </h2>
        <p className="card-sub" style={{ marginBottom: 20 }}>
          Verifica que el código de 6 dígitos coincida exactamente con la pantalla solicitante y confirma con tu Passkey.
        </p>

        <div
          style={{
            background: 'var(--obsidian)',
            color: '#ffffff',
            borderRadius: 16,
            padding: 16,
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            marginBottom: 22,
          }}
        >
          <div style={{ width: 44, height: 44, borderRadius: 12, background: 'var(--obsidian-3)', display: 'grid', placeItems: 'center' }}>
            <Monitor size={20} />
          </div>
          <div>
            <div style={{ fontWeight: 600, fontSize: 14.5 }}>{challenge.requestingDeviceLabel}</div>
            <div style={{ fontSize: 12, color: '#aba69e', marginTop: 2 }}>
              {challenge.requestingPlatform.toUpperCase()} · {challenge.locationHint}
            </div>
          </div>
        </div>

        <div style={{ marginBottom: 22 }}>
          <div
            style={{
              fontFamily: 'var(--mono)',
              fontSize: 10.5,
              textTransform: 'uppercase',
              letterSpacing: '0.14em',
              color: 'var(--ink-muted)',
              textAlign: 'center',
              marginBottom: 12,
            }}
          >
            Código de coincidencia (6 dígitos)
          </div>
          <SixDigitInput value={matchCode} onChange={setMatchCode} />
        </div>

        {error && (
          <div style={{ background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid var(--danger-line)', padding: '10px 14px', borderRadius: 12, fontSize: 12.5, marginBottom: 16 }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            className="btn btn-dark"
            style={{ flex: 1, padding: '12px 18px' }}
            disabled={busy || matchCode.length !== 6 || secondsLeft <= 0}
            onClick={() => onApprove(matchCode)}
          >
            <Key size={15} />
            <span>{busy ? 'Verificando Passkey…' : 'Aprobar con Passkey'}</span>
            <ArrowRight size={15} />
          </button>
          <button className="btn btn-danger" onClick={onDeny} disabled={busy}>
            <XCircle size={15} /> Rechazar
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── 2. QR Device Enrollment Modal ── */

export function EnrollmentModal({
  ticketId,
  qrPayload,
  expiresAt,
  apiBaseUrl,
  isDemo,
  onPollStatus,
  onConfirm,
  onClose,
  busy,
  error,
}: {
  ticketId: string;
  qrPayload: string;
  expiresAt: string;
  apiBaseUrl: string;
  isDemo: boolean;
  onPollStatus?: (ticketId: string) => Promise<MeshEnrollmentStatusResponse>;
  onConfirm: (ticketId: string, confirmationCode: string) => Promise<void>;
  onClose: () => void;
  busy: boolean;
  error: string | null;
}) {
  const [qrMode, setQrMode] = useState<'universal' | 'native'>('universal');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [confirmCode, setConfirmCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [ticketState, setTicketState] = useState<MeshEnrollmentStatusResponse | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(0, Math.floor((Date.parse(expiresAt) - Date.now()) / 1000)),
  );

  // Build universal HTTPS/localhost companion URL so ANY phone camera or browser tab can complete PoP enrollment
  const universalUrl = React.useMemo(() => {
    try {
      const parsed = new URL(qrPayload.replace(/^mesh:\/\//, 'https://mesh.local/'));
      const ticket = parsed.searchParams.get('ticket') || ticketId;
      const secret = parsed.searchParams.get('secret') || '';
      const uid = parsed.searchParams.get('uid') || '';
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://mesh.moodm.app';
      const url = new URL('/enroll/', origin);
      url.searchParams.set('ticket', ticket);
      if (secret) url.searchParams.set('secret', secret);
      if (uid) url.searchParams.set('uid', uid);
      url.searchParams.set('api', apiBaseUrl);
      return url.toString();
    } catch {
      return qrPayload;
    }
  }, [qrPayload, ticketId, apiBaseUrl]);

  const activeQrValue = qrMode === 'universal' ? universalUrl : qrPayload;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(activeQrValue, {
      width: 240,
      margin: 2,
      color: { dark: '#0e0e0d', light: '#ffffff' },
    })
      .then((u) => {
        if (active) setQrDataUrl(u);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeQrValue]);

  useEffect(() => {
    const countdown = setInterval(() => {
      setSecondsLeft(Math.max(0, Math.floor((Date.parse(expiresAt) - Date.now()) / 1000)));
    }, 1000);
    return () => clearInterval(countdown);
  }, [expiresAt]);

  useEffect(() => {
    if (isDemo || !onPollStatus) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const st = await onPollStatus(ticketId);
        if (!cancelled) setTicketState(st);
      } catch {
        // Ignore transient network hiccups while polling.
      }
    };
    poll();
    const timer = setInterval(poll, 1800);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isDemo, onPollStatus, ticketId]);

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');
  const scannedReady = ticketState?.ticketStatus === 'awaiting_confirm';
  const expired = secondsLeft <= 0 || ticketState?.ticketStatus === 'expired' || ticketState?.ticketStatus === 'cancelled';

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-sheet" style={{ maxWidth: 500 }}>
        <button
          onClick={onClose}
          aria-label="Cerrar"
          style={{ position: 'absolute', top: 22, right: 22, background: 'none', border: 'none', color: 'var(--ink-muted)' }}
        >
          <X size={20} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          <span className="pill">
            <Smartphone size={12} /> Alta PoP · ECDSA P-256
          </span>
          {scannedReady ? (
            <span className="pill pill-ok">
              <CheckCircle2 size={12} /> Escaneado · {ticketState.pendingDeviceName}
            </span>
          ) : expired ? (
            <span className="pill pill-danger">Ticket expirado</span>
          ) : (
            <span className="pill pill-warn">
              <span className="pulse-dot amber" /> Esperando escaneo · {mm}:{ss}
            </span>
          )}
        </div>

        <h2 className="card-heading" style={{ fontSize: 32 }}>
          Vincular dispositivo MESH
        </h2>
        <p className="card-sub" style={{ marginBottom: 14 }}>
          Escanea este código desde tu teléfono o abre el enlace en otro navegador para generar la llave ECDSA P-256 y obtener el código de 6 dígitos.
        </p>

        <div className="filter-pills" style={{ marginBottom: 14 }}>
          <button
            type="button"
            className={`filter-pill ${qrMode === 'universal' ? 'active' : ''}`}
            onClick={() => setQrMode('universal')}
          >
            QR Universal (Cámara / Web)
          </button>
          <button
            type="button"
            className={`filter-pill ${qrMode === 'native' ? 'active' : ''}`}
            onClick={() => setQrMode('native')}
          >
            App Nativa (mesh://)
          </button>
        </div>

        <div
          style={{
            background: '#ffffff',
            border: scannedReady ? '1.5px solid #2b8a57' : '1px solid var(--hairline-strong)',
            borderRadius: 18,
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
            marginBottom: 18,
          }}
        >
          {qrDataUrl ? (
            <img src={qrDataUrl} alt="QR de vinculación MESH" width={196} height={196} />
          ) : (
            <div style={{ width: 196, height: 196, display: 'grid', placeItems: 'center', fontSize: 12 }}>Generando QR…</div>
          )}

          {scannedReady && (
            <div
              style={{
                width: '100%',
                background: 'rgba(43, 138, 87, 0.08)',
                border: '1px solid rgba(43, 138, 87, 0.28)',
                color: '#1f6e44',
                borderRadius: 12,
                padding: '10px 12px',
                fontSize: 12.5,
                textAlign: 'center',
              }}
            >
              <strong>{ticketState.pendingDeviceName}</strong> ({ticketState.pendingPlatform?.toUpperCase()} · {ticketState.pendingKeyAlgorithm}) envió su prueba criptográfica. Introduce el código de 6 dígitos abajo.
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', flexWrap: 'wrap' }}>
            <a
              href={universalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-outline"
              style={{ flex: 1, padding: '7px 12px', fontSize: 12, justifyContent: 'center' }}
            >
              <ExternalLink size={13} /> Abrir en pestaña (vincular ahora)
            </a>
            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: '7px 12px', fontSize: 12 }}
              onClick={() => {
                navigator.clipboard?.writeText(activeQrValue);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
            >
              {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Copiado' : 'Copiar URI'}
            </button>
          </div>
          <span style={{ fontFamily: 'var(--mono)', fontSize: 10.5, color: 'var(--ink-faint)' }}>
            Ticket {ticketId.slice(0, 14)}… · Vigencia {mm}:{ss}
          </span>
        </div>

        <div style={{ marginBottom: 16 }}>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 10.5, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-muted)', textAlign: 'center', marginBottom: 10 }}>
            Código de 6 dígitos mostrado en el dispositivo
          </div>
          <SixDigitInput value={confirmCode} onChange={setConfirmCode} />
        </div>

        {error && (
          <div style={{ background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid var(--danger-line)', padding: '10px 14px', borderRadius: 12, fontSize: 12.5, marginBottom: 14 }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            className="btn btn-dark"
            style={{ flex: 1, padding: '12px 18px' }}
            disabled={busy || confirmCode.length !== 6 || expired}
            onClick={() => onConfirm(ticketId, confirmCode)}
          >
            <span>{busy ? 'Confirmando…' : 'Confirmar vinculación'}</span>
            <ArrowRight size={15} />
          </button>
          <button className="btn btn-outline" onClick={onClose} disabled={busy}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── 3. Step-Up Reauthentication Modal ── */

export function StepUpModal({
  hasPasskeys,
  onPasswordStepUp,
  onPasskeyStepUp,
  onClose,
  busy,
  error,
}: {
  hasPasskeys: boolean;
  onPasswordStepUp: (password: string) => Promise<void>;
  onPasskeyStepUp: () => Promise<void>;
  onClose: () => void;
  busy: boolean;
  error: string | null;
}) {
  const [password, setPassword] = useState('');

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-sheet" style={{ maxWidth: 440 }}>
        <button
          onClick={onClose}
          aria-label="Cerrar"
          style={{ position: 'absolute', top: 22, right: 22, background: 'none', border: 'none', color: 'var(--ink-muted)' }}
        >
          <X size={20} />
        </button>

        <span className="pill pill-warn" style={{ marginBottom: 12 }}>
          <Lock size={12} /> Step-Up Auth · 5 min
        </span>
        <h2 className="card-heading" style={{ fontSize: 30 }}>
          Confirma tu identidad
        </h2>
        <p className="card-sub" style={{ marginBottom: 18 }}>
          Esta acción modifica la seguridad crítica de tu cuenta. Verifica con tu Passkey o tu contraseña actual.
        </p>

        {hasPasskeys && (
          <button className="btn btn-dark" style={{ width: '100%', padding: '12px 18px', marginBottom: 14 }} disabled={busy} onClick={onPasskeyStepUp}>
            <Key size={15} />
            <span>{busy ? 'Esperando autenticador…' : 'Verificar con Passkey'}</span>
          </button>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (password) onPasswordStepUp(password);
          }}
        >
          <input
            type="password"
            className="field-input"
            placeholder="Contraseña actual de Moodm"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{ marginBottom: 14 }}
          />
          {error && (
            <div style={{ background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid var(--danger-line)', padding: '10px 14px', borderRadius: 12, fontSize: 12.5, marginBottom: 14 }}>
              {error}
            </div>
          )}
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" className="btn btn-outline" style={{ flex: 1 }} disabled={busy || !password}>
              Verificar contraseña
            </button>
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── 4. 100-Bit NIST Recovery Codes Modal ── */

export function RecoveryCodesModal({
  codes,
  onClose,
}: {
  codes: string[];
  onClose: () => void;
}) {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const downloadTxt = () => {
    const content = [
      'MESH by Moodm — Códigos de recuperación de cuenta (100 bits NIST SP 800-63B)',
      `Emitidos: ${new Date().toISOString()}`,
      'Cada código es de un solo uso y se almacena únicamente mediante HMAC-SHA-256 con sal CSPRNG.',
      '',
      ...codes,
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'moodm-mesh-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-sheet" style={{ maxWidth: 640 }}>
        <button
          onClick={onClose}
          aria-label="Cerrar"
          style={{ position: 'absolute', top: 22, right: 22, background: 'none', border: 'none', color: 'var(--ink-muted)' }}
        >
          <X size={20} />
        </button>

        <span className="pill" style={{ marginBottom: 12 }}>
          <ShieldAlert size={12} /> 100 bits de entropía · Un solo uso
        </span>
        <h2 className="card-heading" style={{ fontSize: 32 }}>
          Tus códigos de recuperación
        </h2>
        <p className="card-sub" style={{ marginBottom: 18 }}>
          Se muestran <strong>una sola vez</strong>. Guárdalos en un gestor cifrado o en papel físico seguro.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 10, marginBottom: 22 }}>
          {codes.map((code, idx) => (
            <div key={code} className="item-row" style={{ padding: '10px 12px', fontFamily: 'var(--mono)', fontSize: 11.5 }}>
              <span>{code}</span>
              <button
                aria-label="Copiar código"
                style={{ background: 'none', border: 'none', color: 'var(--ink-muted)' }}
                onClick={() => {
                  navigator.clipboard?.writeText(code);
                  setCopiedIdx(idx);
                  setTimeout(() => setCopiedIdx(null), 1600);
                }}
              >
                {copiedIdx === idx ? <Check size={14} color="#1b5e3c" /> : <Copy size={14} />}
              </button>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="btn btn-outline"
              onClick={() => {
                navigator.clipboard?.writeText(codes.join('\n'));
                setCopiedAll(true);
                setTimeout(() => setCopiedAll(false), 1800);
              }}
            >
              {copiedAll ? <Check size={14} /> : <Copy size={14} />} {copiedAll ? 'Copiados' : 'Copiar lote'}
            </button>
            <button className="btn btn-outline" onClick={downloadTxt}>
              <Download size={14} /> Descargar .txt
            </button>
          </div>
          <button className="btn btn-dark" onClick={onClose}>
            Confirmar resguardo
          </button>
        </div>
      </div>
    </div>
  );
}
