import { create } from "zustand";
import { ApiError, setAuthSession } from "@/shared/api";
import type {
  AuthUser,
  PublicUser,
  UpdateProfileInput,
} from "@/shared/api";

export type SavedAccountEntry = {
  id: string;
  email: string;
  displayName: string;
  username: string;
  avatarUrl?: string | null;
  lastActive: number;
  isCurrent?: boolean;
  hasSavedSession?: boolean;
};

export interface PendingMeshLoginChallenge {
  challengeId: string;
  matchCode: string;
  pollingToken: string;
  expiresAt: string;
}

export class MeshChallengeRequiredError extends Error {
  public readonly challenge: PendingMeshLoginChallenge;
  public readonly code = "MESH_APPROVAL_REQUIRED";
  constructor(challenge: PendingMeshLoginChallenge, message?: string) {
    super(message || `Confirma el acceso en MESH con el código ${challenge.matchCode}.`);
    this.name = "MeshChallengeRequiredError";
    this.challenge = challenge;
  }
}

export type AuthStatus = "initializing" | "authenticated" | "anonymous" | "local";
export type AuthState = {
  status: AuthStatus;
  user: AuthUser | null;
  initialize: () => Promise<void>;
  continueLocally: () => void;
  connectAccount: () => void;
  login: (email: string, password: string, remember?: boolean) => Promise<void>;
  register: (
    email: string,
    password: string,
    username: string,
    displayName: string,
  ) => Promise<void>;
  updateProfile: (patch: UpdateProfileInput) => Promise<PublicUser>;
  completeOAuthLogin: (user: AuthUser) => void;
  logout: () => Promise<void>;
  recover: (email: string, recoveryKey: string, newPassword: string) => Promise<{
    rotatedRecoveryKey?: string | null;
    message?: string;
    recoveredWithMesh?: boolean;
    remainingRecoveryCodes?: number | null;
    autoAuthenticated?: boolean;
  }>;
  completeEmailReset: (email: string, code: string, newPassword: string) => Promise<string>;
  getRecoveryKeyStatus: () => Promise<{ configured: boolean; recoveryKey: string | null; message?: string }>;
  regenerateRecoveryKey: () => Promise<string | null>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  revokeOtherSessions: () => Promise<void>;
  exportAccountData: () => Promise<any>;
  deleteAccount: () => Promise<boolean>;
  sync: () => Promise<void>;
  getSavedAccounts: () => Promise<SavedAccountEntry[]>;
  switchAccount: (userId: string) => Promise<{ ok: boolean; requireCredentials?: boolean; account?: SavedAccountEntry }>;
  removeSavedAccount: (userId: string) => Promise<boolean>;
};

export const useAuthStore = create<AuthState>((set, get) => ({
  status: "initializing",
  user: null,
  continueLocally: () => {
    setAuthSession(null);
    set({ status: "local", user: null });
  },
  connectAccount: () => set({ status: "anonymous", user: null }),
  completeOAuthLogin: (rawUser) => {
    setAuthSession(null);
    set({
      status: "authenticated",
      user: {
        ...rawUser,
        displayName:
          rawUser.displayName ||
          (rawUser as AuthUser & { name?: string }).name ||
          rawUser.email?.split("@")[0] ||
          "Moodm",
        username:
          rawUser.username ||
          rawUser.email?.split("@")[0]?.replace(/[^a-z0-9_]/gi, "").toLowerCase() ||
          "user",
      },
    });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("library:changed"));
      window.dispatchEvent(new Event("moodm:account-changed"));
    }
  },
  initialize: async () => {
    setAuthSession(null);
    try {
      const result = await window.moodmElectron?.moodmAccount({ action: "session" });
      if (result?.ok && result.user) {
        set({
          status: "authenticated",
          user: {
            ...result.user,
            username: result.user.username || result.user.email?.split("@")[0]?.replace(/[^a-z0-9_]/gi, "").toLowerCase() || "user",
            displayName: result.user.displayName || result.user.name || result.user.email?.split("@")[0] || "Moodm",
          },
        });
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("library:changed"));
        }
        return;
      }
      if (result?.ok && !result.user) {
        set({ status: "anonymous", user: null });
        return;
      }
      set({ status: "local", user: null });
    } catch {
      set({ status: "local", user: null });
    }
  },
  login: async (email, password, remember = true) => {
    const result = await window.moodmElectron?.moodmAccount({
      action: "login",
      email,
      password,
      remember,
    });
    if (result?.status === 202 && result.challenge?.challengeId) {
      throw new MeshChallengeRequiredError(result.challenge, result.message);
    }
    if (!result?.ok || !result.user)
      throw new ApiError(result?.status ?? 0, "Account login failed", result?.code);
    setAuthSession(null);
    set({
      status: "authenticated",
      user: {
        ...result.user,
        displayName: result.user.displayName || result.user.name || result.user.email?.split("@")[0] || "Moodm",
        username:
          (result.user as any).username ||
          result.user.email?.split("@")[0]?.replace(/[^a-z0-9_]/gi, "").toLowerCase() ||
          "user",
      },
    });
    window.dispatchEvent(new Event("library:changed"));
  },
  register: async (email, password, username, displayName) => {
    const result = await window.moodmElectron?.moodmAccount({
      action: "register",
      email,
      password,
      name: displayName,
    });
    if (!result?.ok || !result.user)
      throw new ApiError(
        result?.status ?? 0,
        result?.message || "Account registration failed",
        result?.code,
      );
    setAuthSession(null);
    const cleanHandle = username || result.user.username || "user";
    if (username) {
      await window.moodmElectron
        ?.moodmAccount({
          action: "profile-save",
          profile: {
            username: cleanHandle,
            displayName: displayName || result.user.displayName || cleanHandle,
            bio: "",
            visibility: "public",
          },
        })
        .catch(() => null);
    }
    set({
      status: "authenticated",
      user: {
        ...result.user,
        username: cleanHandle,
      },
    });
    window.dispatchEvent(new Event("library:changed"));
    window.dispatchEvent(new Event("moodm:account-changed"));
  },
  updateProfile: async (patch) => {
    const current = get().user;
    if (!current) throw new ApiError(401, "Sign in to update your Moodm profile", "NOT_AUTHENTICATED");
    const updatedUser: AuthUser = {
      ...current,
      displayName: patch.displayName ?? current.displayName,
      bio: patch.bio ?? current.bio,
      avatarUrl: patch.avatarUrl === null ? undefined : (patch.avatarUrl ?? current.avatarUrl),
    };
    await window.moodmElectron
      ?.moodmAccount({
        action: "profile-save",
        profile: {
          username: current.username,
          displayName: updatedUser.displayName || current.displayName,
          bio: updatedUser.bio || "",
          visibility: "public",
        },
      })
      .catch(() => null);
    set({ user: updatedUser });
    return {
      id: updatedUser.id,
      username: updatedUser.username,
      displayName: updatedUser.displayName,
      bio: updatedUser.bio || null,
      avatarUrl: updatedUser.avatarUrl || null,
      createdAt: new Date().toISOString(),
    };
  },
  logout: async () => {
    await window.moodmElectron?.moodmAccount({ action: "logout" });
    set({ status: "anonymous", user: null });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("library:changed"));
    }
  },
  recover: async (email, recoveryKey, newPassword) => {
    const result = await window.moodmElectron?.moodmAccount({
      action: "recover",
      email,
      recoveryKey,
      newPassword,
    });
    if (!result?.ok)
      throw new ApiError(
        result?.status ?? 0,
        result?.message || "Account recovery failed",
        result?.code,
      );
    if (result.user) {
      get().completeOAuthLogin(result.user);
    }
    return {
      rotatedRecoveryKey: result.rotatedRecoveryKey ?? null,
      message: result.message,
      recoveredWithMesh: Boolean(result.recoveredWithMesh),
      remainingRecoveryCodes: result.remainingRecoveryCodes ?? null,
      autoAuthenticated: Boolean(result.user),
    };
  },
  completeEmailReset: async (email, code, newPassword) => {
    const result = await window.moodmElectron?.moodmAccount({
      action: "complete-email-reset",
      email,
      code,
      newPassword,
    });
    if (!result?.ok)
      throw new ApiError(
        result?.status ?? 0,
        result?.message || "No se pudo restablecer la contrase?a.",
        result?.code,
      );
    return result.message || "Contrase?a restablecida correctamente.";
  },
  getRecoveryKeyStatus: async () => {
    const result = await window.moodmElectron?.moodmAccount({ action: "recovery-key-get" });
    if (!result?.ok) {
      throw new ApiError(result?.status ?? 0, result?.message || "No se pudo consultar la clave de recuperaci?n.");
    }
    return {
      configured: Boolean(result.configured),
      recoveryKey: result.recoveryKey ?? null,
      message: result.message,
    };
  },
  regenerateRecoveryKey: async () => {
    const result = await window.moodmElectron?.moodmAccount({ action: "recovery-key-regenerate" });
    if (!result?.ok) {
      throw new ApiError(result?.status ?? 0, result?.message || "No se pudo regenerar la clave de recuperaci?n.");
    }
    return result.recoveryKey ?? null;
  },
  changePassword: async (currentPassword, newPassword) => {
    const result = await window.moodmElectron?.moodmAccount({
      action: "change-password",
      currentPassword,
      newPassword,
    });
    if (!result?.ok) {
      throw new ApiError(
        result?.status ?? 0,
        result?.message || "No se pudo actualizar la contraseña.",
        result?.code,
      );
    }
  },
  revokeOtherSessions: async () => {
    const result = await window.moodmElectron?.moodmAccount({ action: "revoke-other-sessions" });
    if (!result?.ok) {
      throw new ApiError(
        result?.status ?? 0,
        result?.message || "No se pudieron cerrar las demás sesiones.",
        result?.code,
      );
    }
  },
  exportAccountData: async () => {
    const result = await window.moodmElectron?.moodmAccount({ action: "export-data" });
    if (!result?.ok || !result.data) {
      throw new ApiError(result?.status ?? 0, result?.message || "No se pudieron exportar tus datos.");
    }
    return result.data;
  },
  deleteAccount: async () => {
    const result = await window.moodmElectron?.moodmAccount({ action: "delete-account", confirm: true });
    if (!result?.ok || !result.deleted) {
      throw new ApiError(result?.status ?? 0, result?.message || "No se pudo eliminar la cuenta.");
    }
    setAuthSession(null);
    set({ status: "anonymous", user: null });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("library:changed"));
      window.dispatchEvent(new Event("moodm:account-changed"));
    }
    return true;
  },
  sync: async () => {
    const result = await window.moodmElectron?.moodmAccount({ action: "sync" });
    if (!result?.ok)
      throw new ApiError(result?.status ?? 0, "Account sync failed", result?.code);
  },
  getSavedAccounts: async () => {
    try {
      const res = await window.moodmElectron?.moodmAccount({ action: "accounts-list" as any });
      if (res?.ok && Array.isArray(res.accounts)) {
        return res.accounts;
      }
    } catch {}
    return [];
  },
  switchAccount: async (userId: string) => {
    try {
      const res = await window.moodmElectron?.moodmAccount({ action: "switch-account" as any, userId } as any);
      if (res?.ok && res.user) {
        setAuthSession(null);
        set({
          status: "authenticated",
          user: {
            ...res.user,
            displayName: res.user.displayName || res.user.name || res.user.email?.split("@")[0] || "Moodm",
            username:
              res.user.username ||
              res.user.email?.split("@")[0]?.replace(/[^a-z0-9_]/gi, "").toLowerCase() ||
              "user",
          },
        });
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("library:changed"));
          window.dispatchEvent(new Event("moodm:library-changed"));
          window.dispatchEvent(new Event("moodm:account-changed"));
        }
        return { ok: true };
      }
      if (res?.requireCredentials) {
        return { ok: false, requireCredentials: true, account: res.account };
      }
      return { ok: false };
    } catch {
      return { ok: false };
    }
  },
  removeSavedAccount: async (userId: string) => {
    try {
      await window.moodmElectron?.moodmAccount({ action: "remove-saved-account" as any, userId } as any);
      return true;
    } catch {
      return false;
    }
  },
}));

export function getAuthErrorCode(error: unknown): string {
  if (!(error instanceof ApiError)) return "server_unavailable";
  if (error.status === 0) return "server_unavailable";
  if (error.status === 429) return "rate_limited";
  if (error.status >= 500) return "server_error";
  if (error.code === "INVALID_CREDENTIALS") return "invalid_credentials";
  if (error.code === "EMAIL_ALREADY_USED") return "email_already_used";
  if (error.code === "USERNAME_TAKEN") return "username_taken";
  if (error.code === "INVALID_USERNAME") return "invalid_username";
  if (error.code === "WEAK_PASSWORD") return "weak_password";
  if (error.code === "INVALID_INPUT") return "invalid_input";
  return "unknown_error";
}

export function authErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return "Unable to reach the server.";
  if (error.status === 429)
    return error.message || "Demasiados intentos. Espera unos minutos antes de reintentar.";
  if (error.code === "WEAK_PASSWORD")
    return error.message || "Elige una contraseña más segura (mínimo 8 caracteres).";
  if (error.code === "INVALID_CREDENTIALS")
    return "Email or password is incorrect.";
  if (error.code === "EMAIL_ALREADY_USED")
    return "This email is already in use.";
  if (error.code === "USERNAME_TAKEN")
    return "This username is already taken. Please choose another.";
  if (error.code === "INVALID_USERNAME")
    return "Username must be 3-30 lowercase characters (a-z, 0-9, _).";
  return error.message || "Something went wrong. Please try again.";
}
