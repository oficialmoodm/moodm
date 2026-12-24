import React, { useEffect, useState } from 'react';
import {
  LuArrowLeft,
  LuArrowRight,
  LuCheck,
  LuLock,
  LuPlus,
  LuShieldCheck,
  LuTrash2,
  LuUserPlus,
  LuUsers,
  LuX,
} from 'react-icons/lu';
import {
  authErrorMessage,
  MeshChallengeRequiredError,
  useAuthStore,
  type SavedAccountEntry,
} from '../auth/store/authStore';
import { isOwnerAccount } from './ownerAccess';

interface AccountSwitcherModalProps {
  isOpen: boolean;
  initialView?: 'list' | 'login' | 'register';
  onClose: () => void;
  onAddNewAccount?: () => void;
  onCreateNewAccount?: () => void;
  onAccountSwitched?: (username: string) => void;
}

export function AccountSwitcherModal({
  isOpen,
  initialView = 'list',
  onClose,
  onAccountSwitched,
}: AccountSwitcherModalProps) {
  const currentUser = useAuthStore((s) => s.user);
  const getSavedAccounts = useAuthStore((s) => s.getSavedAccounts);
  const switchAccount = useAuthStore((s) => s.switchAccount);
  const removeSavedAccount = useAuthStore((s) => s.removeSavedAccount);
  const login = useAuthStore((s) => s.login);
  const register = useAuthStore((s) => s.register);
  const completeOAuthLogin = useAuthStore((s) => s.completeOAuthLogin);
  const connectAccount = useAuthStore((s) => s.connectAccount);
  const [googleBusy, setGoogleBusy] = useState(false);

  const [view, setView] = useState<'list' | 'login' | 'register'>(initialView);
  const [accounts, setAccounts] = useState<SavedAccountEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Re-auth for expired saved account
  const [authTarget, setAuthTarget] = useState<SavedAccountEntry | null>(null);
  const [reauthPassword, setReauthPassword] = useState('');
  const [submittingReauth, setSubmittingReauth] = useState(false);

  // Inline Login form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginRemember, setLoginRemember] = useState(true);
  const [loginBusy, setLoginBusy] = useState(false);

  // Inline Register form (starts with 0 stats in isolated profile DB)
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regBusy, setRegBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setError(null);
      setAuthTarget(null);
      setReauthPassword('');
      setLoginPassword('');
      setRegPassword('');
      return;
    }

    setView(initialView);
    let cancelled = false;
    const unsubOAuth = window.moodmElectron?.onOAuthCompleted?.((res) => {
      if (cancelled) return;
      setGoogleBusy(false);
      if (res?.ok && res.user) {
        completeOAuthLogin(res.user);
        onAccountSwitched?.(res.user.username || res.user.email || 'google');
        onClose();
      } else if (res && !res.ok) {
        setError(res.message || 'No se pudo completar el acceso con Google.');
      }
    });
    setLoading(true);
    void getSavedAccounts().then((rawList) => {
      if (cancelled) return;
      const list = Array.isArray(rawList) ? [...rawList] : [];
      if (
        currentUser &&
        !list.some(
          (a) =>
            a.id === currentUser.id ||
            (a.email && currentUser.email && a.email.toLowerCase() === currentUser.email.toLowerCase()),
        )
      ) {
        list.unshift({
          id: currentUser.id,
          email: currentUser.email || '',
          displayName: currentUser.displayName || 'Moodm',
          username: currentUser.username || 'user',
          avatarUrl: currentUser.avatarUrl,
          lastActive: Date.now(),
          isCurrent: true,
          hasSavedSession: true,
        });
      }
      setAccounts(list);
      setLoading(false);
    });

    return () => {
      cancelled = true;
      unsubOAuth?.();
    };
  }, [isOpen, initialView, currentUser, getSavedAccounts]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSelectAccount = async (target: SavedAccountEntry) => {
    const isCurrent =
      target.id === currentUser?.id ||
      Boolean(target.email && currentUser?.email && target.email.toLowerCase() === currentUser.email.toLowerCase());
    if (isCurrent) {
      onClose();
      return;
    }
    setError(null);
    setSwitchingId(target.id);

    const res = await switchAccount(target.id);
    setSwitchingId(null);

    if (res.ok) {
      onAccountSwitched?.(target.username || target.displayName);
      onClose();
    } else {
      setAuthTarget(target);
      setReauthPassword('');
      if (!res.requireCredentials) {
        setError('La sesión guardada expiró. Confirma tu contraseña para entrar.');
      }
    }
  };

  const handleReauthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authTarget || !reauthPassword) return;
    setSubmittingReauth(true);
    setError(null);
    try {
      await login(authTarget.email, reauthPassword, true);
      onAccountSwitched?.(authTarget.username || authTarget.displayName);
      onClose();
    } catch (err) {
      if (err instanceof MeshChallengeRequiredError) {
        onClose();
        connectAccount();
        return;
      }
      setError('Contraseña incorrecta o servidor no disponible. Verifícala e intenta de nuevo.');
    } finally {
      setSubmittingReauth(false);
    }
  };

  const handleInlineLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = loginEmail.trim().toLowerCase();
    if (!cleanEmail || !loginPassword) return;
    setLoginBusy(true);
    setError(null);
    try {
      await login(cleanEmail, loginPassword, loginRemember);
      const nextUser = useAuthStore.getState().user;
      onAccountSwitched?.(nextUser?.username || nextUser?.displayName || cleanEmail.split('@')[0]);
      onClose();
    } catch (err) {
      if (err instanceof MeshChallengeRequiredError) {
        onClose();
        connectAccount();
        return;
      }
      setError(authErrorMessage(err));
    } finally {
      setLoginBusy(false);
    }
  };

  const handleInlineRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = regEmail.trim().toLowerCase();
    const cleanHandle = regUsername.trim().toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9_]/g, '');
    const cleanName = regDisplayName.trim() || cleanHandle || cleanEmail.split('@')[0];

    if (!cleanEmail || !regPassword || cleanHandle.length < 3) {
      setError('Completa un usuario válido (mín. 3 caracteres), correo y contraseña (mín. 8 caracteres).');
      return;
    }
    if (regPassword.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }

    setRegBusy(true);
    setError(null);
    try {
      await register(cleanEmail, regPassword, cleanHandle, cleanName);
      onAccountSwitched?.(cleanHandle);
      onClose();
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setRegBusy(false);
    }
  };

  const handleRemove = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    await removeSavedAccount(id);
    setAccounts((prev) => prev.filter((a) => a.id !== id));
    if (authTarget?.id === id) setAuthTarget(null);
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 14px',
    borderRadius: '12px',
    border: '1px solid rgba(255, 255, 255, 0.14)',
    background: 'rgba(255, 255, 255, 0.045)',
    color: '#ffffff',
    fontSize: '13px',
    outline: 'none',
    boxSizing: 'border-box',
  };

  return (
    <div
      className="account-switcher-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-switcher-title"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(5, 7, 11, 0.82)',
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
      }}
    >
      <div
        className="account-switcher-card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '520px',
          borderRadius: '24px',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          background: 'linear-gradient(160deg, rgba(20, 22, 28, 0.97), rgba(9, 10, 14, 0.99))',
          boxShadow: '0 32px 84px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
          color: '#f4f3f0',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '20px 24px 16px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.07)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {view !== 'list' ? (
              <button
                type="button"
                onClick={() => {
                  setView('list');
                  setError(null);
                }}
                aria-label="Volver a cuentas guardadas"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: 'rgba(255,255,255,0.05)',
                  color: '#fff',
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer',
                }}
              >
                <LuArrowLeft size={15} />
              </button>
            ) : (
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '11px',
                  background: 'rgba(255, 255, 255, 0.07)',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  display: 'grid',
                  placeItems: 'center',
                  color: '#fff',
                }}
              >
                <LuUsers size={17} />
              </div>
            )}

            <div>
              <h2 id="account-switcher-title" style={{ margin: 0, fontSize: '17px', fontWeight: 600, letterSpacing: '-0.02em', color: '#fff' }}>
                {view === 'list'
                  ? 'Gestión y cambio de cuenta'
                  : view === 'login'
                    ? 'Iniciar otra cuenta'
                    : 'Crear cuenta nueva'}
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'rgba(255, 255, 255, 0.58)' }}>
                {view === 'list'
                  ? 'Cada cuenta mantiene su propio historial y perfil aislado'
                  : view === 'login'
                    ? 'Tu sesión actual se conserva en la lista para volver en 1 clic'
                    : 'Empieza con estadísticas en cero sin alterar ninguna otra cuenta'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal"
            style={{
              background: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '50%',
              width: '32px',
              height: '32px',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
              color: 'rgba(255, 255, 255, 0.75)',
            }}
          >
            <LuX size={15} />
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 4,
            margin: '14px 24px 0',
            padding: 4,
            borderRadius: 999,
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.08)',
          }}
        >
          {([
            ['list', 'Mis cuentas'],
            ['login', 'Iniciar otra'],
            ['register', 'Crear desde cero'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setView(id);
                setError(null);
              }}
              style={{
                border: 'none',
                borderRadius: 999,
                padding: '7px 8px',
                fontSize: 11.5,
                fontWeight: view === id ? 600 : 500,
                background: view === id ? '#f4f3f0' : 'transparent',
                color: view === id ? '#090a0d' : 'rgba(255,255,255,0.68)',
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div style={{ padding: '18px 24px 22px', display: 'flex', flexDirection: 'column', gap: '14px', maxHeight: '62vh', overflowY: 'auto' }}>
          {error && (
            <div
              role="alert"
              style={{
                padding: '10px 14px',
                borderRadius: '12px',
                background: 'rgba(239, 68, 68, 0.14)',
                border: '1px solid rgba(239, 68, 68, 0.34)',
                color: '#fca5a5',
                fontSize: '12.5px',
                lineHeight: 1.45,
              }}
            >
              {error}
            </div>
          )}

          {/* VIEW 1: SAVED ACCOUNTS LIST */}
          {view === 'list' && (
            <>
              {authTarget && (
                <form
                  onSubmit={handleReauthSubmit}
                  style={{
                    padding: '14px 16px',
                    borderRadius: '16px',
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', fontWeight: 600 }}>
                    <LuLock size={14} />
                    <span>Reactivar sesión de @{authTarget.username || authTarget.email}</span>
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <input
                      type="password"
                      placeholder="Contraseña de la cuenta"
                      value={reauthPassword}
                      onChange={(e) => setReauthPassword(e.target.value)}
                      autoFocus
                      required
                      style={inputStyle}
                    />
                    <button
                      type="submit"
                      disabled={submittingReauth || !reauthPassword}
                      style={{
                        padding: '0 16px',
                        borderRadius: '12px',
                        border: 'none',
                        background: '#f4f3f0',
                        color: '#090a0d',
                        fontSize: '12px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {submittingReauth ? 'Entrando…' : 'Entrar'}
                    </button>
                  </div>
                </form>
              )}

              {loading ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'rgba(255, 255, 255, 0.5)', fontSize: '13px' }}>
                  Cargando cuentas guardadas…
                </div>
              ) : accounts.length === 0 ? (
                <div
                  style={{
                    padding: '22px',
                    borderRadius: '16px',
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid rgba(255, 255, 255, 0.07)',
                    textAlign: 'center',
                    color: 'rgba(255, 255, 255, 0.68)',
                    fontSize: '13px',
                  }}
                >
                  No hay cuentas guardadas todavía. Usa <strong>Iniciar otra</strong> o <strong>Crear desde cero</strong> arriba.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {accounts.map((acc) => {
                    const isCurrent =
                      currentUser?.id === acc.id ||
                      Boolean(acc.email && currentUser?.email && currentUser.email.toLowerCase() === acc.email.toLowerCase());
                    const isSwitching = switchingId === acc.id;
                    const ownerFlag = isOwnerAccount({ email: acc.email, username: acc.username });

                    return (
                      <div
                        key={acc.id}
                        onClick={() => {
                          if (!isCurrent && !isSwitching) void handleSelectAccount(acc);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '12px 14px',
                          borderRadius: '16px',
                          border: isCurrent
                            ? '1px solid rgba(255, 255, 255, 0.34)'
                            : '1px solid rgba(255, 255, 255, 0.09)',
                          background: isCurrent
                            ? 'rgba(255, 255, 255, 0.08)'
                            : 'rgba(255, 255, 255, 0.028)',
                          cursor: isCurrent ? 'default' : 'pointer',
                          gap: '12px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              width: '40px',
                              height: '40px',
                              borderRadius: '50%',
                              background: 'rgba(255, 255, 255, 0.1)',
                              overflow: 'hidden',
                              display: 'grid',
                              placeItems: 'center',
                              fontSize: '14px',
                              fontWeight: 700,
                              color: '#fff',
                              flexShrink: 0,
                              border: '1px solid rgba(255, 255, 255, 0.16)',
                            }}
                          >
                            {acc.avatarUrl ? (
                              <img src={acc.avatarUrl} alt={acc.displayName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : (
                              (acc.displayName || acc.username || 'M').slice(0, 1).toUpperCase()
                            )}
                          </div>

                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '13.5px', fontWeight: 600, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {acc.displayName || 'Usuario'}
                              </span>
                              {ownerFlag && (
                                <span
                                  style={{
                                    fontSize: '9.5px',
                                    fontWeight: 700,
                                    letterSpacing: '0.08em',
                                    textTransform: 'uppercase',
                                    padding: '2px 7px',
                                    borderRadius: '999px',
                                    background: 'rgba(255, 255, 255, 0.14)',
                                    color: '#ffffff',
                                  }}
                                >
                                  Principal
                                </span>
                              )}
                              {isCurrent && (
                                <span
                                  style={{
                                    fontSize: '10px',
                                    fontWeight: 600,
                                    padding: '2px 7px',
                                    borderRadius: '999px',
                                    background: '#f4f3f0',
                                    color: '#090a0d',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px',
                                  }}
                                >
                                  <LuCheck size={10} /> Activa
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '11.5px', color: 'rgba(255, 255, 255, 0.55)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              @{acc.username || 'user'} {acc.email ? `· ${acc.email}` : ''}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                          {!isCurrent ? (
                            <>
                              <button
                                type="button"
                                disabled={isSwitching}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleSelectAccount(acc);
                                }}
                                style={{
                                  padding: '6px 12px',
                                  borderRadius: '999px',
                                  border: '1px solid rgba(255, 255, 255, 0.18)',
                                  background: 'rgba(255, 255, 255, 0.08)',
                                  color: '#fff',
                                  fontSize: '11.5px',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                }}
                              >
                                {isSwitching ? 'Cambiando…' : 'Usar'}
                                {!isSwitching && <LuArrowRight size={12} />}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => void handleRemove(e, acc.id)}
                                title="Quitar de la lista rápida"
                                aria-label={`Olvidar cuenta ${acc.displayName}`}
                                style={{
                                  background: 'transparent',
                                  border: 'none',
                                  color: 'rgba(255, 255, 255, 0.4)',
                                  cursor: 'pointer',
                                  padding: '6px',
                                  borderRadius: '8px',
                                  display: 'grid',
                                  placeItems: 'center',
                                }}
                              >
                                <LuTrash2 size={13} />
                              </button>
                            </>
                          ) : (
                            <span style={{ fontSize: '11.5px', color: 'rgba(255,255,255,0.65)', fontWeight: 500 }}>
                              En uso
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Footer quick buttons */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, paddingTop: 6 }}>
                <button
                  type="button"
                  onClick={() => {
                    setView('login');
                    setError(null);
                  }}
                  style={{
                    padding: '10px 14px',
                    borderRadius: '999px',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    background: 'rgba(255, 255, 255, 0.05)',
                    color: '#fff',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                  }}
                >
                  <LuPlus size={14} />
                  <span>Iniciar otra cuenta</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setView('register');
                    setError(null);
                  }}
                  style={{
                    padding: '10px 14px',
                    borderRadius: '999px',
                    border: 'none',
                    background: '#f4f3f0',
                    color: '#090a0d',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                  }}
                >
                  <LuUserPlus size={14} />
                  <span>Crear cuenta nueva</span>
                </button>
              </div>
            </>
          )}

          {/* VIEW 2: INLINE LOGIN ANOTHER ACCOUNT */}
          {view === 'login' && (
            <form onSubmit={handleInlineLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, color: 'rgba(255,255,255,0.65)', marginBottom: 6 }}>
                  Correo electrónico
                </label>
                <input
                  type="email"
                  required
                  autoFocus
                  placeholder="correo@ejemplo.com"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11.5, color: 'rgba(255,255,255,0.65)', marginBottom: 6 }}>
                  Contraseña
                </label>
                <input
                  type="password"
                  required
                  placeholder="Tu contraseña"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  style={inputStyle}
                />
              </div>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'rgba(255,255,255,0.75)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={loginRemember}
                  onChange={(e) => setLoginRemember(e.target.checked)}
                />
                <span>Guardar sesión en este equipo para cambio rápido en 1 clic</span>
              </label>

              <button
                type="submit"
                disabled={loginBusy || !loginEmail.trim() || !loginPassword}
                style={{
                  marginTop: 4,
                  padding: '12px 18px',
                  borderRadius: 999,
                  border: 'none',
                  background: '#f4f3f0',
                  color: '#090a0d',
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <span>{loginBusy ? 'Iniciando sesión…' : 'Entrar y cambiar a esta cuenta'}</span>
                <LuArrowRight size={14} />
              </button>

              <button
                type="button"
                disabled={googleBusy}
                onClick={async () => {
                  setError(null);
                  setGoogleBusy(true);
                  try {
                    const res = await window.moodmElectron?.moodmAccount({
                      action: 'oauth-start',
                      provider: 'google',
                    });
                    if (!res?.ok) {
                      setGoogleBusy(false);
                      setError(res?.message || 'No se pudo abrir Google para iniciar sesión.');
                    }
                  } catch {
                    setGoogleBusy(false);
                    setError('No se pudo conectar con Google.');
                  }
                }}
                style={{
                  padding: '11px 16px',
                  borderRadius: 999,
                  border: '1px solid rgba(255, 255, 255, 0.16)',
                  background: 'rgba(255, 255, 255, 0.06)',
                  color: '#f4f3f0',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <span>{googleBusy ? 'Esperando confirmación en navegador…' : 'Continuar con Google'}</span>
              </button>
            </form>
          )}

          {/* VIEW 3: INLINE REGISTER NEW ACCOUNT (ZERO STATS) */}
          {view === 'register' && (
            <form onSubmit={handleInlineRegister} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, color: 'rgba(255,255,255,0.65)', marginBottom: 5 }}>
                    Nombre visible
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    placeholder="Ej. Sofía"
                    value={regDisplayName}
                    onChange={(e) => setRegDisplayName(e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, color: 'rgba(255,255,255,0.65)', marginBottom: 5 }}>
                    Usuario (@handle)
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="sofia_music"
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    style={inputStyle}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11.5, color: 'rgba(255,255,255,0.65)', marginBottom: 5 }}>
                  Correo electrónico
                </label>
                <input
                  type="email"
                  required
                  placeholder="nuevo@ejemplo.com"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11.5, color: 'rgba(255,255,255,0.65)', marginBottom: 5 }}>
                  Contraseña (mín. 8 caracteres, mayúscula, minúscula y número)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="••••••••"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  style={inputStyle}
                />
              </div>

              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: 12,
                  background: 'rgba(255,255,255,0.035)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  fontSize: 11.5,
                  color: 'rgba(255,255,255,0.72)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <LuShieldCheck size={15} style={{ flexShrink: 0 }} />
                <span>
                  Esta cuenta comienza con <strong>0 minutos y 0 canciones</strong> en su perfil aislado. La base de datos principal permanece intacta.
                </span>
              </div>

              <button
                type="submit"
                disabled={regBusy || !regEmail.trim() || !regPassword}
                style={{
                  marginTop: 2,
                  padding: '12px 18px',
                  borderRadius: 999,
                  border: 'none',
                  background: '#f4f3f0',
                  color: '#090a0d',
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <LuUserPlus size={14} />
                <span>{regBusy ? 'Creando cuenta limpia…' : 'Crear cuenta y empezar desde cero'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
