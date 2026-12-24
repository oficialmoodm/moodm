'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Key, ShieldCheck, Smartphone, AlertTriangle, ArrowLeft } from 'lucide-react';
import { getDefaultApiBaseUrl } from '@/lib/mesh-api';
import type { MeshPlatform } from '@/lib/types';

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function detectDeviceDefaults(): { platform: MeshPlatform; label: string } {
  if (typeof navigator === 'undefined') return { platform: 'web', label: 'Navegador MESH' };
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return { platform: 'ios', label: /iPad/i.test(ua) ? 'iPad · MESH Companion' : 'iPhone · MESH Companion' };
  if (/Android/i.test(ua)) return { platform: 'android', label: 'Android · MESH Companion' };
  if (/Macintosh|Mac OS X/i.test(ua)) return { platform: 'macos', label: 'Mac · MESH Companion' };
  if (/Windows/i.test(ua)) return { platform: 'windows', label: 'Windows · MESH Companion' };
  if (/Linux/i.test(ua)) return { platform: 'linux', label: 'Linux · MESH Companion' };
  return { platform: 'web', label: 'Navegador · MESH Companion' };
}

export default function EnrollCompanionPage() {
  const [ticketId, setTicketId] = useState('');
  const [secret, setSecret] = useState('');
  const [userId, setUserId] = useState('');
  const [apiUrl, setApiUrl] = useState('');

  const [deviceName, setDeviceName] = useState('');
  const [platform, setPlatform] = useState<MeshPlatform>('web');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationCode, setConfirmationCode] = useState<string | null>(null);
  const [keyFingerprint, setKeyFingerprint] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setTicketId(params.get('ticket') || '');
    setSecret(params.get('secret') || '');
    setUserId(params.get('uid') || '');
    setApiUrl((params.get('api') || getDefaultApiBaseUrl()).replace(/\/+$/, ''));

    const detected = detectDeviceDefaults();
    setPlatform(detected.platform);
    setDeviceName(detected.label);
  }, []);

  const handleCompleteEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketId || !secret || !userId) {
      setError('El enlace QR está incompleto o vencido. Genera un nuevo QR desde MESH Web.');
      return;
    }
    if (!window.crypto?.subtle) {
      setError('WebCrypto no está disponible en este contexto (se requiere localhost o HTTPS).');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      // 1. Generate real ECDSA P-256 keypair inside browser WebCrypto
      const keyPair = await window.crypto.subtle.generateKey(
        { name: 'ECDSA', namedCurve: 'P-256' },
        true,
        ['sign', 'verify'],
      );
      const spkiBuffer = await window.crypto.subtle.exportKey('spki', keyPair.publicKey);
      const publicKeySpki = toBase64Url(new Uint8Array(spkiBuffer));

      // 2. Sign canonical MESH-ENROLL-V1 Proof-of-Possession message
      const canonical = `MESH-ENROLL-V1|${ticketId}|${secret}|${userId}|${platform}|${publicKeySpki}`;
      const sigBuffer = await window.crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        keyPair.privateKey,
        new TextEncoder().encode(canonical),
      );
      const proofSignature = toBase64Url(new Uint8Array(sigBuffer));

      // 3. Submit PoP to Authority
      const res = await fetch(`${apiUrl}/v1/mesh/enrollment/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticketId,
          ephemeralSecret: secret,
          deviceName: deviceName.trim() || 'Dispositivo MESH',
          platform,
          keyAlgorithm: 'ES256',
          publicKeySpki,
          proofSignature,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        confirmationCode?: string;
        message?: string;
      };
      if (!res.ok || !data.confirmationCode) {
        throw new Error(data.message || `Error al completar vinculación (${res.status}).`);
      }

      // Compute short visual key fingerprint (SHA-256 first 8 bytes)
      const fpBuf = await window.crypto.subtle.digest('SHA-256', new Uint8Array(spkiBuffer));
      const fpHex = Array.from(new Uint8Array(fpBuf).slice(0, 6))
        .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
        .join(':');

      setKeyFingerprint(fpHex);
      setConfirmationCode(data.confirmationCode);
    } catch (err) {
      setError((err as Error).message || 'No se pudo vincular el dispositivo.');
    } finally {
      setBusy(false);
    }
  };

  const invalidLink = !ticketId || !secret || !userId;

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--canvas)',
        display: 'grid',
        placeItems: 'center',
        padding: 24,
      }}
    >
      <div
        className="sheet-card"
        style={{
          width: '100%',
          maxWidth: 460,
          padding: 32,
          borderRadius: 24,
          boxShadow: '0 24px 60px rgba(14,14,13,0.08)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <div>
            <div style={{ fontFamily: 'var(--display)', fontStyle: 'italic', fontSize: 30, lineHeight: 1 }}>
              mesh.
            </div>
            <div style={{ fontSize: 9.5, letterSpacing: '0.24em', textTransform: 'uppercase', color: 'var(--ink-muted)', marginTop: 3 }}>
              COMPANION AUTHENTICATOR
            </div>
          </div>
          <span className="pill">
            <Key size={11} /> ECDSA P-256
          </span>
        </div>

        {confirmationCode ? (
          <div>
            <span className="pill pill-ok" style={{ marginBottom: 14 }}>
              <CheckCircle2 size={12} /> Llave pública verificada por la autoridad
            </span>
            <h1 className="card-heading" style={{ fontSize: 32 }}>
              Código de confirmación
            </h1>
            <p className="card-sub" style={{ marginBottom: 20 }}>
              Introduce estos <strong>6 dígitos</strong> en tu ventana principal de <strong>MESH Web</strong> para finalizar la vinculación de <strong>{deviceName}</strong>.
            </p>

            <div
              style={{
                background: 'var(--obsidian)',
                color: '#ffffff',
                borderRadius: 18,
                padding: '26px 20px',
                textAlign: 'center',
                marginBottom: 18,
              }}
            >
              <div
                style={{
                  fontFamily: 'var(--mono)',
                  fontSize: 40,
                  fontWeight: 700,
                  letterSpacing: '0.22em',
                  paddingLeft: '0.22em',
                }}
              >
                {confirmationCode}
              </div>
              <div style={{ fontFamily: 'var(--mono)', fontSize: 10.5, color: '#aba69e', marginTop: 10 }}>
                ES256 PoP · Huella {keyFingerprint}
              </div>
            </div>

            <div
              style={{
                background: 'var(--well)',
                borderRadius: 12,
                padding: '12px 14px',
                fontSize: 12.5,
                color: 'var(--ink-muted)',
                lineHeight: 1.5,
              }}
            >
              Tu ventana de MESH Web ya detectó automáticamente este dispositivo. Al ingresar el código, quedará registrado como autenticador de confianza.
            </div>
          </div>
        ) : invalidLink ? (
          <div>
            <span className="pill pill-danger" style={{ marginBottom: 12 }}>
              <AlertTriangle size={12} /> Enlace QR inválido
            </span>
            <h1 className="card-heading" style={{ fontSize: 30 }}>
              Ticket no encontrado
            </h1>
            <p className="card-sub" style={{ marginBottom: 20 }}>
              Este enlace no contiene un ticket de vinculación válido. Genera un nuevo código QR desde el panel principal de MESH.
            </p>
            <a href="/" className="btn btn-dark" style={{ width: '100%' }}>
              <ArrowLeft size={14} /> Volver al Centro MESH
            </a>
          </div>
        ) : (
          <form onSubmit={handleCompleteEnrollment} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <span className="pill pill-warn" style={{ alignSelf: 'flex-start' }}>
              <Smartphone size={12} /> Ticket efímero · Un solo uso
            </span>
            <h1 className="card-heading" style={{ fontSize: 32 }}>
              Vincular este dispositivo
            </h1>
            <p className="card-sub">
              Se generará un par de llaves asimétricas <strong>ECDSA P-256</strong> localmente y se enviará una prueba criptográfica (PoP) a la autoridad MESH.
            </p>

            <div>
              <label htmlFor="enroll-name" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                Nombre del dispositivo
              </label>
              <input
                id="enroll-name"
                className="field-input"
                required
                maxLength={64}
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="Ej. iPhone de Ulices"
              />
            </div>

            <div>
              <label htmlFor="enroll-platform" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                Plataforma
              </label>
              <select
                id="enroll-platform"
                className="field-input"
                value={platform}
                onChange={(e) => setPlatform(e.target.value as MeshPlatform)}
              >
                <option value="ios">iOS (iPhone / iPad)</option>
                <option value="android">Android</option>
                <option value="windows">Windows</option>
                <option value="macos">macOS</option>
                <option value="linux">Linux</option>
                <option value="web">Navegador Web</option>
              </select>
            </div>

            <div style={{ fontFamily: 'var(--mono)', fontSize: 10.5, color: 'var(--ink-faint)' }}>
              Ticket: {ticketId.slice(0, 18)}… · Autoridad: {apiUrl}
            </div>

            {error && (
              <div style={{ background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid var(--danger-line)', padding: '10px 14px', borderRadius: 12, fontSize: 12.5 }}>
                {error}
              </div>
            )}

            <button type="submit" className="btn btn-dark" style={{ width: '100%', padding: '13px 18px', marginTop: 4 }} disabled={busy}>
              <ShieldCheck size={16} />
              <span>{busy ? 'Generando llave y firmando PoP…' : 'Generar llave y obtener código'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
