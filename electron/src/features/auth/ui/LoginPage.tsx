import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import Button from "@/shared/ui/Button";
import TextInput from "@/shared/ui/TextInput";
import {
  EyeLine,
  EyeCloseLine,
  ArrowLeftLine,
  Key2Line,
  MailLine,
  LockLine,
} from "@mingcute/react";
import WindowControls from "@/features/navigation/ui/WindowControls";
import asapRockyPortrait from "@/assets/asap-rocky-login.jpg";
import "@/features/moodm/archive.css";
import {
  authErrorMessage,
  getAuthErrorCode, MeshChallengeRequiredError, type PendingMeshLoginChallenge,
  useAuthStore,
  type SavedAccountEntry,
} from "../store/authStore";
import { useTranslation } from "@/languages";
import {
  ALBUM_THEMES,
  getAlbumById,
  getSelectedAlbumId,
  setSelectedAlbumId,
} from "@/features/moodm/albums";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Social brand icons
export default function LoginPage() {
  const navigate = useNavigate();
  const login = useAuthStore((state) => state.login);
  const recover = useAuthStore((state) => state.recover);
  const completeEmailReset = useAuthStore((state) => state.completeEmailReset);
  const completeOAuthLogin = useAuthStore((state) => state.completeOAuthLogin);
  const register = useAuthStore((state) => state.register);
  const continueLocally = useAuthStore((state) => state.continueLocally);
  const getSavedAccounts = useAuthStore((state) => state.getSavedAccounts);
  const switchAccount = useAuthStore((state) => state.switchAccount);
  const { t } = useTranslation();

  const [savedAccounts, setSavedAccounts] = useState<SavedAccountEntry[]>([]);

  useEffect(() => {
    if (typeof getSavedAccounts !== "function") return;
    void getSavedAccounts().then((list) => {
      if (Array.isArray(list)) setSavedAccounts(list);
    });
  }, [getSavedAccounts]);

  const [mode, setMode] = useState<"login" | "register" | "recovery" | "mesh">("login");
  const [recoveryMethod, setRecoveryMethod] = useState<"key" | "email">("email");
  const [registerStep, setRegisterStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [emailResetCode, setEmailResetCode] = useState("");
  const [rotatedKey, setRotatedKey] = useState<string | null>(null);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [infoMessage, setInfoMessage] = useState("");
  const [pendingMeshChallenge, setPendingMeshChallenge] = useState<PendingMeshLoginChallenge | null>(null);
  const [meshSecondsLeft, setMeshSecondsLeft] = useState(180);
  const [showVerifyBox, setShowVerifyBox] = useState(false);
  const [verifyCodeInput, setVerifyCodeInput] = useState("");
  const [verifySubmitting, setVerifySubmitting] = useState(false);

  useEffect(() => {
    if (!pendingMeshChallenge) return;
    let cancelled = false;
    const updateRem = () => {
      const rem = Math.max(0, Math.floor((Date.parse(pendingMeshChallenge.expiresAt) - Date.now()) / 1000));
      setMeshSecondsLeft(rem);
    };
    updateRem();
    const countdown = setInterval(updateRem, 1000);
    const poller = setInterval(async () => {
      try {
        const res = await window.moodmElectron?.moodmMesh({
          action: "pollLoginChallenge",
          challengeId: pendingMeshChallenge.challengeId,
          pollingToken: pendingMeshChallenge.pollingToken,
        });
        if (cancelled || !res) return;
        if (res.challengeStatus === "approved" && res.user) {
          clearInterval(poller);
          clearInterval(countdown);
          setPendingMeshChallenge(null);
          completeOAuthLogin?.(res.user);
          navigate("/", { replace: true });
        } else if (res.challengeStatus === "denied") {
          clearInterval(poller);
          clearInterval(countdown);
          setPendingMeshChallenge(null);
          setError("La solicitud fue rechazada desde tu dispositivo de confianza MESH.");
        } else if (res.challengeStatus === "expired") {
          clearInterval(poller);
          clearInterval(countdown);
          setPendingMeshChallenge(null);
          setError("La solicitud de aprobación expiró. Intenta iniciar sesión de nuevo.");
        }
      } catch {
        // Keep polling while within window
      }
    }, 2500);
    return () => {
      cancelled = true;
      clearInterval(countdown);
      clearInterval(poller);
    };
  }, [pendingMeshChallenge, completeOAuthLogin, navigate]);
  const [accountMethods, setAccountMethods] = useState<{ google: boolean; emailReset: boolean }>({ google: true, emailReset: true });

  useEffect(() => {
    let mounted = true;
    void window.moodmElectron?.moodmAccount({ action: "providers" }).then((result) => {
      if (mounted && result?.ok) {
        setAccountMethods({
          google: Array.isArray(result.providers) && result.providers.includes("google"),
          emailReset: Boolean(result.emailResetAvailable),
        });
      }
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!accountMethods.emailReset && recoveryMethod === "email") {
      setRecoveryMethod("key");
    }
  }, [accountMethods.emailReset, recoveryMethod]);

  useEffect(() => {
    return window.moodmElectron?.onOAuthCompleted?.((result) => {
      if (result?.ok && result.user) {
        completeOAuthLogin?.(result.user);
        navigate("/", { replace: true });
      } else if (result && !result.ok) {
        setError(result.message || "No se pudo completar el acceso con Google.");
      }
    });
  }, [completeOAuthLogin, navigate]);

  const handleOAuthLogin = async () => {
    setError("");
    setInfoMessage("");
    try {
      const res = await window.moodmElectron?.moodmAccount({
        action: "oauth-start",
        provider: "google",
      });
      if (res?.ok) {
        setInfoMessage("Completa el acceso con Google en tu navegador para regresar a Moodm.");
      } else {
        setError(res?.message || "No se pudo iniciar la ventana de autenticación con Google.");
      }
    } catch {
      setError("No se pudo conectar con el servicio de cuentas.");
    }
  };

  const handleRequestEmailReset = async () => {
    if (accountMethods && !accountMethods.emailReset) {
      setError("La recuperación por correo aún no está disponible. Usa tu clave de emergencia.");
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(normalizedEmail)) {
      setError(t("login.errors.email_invalid"));
      return;
    }
    setSubmitting(true);
    setError("");
    setInfoMessage("");
    setRecoveryMethod("email");
    try {
      const res: any = await window.moodmElectron?.moodmAccount({
        action: "resend-email",
        email: normalizedEmail,
      });
      if (res?.ok) {
        setInfoMessage(res.message || "Si existe una cuenta asociada, enviamos un código temporal a tu correo.");
      } else {
        setError(res?.message || "El restablecimiento por correo no está disponible en este momento. Usa tu clave de emergencia.");
      }
    } catch {
      setError("Error al conectar con el servidor de cuentas.");
    } finally {
      setSubmitting(false);
    }
  };

  const [selectedAlbumId, setSelectedAlbum] = useState<string>(getSelectedAlbumId);
  const [selectedTrackIdx, setSelectedTrackIdx] = useState<number>(0);

  const handleSelectAlbum = (id: string) => {
    setSelectedAlbum(id);
    setSelectedTrackIdx(0);
    setSelectedAlbumId(id);
  };

  const selectMode = (next: "login" | "register" | "recovery" | "mesh") => {
    if (submitting || next === mode) return;
    setMode(next);
    setRegisterStep(1);
    setError("");
    setInfoMessage("");
    setRotatedKey(null);
    setConfirmPassword("");
    if (next === "register") {
      setEmail("");
      setPassword("");
    } else if (next === "login") {
      setEmail("");
    } else if (next === "recovery") {
      setRecoveryMethod("email");
      setPassword("");
    }
  };

  const resolveErrorMessage = (nextError: unknown): string => {
    const code = getAuthErrorCode(nextError);
    if (code === "server_unavailable") return t("login.errors.server_unavailable");
    if (code === "server_error") return t("login.errors.server_error");
    if (code === "invalid_credentials") return t("login.errors.invalid_credentials");
    if (code === "email_already_used") return t("login.errors.email_already_used");
    if (code === "username_taken") return t("login.errors.username_taken");
    if (code === "invalid_username") return t("login.errors.username_invalid");
    if (code === "invalid_input") return t("login.errors.display_name_required");
    if (code === "rate_limited" || code === "weak_password") return authErrorMessage(nextError);
    return authErrorMessage(nextError);
  };

  const handleStep1Continue = () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(normalizedEmail)) {
      setError(t("login.errors.email_invalid"));
      return;
    }
    if (password.length < 8 || !password.trim()) {
      setError(t("login.errors.password_min_8") || t("login.errors.password_min", { min: 8 }));
      return;
    }
    if (password !== confirmPassword) {
      setError(t("login.errors.password_mismatch"));
      return;
    }
    setError("");

    if (!username) {
      const autoHandle = normalizedEmail
        .split("@")[0]
        ?.replace(/[^a-z0-9_]/g, "")
        .slice(0, 30);
      if (autoHandle && autoHandle.length >= 3) {
        setUsername(autoHandle);
      }
    }
    if (!displayName) {
      const autoName = normalizedEmail.split("@")[0];
      if (autoName) {
        setDisplayName(autoName);
      }
    }
    setRegisterStep(2);
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    if (mode === "register" && registerStep === 1) {
      handleStep1Continue();
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(normalizedEmail)) {
      setError(t("login.errors.email_invalid"));
      return;
    }

    if (mode === "mesh") {
      setSubmitting(true);
      setError("");
      setInfoMessage("");
      try {
        const res = await window.moodmElectron?.moodmMesh({
          action: "startLoginChallenge",
          email: normalizedEmail,
        });
        if (res?.ok && res.challenge?.challengeId) {
          setPendingMeshChallenge(res.challenge);
        } else {
          setError(res?.message || "No se pudo iniciar la aprobación en tu dispositivo de confianza MESH.");
        }
      } catch {
        setError("No se pudo conectar con el servidor MESH.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === "recovery") {
      if (password.length < 8 || !password.trim()) {
        setError(t("login.errors.password_min_8") || "La nueva contraseña debe tener al menos 8 caracteres.");
        return;
      }
      setSubmitting(true);
      setError("");
      setInfoMessage("");
      try {
        if (recoveryMethod === "email") {
          const cleanCode = emailResetCode.trim().toUpperCase();
          if (!/^[A-Z0-9]{6}$/.test(cleanCode)) {
            setError("Introduce el código temporal de 6 caracteres recibido por correo.");
            setSubmitting(false);
            return;
          }
          const msg = await completeEmailReset(normalizedEmail, cleanCode, password);
          setMode("login");
          setPassword("");
          setEmailResetCode("");
          setInfoMessage(msg || "Contraseña actualizada. Ya puedes iniciar sesión.");
          return;
        }

        const cleanKey = recoveryKey.trim().toUpperCase();
        if (!cleanKey) {
          setError("Introduce tu clave de recuperación MOODM-XXXX");
          setSubmitting(false);
          return;
        }
        const recResult = await recover(normalizedEmail, cleanKey, password);
        setPassword("");
        setRecoveryKey("");
        if (recResult?.autoAuthenticated) {
          navigate("/", { replace: true });
          return;
        }
        if (recResult?.rotatedRecoveryKey) {
          setRotatedKey(recResult.rotatedRecoveryKey);
          setInfoMessage("Contraseña restablecida. Guarda tu nueva clave de emergencia antes de iniciar sesión.");
        } else {
          setMode("login");
          setInfoMessage(recResult?.message || "Contraseña restablecida. Inicia sesión con tu nueva contraseña.");
        }
      } catch (err) {
        setError(resolveErrorMessage(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === "login") {
      if (!password) {
        setError(t("login.errors.invalid_credentials"));
        return;
      }
      setSubmitting(true);
      setError("");
      try {
        try {
          await login(normalizedEmail, password, rememberMe);
        } catch (loginErr) {
          if (loginErr instanceof MeshChallengeRequiredError) {
            setPendingMeshChallenge(loginErr.challenge);
            return;
          }
          throw loginErr;
        }
        navigate("/", { replace: true });
      } catch (err) {
        setError(resolveErrorMessage(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // mode === "register" && registerStep === 2
    const cleanUsername = username.trim().toLowerCase();
    const cleanDisplayName = displayName.trim();

    if (!/^[a-z0-9_]{3,30}$/.test(cleanUsername)) {
      setError(t("login.errors.username_invalid"));
      return;
    }
    if (!cleanDisplayName) {
      setError(t("login.errors.display_name_required"));
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      await register(normalizedEmail, password, cleanUsername, cleanDisplayName);
      navigate("/", { replace: true });
    } catch (err) {
      const code = getAuthErrorCode(err);
      if (code === "email_already_used") {
        setRegisterStep(1);
      }
      setError(resolveErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const activeAlbum = getAlbumById(selectedAlbumId);
  const activeTrack = activeAlbum.tracks[selectedTrackIdx] || activeAlbum.tracks[0];

  return (
    <main
      className="login-moodm-root relative flex h-screen w-screen overflow-hidden bg-[#07090b] text-[#f0f0ee] select-none"
      aria-label="Acceso a Moodm"
      style={{
        background: `radial-gradient(circle at 18% 20%, rgba(${activeAlbum.primaryColor.join(",")}, .22), transparent 38%), #07090b`,
      }}
    >
      {/* Grid container matching the exact layout of the uploaded image */}
      <div className="grid h-full w-full grid-cols-1 lg:grid-cols-[1.12fr_1fr]">
        
        {/* ============================================================== */}
        {/* LEFT COLUMN: A$AP Rocky editorial portrait + album selector */}
        {/* ============================================================== */}
        <section
          aria-label="Presentación musical"
          className="relative hidden h-full flex-col justify-between overflow-hidden p-9 lg:flex border-r border-white/5"
        >
          {/* Photographic reference; redistribution license still needs verification. */}
          <div className="absolute inset-0 z-0">
            <img
              src={asapRockyPortrait}
              alt="A$AP Rocky, retrato editorial"
              className="h-full w-full object-cover object-[60%_center] grayscale-[18%] contrast-110"
            />
            {/* Subtle atmospheric vignette and smooth fade toward center seam */}
            <div className="absolute inset-0 bg-gradient-to-r from-[#090809]/70 via-[#170c10]/15 to-[#0a0d0f]/95" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#07090b] via-transparent to-black/45" />
            <div className="absolute inset-0 opacity-50 mix-blend-soft-light" style={{ backgroundImage: "repeating-linear-gradient(0deg, transparent 0 3px, rgba(255,255,255,.045) 3px 4px)" }} />
          </div>

          {/* Top-Left: Artist & Tracklist HUD */}
          <div className="relative z-10 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex flex-col gap-1">
                <span className="font-mono text-[8px] tracking-[0.32em] text-white/50 uppercase">MOODM SOUND ARCHIVE</span>
                <span className="font-sans text-[11px] font-semibold tracking-[0.28em] text-[#c6c0c2] uppercase">
                  {activeAlbum.artist}
                </span>
              </div>

            </div>

            <nav aria-label="Canciones del álbum" className="flex flex-col gap-1.5 text-[13px]">
              {activeAlbum.tracks.map((trk, idx) => {
                const isActive = selectedTrackIdx === idx;
                return (
                  <button
                    key={trk.id}
                    type="button"
                    onClick={() => setSelectedTrackIdx(idx)}
                    className={`flex items-center gap-2 text-left transition-colors cursor-pointer border-none bg-transparent p-0 ${
                      isActive ? "font-medium text-white" : "text-[#858d91] hover:text-white/80 font-normal pl-2.5"
                    }`}
                  >
                    {isActive && (
                      <span
                        className="h-3 w-[2px] rounded-full inline-block"
                        style={{ backgroundColor: activeAlbum.accentHex }}
                      />
                    )}
                    <span>{trk.title}</span>
                  </button>
                );
              })}
            </nav>

            {/* Interactive stacked album cover thumbnails */}
            <div className="mt-4 flex flex-col gap-2">
              {ALBUM_THEMES.filter(a => a.id !== 'live').map((thm) => {
                const isSelected = thm.id === selectedAlbumId;
                return (
                  <button
                    key={thm.id}
                    type="button"
                    onClick={() => handleSelectAlbum(thm.id)}
                    className={`h-9 w-9 rounded-md border overflow-hidden shadow-sm flex items-center justify-center transition-all cursor-pointer p-0 ${
                      isSelected
                        ? "ring-2 ring-white scale-105"
                        : "opacity-75 hover:opacity-100 hover:scale-102 border-white/20"
                    }`}
                    style={{
                      borderColor: isSelected ? thm.accentHex : undefined,
                      backgroundColor: `rgb(${thm.primaryColor.join(',')})`,
                    }}
                    title={`${thm.name} (${thm.year}) — Clic para cambiar álbum`}
                  >
                    {thm.coverImage ? (
                      <img src={thm.coverImage} alt={thm.name} className="h-full w-full object-cover" />
                    ) : (
                      <span className="text-[10px] font-bold text-white drop-shadow">
                        {thm.badge.slice(0, 2)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* CSS 3D vinyl built from the selected A$AP album artwork. */}
            <div className="login-vinyl-stage" aria-label={`Vinilo 3D de ${activeAlbum.name}`}>
              <motion.div
                className="login-vinyl-tilt"
                initial={{ rotateX: 9, rotateY: -18, y: 0 }}
                animate={{ rotateX: [9, 5, 9], rotateY: [-18, -10, -18], y: [0, -4, 0] }}
                transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
              >
                <motion.div
                  className="login-vinyl-disc"
                  animate={{ rotateZ: 360 }}
                  transition={{ duration: 12, repeat: Infinity, ease: "linear" }}
                  style={{
                    boxShadow: `-12px 18px 35px rgba(0,0,0,.62), 0 0 26px rgba(${activeAlbum.primaryColor.join(',')}, .28)`,
                  }}
                >
                  <span className="login-vinyl-grooves" aria-hidden="true" />
                  <span className="login-vinyl-label">
                    {activeAlbum.coverImage ? (
                      <img src={activeAlbum.coverImage} alt={`Portada de ${activeAlbum.name}`} />
                    ) : (
                      <b style={{ color: activeAlbum.accentHex }}>{activeAlbum.badge}</b>
                    )}
                  </span>
                  <span className="login-vinyl-spindle" aria-hidden="true" />
                  <span className="login-vinyl-specular" aria-hidden="true" />
                </motion.div>
              </motion.div>
              <div className="login-vinyl-caption">
                <span>A$AP ARCHIVE · VINYL 01</span>
                <strong>{activeAlbum.name}</strong>
                <small>{activeTrack?.title}</small>
              </div>
            </div>
          </div>

          {/* Bottom-Left: Moodm Slogan and Keywords */}
          <div className="relative z-10 flex flex-col gap-5">
            <div>
              <h2 className="m-0 font-serif text-[27px] font-normal leading-[1.18] text-[#f0ebe3]">
                Tu música,
                <br />
                con contexto.
              </h2>
            </div>

            <div className="flex flex-col gap-1.5 font-mono text-[10px] tracking-[0.28em] text-[#7a8387] uppercase">
              <span>ARCHIVA</span>
              <span>ESCUCHA</span>
              <span>DESCUBRE</span>
              <span>RECUERDA</span>
            </div>
          </div>
        </section>

        {/* ============================================================== */}
        {/* RIGHT COLUMN: Auth Card, Inputs, Socials, Waveform & Quote   */}
        {/* ============================================================== */}
        <section
          aria-label="Formulario de inicio de sesión"
          className="relative flex h-full flex-col justify-between overflow-y-auto bg-[#0a0d0f] p-8 lg:p-12"
        >
          {/* Editorial plum / gunmetal light spill, deliberately restrained. */}
          <div
            className="pointer-events-none absolute -bottom-16 -right-16 h-80 w-80 rounded-full blur-[110px]"
            style={{ background: "radial-gradient(circle, rgba(130, 39, 53, 0.22) 0%, transparent 70%)" }}
          />

          {/* Top Titlebar with WindowControls */}
          <header className="relative z-10 -mr-4 -mt-4 flex items-center justify-between">
            <span aria-hidden="true" />
            <WindowControls />
          </header>

          {/* Centered Main Form Container */}
          <div className="relative z-10 mx-auto my-auto w-full max-w-[390px] py-4">
            {/* Header: Serif Logo + Subtitle */}
            <motion.div
              className="text-center"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: "easeOut" }}
            >
              <h1 className="m-0 font-serif text-[42px] font-bold tracking-tight text-[#f5f3ec]">
                enter moodm.
              </h1>
              <p className="m-0 mt-2 font-mono text-[9px] font-semibold tracking-[0.27em] text-[#aa9ca0] uppercase">
                LISTENING ROOM / A$AP EDITION
              </p>
            </motion.div>

            {/* Segmented Pill Tabs */}
            <div className="mx-auto mt-7 mb-5 flex w-full max-w-[330px] rounded-full border border-white/10 bg-[#14181a] p-1">
              <button
                type="button"
                data-mode="login"
                onClick={() => selectMode("login")}
                className={`flex-1 rounded-full py-1.5 text-center text-[12.5px] font-medium transition-all ${
                  mode === "login"
                    ? "bg-[#3a2028] text-white shadow-sm"
                    : "text-[#879195] hover:text-white"
                }`}
              >
                {t("login.have_account_action") || "Iniciar sesión"}
              </button>
              <button
                type="button"
                data-mode="register"
                onClick={() => selectMode("register")}
                className={`flex-1 rounded-full py-1.5 text-center text-[12.5px] font-medium transition-all ${
                  mode === "register"
                    ? "bg-[#3a2028] text-white shadow-sm"
                    : "text-[#879195] hover:text-white"
                }`}
              >
                {t("login.btn_create_account") || "Crear cuenta"}
              </button>
            </div>

            {/* Step indicator for register flow */}
            <AnimatePresence initial={false}>
              {mode === "register" && (
                <motion.div
                  key="step-badge"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mb-3 text-center"
                >
                  <span className="inline-flex rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-[#9ca5a9]">
                    {t("login.step_indicator", { step: registerStep, total: 2 })}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Auth Form */}
            {savedAccounts.length > 0 && mode === "login" && (
              <div className="mb-3 flex flex-col gap-1.5 text-left">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#889296]">
                  Cuentas guardadas en este equipo
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {savedAccounts.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={async () => {
                        setError("");
                        setInfoMessage("");
                        setEmail(acc.email);
                        if (acc.hasSavedSession) {
                          setSubmitting(true);
                          const res = await switchAccount(acc.id);
                          setSubmitting(false);
                          if (res.ok) {
                            navigate("/", { replace: true });
                            return;
                          }
                        }
                        setInfoMessage("Ingresa tu contraseña para confirmar el acceso a esta cuenta.");
                      }}
                      className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11.5px] text-white hover:border-white/30 hover:bg-white/10 transition-colors"
                      title={`Cambiar a @${acc.username}`}
                    >
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/20 text-[9px] font-bold">
                        {(acc.displayName || acc.username || "U").slice(0, 1).toUpperCase()}
                      </span>
                      <span>@{acc.username}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <form onSubmit={submit} className="flex flex-col gap-3">
              {/* Email field with Mail icon */}
              {(mode === "login" || mode === "recovery" || registerStep === 1) && (
                <div className="relative flex items-center rounded-xl border border-white/12 bg-[#131719] px-3.5 py-1 text-white shadow-inner focus-within:border-white/30 transition-colors">
                  <MailLine className="h-4 w-4 shrink-0 text-[#768084]" />
                  <TextInput
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    placeholder="Correo electrónico"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={submitting}
                    className="w-full border-none bg-transparent pl-2.5 text-[13px] text-white placeholder-[#687276] focus:outline-none"
                  />
                </div>
              )}

              {/* Recovery mode fields */}
              {mode === "recovery" && (
                <div className="flex flex-col gap-2.5">
                  <div className="flex rounded-lg border border-white/10 bg-[#14181a] p-0.5 text-[11.5px]">
                    <button
                      type="button"
                      onClick={() => { setRecoveryMethod("key"); setError(""); }}
                      className={`flex-1 rounded-md py-1.5 font-medium transition-colors ${recoveryMethod === "key" ? "bg-white/15 text-white" : "text-[#869094] hover:text-white"}`}
                    >
                      Clave de emergencia
                    </button>
                    {accountMethods?.emailReset && <button
                      type="button"
                      onClick={() => { setRecoveryMethod("email"); setError(""); }}
                      className={`flex-1 rounded-md py-1.5 font-medium transition-colors ${recoveryMethod === "email" ? "bg-white/15 text-white" : "text-[#869094] hover:text-white"}`}
                    >
                      Código por correo
                    </button>}
                  </div>

                  {recoveryMethod === "key" ? (
                    <div className="relative flex items-center rounded-xl border border-amber-400/25 bg-[#131719] px-3.5 py-1 text-white shadow-inner focus-within:border-amber-400/50 transition-colors">
                      <Key2Line className="h-4 w-4 shrink-0 text-amber-300" />
                      <TextInput
                        id="auth-recovery-key"
                        type="text"
                        autoComplete="off"
                        placeholder="MESH-XXXX-XXXX-XXXX-XXXX-XXXX o MOODM-XXXX"
                        value={recoveryKey}
                        onChange={(e) => setRecoveryKey(e.target.value)}
                        disabled={submitting}
                        className="w-full border-none bg-transparent pl-2.5 text-[13px] text-white placeholder-[#687276] focus:outline-none"
                      />
                    </div>
                  ) : (
                    <div className="relative flex items-center rounded-xl border border-sky-400/25 bg-[#131719] px-3.5 py-1 text-white shadow-inner focus-within:border-sky-400/50 transition-colors">
                      <Key2Line className="h-4 w-4 shrink-0 text-sky-300" />
                      <TextInput
                        id="auth-email-code"
                        type="text"
                        autoComplete="one-time-code"
                        placeholder="Código temporal (6 caracteres)"
                        value={emailResetCode}
                        onChange={(e) => setEmailResetCode(e.target.value.toUpperCase())}
                        disabled={submitting}
                        className="w-full border-none bg-transparent pl-2.5 text-[13px] tracking-widest uppercase text-white placeholder-[#687276] focus:outline-none"
                      />
                    </div>
                  )}

                  {rotatedKey && (
                    <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3 text-left text-[12px] text-emerald-100">
                      <div className="font-semibold">Nueva clave de emergencia (un solo uso):</div>
                      <code className="mt-1 block select-all rounded bg-black/30 px-2 py-1 font-mono text-[12px] text-emerald-300">
                        {rotatedKey}
                      </code>
                      <button
                        type="button"
                        onClick={() => selectMode("login")}
                        className="mt-2 rounded-lg bg-emerald-400/20 px-3 py-1 text-[11.5px] font-medium text-emerald-100 hover:bg-emerald-400/30"
                      >
                        Ya la guardé · Ir a iniciar sesión
                      </button>
                    </div>
                  )}
                </div>
              )}

              {mode === "mesh" && (
                <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-2.5 text-[12px] leading-relaxed text-emerald-100">
                  <strong className="block text-emerald-200">Acceso seguro con dispositivo de confianza MESH</strong>
                  Escribe tu correo electrónico y pulsa continuar. Generaremos un <strong>código de 6 dígitos</strong> para aprobar este inicio de sesión desde tu dispositivo de confianza.
                </div>
              )}

              {/* Password field with Lock and Eye icon */}
              {(mode === "login" || mode === "recovery" || (mode === "register" && registerStep === 1)) && (
                <div className="relative flex items-center rounded-xl border border-white/12 bg-[#131719] px-3.5 py-1 text-white shadow-inner focus-within:border-white/30 transition-colors">
                  <LockLine className="h-4 w-4 shrink-0 text-[#768084]" />
                  <TextInput
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    placeholder={mode === "recovery" ? "Nueva contraseña" : "Contraseña"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={submitting}
                    className="w-full border-none bg-transparent pl-2.5 pr-8 text-[13px] text-white placeholder-[#687276] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    tabIndex={-1}
                    className="absolute right-3 text-[#768084] hover:text-white transition-colors"
                  >
                    {showPassword ? <EyeCloseLine className="h-4 w-4" /> : <EyeLine className="h-4 w-4" />}
                  </button>
                </div>
              )}

              {/* Confirm password if register Step 1 */}
              {mode === "register" && registerStep === 1 && (
                <div className="relative flex items-center rounded-xl border border-white/12 bg-[#131719] px-3.5 py-1 text-white shadow-inner focus-within:border-white/30 transition-colors">
                  <LockLine className="h-4 w-4 shrink-0 text-[#768084]" />
                  <TextInput
                    id="auth-confirm"
                    type={showConfirmPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder={t("login.placeholder_confirm") || "Confirmar contraseña"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    disabled={submitting}
                    className="w-full border-none bg-transparent pl-2.5 pr-8 text-[13px] text-white placeholder-[#687276] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    tabIndex={-1}
                    className="absolute right-3 text-[#768084] hover:text-white transition-colors"
                  >
                    {showConfirmPassword ? <EyeCloseLine className="h-4 w-4" /> : <EyeLine className="h-4 w-4" />}
                  </button>
                </div>
              )}

              {/* Register Step 2 fields: Username and Display Name */}
              {mode === "register" && registerStep === 2 && (
                <div className="flex flex-col gap-3">
                  <div className="mb-1 text-center">
                    <h2 className="m-0 text-[16px] font-semibold text-white">
                      {t("login.profile_setup_title") || "Configura tu perfil"}
                    </h2>
                    <p className="m-0 mt-1 text-[11px] text-[#869094]">
                      {t("login.profile_setup_subtitle") || "Elige tu nombre y alias para la comunidad."}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/12 bg-[#131719] px-3.5 py-1 text-white shadow-inner">
                    <TextInput
                      id="auth-username"
                      type="text"
                      autoComplete="username"
                      placeholder={t("login.placeholder_username") || "nombre_de_usuario"}
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase())}
                      disabled={submitting}
                      className="w-full border-none bg-transparent text-[13px] text-white placeholder-[#687276] focus:outline-none"
                    />
                  </div>
                  <div className="rounded-xl border border-white/12 bg-[#131719] px-3.5 py-1 text-white shadow-inner">
                    <TextInput
                      id="auth-display-name"
                      type="text"
                      autoComplete="name"
                      placeholder={t("login.placeholder_display_name") || "Nombre para mostrar"}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      disabled={submitting}
                      className="w-full border-none bg-transparent text-[13px] text-white placeholder-[#687276] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Options row: Mantener sesión iniciada + ¿Olvidaste tu contraseña? */}
              {mode === "login" && (
                <div className="mt-1 flex items-center justify-between text-[11.5px] text-[#869094]">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border border-white/20 bg-[#161a1c] accent-white"
                    />
                    <span>Mantener sesión iniciada</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => selectMode("recovery")}
                    className="cursor-pointer border-none bg-transparent p-0 text-[#869094] hover:text-[#d0d7da] underline-offset-2 hover:underline transition-colors"
                  >
                    ¿Olvidaste tu contraseña?
                  </button>
                </div>
              )}

              {/* Error & Info messages */}
              <AnimatePresence initial={false}>
                {error && (
                  <motion.div
                    key="auth-error"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                  >
                    <p
                      id="auth-form-error"
                      role="alert"
                      className="m-0 mt-2 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-[12px] leading-tight text-red-200"
                    >
                      {error}
                    </p>
                  </motion.div>
                )}
                {infoMessage && (
                  <motion.div
                    key="auth-info"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                  >
                    <p
                      role="status"
                      className="m-0 mt-2 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-[12px] leading-tight text-emerald-200"
                    >
                      {infoMessage}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Primary CTA Button: Matches off-white pill in mockup */}
              <div className="mt-3 flex items-center gap-2">
                {mode === "register" && registerStep === 2 && (
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setRegisterStep(1);
                    }}
                    className="flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-[12px] text-[#869094] hover:bg-white/10 hover:text-white"
                  >
                    <ArrowLeftLine className="h-4 w-4" />
                    <span>{t("login.btn_back") || "Back"}</span>
                  </button>
                )}

                <button
                  id="auth-submit-btn"
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#e6d7d9] hover:bg-[#fff4f5] py-3 px-4 text-[13.5px] font-semibold text-[#171012] transition-all shadow-md active:scale-[0.99] disabled:opacity-50"
                >
                  <span>
                    {mode === "login"
                      ? "Iniciar sesión  →"
                      : mode === "mesh"
                        ? (submitting ? "Enviando solicitud MESH..." : "Enviar código a dispositivo MESH  →")
                        : mode === "recovery"
                        ? (recoveryMethod === "email" ? "Restablecer con código  →" : "Restablecer con clave  →")
                        : registerStep === 1
                          ? `${t("login.btn_continue") || "Continuar"}  →`
                          : `${t("login.btn_create_account") || "Crear cuenta"}  →`}
                  </span>
                </button>
              </div>

              {mode === "mesh" && (
                <button
                  type="button"
                  onClick={() => selectMode("login")}
                  className="mt-2 text-center text-[12px] text-[#869094] hover:text-white underline-offset-2 hover:underline"
                >
                  ← Volver a inicio de sesión con contraseña
                </button>
              )}

              {/* Recovery mode email request + cancel button */}
              {mode === "recovery" && (
                <div className="mt-2 flex flex-col gap-2">
                  {accountMethods?.emailReset && <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleRequestEmailReset()}
                    className="w-full rounded-xl border border-white/15 bg-[#161a1d] py-2.5 px-3 text-[12px] font-medium text-[#e9e5de] hover:bg-white/10 transition-colors"
                  >
                    Enviar código temporal a mi correo ✉
                  </button>}
                  <button
                    type="button"
                    onClick={() => selectMode("login")}
                    className="mt-1 text-center text-[12px] text-[#869094] hover:text-white underline-offset-2 hover:underline"
                  >
                    ← Volver a inicio de sesión
                  </button>
                </div>
              )}
            </form>

            {mode !== "mesh" && (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => selectMode("mesh")}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 py-2.5 px-3 text-[12px] font-semibold text-emerald-100 hover:border-emerald-400/45 hover:bg-emerald-500/18 transition-all"
                >
                  <Key2Line className="h-4 w-4 text-emerald-300" />
                  <span>Iniciar sesión con MESH (dispositivo de confianza)</span>
                </button>
              </div>
            )}

            {/* Google OAuth Provider */}
            {accountMethods?.google && (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => void handleOAuthLogin()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#131719] py-2.5 px-3 text-[12px] font-medium text-[#e9e5de] hover:border-white/30 hover:bg-[#1a1f22] transition-all"
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                    <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                  </svg>
                  <span>{mode === "recovery" ? "Entrar con Google" : "Continuar con Google"}</span>
                </button>
              </div>
            )}

            {/* Email verification via Resend */}
            <div className="mt-3 text-center">
              <button
                type="button"
                onClick={() => {
                  setShowVerifyBox((v) => !v);
                  setError("");
                }}
                className="cursor-pointer border-none bg-transparent p-0 text-[11.5px] text-[#869094] hover:text-white underline-offset-2 hover:underline"
              >
                {showVerifyBox ? "Ocultar verificación de correo" : "Verificar correo electrónico"}
              </button>
            </div>

            {showVerifyBox && (
              <div className="mt-2.5 rounded-xl border border-white/12 bg-[#131719] p-3 text-left">
                <div className="mb-2 text-[11.5px] font-medium text-[#e9e5de]">
                  Verificación de correo (Resend)
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Código de 6 caracteres"
                    value={verifyCodeInput}
                    onChange={(e) => setVerifyCodeInput(e.target.value.toUpperCase())}
                    maxLength={8}
                    className="flex-1 rounded-lg border border-white/12 bg-[#0a0d0f] px-2.5 py-1.5 text-[12px] tracking-widest uppercase text-white placeholder-[#687276] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={verifySubmitting}
                    onClick={async () => {
                      const cleanEmail = email.trim().toLowerCase();
                      if (!EMAIL_RE.test(cleanEmail)) {
                        setError("Escribe tu correo arriba para enviar el código de verificación.");
                        return;
                      }
                      setVerifySubmitting(true);
                      setError("");
                      setInfoMessage("");
                      try {
                        const res = await window.moodmElectron?.moodmAccount({
                          action: "send-verification-email",
                          email: cleanEmail,
                        });
                        if (res?.ok) {
                          setInfoMessage(res.message || "Código enviado a tu correo.");
                        } else {
                          setError(res?.message || "No se pudo enviar el código de verificación.");
                        }
                      } catch {
                        setError("Error al enviar el correo de verificación.");
                      } finally {
                        setVerifySubmitting(false);
                      }
                    }}
                    className="rounded-lg border border-white/15 bg-white/8 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/15"
                  >
                    Enviar
                  </button>
                  <button
                    type="button"
                    disabled={verifySubmitting || verifyCodeInput.trim().length < 6}
                    onClick={async () => {
                      const cleanEmail = email.trim().toLowerCase();
                      if (!EMAIL_RE.test(cleanEmail)) {
                        setError("Escribe tu correo arriba para confirmar el código.");
                        return;
                      }
                      setVerifySubmitting(true);
                      setError("");
                      setInfoMessage("");
                      try {
                        const res = await window.moodmElectron?.moodmAccount({
                          action: "verify-email-code",
                          email: cleanEmail,
                          code: verifyCodeInput.trim().toUpperCase(),
                        });
                        if (res?.ok && res.emailVerified) {
                          setVerifyCodeInput("");
                          setShowVerifyBox(false);
                          setInfoMessage("Correo verificado correctamente. Ya puedes iniciar sesión.");
                        } else {
                          setError(res?.message || "Código inválido o expirado.");
                        }
                      } catch {
                        setError("Error al validar el código.");
                      } finally {
                        setVerifySubmitting(false);
                      }
                    }}
                    className="rounded-lg bg-[#e6d7d9] px-2.5 py-1.5 text-[11px] font-semibold text-[#171012] hover:bg-white disabled:opacity-50"
                  >
                    Confirmar
                  </button>
                </div>
              </div>
            )}

            <button type="button" className="mt-6 w-full rounded-full border border-white/15 py-3 text-sm text-white/60 hover:text-white" onClick={() => { continueLocally(); navigate("/", { replace: true }); }}>Continuar sin cuenta en este equipo</button>
          </div>

          {/* Bottom HUD: acoustic activity only; editorial quote intentionally removed. */}
          <footer className="relative z-10 mt-auto flex items-end pt-4">
            {/* Audio Waveform Visualizer */}
            <div
              className="flex items-end gap-[3px] opacity-80"
              aria-label="Visualizador acústico"
              style={{ height: 26 }}
            >
              {[
                4, 7, 12, 18, 24, 19, 14, 8, 6, 11, 17, 23, 26, 20, 15, 10, 6, 9, 16, 21, 15, 8, 5, 4,
              ].map((h, i) => (
                <span
                  key={i}
                  className="login-wave-bar w-[2px] rounded-full"
                  style={{
                    height: `${h}px`,
                    animationDelay: `${i * -0.13}s`,
                    backgroundColor: activeAlbum.accentHex,
                    opacity: 0.35 + (h / 26) * 0.65,
                  }}
                />
              ))}
            </div>

          </footer>
        </section>
      </div>
      {pendingMeshChallenge && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Verificación MESH de 6 dígitos"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(7, 9, 11, 0.84)",
            backdropFilter: "blur(12px)",
            display: "grid",
            placeItems: "center",
            padding: 24,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 440,
              background: "#111317",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 22,
              padding: 30,
              boxShadow: "0 28px 80px rgba(0,0,0,0.6)",
              textAlign: "center",
            }}
          >
            <div style={{ fontSize: 26, fontStyle: "italic", fontWeight: 600, marginBottom: 4 }}>mesh.</div>
            <div style={{ fontSize: 10, letterSpacing: "0.24em", color: "#98a2b3", marginBottom: 18 }}>
              BY MOODM · COMPROBACIÓN DE DISPOSITIVO
            </div>
            <h2 style={{ fontSize: 22, fontWeight: 700, margin: "0 0 8px", color: "#ffffff" }}>
              Comprueba tu dispositivo
            </h2>
            <p style={{ fontSize: 13.5, color: "#a4acb8", margin: "0 0 22px", lineHeight: 1.55 }}>
              Abre <strong>MESH Web</strong> o <strong>MESH Mobile</strong> en tu dispositivo de confianza e introduce este código para autorizar tu entrada a <strong>Moodm Desktop</strong>:
            </p>
            <div
              style={{
                background: "#07090b",
                border: "1px solid rgba(255,255,255,0.14)",
                borderRadius: 16,
                padding: "22px 16px",
                marginBottom: 16,
              }}
            >
              <div
                style={{
                  fontFamily: "ui-monospace, SFMono-Regular, monospace",
                  fontSize: 40,
                  fontWeight: 700,
                  letterSpacing: "0.22em",
                  paddingLeft: "0.22em",
                  color: "#ffffff",
                }}
              >
                {pendingMeshChallenge.matchCode}
              </div>
              <div style={{ fontSize: 12, color: "#fbbf24", marginTop: 10 }}>
                Esperando aprobación · Expira en {meshSecondsLeft}s
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPendingMeshChallenge(null)}
              style={{
                width: "100%",
                padding: "11px 16px",
                borderRadius: 12,
                border: "1px solid rgba(255,255,255,0.14)",
                background: "transparent",
                color: "#d0d5dd",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Cancelar y volver
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
