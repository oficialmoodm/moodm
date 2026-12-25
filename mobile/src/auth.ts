import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import * as LocalAuthentication from "expo-local-authentication";

export type User = { name: string; email: string };

const endpoint =
  process.env.EXPO_PUBLIC_AUTH_URL ||
  "https://moodm-accounts.societext.workers.dev";

const key = "moodm.biometric-session.v1";
const options: SecureStore.SecureStoreOptions = {
  requireAuthentication: true,
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  keychainService: "com.moodm.biometric-session",
  authenticationPrompt: "Desbloquear Moodm",
};

let token: string | null = null;

export function getEndpoint() {
  return endpoint;
}

export function getToken() {
  return token;
}

const TRIVIAL_PASSWORDS = new Set([
  "12345678",
  "123456789",
  "1234567890",
  "87654321",
  "00000000",
  "password",
  "qwertyui",
  "abcdefgh",
  "contraseña",
  "contrasena",
  "moodm123",
]);

export function validatePasswordInput(password: string, email?: string): string | null {
  if (!password || password.length < 8) {
    return "Usa al menos 8 caracteres para la contraseña.";
  }
  if (password.length > 128) {
    return "La contraseña no puede superar los 128 caracteres.";
  }
  if (!password.trim()) {
    return "La contraseña no puede contener solo espacios.";
  }
  const normalized = password.trim().toLowerCase();
  if (/^(.)\1+$/.test(password)) {
    return "Elige una contraseña más segura (no repitas un solo carácter).";
  }
  if (TRIVIAL_PASSWORDS.has(normalized)) {
    return "Esa contraseña es demasiado común. Elige una combinación más segura.";
  }
  const cleanEmail = (email || "").trim().toLowerCase();
  if (cleanEmail) {
    const local = cleanEmail.split("@")[0] || "";
    if (normalized === cleanEmail || (local.length >= 6 && normalized === local)) {
      return "La contraseña no puede coincidir con tu correo electrónico.";
    }
  }
  return null;
}

export async function api(path: string, body?: unknown, isRawPath = false, methodOverride?: string) {
  if (!endpoint)
    throw new Error(
      "El servicio de cuentas está pendiente de publicación. Puedes usar Moodm sin cuenta.",
    );
  const url = new URL(endpoint);
  const isDev = typeof __DEV__ !== "boolean" || __DEV__;
  if (
    url.protocol !== "https:" &&
    !(isDev && ["localhost", "127.0.0.1"].includes(url.hostname))
  )
    throw new Error("El servicio de cuentas requiere HTTPS.");

  const requestUrl = isRawPath
    ? `${endpoint.replace(/\/$/, "")}/${path.replace(/^\//, "")}`
    : `${endpoint.replace(/\/$/, "")}/api/auth/${path.replace(/^\//, "")}`;

  const response = await fetch(requestUrl, {
    method: methodOverride || (body !== undefined ? "POST" : "GET"),
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let data: any = null;
  try {
    data = await response.json();
  } catch {}

  if (!response.ok) {
    const serverMessage =
      data && typeof data === "object" && typeof data.message === "string"
        ? data.message
        : null;

    throw new Error(
      serverMessage ||
        (response.status === 401
          ? "El correo o la contraseña no son correctos, o la sesión venció."
          : response.status === 429
            ? "Demasiados intentos. Espera un minuto."
            : "No se pudo completar la solicitud. Revisa los datos."),
    );
  }

  const next =
    response.headers.get("set-auth-token") ||
    (data && typeof data === "object" && typeof data.token === "string"
      ? data.token
      : null);
  if (next) token = next;

  return data;
}

export async function signIn(
  email: string,
  password: string,
  name?: string,
): Promise<User> {
  const data = await api(name ? "sign-up/email" : "sign-in/email", {
    email: email.trim().toLowerCase(),
    password,
    ...(name ? { name: name.trim() } : {}),
  });
  if (!token && data?.token) {
    token = data.token;
  }
  if (!token) throw new Error("No se recibió una sesión válida.");
  return validate();
}

async function validate(): Promise<User> {
  const session = await api("get-session");
  if (!session?.user) {
    token = null;
    throw new Error("Tu sesión venció. Inicia sesión con tu contraseña.");
  }
  return session.user;
}

export async function requestReset(
  email: string,
): Promise<{ message: string }> {
  return await api(
    "v1/auth/resend-recovery-email",
    { email: email.trim().toLowerCase() },
    true,
  );
}

export async function resetPasswordWithCode(
  email: string,
  resetCode: string,
  newPassword: string,
): Promise<string> {
  const result = await api(
    "v1/auth/complete-email-reset",
    {
      email: email.trim().toLowerCase(),
      code: resetCode.trim().toUpperCase(),
      newPassword,
    },
    true,
  );
  return result?.message || "Contraseña restablecida correctamente.";
}

export async function recoverWithKey(
  email: string,
  recoveryKey: string,
  newPassword: string,
): Promise<{ message: string; rotatedRecoveryKey: string | null }> {
  const result = await api(
    "v1/auth/recover-with-key",
    {
      email: email.trim().toLowerCase(),
      recoveryKey: recoveryKey.trim().toUpperCase(),
      newPassword,
    },
    true,
  );
  return {
    message: result?.message || "Contraseña restablecida con clave de emergencia.",
    rotatedRecoveryKey: result?.rotatedRecoveryKey ?? null,
  };
}

export async function getRecoveryKey(): Promise<{
  configured: boolean;
  recoveryKey: string | null;
  message?: string;
}> {
  const result = await api("v1/auth/recovery-key", undefined, true);
  return {
    configured: Boolean(result?.configured),
    recoveryKey: result?.recoveryKey ?? null,
    message: result?.message,
  };
}

export async function revokeOtherSessions(): Promise<void> {
  await api("revoke-other-sessions", {});
}

export async function regenerateRecoveryKey(): Promise<string> {
  const result = await api("v1/auth/recovery-key/regenerate", {}, true);
  return result.recoveryKey;
}

const isNativeMobile = Platform.OS === "ios" || Platform.OS === "android";

export async function biometricType() {
  if (!isNativeMobile) return null;
  const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
  if (!(await LocalAuthentication.isEnrolledAsync())) return null;
  if (Platform.OS === "ios") {
    return types.includes(
      LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION,
    )
      ? "Face ID"
      : types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)
        ? "Touch ID"
        : null;
  }
  return types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)
    ? "Huella"
    : types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)
      ? "Desbloqueo facial"
      : types.length > 0
        ? "Biometría"
        : null;
}

export async function enableBiometric() {
  if (!token) throw new Error("Primero inicia sesión.");
  if (!(await biometricType()))
    throw new Error("Este dispositivo no tiene biometría configurada.");
  await SecureStore.setItemAsync(
    key,
    JSON.stringify({ token, endpoint }),
    options,
  );
  await SecureStore.setItemAsync("moodm.biometric-enabled", "yes");
}

export async function hasBiometric() {
  return (
    isNativeMobile &&
    (await SecureStore.getItemAsync("moodm.biometric-enabled")) === "yes"
  );
}

export async function unlock(): Promise<User> {
  if (!isNativeMobile)
    throw new Error("El desbloqueo biométrico solo está disponible en iPhone o Android.");
  const saved = await SecureStore.getItemAsync(key, options);
  if (!saved)
    throw new Error(
      "No hay una sesión guardada. Inicia sesión con contraseña.",
    );
  let value: { token?: string; endpoint?: string };
  try {
    value = JSON.parse(saved);
  } catch {
    await disableBiometric().catch(() => {});
    throw new Error("La sesión biométrica guardada es inválida. Inicia sesión de nuevo.");
  }
  if (!value?.token || value.endpoint !== endpoint)
    throw new Error("El servicio cambió. Inicia sesión de nuevo.");
  token = value.token;
  try {
    return await validate();
  } catch (error) {
    token = null;
    throw error;
  }
}

export function lock() {
  token = null;
}

export async function changePassword(current: string, password: string) {
  await api("change-password", {
    currentPassword: current,
    newPassword: password,
    revokeOtherSessions: true,
  });
  if (isNativeMobile && (await hasBiometric())) await enableBiometric();
}

export async function signOut() {
  try {
    if (token) await api("sign-out", {});
  } finally {
    token = null;
    if (isNativeMobile) {
      await SecureStore.deleteItemAsync(key, options).catch(() => {});
      await SecureStore.deleteItemAsync("moodm.biometric-enabled").catch(() => {});
    }
  }
}

export async function disableBiometric() {
  await SecureStore.deleteItemAsync(key, options).catch(() => {});
  await SecureStore.deleteItemAsync("moodm.biometric-enabled").catch(() => {});
}

export async function exportMyAccountData() {
  return await api("v1/auth/export", undefined, true, "GET");
}

export async function deleteMyAccount() {
  const result = await api("v1/auth/account", { confirm: true }, true, "DELETE");
  token = null;
  if (isNativeMobile) {
    await disableBiometric();
  }
  return result;
}
