import React, { useCallback, useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { MeshMobileClient, type MobilePendingChallenge } from './src/lib/mesh-mobile-client';
import {
  advanceStoredSignCounter,
  loadAuthenticatorMeta,
  loadPrivateKeyWithBiometrics,
  requireBiometricVerification,
  type MobileAuthenticatorIdentity,
} from './src/lib/secure-vault';
import { ApprovalScreen } from './src/screens/ApprovalScreen';
import { EnrollQrScreen } from './src/screens/EnrollQrScreen';
import { HomeScreen, type MobileRoute } from './src/screens/HomeScreen';
import { SplashLockScreen } from './src/screens/SplashLockScreen';
import { ActivityScreen, DevicesScreen, RecoveryScreen } from './src/screens/SubScreens';

const DEMO_CHALLENGE: MobilePendingChallenge = {
  id: 'mch_mobile_demo_01',
  kind: 'login_approval',
  requestingPlatform: 'windows',
  requestingDeviceLabel: 'Windows 11 · PC nueva',
  locationHint: 'Madrid, ES',
  challengeNonce: 'demo_mobile_nonce_01',
  expiresAt: new Date(Date.now() + 180_000).toISOString(),
  createdAt: new Date().toISOString(),
  demoMatchCode: '748291',
};

const INITIAL_ACTIVITY = [
  { id: '1', title: 'Inicio de sesión aprobado', detail: 'Windows · Madrid, ES', time: 'Hoy, 10:29' },
  { id: '2', title: 'Cambio de contraseña', detail: 'Verificación reforzada completada', time: 'Hoy, 11:02' },
  { id: '3', title: 'Intento de acceso bloqueado', detail: 'Ubicación no reconocida (RU)', time: 'Ayer, 22:14' },
  { id: '4', title: 'Sesión revocada', detail: 'Cerraste sesión en "PC de oficina"', time: 'Ayer, 19:47' },
];

export default function App() {
  const [unlocked, setUnlocked] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const [route, setRoute] = useState<MobileRoute>('home');
  const [identity, setIdentity] = useState<MobileAuthenticatorIdentity | null>(null);
  const [challenges, setChallenges] = useState<MobilePendingChallenge[]>([DEMO_CHALLENGE]);
  const [selectedChallenge, setSelectedChallenge] = useState<MobilePendingChallenge | null>(null);
  const [incomingQrUri, setIncomingQrUri] = useState<string | null>(null);
  const [activity, setActivity] = useState(INITIAL_ACTIVITY);

  const [refreshing, setRefreshing] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    loadAuthenticatorMeta().then((meta) => {
      if (meta) setIdentity(meta);
    });

    const sub = Linking.addEventListener('url', ({ url }) => {
      if (url.toLowerCase().startsWith('mesh://enroll')) {
        setIncomingQrUri(url);
        setUnlocked(true);
        setRoute('enroll');
      }
    });
    return () => sub.remove();
  }, []);

  const handleUnlock = async () => {
    setUnlocking(true);
    setUnlockError(null);
    try {
      const ok = await requireBiometricVerification('Desbloquear MESH by Moodm');
      if (!ok) {
        setUnlockError('Autenticación biométrica cancelada.');
        return;
      }
      setUnlocked(true);
    } finally {
      setUnlocking(false);
    }
  };

  const handleRefreshChallenges = useCallback(async () => {
    if (!identity || identity.deviceId.startsWith('pending_')) return;
    setRefreshing(true);
    try {
      const priv = await loadPrivateKeyWithBiometrics('Consultar solicitudes pendientes');
      if (!priv) return;
      const client = new MeshMobileClient(identity.apiBaseUrl);
      const list = await client.fetchPendingChallenges(identity, priv);
      setChallenges(list);
    } catch {
      // Preserve current state on transient offline network errors.
    } finally {
      setRefreshing(false);
    }
  }, [identity]);

  const resolveActiveChallenge = async (
    ch: MobilePendingChallenge,
    decision: 'approve' | 'deny',
    matchCode: string,
  ) => {
    setActionBusy(true);
    setActionError(null);
    try {
      const bioOk = await requireBiometricVerification(
        decision === 'approve'
          ? `Aprobar inicio de sesión (${matchCode})`
          : 'Rechazar intento de inicio de sesión',
      );
      if (!bioOk) {
        setActionError('Se requiere confirmación biométrica para firmar esta decisión.');
        return;
      }

      if (ch.demoMatchCode) {
        if (decision === 'approve' && matchCode !== ch.demoMatchCode) {
          setActionError('El código de 6 dígitos no coincide con el equipo solicitante.');
          return;
        }
      } else if (identity) {
        const priv = await loadPrivateKeyWithBiometrics('Firmar decisión MESH');
        if (!priv) {
          setActionError('No se pudo acceder a la clave privada en almacenamiento seguro.');
          return;
        }
        const nextCounter = await advanceStoredSignCounter();
        const client = new MeshMobileClient(identity.apiBaseUrl);
        await client.resolveChallenge({
          identity,
          privateKeyHex: priv,
          challenge: ch,
          decision,
          matchCode,
          signCounter: nextCounter,
        });
        setIdentity((prev) => (prev ? { ...prev, signCounter: nextCounter } : prev));
      }

      setChallenges((prev) => prev.filter((item) => item.id !== ch.id));
      setActivity((prev) => [
        {
          id: String(Date.now()),
          title: decision === 'approve' ? 'Inicio de sesión aprobado' : 'Solicitud rechazada',
          detail: `${ch.requestingDeviceLabel} · ${ch.locationHint}`,
          time: 'Ahora',
        },
        ...prev,
      ]);
      setSelectedChallenge(null);
      setRoute('home');
    } catch (err) {
      setActionError((err as Error).message || 'No se pudo completar la operación.');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <SafeAreaProvider>
      <StatusBar style={unlocked ? 'dark' : 'light'} />
      {!unlocked ? (
        <SplashLockScreen onUnlock={handleUnlock} unlocking={unlocking} error={unlockError} />
      ) : route === 'approval' && selectedChallenge ? (
        <ApprovalScreen
          challenge={selectedChallenge}
          busy={actionBusy}
          error={actionError}
          onApprove={(code) => resolveActiveChallenge(selectedChallenge, 'approve', code)}
          onDeny={() => resolveActiveChallenge(selectedChallenge, 'deny', 'DENY')}
          onBack={() => {
            setSelectedChallenge(null);
            setRoute('home');
          }}
        />
      ) : route === 'enroll' ? (
        <EnrollQrScreen
          initialQrUri={incomingQrUri}
          onEnrolled={(meta) => setIdentity(meta)}
          onBack={() => {
            setIncomingQrUri(null);
            setRoute('home');
          }}
        />
      ) : route === 'devices' ? (
        <DevicesScreen
          identity={identity}
          onEnrollNew={() => setRoute('enroll')}
          onBack={() => setRoute('home')}
        />
      ) : route === 'recovery' ? (
        <RecoveryScreen onBack={() => setRoute('home')} />
      ) : route === 'activity' ? (
        <ActivityScreen events={activity} onBack={() => setRoute('home')} />
      ) : (
        <HomeScreen
          identity={identity}
          challenges={challenges}
          trustedCount={3}
          refreshing={refreshing}
          onRefresh={handleRefreshChallenges}
          onNavigate={setRoute}
          onOpenApproval={(ch) => {
            setActionError(null);
            setSelectedChallenge(ch);
            setRoute('approval');
          }}
          onQuickDeny={(ch) => resolveActiveChallenge(ch, 'deny', 'DENY')}
        />
      )}
    </SafeAreaProvider>
  );
}
