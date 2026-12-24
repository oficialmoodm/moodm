'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Fingerprint,
  Globe,
  HardDrive,
  Key,
  Laptop,
  Lock,
  LogOut,
  Monitor,
  Music,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  Shield,
  ShieldCheck,
  Smartphone,
  Trash2,
  XCircle,
} from 'lucide-react';
import { AuthGate } from './AuthGate';
import { ApprovalModal, EnrollmentModal, RecoveryCodesModal, StepUpModal } from './Modals';
import { createInitialDemoState } from '@/lib/demo-authority';
import { MeshAuthorityClient } from '@/lib/mesh-api';
import {
  isNativeWindowsDesktop,
  listenNativeNavigation,
  nativeGetSystemSnapshot,
  nativeHideToTray,
  nativeLaunchMoodm,
  nativeNotifyChallenge,
  nativeSetAutostart,
  nativeSetMinimizeToTray,
  type NativeSystemSnapshot,
} from '@/lib/native-bridge';
import {
  MeshApiError,
  type MeshAuditEvent,
  type MeshDeviceSummary,
  type MeshEnrollmentStartResponse,
  type MeshPasskeySummary,
  type MeshPendingChallenge,
  type MeshRecoveryCodesStatus,
  type MeshSessionSummary,
  type MeshStatusResponse,
  type MeshUserProfile,
} from '@/lib/types';

type TabKey = 'inicio' | 'dispositivos' | 'sesiones' | 'passkeys' | 'recuperacion' | 'actividad' | 'configuracion' | 'sistema';
type RiskFilter = 'all' | 'high' | 'medium' | 'low';

function summarizeUserAgent(ua: string): string {
  if (!ua) return 'Cliente Moodm';
  const moodmDesktopMatch = ua.match(/MoodmDesktop\/([^\s]+)\s*\(([^;)]+)(?:;\s*([^)]+))?\)/i);
  if (moodmDesktopMatch) {
    const [, ver, osName, host] = moodmDesktopMatch;
    return `Moodm Desktop v${ver} · ${host || osName}`;
  }
  const browser = /Edg\//.test(ua)
    ? 'Microsoft Edge'
    : /Chrome\//.test(ua)
    ? 'Google Chrome'
    : /Firefox\//.test(ua)
    ? 'Mozilla Firefox'
    : /Safari\//.test(ua) && !/Chrome\//.test(ua)
    ? 'Safari'
    : /Electron\//.test(ua)
    ? 'Moodm Desktop'
    : 'Cliente Moodm';
  const os = /Windows/i.test(ua)
    ? 'Windows'
    : /iPhone|iPad/i.test(ua)
    ? 'iOS'
    : /Android/i.test(ua)
    ? 'Android'
    : /Macintosh|Mac OS|macos/i.test(ua)
    ? 'macOS'
    : /Linux/i.test(ua)
    ? 'Linux'
    : 'Sistema';
  return `${browser} · ${os}`;
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - Date.parse(iso);
  const mins = Math.max(0, Math.floor(diffMs / 60_000));
  if (mins < 1) return 'Ahora';
  if (mins < 60) return `Hace ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Hace ${hrs} h`;
  return `Hace ${Math.floor(hrs / 24)} d`;
}

function humanizeAuditTopic(topic: string): string {
  const map: Record<string, string> = {
    'identity.loginRequested': 'Solicitud de inicio de sesión',
    'identity.challengeCreated': 'Solicitud de aprobación creada',
    'identity.challengeApproved': 'Inicio de sesión aprobado',
    'identity.challengeDenied': 'Solicitud rechazada',
    'device.enrollmentRequested': 'Vinculación QR iniciada',
    'device.enrollmentCompleted': 'Nuevo autenticador vinculado',
    'device.revoked': 'Dispositivo o passkey revocada',
    'account.passwordChanged': 'Contraseña actualizada',
    'account.recoveryStarted': 'Lote de códigos regenerado',
    'account.recoveryCompleted': 'Recuperación de cuenta completada',
    'security.sessionRevoked': 'Sesiones revocadas',
    'security.suspiciousActivityDetected': 'Actividad sospechosa bloqueada',
  };
  return map[topic] || topic;
}

export function MeshPortal() {
  const client = useMemo(() => new MeshAuthorityClient(), []);

  const [mode, setMode] = useState<'loading' | 'auth' | 'live' | 'demo'>('loading');
  const [tab, setTab] = useState<TabKey>('inicio');
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('all');

  const [user, setUser] = useState<MeshUserProfile | null>(null);
  const [status, setStatus] = useState<MeshStatusResponse | null>(null);
  const [devices, setDevices] = useState<MeshDeviceSummary[]>([]);
  const [passkeys, setPasskeys] = useState<MeshPasskeySummary[]>([]);
  const [sessions, setSessions] = useState<MeshSessionSummary[]>([]);
  const [recoveryStatus, setRecoveryStatus] = useState<MeshRecoveryCodesStatus | null>(null);
  const [challenges, setChallenges] = useState<MeshPendingChallenge[]>([]);
  const [audit, setAudit] = useState<MeshAuditEvent[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [activeApproval, setActiveApproval] = useState<MeshPendingChallenge | null>(null);
  const [activeEnrollment, setActiveEnrollment] = useState<MeshEnrollmentStartResponse | null>(null);
  const [recoveryCodesToShow, setRecoveryCodesToShow] = useState<string[] | null>(null);
  const [pendingStepUpAction, setPendingStepUpAction] = useState<(() => Promise<void>) | null>(null);
  const [newPasskeyName, setNewPasskeyName] = useState('');
  const [passkeyError, setPasskeyError] = useState<string | null>(null);
  const [nativeDesktop, setNativeDesktop] = useState(false);
  const [nativeSnapshot, setNativeSnapshot] = useState<NativeSystemSnapshot | null>(null);
  const dismissedChallengeIdsRef = React.useRef<Set<string>>(new Set());
  const notifiedChallengeCountRef = React.useRef<number>(0);
  const userRef = React.useRef<MeshUserProfile | null>(null);
  userRef.current = user;

  useEffect(() => {
    const isWin = isNativeWindowsDesktop();
    setNativeDesktop(isWin);
    if (!isWin && typeof window !== 'undefined' && window.location.hostname === '127.0.0.1') {
      const target = window.location.href.replace('://127.0.0.1', '://localhost');
      window.location.replace(target);
    }
  }, []);

  const refreshNativeSnapshot = useCallback(async () => {
    if (!isNativeWindowsDesktop()) return;
    const snap = await nativeGetSystemSnapshot();
    if (snap) setNativeSnapshot(snap);
  }, []);

  useEffect(() => {
    if (!nativeDesktop) return;
    void refreshNativeSnapshot();
    let unlisten: (() => void) | null = null;
    void listenNativeNavigation((nextTab) => {
      const valid: TabKey[] = [
        'inicio',
        'dispositivos',
        'sesiones',
        'passkeys',
        'recuperacion',
        'actividad',
        'configuracion',
        'sistema',
      ];
      if (valid.includes(nextTab as TabKey)) {
        setTab(nextTab as TabKey);
      }
    }).then((fn) => {
      unlisten = fn;
    });
    const timer = setInterval(() => {
      void refreshNativeSnapshot();
    }, 6000);
    return () => {
      clearInterval(timer);
      unlisten?.();
    };
  }, [nativeDesktop, refreshNativeSnapshot]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }, []);

  const applyDemoState = useCallback(() => {
    const demo = createInitialDemoState();
    setUser(demo.user);
    setStatus(demo.status);
    setDevices(demo.devices);
    setPasskeys(demo.passkeys);
    setSessions([
      {
        id: 'sess_demo_current',
        isCurrent: true,
        userAgent: 'Chrome · Windows 11 (MESH Web Portal)',
        createdAt: new Date(Date.now() - 40 * 60_000).toISOString(),
        updatedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        authMethod: 'passkey_login',
        stepUpActive: true,
        deviceId: null,
        deviceName: null,
        devicePlatform: 'web',
      },
      {
        id: 'sess_demo_desktop',
        isCurrent: false,
        userAgent: 'Moodm Desktop · Windows 11',
        createdAt: new Date(Date.now() - 12 * 3_600_000).toISOString(),
        updatedAt: new Date(Date.now() - 18 * 60_000).toISOString(),
        expiresAt: new Date(Date.now() + 6 * 86_400_000).toISOString(),
        authMethod: 'mesh_challenge',
        stepUpActive: false,
        deviceId: demo.devices[0]?.id || null,
        deviceName: demo.devices[0]?.displayName || 'iPhone 16 Pro',
        devicePlatform: 'ios',
      },
    ]);
    setRecoveryStatus({
      status: true,
      total: 8,
      unused: 8,
      used: 0,
      lastGeneratedAt: new Date(Date.now() - 5 * 86_400_000).toISOString(),
      codes: demo.sampleRecoveryCodes.map((c, idx) => ({
        id: `rc_demo_${idx}`,
        batchId: 'batch_demo_1',
        hint: c.slice(-2),
        usedAt: null,
        createdAt: new Date(Date.now() - 5 * 86_400_000).toISOString(),
      })),
    });
    setChallenges(demo.challenges);
    setAudit(demo.audit);
    setLastSyncedAt(new Date().toISOString());
    setMode('demo');
  }, []);

  const loadLivePortal = useCallback(async (silent = false) => {
    let activeUser = userRef.current;
    if (!silent || !activeUser) {
      const sess = await client.getSession();
      if (!sess) {
        if (!silent) setMode('auth');
        return;
      }
      activeUser = sess.user;
    }
    try {
      const [st, devData, chList, auditList, sessList, recStatus] = await Promise.all([
        client.getStatus(),
        client.getDevicesAndPasskeys(),
        client.getPendingChallenges(),
        client.getAuditEvents(),
        client.getSessions().catch(() => [] as MeshSessionSummary[]),
        client.getRecoveryCodesStatus().catch(() => null),
      ]);
      if (activeUser) setUser(activeUser);
      setStatus(st);
      setDevices(devData.devices);
      setPasskeys(devData.passkeys);
      setChallenges(chList);
      setAudit(auditList);
      setSessions(sessList);
      setRecoveryStatus(recStatus);
      setLastSyncedAt(new Date().toISOString());
      setMode('live');

      const firstPending = chList[0];
      if (firstPending && !dismissedChallengeIdsRef.current.has(firstPending.id)) {
        setActiveApproval((prev) => prev || firstPending);
      }
    } catch (err) {
      if (silent) return;
      if (err instanceof MeshApiError && err.code === 'MESH_IDENTITY_DISABLED') {
        notify('Autoridad remota con MESH_IDENTITY_ENABLED=false · Abriendo vista demostración.');
        applyDemoState();
      } else {
        client.setToken(null);
        setMode('auth');
      }
    }
  }, [client, notify, applyDemoState]);

  useEffect(() => {
    let active = true;
    void (async () => {
      await client.hydrateNativeSession();
      if (active) {
        await loadLivePortal(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [client, loadLivePortal]);

  useEffect(() => {
    if (!nativeDesktop) return;
    const count = challenges.length;
    if (count !== notifiedChallengeCountRef.current) {
      notifiedChallengeCountRef.current = count;
      const first = challenges[0];
      const summary = first
        ? `${first.requestingDeviceLabel || 'Nuevo inicio de sesión'} · ${first.locationHint || first.requestingPlatform}`
        : undefined;
      void nativeNotifyChallenge(count, summary);
    }
  }, [nativeDesktop, challenges]);

  // Live background sync every 3.5 seconds while connected to the real Authority
  useEffect(() => {
    if (mode !== 'live') return;
    const interval = setInterval(() => {
      loadLivePortal(true);
    }, 3500);
    return () => clearInterval(interval);
  }, [mode, loadLivePortal]);

  const runWithStepUpGuard = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (err) {
      if (err instanceof MeshApiError && err.code === 'STEP_UP_REQUIRED') {
        setModalError(null);
        setPendingStepUpAction(() => action);
        return;
      }
      notify((err as Error).message || 'No se pudo completar la operación.');
    }
  };

  /* ── Portal Actions ── */

  const handleStartEnrollment = async () => {
    if (mode === 'demo') {
      if (status?.policy.blockNewEnrollments) {
        notify('Botón de pánico activo: desbloquea las vinculaciones en Configuración.');
        return;
      }
      setActiveEnrollment({
        status: true,
        ticketId: `met_demo_${Date.now().toString(16)}`,
        qrPayload: `mesh://enroll?ticket=met_demo_${Date.now().toString(16)}&secret=ephemeral_pop_secret_9a8f`,
        expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
      });
      setModalError(null);
      return;
    }
    await runWithStepUpGuard(async () => {
      const res = await client.startDeviceEnrollment();
      setModalError(null);
      setActiveEnrollment(res);
    });
  };

  const handleConfirmEnrollment = async (ticketId: string, code: string) => {
    setModalBusy(true);
    setModalError(null);
    try {
      if (mode === 'demo') {
        setDevices((prev) => [
          {
            id: `mdev_demo_${Date.now().toString(16)}`,
            displayName: 'iPhone 16 Pro (QR PoP)',
            platform: 'ios',
            trustLevel: 'primary_authenticator',
            keyAlgorithm: 'ES256',
            lastIpCountry: 'Madrid, ES',
            lastSeenAt: new Date().toISOString(),
            enrolledAt: new Date().toISOString(),
            revokedAt: null,
          },
          ...prev,
        ]);
        setActiveEnrollment(null);
        setRecoveryCodesToShow(createInitialDemoState().sampleRecoveryCodes);
        notify('Dispositivo vinculado con prueba criptográfica PoP.');
        return;
      }
      const res = await client.confirmDeviceEnrollment(ticketId, code);
      setActiveEnrollment(null);
      if (res.recoveryCodes) setRecoveryCodesToShow(res.recoveryCodes);
      notify('Dispositivo vinculado correctamente.');
      await loadLivePortal();
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setModalBusy(false);
    }
  };

  const handleApproveChallenge = async (matchCode: string) => {
    if (!activeApproval) return;
    setModalBusy(true);
    setModalError(null);
    try {
      if (mode === 'demo') {
        if (activeApproval.demoHintMatchCode && matchCode !== activeApproval.demoHintMatchCode) {
          setModalError('El código de coincidencia de 6 dígitos no coincide.');
          return;
        }
        setChallenges((prev) => prev.filter((c) => c.id !== activeApproval.id));
        setAudit((prev) => [
          {
            id: `mal_${Date.now()}`,
            topic: 'identity.challengeApproved',
            actorDeviceId: null,
            targetId: activeApproval.id,
            riskLevel: 'low',
            locationHint: activeApproval.locationHint,
            metadataJson: '{"approvedVia":"passkey"}',
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
        setActiveApproval(null);
        notify('Dispositivo aprobado mediante Passkey y coincidencia numérica.');
        return;
      }
      await client.approveChallengeWithPasskey(activeApproval.id, matchCode);
      setActiveApproval(null);
      notify('Solicitud aprobada criptográficamente.');
      await loadLivePortal();
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setModalBusy(false);
    }
  };

  const handleDenyChallenge = async (challenge: MeshPendingChallenge) => {
    setModalBusy(true);
    setModalError(null);
    try {
      if (mode === 'demo') {
        setChallenges((prev) => prev.filter((c) => c.id !== challenge.id));
        setAudit((prev) => [
          {
            id: `mal_${Date.now()}`,
            topic: 'identity.challengeDenied',
            actorDeviceId: null,
            targetId: challenge.id,
            riskLevel: 'high',
            locationHint: challenge.locationHint,
            metadataJson: '{"deniedVia":"web_portal"}',
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
        if (activeApproval?.id === challenge.id) setActiveApproval(null);
        notify('Solicitud rechazada y bloqueada.');
        return;
      }
      await client.denyChallenge(challenge.id);
      if (activeApproval?.id === challenge.id) setActiveApproval(null);
      notify('Solicitud rechazada en la autoridad MESH.');
      await loadLivePortal();
    } catch (err) {
      const msg = (err as Error).message || 'No se pudo rechazar la solicitud.';
      setModalError(msg);
      notify(msg);
    } finally {
      setModalBusy(false);
    }
  };

  const handleRegisterPasskey = async () => {
    const label = newPasskeyName.trim() || 'Passkey de navegador';
    setPasskeyError(null);
    if (mode === 'demo') {
      if (status?.policy.blockNewEnrollments) {
        notify('Botón de pánico activo: nuevas vinculaciones bloqueadas.');
        return;
      }
      setPasskeys((prev) => [
        {
          id: `pk_demo_${Date.now().toString(16)}`,
          name: label,
          coseAlgorithm: -7,
          backedUp: true,
          deviceType: 'multiDevice',
          rpId: 'moodm.app',
          createdAt: new Date().toISOString(),
          lastUsedAt: null,
          revokedAt: null,
        },
        ...prev,
      ]);
      setNewPasskeyName('');
      notify(`Passkey "${label}" registrada en moodm.app.`);
      return;
    }
    await runWithStepUpGuard(async () => {
      try {
        const res = await client.registerPasskey(label);
        setNewPasskeyName('');
        if (res.recoveryCodes) setRecoveryCodesToShow(res.recoveryCodes);
        notify(`Passkey "${label}" creada correctamente.`);
        await loadLivePortal();
      } catch (err) {
        if (err instanceof MeshApiError && err.code === 'STEP_UP_REQUIRED') throw err;
        const msg = (err as Error).message || 'No se pudo registrar la passkey.';
        setPasskeyError(msg);
        throw err;
      }
    });
  };

  const handleRevokeDevice = async (deviceId: string) => {
    if (mode === 'demo') {
      setDevices((prev) => prev.map((d) => (d.id === deviceId ? { ...d, revokedAt: new Date().toISOString() } : d)));
      notify('Dispositivo revocado y sesiones asociadas destruidas.');
      return;
    }
    await runWithStepUpGuard(async () => {
      await client.revokeDevice(deviceId);
      notify('Dispositivo revocado instantáneamente.');
      await loadLivePortal();
    });
  };

  const handleRevokePasskey = async (passkeyId: string) => {
    if (mode === 'demo') {
      setPasskeys((prev) => prev.map((p) => (p.id === passkeyId ? { ...p, revokedAt: new Date().toISOString() } : p)));
      notify('Passkey revocada.');
      return;
    }
    await runWithStepUpGuard(async () => {
      await client.revokePasskey(passkeyId);
      notify('Passkey revocada.');
      await loadLivePortal();
    });
  };

  const handleRevokeOtherSessions = async () => {
    if (mode === 'demo') {
      setSessions((prev) => prev.filter((s) => s.isCurrent));
      notify('Todas las demás sesiones fueron cerradas.');
      return;
    }
    await runWithStepUpGuard(async () => {
      await client.revokeOtherSessions();
      notify('Sesiones secundarias revocadas.');
      await loadLivePortal();
    });
  };

  const handleRevokeSingleSession = async (sessionId: string) => {
    if (mode === 'demo') {
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      notify('Sesión revocada.');
      return;
    }
    await runWithStepUpGuard(async () => {
      await client.revokeSession(sessionId);
      notify('Sesión terminada en la autoridad MESH.');
      await loadLivePortal();
    });
  };

  const handleRegenerateCodes = async () => {
    if (mode === 'demo') {
      setRecoveryCodesToShow(createInitialDemoState().sampleRecoveryCodes);
      return;
    }
    await runWithStepUpGuard(async () => {
      const res = await client.generateRecoveryCodes();
      setRecoveryCodesToShow(res.recoveryCodes);
      await loadLivePortal();
    });
  };

  const handleTogglePanicLock = async () => {
    if (!status) return;
    const nextVal = !status.policy.blockNewEnrollments;
    if (mode === 'demo') {
      setStatus({ ...status, policy: { ...status.policy, blockNewEnrollments: nextVal } });
      notify(nextVal ? 'Botón de pánico activado: vinculaciones bloqueadas.' : 'Vinculación de nuevos equipos reactivada.');
      return;
    }
    await runWithStepUpGuard(async () => {
      const updated = await client.updatePolicy({ blockNewEnrollments: nextVal });
      setStatus({ ...status, policy: updated });
      notify(nextVal ? 'Nuevas vinculaciones bloqueadas.' : 'Nuevas vinculaciones permitidas.');
    });
  };

  if (mode === 'loading') {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', fontFamily: 'var(--display)', fontSize: 32, fontStyle: 'italic' }}>
        mesh.
      </div>
    );
  }

  if (mode === 'auth') {
    return <AuthGate client={client} onAuthenticated={loadLivePortal} onEnterDemo={applyDemoState} />;
  }

  const activeDevices = devices.filter((d) => !d.revokedAt);
  const activePasskeys = passkeys.filter((p) => !p.revokedAt);
  const primaryChallenge = challenges[0] || null;

  const filteredAudit = audit.filter((ev) => {
    if (riskFilter === 'all') return true;
    if (riskFilter === 'high') return ev.riskLevel === 'critical' || ev.riskLevel === 'high';
    return ev.riskLevel === riskFilter;
  });

  return (
    <div className="mesh-shell">
      {toast && (
        <div className="toast-bar">
          <CheckCircle2 size={15} color="#7be0a7" />
          <span>{toast}</span>
        </div>
      )}

      {/* LEFT ARCHITECTURAL RAIL */}
      <aside className="mesh-rail">
        <div>
          <div className="mesh-brand" onClick={() => setTab('inicio')}>
            <div className="mesh-wordmark">mesh.</div>
            <span className="mesh-submark">BY MOODM</span>
          </div>

          <div className="mesh-nav-section-label">Centro</div>
          <nav className="mesh-nav">
            <button className={`mesh-nav-btn ${tab === 'inicio' ? 'active' : ''}`} onClick={() => setTab('inicio')}>
              <span className="mesh-nav-left"><Shield size={15} /> Resumen</span>
              {challenges.length > 0 && <span className="mesh-nav-count alert">{challenges.length}</span>}
            </button>
            <button className={`mesh-nav-btn ${tab === 'dispositivos' ? 'active' : ''}`} onClick={() => setTab('dispositivos')}>
              <span className="mesh-nav-left"><Laptop size={15} /> Dispositivos</span>
              <span className="mesh-nav-count">{activeDevices.length}</span>
            </button>
            <button className={`mesh-nav-btn ${tab === 'sesiones' ? 'active' : ''}`} onClick={() => setTab('sesiones')}>
              <span className="mesh-nav-left"><Globe size={15} /> Sesiones</span>
              <span className="mesh-nav-count">{sessions.length}</span>
            </button>
            <button className={`mesh-nav-btn ${tab === 'passkeys' ? 'active' : ''}`} onClick={() => setTab('passkeys')}>
              <span className="mesh-nav-left"><Fingerprint size={15} /> Passkeys</span>
              <span className="mesh-nav-count">{activePasskeys.length}</span>
            </button>
          </nav>

          <div className="mesh-nav-section-label">Respaldo y Auditoría</div>
          <nav className="mesh-nav">
            <button className={`mesh-nav-btn ${tab === 'recuperacion' ? 'active' : ''}`} onClick={() => setTab('recuperacion')}>
              <span className="mesh-nav-left"><RotateCcw size={15} /> Recuperación</span>
            </button>
            <button className={`mesh-nav-btn ${tab === 'actividad' ? 'active' : ''}`} onClick={() => setTab('actividad')}>
              <span className="mesh-nav-left"><Activity size={15} /> Actividad</span>
            </button>
            <button className={`mesh-nav-btn ${tab === 'configuracion' ? 'active' : ''}`} onClick={() => setTab('configuracion')}>
              <span className="mesh-nav-left"><Settings size={15} /> Políticas</span>
            </button>
            {nativeDesktop && (
              <button className={`mesh-nav-btn ${tab === 'sistema' ? 'active' : ''}`} onClick={() => setTab('sistema')}>
                <span className="mesh-nav-left"><Cpu size={15} /> Nodo Windows</span>
                <span className="mesh-nav-count">{nativeSnapshot?.moodmRunning ? 'ON' : 'PC'}</span>
              </button>
            )}
          </nav>
        </div>

        <div className="mesh-rail-footer">
          <div className="mesh-security-mini">
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
              <span className="pulse-dot" />
              {status?.policy.blockNewEnrollments ? 'Bloqueo de pánico' : 'Protección activa'}
            </span>
            <span style={{ fontFamily: 'var(--mono)', fontSize: 10.5, color: 'var(--ink-muted)' }}>L3</span>
          </div>

          <div className="mesh-dossier">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <div className="mesh-avatar">{(user?.name || 'M')[0].toUpperCase()}</div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user?.name || 'Cuenta Moodm'}
                </div>
                <div style={{ fontSize: 11, color: 'var(--ink-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user?.email}
                </div>
              </div>
            </div>
            <button
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              style={{ background: 'none', border: 'none', color: 'var(--ink-muted)' }}
              onClick={async () => {
                if (mode === 'live') await client.signOut();
                setMode('auth');
              }}
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      {/* MAIN STAGE */}
      <div className="mesh-stage">
        <header className="mesh-topbar">
          <div className="mesh-breadcrumb">
            <span>mesh. identity</span>
            <span>/</span>
            <strong>
              {tab === 'inicio' && 'Resumen de seguridad'}
              {tab === 'dispositivos' && 'Dispositivos confiables'}
              {tab === 'sesiones' && 'Sesiones activas'}
              {tab === 'passkeys' && 'Passkeys FIDO2'}
              {tab === 'recuperacion' && 'Recuperación NIST'}
              {tab === 'actividad' && 'Auditoría inmutable'}
              {tab === 'configuracion' && 'Políticas y pánico'}
            </strong>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className={`mesh-mode-chip ${mode === 'demo' ? 'demo' : ''}`}>
              <span className={`pulse-dot ${mode === 'demo' ? 'amber' : ''}`} />
              {mode === 'demo'
                ? 'Modo demostración'
                : `Sincronizado · ${lastSyncedAt ? new Date(lastSyncedAt).toLocaleTimeString() : status?.rpId || 'moodm.app'}`}
            </span>
            {mode === 'live' ? (
              <button className="btn btn-outline" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => loadLivePortal(false)}>
                <RefreshCw size={13} /> Sincronizar
              </button>
            ) : (
              <button className="btn btn-dark" style={{ padding: '6px 14px', fontSize: 12 }} onClick={() => setMode('auth')}>
                Conectar cuenta real
              </button>
            )}
          </div>
        </header>

        <main className="mesh-content fade-up">
          {/* ── TAB: INICIO ── */}
          {tab === 'inicio' && (
            <>
              <section className="mesh-masthead">
                <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <div>
                    <div className="mesh-eyebrow">
                      <ShieldCheck size={13} />
                      <span>
                        {status?.policy.protectionEnabled
                          ? 'CUENTA PROTEGIDA · AUTORIDAD DETERMINISTA'
                          : 'PROTECCIÓN LISTA PARA ACTIVAR'}
                      </span>
                    </div>
                    <h1>
                      Tu identidad,<br />siempre protegida.
                    </h1>
                    <p className="mesh-masthead-sub">
                      Controla cada dispositivo vinculado, aprueba accesos con coincidencia numérica de 6 dígitos y resguarda tus credenciales FIDO2 desde un único centro.
                    </p>
                  </div>

                  <div className="mesh-kpi-strip">
                    <div>
                      <div className="mesh-kpi-val">{String(activeDevices.length).padStart(2, '0')}</div>
                      <div className="mesh-kpi-label">Dispositivos</div>
                    </div>
                    <div>
                      <div className="mesh-kpi-val">{String(sessions.length).padStart(2, '0')}</div>
                      <div className="mesh-kpi-label">Sesiones Moodm</div>
                    </div>
                    <div>
                      <div className="mesh-kpi-val">{String(activePasskeys.length).padStart(2, '0')}</div>
                      <div className="mesh-kpi-label">Passkeys</div>
                    </div>
                    <div>
                      <div className="mesh-kpi-val">{String(status?.counts.unusedRecoveryCodes ?? 0).padStart(2, '0')}</div>
                      <div className="mesh-kpi-label">Códigos NIST</div>
                    </div>
                  </div>
                </div>

                <div className="mesh-photo-frame">
                  <img src="/images/brutalist-hero.jpg" alt="Arquitectura monolítica MESH" />
                  <div className="mesh-photo-caption">
                    <span>RP ID · MOODM.APP</span>
                    <span>WEBAUTHN L3</span>
                  </div>
                </div>
              </section>

              {/* Bento Command Row */}
              <div className="bento-command">
                <div className="monolith-card">
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                      <div>
                        <span className="pill pill-dark" style={{ marginBottom: 12 }}>
                          {primaryChallenge ? <><span className="pulse-dot amber" /> Atención requerida</> : 'Estado nominal'}
                        </span>
                        <h2 className="card-heading" style={{ color: '#ffffff', fontSize: 30 }}>
                          {primaryChallenge ? 'Solicitud de inicio de sesión pendiente' : 'Sin solicitudes pendientes'}
                        </h2>
                        <p className="card-sub">
                          {primaryChallenge
                            ? `Un equipo nuevo (${primaryChallenge.requestingDeviceLabel}) solicita acceso a tu cuenta.`
                            : 'Ningún dispositivo desconocido está esperando autorización en este momento.'}
                        </p>
                      </div>
                      {primaryChallenge && <AlertTriangle size={20} color="#f5c976" />}
                    </div>

                    {primaryChallenge && (
                      <div className="item-row" style={{ marginTop: 18 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <Monitor size={18} color="#d6d1c7" />
                          <div>
                            <div style={{ fontSize: 13.5, fontWeight: 600 }}>{primaryChallenge.requestingDeviceLabel}</div>
                            <div style={{ fontSize: 12, color: '#a5a097' }}>
                              {primaryChallenge.locationHint} · {formatRelativeTime(primaryChallenge.createdAt)}
                            </div>
                          </div>
                        </div>
                        <span className="pill pill-dark">6 dígitos</span>
                      </div>
                    )}
                  </div>

                  {primaryChallenge ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                      <button
                        className="btn btn-light"
                        onClick={() => {
                          setModalError(null);
                          setActiveApproval(primaryChallenge);
                        }}
                      >
                        <span>Revisar y aprobar</span>
                        <ArrowRight size={14} />
                      </button>
                      <button
                        className="btn btn-ghost-dark"
                        onClick={() => handleDenyChallenge(primaryChallenge)}
                        disabled={modalBusy}
                      >
                        <XCircle size={14} /> Rechazar
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: 10 }}>
                      <button className="btn btn-light" onClick={handleStartEnrollment}>
                        <Plus size={14} /> Vincular MESH Mobile (QR)
                      </button>
                    </div>
                  )}
                </div>

                {/* Quick Actions Sheet */}
                <div className="sheet-card">
                  <div>
                    <h2 className="card-heading" style={{ fontSize: 25, marginBottom: 14 }}>Acciones rápidas</h2>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <button className="item-row" onClick={handleStartEnrollment}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, fontWeight: 500 }}>
                          <Smartphone size={15} /> Vincular MESH Mobile (QR)
                        </span>
                        <ArrowRight size={14} />
                      </button>
                      <button className="item-row" onClick={handleRevokeOtherSessions}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, fontWeight: 500 }}>
                          <LogOut size={15} /> Revocar todas las sesiones
                        </span>
                        <ArrowRight size={14} />
                      </button>
                      <button className="item-row" onClick={() => setTab('passkeys')}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, fontWeight: 500 }}>
                          <Fingerprint size={15} /> Registrar una Passkey
                        </span>
                        <ArrowRight size={14} />
                      </button>
                      <button className="item-row" onClick={handleRegenerateCodes}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, fontWeight: 500 }}>
                          <RotateCcw size={15} /> Regenerar códigos (100 bits)
                        </span>
                        <ArrowRight size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3-Column Bento Summary */}
              <div className="bento-3">
                <div className="sheet-card">
                  <div>
                    <h3 className="card-heading" style={{ fontSize: 24 }}>Dispositivos confiables</h3>
                    <p className="card-sub" style={{ marginBottom: 14 }}>Llaves públicas registradas en hardware.</p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {activeDevices.slice(0, 3).map((d) => (
                        <div key={d.id} className="item-row" style={{ padding: '10px 12px' }}>
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 600 }}>{d.displayName}</div>
                            <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                              {d.platform.toUpperCase()} · {formatRelativeTime(d.lastSeenAt)}
                            </div>
                          </div>
                          <span className="pill">{d.keyAlgorithm}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <button className="btn-text" onClick={() => setTab('dispositivos')}>
                    Gestionar dispositivos <ArrowRight size={13} />
                  </button>
                </div>

                <div className="sheet-card">
                  <div>
                    <h3 className="card-heading" style={{ fontSize: 24 }}>Passkeys FIDO2</h3>
                    <p className="card-sub" style={{ marginBottom: 14 }}>Acceso biométrico resistente a phishing.</p>
                    <div className="item-row">
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                          {activePasskeys.length} credenciales activas
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                          Touch ID · Windows Hello · YubiKey
                        </div>
                      </div>
                      <Key size={18} />
                    </div>
                  </div>
                  <button className="btn-text" onClick={() => setTab('passkeys')}>
                    Administrar passkeys <ArrowRight size={13} />
                  </button>
                </div>

                <div className="sheet-card">
                  <div>
                    <h3 className="card-heading" style={{ fontSize: 24 }}>Recuperación NIST</h3>
                    <p className="card-sub" style={{ marginBottom: 14 }}>Respaldo de 100 bits sin bypass por correo.</p>
                    <div className="item-row">
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                          {status?.counts.unusedRecoveryCodes ?? 0} de 8 códigos disponibles
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                          HMAC-SHA-256 con sal CSPRNG
                        </div>
                      </div>
                      <Lock size={16} />
                    </div>
                  </div>
                  <button className="btn-text" onClick={() => setTab('recuperacion')}>
                    Ver opciones de respaldo <ArrowRight size={13} />
                  </button>
                </div>
              </div>

              {/* Vertical Security Audit Timeline */}
              <div className="sheet-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h3 className="card-heading" style={{ fontSize: 26 }}>Actividad reciente</h3>
                    <p className="card-sub">Registro inmutable emitido exclusivamente por la autoridad MESH.</p>
                  </div>
                  <button className="btn-text" onClick={() => setTab('actividad')}>
                    Ver auditoría completa <ArrowRight size={13} />
                  </button>
                </div>
                <div className="timeline">
                  {audit.slice(0, 4).map((ev) => (
                    <div key={ev.id} className="timeline-item">
                      <span className={`timeline-node ${ev.riskLevel}`} />
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 600 }}>{humanizeAuditTopic(ev.topic)}</div>
                        <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                          {ev.locationHint || 'Ubicación no verificada'} · {formatRelativeTime(ev.createdAt)}
                        </div>
                      </div>
                      <span
                        className={`pill ${
                          ev.riskLevel === 'critical' || ev.riskLevel === 'high'
                            ? 'pill-danger'
                            : ev.riskLevel === 'medium'
                            ? 'pill-warn'
                            : 'pill-ok'
                        }`}
                      >
                        {ev.riskLevel}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* ── TAB: DISPOSITIVOS ── */}
          {tab === 'dispositivos' && (
            <div className="sheet-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
                <div>
                  <h1 className="card-heading" style={{ fontSize: 38 }}>Dispositivos de confianza</h1>
                  <p className="card-sub">Revocar un dispositivo cierra instantáneamente sus sesiones y anula aprobaciones pendientes.</p>
                </div>
                <button className="btn btn-dark" onClick={handleStartEnrollment}>
                  <Plus size={15} /> Agregar dispositivo (QR)
                </button>
              </div>
              {devices.length === 0 ? (
                <div className="item-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 10, padding: 20 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>Aún no tienes dispositivos MESH vinculados</div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                    Vincula tu teléfono o navegador mediante QR PoP (ECDSA P-256) para activar la aprobación de inicios de sesión con coincidencia numérica de 6 dígitos.
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {devices.map((d) => (
                    <div key={d.id} className="item-row">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                        <div style={{ width: 42, height: 42, borderRadius: 12, background: d.revokedAt ? 'var(--well)' : 'var(--obsidian)', color: d.revokedAt ? 'var(--ink-muted)' : '#fff', display: 'grid', placeItems: 'center' }}>
                          {d.platform === 'ios' || d.platform === 'android' ? <Smartphone size={18} /> : <Laptop size={18} />}
                        </div>
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span>{d.displayName}</span>
                            {d.revokedAt ? (
                              <span className="pill pill-danger">Revocado</span>
                            ) : (
                              <span className="pill pill-ok">Activo · {d.keyAlgorithm}</span>
                            )}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                            {d.platform.toUpperCase()} · {d.lastIpCountry || 'Ubicación no verificada'} · Último acceso: {formatRelativeTime(d.lastSeenAt)}
                          </div>
                        </div>
                      </div>
                      {!d.revokedAt && (
                        <button className="btn btn-danger" style={{ padding: '7px 14px', fontSize: 12 }} onClick={() => handleRevokeDevice(d.id)}>
                          <Trash2 size={13} /> Revocar
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── TAB: SESIONES ACTIVAS ── */}
          {tab === 'sesiones' && (
            <div className="sheet-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
                <div>
                  <h1 className="card-heading" style={{ fontSize: 38 }}>Sesiones activas</h1>
                  <p className="card-sub">
                    Todas las sesiones vigentes emitidas por Moodm y MESH Identity en tiempo real. Puedes cerrar cualquier sesión individualmente o todas a la vez.
                  </p>
                </div>
                {sessions.filter((s) => !s.isCurrent).length > 0 && (
                  <button className="btn btn-danger" onClick={handleRevokeOtherSessions}>
                    <LogOut size={14} /> Cerrar otras sesiones ({sessions.filter((s) => !s.isCurrent).length})
                  </button>
                )}
              </div>
              {sessions.length === 0 ? (
                <div className="item-row" style={{ padding: 20 }}>
                  <div style={{ fontSize: 13.5, color: 'var(--ink-muted)' }}>No se encontraron sesiones activas registradas.</div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {sessions.map((s) => (
                    <div key={s.id} className="item-row">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                        <div style={{ width: 42, height: 42, borderRadius: 12, background: s.isCurrent ? 'var(--obsidian)' : 'var(--well)', color: s.isCurrent ? '#ffffff' : 'var(--ink)', display: 'grid', placeItems: 'center' }}>
                          <Globe size={18} />
                        </div>
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span>{summarizeUserAgent(s.userAgent)}</span>
                            {s.isCurrent && <span className="pill pill-ok">Sesión actual</span>}
                            {s.stepUpActive && <span className="pill pill-warn">Step-Up activo</span>}
                            <span className="pill">{s.authMethod}</span>
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                            ID <code>{s.id.slice(0, 10)}…</code>
                            {s.deviceName ? ` · Dispositivo: ${s.deviceName}` : ''}
                            {` · Iniciada ${formatRelativeTime(s.createdAt)} · Expira ${new Date(s.expiresAt).toLocaleDateString()}`}
                          </div>
                        </div>
                      </div>
                      {!s.isCurrent && (
                        <button
                          className="btn btn-danger"
                          style={{ padding: '7px 14px', fontSize: 12 }}
                          onClick={() => handleRevokeSingleSession(s.id)}
                        >
                          <Trash2 size={13} /> Cerrar
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── TAB: PASSKEYS ── */}
          {tab === 'passkeys' && (
            <div className="sheet-card">
              <div>
                <h1 className="card-heading" style={{ fontSize: 38 }}>Passkeys (WebAuthn Level 3)</h1>
                <p className="card-sub">
                  Credenciales vinculadas a <code>{status?.rpId || 'moodm.app'}</code> con evaluación diferenciada para llaves sincronizadas (<code>multiDevice</code>) y llaves físicas (<code>singleDevice</code>).
                </p>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <input
                  className="field-input"
                  style={{ maxWidth: 340 }}
                  placeholder="Nombre de la passkey (ej. Windows Hello / Touch ID)"
                  value={newPasskeyName}
                  onChange={(e) => setNewPasskeyName(e.target.value)}
                />
                <button className="btn btn-dark" onClick={handleRegisterPasskey}>
                  <Plus size={15} /> Registrar passkey
                </button>
              </div>
              {passkeyError && (
                <div style={{ background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid var(--danger-line)', padding: '10px 14px', borderRadius: 12, fontSize: 12.5 }}>
                  {passkeyError}
                </div>
              )}
              {passkeys.length === 0 ? (
                <div className="item-row" style={{ padding: 20 }}>
                  <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                    Todavía no tienes Passkeys registradas. Crea una con Windows Hello, Touch ID o llave física FIDO2 para aprobar accesos y entrar sin contraseña.
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {passkeys.map((pk) => (
                    <div key={pk.id} className="item-row">
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span>{pk.name}</span>
                          <span className="pill">{pk.deviceType === 'multiDevice' ? 'Sincronizada' : 'Llave física'}</span>
                          {pk.revokedAt && <span className="pill pill-danger">Revocada</span>}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                          RP ID: {pk.rpId} · COSE {pk.coseAlgorithm} · Creada {formatRelativeTime(pk.createdAt)}
                        </div>
                      </div>
                      {!pk.revokedAt && (
                        <button className="btn btn-danger" style={{ padding: '7px 14px', fontSize: 12 }} onClick={() => handleRevokePasskey(pk.id)}>
                          <Trash2 size={13} /> Revocar
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── TAB: RECUPERACIÓN ── */}
          {tab === 'recuperacion' && (
            <div className="sheet-card">
              <h1 className="card-heading" style={{ fontSize: 38 }}>Recuperación de cuenta</h1>
              <p className="card-sub">
                Cada código proporciona <strong>100 bits reales de entropía CSPRNG</strong> (20 símbolos Base32) y se consume atómicamente en un solo uso.
              </p>
              <div className="item-row">
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>
                    Lote vigente: {recoveryStatus?.unused ?? status?.counts.unusedRecoveryCodes ?? 0} de {recoveryStatus?.total || 8} códigos disponibles
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                    {recoveryStatus?.lastGeneratedAt
                      ? `Última emisión: ${new Date(recoveryStatus.lastGeneratedAt).toLocaleString()} · Regenerar reemplaza el lote anterior atómicamente.`
                      : 'Aún no se ha generado un lote de respaldo. Genera 8 códigos ahora y guárdalos fuera de línea.'}
                  </div>
                </div>
                <button className="btn btn-dark" onClick={handleRegenerateCodes}>
                  <RotateCcw size={14} /> {recoveryStatus && recoveryStatus.total > 0 ? 'Regenerar 8 códigos' : 'Generar 8 códigos'}
                </button>
              </div>

              {recoveryStatus && recoveryStatus.codes.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
                  {recoveryStatus.codes.map((slot, idx) => (
                    <div
                      key={slot.id}
                      className="item-row"
                      style={{
                        padding: '10px 14px',
                        opacity: slot.usedAt ? 0.58 : 1,
                      }}
                    >
                      <div>
                        <div style={{ fontFamily: 'var(--mono)', fontSize: 12, fontWeight: 600 }}>
                          #{String(idx + 1).padStart(2, '0')} · MESH-••••-••••-••{slot.hint}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>
                          {slot.usedAt ? `Consumido ${formatRelativeTime(slot.usedAt)}` : 'Disponible · 100 bits'}
                        </div>
                      </div>
                      <span className={`pill ${slot.usedAt ? 'pill-danger' : 'pill-ok'}`}>
                        {slot.usedAt ? 'Usado' : 'Activo'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── TAB: ACTIVIDAD ── */}
          {tab === 'actividad' && (
            <div className="sheet-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 14 }}>
                <div>
                  <h1 className="card-heading" style={{ fontSize: 38 }}>Auditoría de seguridad</h1>
                  <p className="card-sub">Registro inmutable sin direcciones IP en claro ni secretos.</p>
                </div>
                <div className="filter-pills">
                  {([
                    ['all', 'Todos'],
                    ['high', 'Crítico / Alto'],
                    ['medium', 'Medio'],
                    ['low', 'Bajo'],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      className={`filter-pill ${riskFilter === key ? 'active' : ''}`}
                      onClick={() => setRiskFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="timeline">
                {filteredAudit.map((ev) => (
                  <div key={ev.id} className="timeline-item">
                    <span className={`timeline-node ${ev.riskLevel}`} />
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>{humanizeAuditTopic(ev.topic)}</div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                        <code>{ev.topic}</code> · {ev.locationHint || 'Ubicación no verificada'} · {new Date(ev.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <span
                      className={`pill ${
                        ev.riskLevel === 'critical' || ev.riskLevel === 'high'
                          ? 'pill-danger'
                          : ev.riskLevel === 'medium'
                          ? 'pill-warn'
                          : 'pill-ok'
                      }`}
                    >
                      {ev.riskLevel}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── TAB: NODO WINDOWS (NATIVO) ── */}
          {tab === 'sistema' && nativeDesktop && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div className="sheet-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
                  <div>
                    <h1 className="card-heading" style={{ fontSize: 38 }}>Nodo Windows nativo</h1>
                    <p className="card-sub">
                      Aplicación nativa Rust + Tauri v2 con bóveda cifrada Windows DPAPI y enlace directo con el ecosistema Moodm.
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn btn-secondary" onClick={() => void refreshNativeSnapshot()}>
                      <RefreshCw size={14} /> Actualizar
                    </button>
                    <button className="btn btn-secondary" onClick={() => void nativeHideToTray()}>
                      Bandeja
                    </button>
                  </div>
                </div>

                <div className="item-row">
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>Equipo y sistema operativo</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                      {nativeSnapshot ? `${nativeSnapshot.hostname} (${nativeSnapshot.username}) · ${nativeSnapshot.windowsVersion}` : 'Leyendo telemetría del equipo...'}
                    </div>
                  </div>
                  <span className="pill pill-ok">v{nativeSnapshot?.appVersion || '2.0.0'}</span>
                </div>

                <div className="item-row">
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>Bóveda criptográfica Windows DPAPI</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                      Tu sesión de MESH se cifra con la clave nativa del usuario de Windows y persiste al reiniciar la app.
                    </div>
                  </div>
                  <span className="pill pill-ok">{nativeSnapshot?.hasSavedSession ? 'Sesión cifrada' : 'Lista'}</span>
                </div>

                <div className="item-row">
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>Iniciar MESH automáticamente con Windows</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                      Registra Mesh.exe en HKCU\...\Run para vigilar aprobaciones de acceso desde que enciendes tu PC.
                    </div>
                  </div>
                  <button
                    role="switch"
                    aria-checked={Boolean(nativeSnapshot?.autostartEnabled)}
                    className={`toggle-track ${nativeSnapshot?.autostartEnabled ? 'on' : ''}`}
                    onClick={async () => {
                      const next = !nativeSnapshot?.autostartEnabled;
                      try {
                        const updated = await nativeSetAutostart(next);
                        setNativeSnapshot((prev) => (prev ? { ...prev, autostartEnabled: updated } : prev));
                        notify(updated ? 'MESH se iniciará con Windows.' : 'Inicio automático desactivado.');
                      } catch (err) {
                        notify((err as Error).message || 'No se pudo cambiar el inicio automático.');
                      }
                    }}
                  >
                    <span className="toggle-thumb" />
                  </button>
                </div>

                <div className="item-row">
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>Mantener en la bandeja del sistema al cerrar</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                      Al cerrar la ventana, MESH sigue vigilando solicitudes de inicio de sesión en segundo plano.
                    </div>
                  </div>
                  <button
                    role="switch"
                    aria-checked={nativeSnapshot?.minimizeToTray ?? true}
                    className={`toggle-track ${(nativeSnapshot?.minimizeToTray ?? true) ? 'on' : ''}`}
                    onClick={async () => {
                      const next = !(nativeSnapshot?.minimizeToTray ?? true);
                      const updated = await nativeSetMinimizeToTray(next);
                      setNativeSnapshot((prev) => (prev ? { ...prev, minimizeToTray: updated } : prev));
                      notify(updated ? 'MESH permanecerá en la bandeja al cerrar.' : 'Cerrar ventana saldrá de MESH.');
                    }}
                  >
                    <span className="toggle-thumb" />
                  </button>
                </div>
              </div>

              <div className="sheet-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
                  <div>
                    <h2 className="card-heading" style={{ fontSize: 28 }}>Ecosistema Moodm en vivo</h2>
                    <p className="card-sub">Estado directo de los procesos nativos y el canal Named Pipe local.</p>
                  </div>
                  {nativeSnapshot?.moodmInstalled && !nativeSnapshot?.moodmRunning && (
                    <button
                      className="btn btn-primary"
                      onClick={async () => {
                        try {
                          await nativeLaunchMoodm();
                          notify('Iniciando Moodm Desktop...');
                          setTimeout(() => void refreshNativeSnapshot(), 2200);
                        } catch (err) {
                          notify((err as Error).message || 'No se pudo abrir Moodm.');
                        }
                      }}
                    >
                      <Play size={14} /> Abrir Moodm
                    </button>
                  )}
                </div>

                <div className="item-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Monitor size={16} />
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>Moodm Desktop</div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Cliente principal de reproducción y letras</div>
                    </div>
                  </div>
                  <span className={`pill ${nativeSnapshot?.moodmRunning ? 'pill-ok' : 'pill-warn'}`}>
                    {nativeSnapshot?.moodmRunning ? 'En ejecución' : 'Detenido'}
                  </span>
                </div>

                <div className="item-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Cpu size={16} />
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>Moodm.Agent & MESH Runtime</div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        Agente SMTC: {nativeSnapshot?.moodmAgentRunning ? 'Activo' : 'Inactivo'} · Daemon Rust mesh.exe: {nativeSnapshot?.meshDaemonRunning ? 'Activo' : 'En espera'}
                      </div>
                    </div>
                  </div>
                  <span className={`pill ${nativeSnapshot?.moodmAgentRunning ? 'pill-ok' : 'pill-warn'}`}>
                    {nativeSnapshot?.moodmAgentRunning ? 'Conectado' : 'Sin agente'}
                  </span>
                </div>

                <div className="item-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Music size={16} />
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>
                        {nativeSnapshot?.liveMedia?.title
                          ? `${nativeSnapshot.liveMedia.title} — ${nativeSnapshot.liveMedia.artist || 'Artista'}`
                          : 'Sin reproducción detectada ahora'}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        {nativeSnapshot?.liveMedia?.source
                          ? `${nativeSnapshot.liveMedia.source} · ${nativeSnapshot.liveMedia.playback}`
                          : 'Esperando sesión SMTC vía Named Pipe'}
                      </div>
                    </div>
                  </div>
                  <span className={`pill ${nativeSnapshot?.liveMedia?.playback === 'Playing' ? 'pill-ok' : 'pill-warn'}`}>
                    {nativeSnapshot?.liveMedia?.playback || 'Standby'}
                  </span>
                </div>

                <div className="item-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <HardDrive size={16} />
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>Base de datos local moodm.db</div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>%LOCALAPPDATA%\Moodm\WindowsMvp\moodm.db</div>
                    </div>
                  </div>
                  <span className="pill pill-ok">{nativeSnapshot ? `${nativeSnapshot.moodmDbSizeMb} MB` : '—'}</span>
                </div>
              </div>
            </div>
          )}

          {/* ── TAB: CONFIGURACIÓN ── */}
          {tab === 'configuracion' && status && (
            <div className="sheet-card">
              <h1 className="card-heading" style={{ fontSize: 38 }}>Políticas de protección</h1>
              <p className="card-sub">Reglas aplicadas determinísticamente en la autoridad Cloudflare Workers.</p>

              <div className="item-row">
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>Botón de pánico: bloquear nuevas vinculaciones</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                    Rechaza altas por QR y registros WebAuthn incluso si una ceremonia ya había iniciado.
                  </div>
                </div>
                <button
                  role="switch"
                  aria-checked={status.policy.blockNewEnrollments}
                  className={`toggle-track ${status.policy.blockNewEnrollments ? 'on' : ''}`}
                  onClick={handleTogglePanicLock}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>

              <div className="item-row">
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>Coincidencia numérica de 6 dígitos (Anti-Push-Fatigue)</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                    Bloqueo automático tras 3 intentos fallidos. Inhabilitación bloqueada mientras MESH esté activo.
                  </div>
                </div>
                <span className="pill pill-ok">Obligatoria</span>
              </div>

              <div className="item-row">
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>Reautenticación reforzada (Step-Up 5 min)</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                    Obligatoria en revocación de equipos, cambio de contraseña, generación de códigos y borrado de cuenta.
                  </div>
                </div>
                <span className="pill pill-ok">Activa</span>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* MODALS */}
      {activeApproval && (
        <ApprovalModal
          challenge={activeApproval}
          busy={modalBusy}
          error={modalError}
          onApprove={handleApproveChallenge}
          onDeny={() => handleDenyChallenge(activeApproval)}
          onClose={() => {
            dismissedChallengeIdsRef.current.add(activeApproval.id);
            setActiveApproval(null);
          }}
        />
      )}

      {activeEnrollment && (
        <EnrollmentModal
          ticketId={activeEnrollment.ticketId}
          qrPayload={activeEnrollment.qrPayload}
          expiresAt={activeEnrollment.expiresAt}
          apiBaseUrl={client.getBaseUrl()}
          isDemo={mode === 'demo'}
          onPollStatus={(tid) => client.getEnrollmentStatus(tid)}
          busy={modalBusy}
          error={modalError}
          onConfirm={handleConfirmEnrollment}
          onClose={() => setActiveEnrollment(null)}
        />
      )}

      {pendingStepUpAction && (
        <StepUpModal
          hasPasskeys={activePasskeys.length > 0}
          busy={modalBusy}
          error={modalError}
          onPasswordStepUp={async (pw) => {
            setModalBusy(true);
            setModalError(null);
            try {
              await client.stepUpWithPassword(pw);
              const fn = pendingStepUpAction;
              setPendingStepUpAction(null);
              await fn();
            } catch (err) {
              setModalError((err as Error).message);
            } finally {
              setModalBusy(false);
            }
          }}
          onPasskeyStepUp={async () => {
            setModalBusy(true);
            setModalError(null);
            try {
              await client.stepUpWithPasskey();
              const fn = pendingStepUpAction;
              setPendingStepUpAction(null);
              await fn();
            } catch (err) {
              setModalError((err as Error).message);
            } finally {
              setModalBusy(false);
            }
          }}
          onClose={() => setPendingStepUpAction(null)}
        />
      )}

      {recoveryCodesToShow && (
        <RecoveryCodesModal codes={recoveryCodesToShow} onClose={() => setRecoveryCodesToShow(null)} />
      )}
    </div>
  );
}
