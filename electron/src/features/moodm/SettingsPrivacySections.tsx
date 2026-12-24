import React, { useEffect, useState } from 'react';
import {
  LuBell,
  LuDownload,
  LuEye,
  LuGlobe,
  LuKeyRound,
  LuLock,
  LuLogOut,
  LuShieldCheck,
  LuUsers,
} from 'react-icons/lu';
import { useAuthStore } from '@/features/auth/store/authStore';
import { useNotificationsStore } from './notificationsStore';

type VisibilityOption = 'public' | 'followers' | 'private';

interface AccountPrivacyPrefs {
  visibility: VisibilityOption;
  showActivity: boolean;
  showStats: boolean;
  showFavorites: boolean;
  discoverable: boolean;
}

const PRIVACY_STORAGE_KEY = 'moodm_account_privacy_v1';

function loadPrivacyPrefs(): AccountPrivacyPrefs {
  try {
    const raw = localStorage.getItem(PRIVACY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        visibility:
          parsed.visibility === 'private' || parsed.visibility === 'followers'
            ? parsed.visibility
            : 'public',
        showActivity: parsed.showActivity !== false,
        showStats: parsed.showStats !== false,
        showFavorites: parsed.showFavorites !== false,
        discoverable: parsed.discoverable !== false,
      };
    }
  } catch {}
  return {
    visibility: 'public',
    showActivity: true,
    showStats: true,
    showFavorites: true,
    discoverable: true,
  };
}

export function AccountPrivacySection() {
  const user = useAuthStore((s) => s?.user);
  const [prefs, setPrefs] = useState<AccountPrivacyPrefs>(loadPrivacyPrefs);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void window.moodmElectron
      ?.moodmAccount?.({ action: 'profile-get' })
      .then((res: any) => {
        if (cancelled || !res?.ok || !res.profile?.visibility) return;
        const vis = res.profile.visibility;
        if (vis === 'public' || vis === 'followers' || vis === 'private') {
          setPrefs((prev) => ({ ...prev, visibility: vis }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);

  const updatePref = async (patch: Partial<AccountPrivacyPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    try {
      localStorage.setItem(PRIVACY_STORAGE_KEY, JSON.stringify(next));
    } catch {}

    if (user && patch.visibility) {
      setSaving(true);
      setStatusMsg(null);
      try {
        const res: any = await window.moodmElectron?.moodmAccount?.({
          action: 'profile-save',
          profile: {
            username: user.username || user.email?.split('@')[0] || 'usuario',
            displayName: user.displayName || user.username || 'Moodm',
            bio: user.bio || '',
            visibility: next.visibility,
          },
        });
        if (res?.ok) {
          setStatusMsg({ text: `Visibilidad actualizada a «${next.visibility === 'public' ? 'Público' : next.visibility === 'followers' ? 'Solo seguidores' : 'Privado'}».` });
        } else {
          setStatusMsg({ text: res?.message || 'Preferencia guardada localmente.', isError: false });
        }
      } catch {
        setStatusMsg({ text: 'Preferencia guardada en este equipo.' });
      } finally {
        setSaving(false);
      }
    } else {
      setStatusMsg({ text: 'Preferencia de privacidad guardada.' });
    }
  };

  return (
    <>
      <div className="mset-card">
        <div className="mset-card-head">
          <h3>Visibilidad de tu perfil</h3>
          <p>Decide quién puede ver tu perfil público y tus estadísticas compartidas en Moodm.</p>
        </div>

        <div className="mset-vis-grid">
          {(
            [
              {
                id: 'public',
                title: 'Público',
                desc: 'Cualquier persona en Moodm puede abrir tu perfil y ver tus gustos compartidos.',
                icon: <LuGlobe size={15} />,
              },
              {
                id: 'followers',
                title: 'Solo seguidores',
                desc: 'Únicamente las personas que te siguen ven tu perfil completo.',
                icon: <LuUsers size={15} />,
              },
              {
                id: 'private',
                title: 'Privado',
                desc: 'Nadie más puede ver tu perfil ni tus estadísticas compartidas.',
                icon: <LuLock size={15} />,
              },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={saving}
              className={`mset-vis-card ${prefs.visibility === opt.id ? 'selected' : ''}`}
              onClick={() => void updatePref({ visibility: opt.id })}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: '#fff' }}>
                {opt.icon}
                <strong>{opt.title}</strong>
              </div>
              <small>{opt.desc}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="mset-card">
        <div className="mset-card-head">
          <h3>Qué compartes en tu perfil</h3>
          <p>Controla de forma independiente cada bloque visible para otras personas.</p>
        </div>

        <div className="mset-row">
          <div className="mset-row-copy">
            <strong>Actividad reciente de escucha</strong>
            <small>Muestra tus canciones escuchadas recientemente en la pestaña Actividad de tu perfil.</small>
          </div>
          <button
            type="button"
            className={`mset-toggle ${prefs.showActivity ? 'active' : ''}`}
            onClick={() => void updatePref({ showActivity: !prefs.showActivity })}
          >
            {prefs.showActivity ? 'Visible' : 'Oculta'}
          </button>
        </div>

        <div className="mset-row">
          <div className="mset-row-copy">
            <strong>Minutos y estadísticas generales</strong>
            <small>Permite ver tus totales de minutos, artistas y pulso mensual en tu perfil público.</small>
          </div>
          <button
            type="button"
            className={`mset-toggle ${prefs.showStats ? 'active' : ''}`}
            onClick={() => void updatePref({ showStats: !prefs.showStats })}
          >
            {prefs.showStats ? 'Visible' : 'Oculta'}
          </button>
        </div>

        <div className="mset-row">
          <div className="mset-row-copy">
            <strong>Artistas y favoritos destacados</strong>
            <small>Comparte tus artistas de cabecera y pistas favoritas con otros oyentes.</small>
          </div>
          <button
            type="button"
            className={`mset-toggle ${prefs.showFavorites ? 'active' : ''}`}
            onClick={() => void updatePref({ showFavorites: !prefs.showFavorites })}
          >
            {prefs.showFavorites ? 'Visible' : 'Oculta'}
          </button>
        </div>

        <div className="mset-row">
          <div className="mset-row-copy">
            <strong>Aparecer en el buscador de personas</strong>
            <small>Permite que otros usuarios te encuentren escribiendo tu @usuario o nombre.</small>
          </div>
          <button
            type="button"
            className={`mset-toggle ${prefs.discoverable ? 'active' : ''}`}
            onClick={() => void updatePref({ discoverable: !prefs.discoverable })}
          >
            {prefs.discoverable ? 'Activado' : 'Desactivado'}
          </button>
        </div>
      </div>

      <div className="mset-card">
        <div className="mset-card-head">
          <h3>Aislamiento entre cuentas</h3>
          <p>Cada cuenta adicional en este equipo mantiene su propia base local separada, empezando en 0 minutos y 0 canciones sin mezclar historiales.</p>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#6ee7b7' }}>
          <LuEye size={14} />
          <span>Aislamiento por cuenta activo y protegido.</span>
        </div>
      </div>

      {statusMsg && (
        <div className={`mset-notice ${statusMsg.isError ? 'error' : ''}`} role="status">
          {statusMsg.text}
        </div>
      )}
    </>
  );
}

export function PrivacySecuritySection() {
  const user = useAuthStore((s) => s?.user);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const handleRevokeOthers = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res: any = await window.moodmElectron?.moodmAccount?.({ action: 'revoke-other-sessions' });
      setNotice({
        text: res?.ok
          ? 'Se cerraron todas las demás sesiones activas en otros equipos.'
          : res?.message || 'Inicia sesión para revocar otras sesiones.',
        isError: !res?.ok,
      });
    } catch {
      setNotice({ text: 'No se pudo conectar con el servidor de cuentas.', isError: true });
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateKey = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res: any = await window.moodmElectron?.moodmAccount?.({ action: 'recovery-key-regenerate' });
      if (res?.ok && res.recoveryKey) {
        setRecoveryKey(res.recoveryKey);
        setNotice({ text: 'Nueva clave de emergencia generada. Guárdala en un lugar seguro.' });
      } else {
        setNotice({ text: res?.message || 'Inicia sesión para generar una clave de emergencia.', isError: true });
      }
    } catch {
      setNotice({ text: 'Error al generar la clave de emergencia.', isError: true });
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || newPassword.length < 8) {
      setNotice({ text: 'Escribe tu contraseña actual y una nueva de al menos 8 caracteres.', isError: true });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res: any = await window.moodmElectron?.moodmAccount?.({
        action: 'change-password',
        currentPassword,
        newPassword,
      });
      if (res?.ok) {
        setCurrentPassword('');
        setNewPassword('');
        setNotice({ text: 'Contraseña actualizada correctamente. Otras sesiones fueron cerradas.' });
      } else {
        setNotice({ text: res?.message || 'No se pudo cambiar la contraseña.', isError: true });
      }
    } catch {
      setNotice({ text: 'Error de conexión al cambiar la contraseña.', isError: true });
    } finally {
      setBusy(false);
    }
  };

  const handleExportAccount = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res: any = await window.moodmElectron?.moodmAccount?.({ action: 'export-data' });
      if (res?.ok && res.data) {
        const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `moodm-cuenta-${user?.username || 'export'}.json`;
        a.click();
        URL.revokeObjectURL(url);
        setNotice({ text: 'Copia JSON de tu cuenta descargada correctamente.' });
      } else {
        setNotice({ text: res?.message || 'Inicia sesión para exportar los datos de tu cuenta.', isError: true });
      }
    } catch {
      setNotice({ text: 'No se pudo exportar tu cuenta.', isError: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="mset-card">
        <div className="mset-card-head">
          <h3>Privacidad local en tu equipo</h3>
          <p>Moodm está diseñado para respetar tu privacidad desde el primer segundo.</p>
        </div>
        <div className="mset-row">
          <div className="mset-row-copy">
            <strong>Sin micrófono ni grabación de audio</strong>
            <small>El detector lee únicamente metadatos de Windows (título, artista y estado de reproducción).</small>
          </div>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#6ee7b7', fontSize: 12, fontWeight: 600 }}>
            <LuShieldCheck size={14} /> Protegido
          </span>
        </div>
        <div className="mset-row">
          <div className="mset-row-copy">
            <strong>Almacenamiento cifrado de sesión</strong>
            <small>Tus tokens de acceso se protegen con el cifrado nativo de Windows (DPAPI / safeStorage).</small>
          </div>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#6ee7b7', fontSize: 12, fontWeight: 600 }}>
            <LuLock size={14} /> Activo
          </span>
        </div>
      </div>

      <div className="mset-card">
        <div className="mset-card-head">
          <h3>Sesiones activas y clave de emergencia</h3>
          <p>Protege el acceso a tu cuenta cerrando otros equipos o generando una clave de respaldo.</p>
        </div>

        <div className="mset-row">
          <div className="mset-row-copy">
            <strong>Cerrar otras sesiones</strong>
            <small>Revoca inmediatamente cualquier sesión abierta en otros equipos manteniendo solo este.</small>
          </div>
          <button type="button" className="mset-btn-secondary" disabled={busy || !user} onClick={() => void handleRevokeOthers()}>
            <LuLogOut size={13} style={{ marginRight: 6, verticalAlign: 'middle' }} />
            Revocar otras sesiones
          </button>
        </div>

        <div className="mset-row">
          <div className="mset-row-copy">
            <strong>Clave de recuperación de emergencia</strong>
            <small>Genera una nueva clave única para recuperar tu cuenta sin depender del correo.</small>
          </div>
          <button type="button" className="mset-btn-secondary" disabled={busy || !user} onClick={() => void handleRegenerateKey()}>
            <LuKeyRound size={13} style={{ marginRight: 6, verticalAlign: 'middle' }} />
            Regenerar clave
          </button>
        </div>

        {recoveryKey && (
          <div style={{ padding: '12px 14px', borderRadius: 12, background: '#0b0d14', border: '1px solid rgba(110, 231, 183, 0.35)' }}>
            <small style={{ display: 'block', color: '#9ba5b8', marginBottom: 4 }}>Tu nueva clave de emergencia (un solo uso):</small>
            <code style={{ fontSize: 14, color: '#6ee7b7', letterSpacing: '0.1em', userSelect: 'all' }}>{recoveryKey}</code>
          </div>
        )}

        <div className="mset-row">
          <div className="mset-row-copy">
            <strong>Exportar datos de cuenta</strong>
            <small>Descarga una copia en formato JSON con tu perfil y configuración asociada.</small>
          </div>
          <button type="button" className="mset-btn-secondary" disabled={busy || !user} onClick={() => void handleExportAccount()}>
            <LuDownload size={13} style={{ marginRight: 6, verticalAlign: 'middle' }} />
            Exportar JSON
          </button>
        </div>
      </div>

      <div className="mset-card">
        <div className="mset-card-head">
          <h3>Cambiar contraseña</h3>
          <p>Usa al menos 8 caracteres. Al cambiarla, se cerrarán sesiones antiguas automáticamente.</p>
        </div>
        <form onSubmit={(e) => void handleChangePassword(e)} style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <input
            type="password"
            className="mset-input"
            placeholder="Contraseña actual"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            disabled={busy || !user}
            style={{ flex: '1 1 200px' }}
          />
          <input
            type="password"
            className="mset-input"
            placeholder="Nueva contraseña (mín. 8)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            disabled={busy || !user}
            style={{ flex: '1 1 200px' }}
          />
          <button type="submit" className="mset-btn-primary" disabled={busy || !user}>
            Actualizar contraseña
          </button>
        </form>
      </div>

      {notice && (
        <div className={`mset-notice ${notice.isError ? 'error' : ''}`} role="status">
          {notice.text}
        </div>
      )}
    </>
  );
}

export function NotificationsSettingsSection() {
  const prefs = useNotificationsStore((s) => s.prefs);
  const updatePrefs = useNotificationsStore((s) => s.updatePrefs);
  const pushNotification = useNotificationsStore((s) => s.pushNotification);
  const [testSent, setTestSent] = useState(false);

  return (
    <>
      <div className="mset-card">
        <div className="mset-card-head">
          <h3>Centro de notificaciones</h3>
          <p>Controla qué avisos muestra Moodm en la campana superior y como notificaciones nativas de Windows.</p>
        </div>

        <div className="mset-row">
          <div className="mset-row-copy">
            <strong>Activar notificaciones en Moodm</strong>
            <small>Habilita el registro de avisos en la campana superior de la aplicación.</small>
          </div>
          <button
            type="button"
            className={`mset-toggle ${prefs.enabled ? 'active' : ''}`}
            onClick={() => updatePrefs({ enabled: !prefs.enabled })}
          >
            {prefs.enabled ? 'Activado' : 'Desactivado'}
          </button>
        </div>

        <div className="mset-row">
          <div className="mset-row-copy">
            <strong>Notificaciones nativas de Windows</strong>
            <small>Muestra avisos discretos del sistema operativo cuando llega una alerta importante.</small>
          </div>
          <button
            type="button"
            className={`mset-toggle ${prefs.windowsNative ? 'active' : ''}`}
            onClick={() => updatePrefs({ windowsNative: !prefs.windowsNative })}
          >
            {prefs.windowsNative ? 'Activado' : 'Desactivado'}
          </button>
        </div>
      </div>

      <div className="mset-card">
        <div className="mset-card-head">
          <h3>Tipos de avisos</h3>
          <p>Activa solo las categorías que quieres recibir mientras escuchas música.</p>
        </div>

        <div className="mset-row">
          <div className="mset-row-copy">
            <strong>Nuevas actualizaciones de Moodm</strong>
            <small>Te avisa cuando hay una versión oficial lista para descargar e instalar.</small>
          </div>
          <button
            type="button"
            className={`mset-toggle ${prefs.onUpdates ? 'active' : ''}`}
            onClick={() => updatePrefs({ onUpdates: !prefs.onUpdates })}
          >
            {prefs.onUpdates ? 'Activado' : 'Desactivado'}
          </button>
        </div>

        <div className="mset-row">
          <div className="mset-row-copy">
            <strong>Hitos, rachas y medallas</strong>
            <small>Notifica cuando desbloqueas una nueva medalla o alcanzas una racha de escucha.</small>
          </div>
          <button
            type="button"
            className={`mset-toggle ${prefs.onMilestones ? 'active' : ''}`}
            onClick={() => updatePrefs({ onMilestones: !prefs.onMilestones })}
          >
            {prefs.onMilestones ? 'Activado' : 'Desactivado'}
          </button>
        </div>

        <div className="mset-row">
          <div className="mset-row-copy">
            <strong>Cambio de canción detectada</strong>
            <small>Muestra un aviso discreto cada vez que empieza una canción nueva en Windows.</small>
          </div>
          <button
            type="button"
            className={`mset-toggle ${prefs.onTrackChange ? 'active' : ''}`}
            onClick={() => updatePrefs({ onTrackChange: !prefs.onTrackChange })}
          >
            {prefs.onTrackChange ? 'Activado' : 'Desactivado'}
          </button>
        </div>

        <div className="mset-row">
          <div className="mset-row-copy">
            <strong>Probar notificaciones ahora</strong>
            <small>Envía una notificación de prueba inmediata a la campana y a Windows.</small>
          </div>
          <button
            type="button"
            className="mset-btn-primary"
            onClick={() => {
              pushNotification({
                kind: 'system',
                title: 'Moodm v15.2.0 · Prueba de notificación',
                body: 'Tu sistema de notificaciones está configurado y funcionando correctamente.',
                forceNative: true,
              });
              setTestSent(true);
              window.setTimeout(() => setTestSent(false), 3000);
            }}
          >
            <LuBell size={13} style={{ marginRight: 6, verticalAlign: 'middle' }} />
            Enviar notificación de prueba
          </button>
        </div>
      </div>

      {testSent && (
        <div className="mset-notice" role="status">
          Notificación de prueba enviada a la campana superior y a Windows.
        </div>
      )}
    </>
  );
}
