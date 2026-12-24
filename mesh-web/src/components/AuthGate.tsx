'use client';

import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Fingerprint,
  Key,
  Lock,
  RotateCcw,
  Server,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { MeshAuthorityClient } from '@/lib/mesh-api';
import { isWebAuthnSupported } from '@/lib/webauthn-browser';
import type { MeshLoginChallengePrompt } from '@/lib/types';

export function AuthGate({
  client,
  onAuthenticated,
  onEnterDemo,
}: {
  client: MeshAuthorityClient;
  onAuthenticated: () => Promise<void>;
  onEnterDemo: () => void;
}) {
  const [mode, setMode] = useState<'login' | 'recover'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [apiUrl, setApiUrl] = useState(client.getBaseUrl());
  const [showApiConfig, setShowApiConfig] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingChallenge, setPendingChallenge] = useState<MeshLoginChallengePrompt | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(180);

  useEffect(() => {
    if (!pendingChallenge) return;
    let cancelled = false;

    const countdown = setInterval(() => {
      const rem = Math.max(0, Math.floor((Date.parse(pendingChallenge.expiresAt) - Date.now()) / 1000));
      setSecondsLeft(rem);
    }, 1000);

    const poller = setInterval(async () => {
      try {
        const res = await client.pollLoginChallenge(
          pendingChallenge.challengeId,
          pendingChallenge.pollingToken,
        );
        if (cancelled) return;
        if (res.challengeStatus === 'approved' && res.token) {
          clearInterval(poller);
          clearInterval(countdown);
          setPendingChallenge(null);
          await onAuthenticated();
        } else if (res.challengeStatus === 'denied') {
          clearInterval(poller);
          clearInterval(countdown);
          setPendingChallenge(null);
          setError('La solicitud fue rechazada desde tu dispositivo de confianza.');
        } else if (res.challengeStatus === 'expired') {
          clearInterval(poller);
          clearInterval(countdown);
          setPendingChallenge(null);
          setError('La solicitud expiró tras 180 segundos. Intenta nuevamente.');
        }
      } catch {
        // Keep polling while within window.
      }
    }, 2500);

    return () => {
      cancelled = true;
      clearInterval(poller);
      clearInterval(countdown);
    };
  }, [pendingChallenge, client, onAuthenticated]);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await client.signInEmail(email, password);
      if (res.kind === 'challenge') {
        setSecondsLeft(180);
        setPendingChallenge(res.challenge);
      } else {
        await onAuthenticated();
      }
    } catch (err) {
      setError((err as Error).message || 'No se pudo iniciar sesión.');
    } finally {
      setBusy(false);
    }
  };

  const handlePasskeyLogin = async () => {
    setError(null);
    setBusy(true);
    try {
      await client.signInWithPasskey(email || undefined);
      await onAuthenticated();
    } catch (err) {
      setError((err as Error).message || 'La verificación con Passkey falló.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await client.redeemRecoveryCode({
        email: email.trim().toLowerCase(),
        recoveryCode,
        newPassword,
      });
      await onAuthenticated();
    } catch (err) {
      setError((err as Error).message || 'No se pudo completar la recuperación.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-spread">
      {/* Left Fine-Art Obsidian Gallery Panel */}
      <section className="auth-gallery">
        <img
          src="/images/obsidian-ridge.jpg"
          alt=""
          aria-hidden="true"
          className="auth-gallery-bg"
        />
        <div className="auth-gallery-scrim" />

        <div style={{ position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 700, fontSize: 17, letterSpacing: '-0.02em' }}>moodm</span>
          <span className="pill pill-dark">IDENTITY AUTHORITY · v1.1</span>
        </div>

        <div style={{ position: 'relative', zIndex: 2, textAlign: 'center', margin: 'auto 0', padding: '0 16px' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 42, height: 42, borderRadius: 999, border: '1px solid rgba(255,255,255,0.2)', marginBottom: 18 }}>
            <Lock size={17} color="#f3f0ea" />
          </div>
          <div style={{ fontFamily: 'var(--display)', fontStyle: 'italic', fontSize: 88, lineHeight: 0.88, letterSpacing: '-0.02em' }}>
            mesh.
          </div>
          <div style={{ marginTop: 12, fontSize: 10.5, letterSpacing: '0.38em', textTransform: 'uppercase', color: '#c0bbb2' }}>
            BY MOODM
          </div>
          <div style={{ width: 44, height: 1, background: 'rgba(255,255,255,0.25)', margin: '28px auto' }} />
          <p style={{ fontFamily: 'var(--display)', fontSize: 32, lineHeight: 1.15, color: '#f3f0ea' }}>
            Tu identidad, bajo tu control absoluto.
          </p>
          <p style={{ fontSize: 13.5, color: '#b5b0a7', maxWidth: 380, margin: '12px auto 0', lineHeight: 1.65 }}>
            Aprobación criptográfica con coincidencia numérica de 6 dígitos, Passkeys FIDO2 y códigos NIST de 100 bits.
          </p>
        </div>

        <div style={{ position: 'relative', zIndex: 2, display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
          <span className="pill pill-dark">RP ID: moodm.app</span>
          <span className="pill pill-dark">WebAuthn Level 3</span>
          <span className="pill pill-dark">ECDSA P-256 · Ed25519</span>
          <span className="pill pill-dark">NIST 100-bit</span>
        </div>
      </section>

      {/* Right Archival Form Pane */}
      <section className="auth-pane">
        <div className="auth-box fade-up">
          {pendingChallenge ? (
            <div style={{ textAlign: 'center' }}>
              <div style={{ display: 'inline-grid', placeItems: 'center', width: 52, height: 52, borderRadius: 16, background: 'var(--obsidian)', color: '#fff', marginBottom: 16 }}>
                <Smartphone size={22} />
              </div>
              <h2 className="card-heading" style={{ fontSize: 32 }}>
                Aprueba en tu dispositivo
              </h2>
              <p className="card-sub" style={{ marginBottom: 22 }}>
                Abre <strong>MESH Mobile</strong> y confirma este código de coincidencia de 6 dígitos:
              </p>

              <div className="otp-grid" style={{ marginBottom: 18 }}>
                {pendingChallenge.matchCode.split('').map((d, i) => (
                  <div key={i} className="otp-cell" style={{ display: 'grid', placeItems: 'center' }}>
                    {d}
                  </div>
                ))}
              </div>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 22 }} className="pill pill-warn">
                <span className="pulse-dot amber" /> Esperando firma · {secondsLeft}s restantes
              </div>

              <button className="btn btn-outline" style={{ width: '100%' }} onClick={() => setPendingChallenge(null)}>
                Cancelar solicitud
              </button>
            </div>
          ) : (
            <>
              <div className="seg-tabs">
                <button
                  className={`seg-tab ${mode === 'login' ? 'active' : ''}`}
                  onClick={() => { setError(null); setMode('login'); }}
                >
                  Iniciar sesión
                </button>
                <button
                  className={`seg-tab ${mode === 'recover' ? 'active' : ''}`}
                  onClick={() => { setError(null); setMode('recover'); }}
                >
                  Recuperación
                </button>
              </div>

              {mode === 'login' ? (
                <>
                  <div style={{ marginBottom: 22 }}>
                    <h1 className="card-heading" style={{ fontSize: 36 }}>
                      Centro de identidad
                    </h1>
                    <p className="card-sub">
                      Accede con tu Passkey biométrica o tus credenciales de Moodm.
                    </p>
                  </div>

                  {isWebAuthnSupported() && (
                    <button
                      className="btn btn-dark"
                      style={{ width: '100%', padding: '13px 18px', marginBottom: 18 }}
                      disabled={busy}
                      onClick={handlePasskeyLogin}
                    >
                      <Fingerprint size={17} />
                      <span>{busy ? 'Esperando autenticador…' : 'Continuar con Passkey'}</span>
                    </button>
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18, color: 'var(--ink-faint)', fontSize: 11.5 }}>
                    <span style={{ flex: 1, height: 1, background: 'var(--hairline)' }} />
                    <span>o con correo y contraseña</span>
                    <span style={{ flex: 1, height: 1, background: 'var(--hairline)' }} />
                  </div>

                  <form onSubmit={handleEmailLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div>
                      <label htmlFor="auth-email" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                        Correo electrónico
                      </label>
                      <input
                        id="auth-email"
                        type="email"
                        required
                        className="field-input"
                        placeholder="nombre@moodm.app"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </div>
                    <div>
                      <label htmlFor="auth-pw" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                        Contraseña
                      </label>
                      <input
                        id="auth-pw"
                        type="password"
                        required
                        className="field-input"
                        placeholder="••••••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                    </div>

                    {error && (
                      <div style={{ background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid var(--danger-line)', padding: '10px 12px', borderRadius: 11, fontSize: 12.5 }}>
                        {error}
                      </div>
                    )}

                    <button type="submit" className="btn btn-outline" style={{ width: '100%', padding: '11px 18px', marginTop: 4 }} disabled={busy}>
                      <span>{busy ? 'Verificando…' : 'Acceder con contraseña'}</span>
                      <ArrowRight size={14} />
                    </button>
                  </form>

                  <div style={{ marginTop: 20, paddingTop: 18, borderTop: '1px solid var(--hairline)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <button
                      className="item-row"
                      onClick={onEnterDemo}
                      style={{ padding: '11px 14px', background: 'var(--well)' }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                        <Sparkles size={15} /> Explorar portal interactivo (Demo)
                      </span>
                      <ArrowRight size={14} />
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div style={{ marginBottom: 18 }}>
                    <span className="pill pill-warn" style={{ marginBottom: 10 }}>
                      <RotateCcw size={11} /> Códigos NIST de 100 bits
                    </span>
                    <h1 className="card-heading" style={{ fontSize: 32 }}>
                      Recuperar cuenta
                    </h1>
                    <p className="card-sub">
                      Canjea un código <code>MESH-XXXX-…</code> de un solo uso para revocar dispositivos perdidos y restablecer acceso inmediato.
                    </p>
                  </div>

                  <form onSubmit={handleRecover} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <input
                      type="email"
                      required
                      className="field-input"
                      placeholder="Correo de tu cuenta"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                    <input
                      required
                      className="field-input"
                      placeholder="MESH-XXXX-XXXX-XXXX-XXXX-XXXX"
                      style={{ fontFamily: 'var(--mono)', fontSize: 12 }}
                      value={recoveryCode}
                      onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())}
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      className="field-input"
                      placeholder="Nueva contraseña segura (mín. 8 caracteres)"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                    />

                    {error && (
                      <div style={{ background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid var(--danger-line)', padding: '10px 12px', borderRadius: 11, fontSize: 12.5 }}>
                        {error}
                      </div>
                    )}

                    <button type="submit" className="btn btn-dark" style={{ width: '100%', padding: '12px 18px', marginTop: 4 }} disabled={busy}>
                      <ShieldCheck size={15} />
                      <span>{busy ? 'Recuperando…' : 'Canjear código y recuperar'}</span>
                    </button>
                  </form>
                </>
              )}

              <div style={{ marginTop: 18, paddingTop: 12, borderTop: '1px solid var(--hairline)' }}>
                <button
                  className="btn-text"
                  style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontWeight: 500 }}
                  onClick={() => setShowApiConfig(!showApiConfig)}
                >
                  <Server size={12} /> Autoridad: {client.getBaseUrl()}
                </button>
                {showApiConfig && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <input
                      className="field-input"
                      style={{ fontSize: 12, padding: '7px 10px', fontFamily: 'var(--mono)' }}
                      value={apiUrl}
                      onChange={(e) => setApiUrl(e.target.value)}
                    />
                    <button
                      className="btn btn-dark"
                      style={{ padding: '7px 14px', fontSize: 12 }}
                      onClick={() => {
                        client.setBaseUrl(apiUrl);
                        setShowApiConfig(false);
                      }}
                    >
                      Aplicar
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
