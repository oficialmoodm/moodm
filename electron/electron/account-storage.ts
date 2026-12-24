import fs from "node:fs";

export interface StoredAccount {
  id: string;
  email: string;
  displayName: string;
  username: string;
  avatarUrl?: string | null;
  lastActive: number;
  encryptedToken?: string;
}

export interface SafeStorageCipher {
  isEncryptionAvailable: () => boolean;
  encryptString: (plaintext: string) => Buffer;
  decryptString: (ciphertext: Buffer) => string;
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

/**
 * Validates desktop password rules before contacting the account worker.
 */
export function validateDesktopPassword(password: unknown, email?: string): string | null {
  if (typeof password !== "string" || password.length < 8) {
    return "La contraseña debe tener al menos 8 caracteres.";
  }
  if (password.length > 128) {
    return "La contraseña no puede superar los 128 caracteres.";
  }
  if (!password.trim()) {
    return "La contraseña no puede estar compuesta solo por espacios.";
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

export function loadStoredAccounts(savedAccountsFile: string): StoredAccount[] {
  try {
    if (fs.existsSync(savedAccountsFile)) {
      const raw = JSON.parse(fs.readFileSync(savedAccountsFile, "utf8"));
      if (Array.isArray(raw)) return raw;
    }
  } catch {
    // Ignore malformed registry on disk.
  }
  return [];
}

export function persistStoredAccounts(savedAccountsFile: string, list: StoredAccount[]): void {
  try {
    fs.writeFileSync(savedAccountsFile, JSON.stringify(list, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // Ignore write failures in restricted environments.
  }
}

/**
 * Records an account in the local switcher registry.
 * When `remember` is false, any previously saved session token for this account is stripped.
 */
export function recordAccountLogin(
  savedAccountsFile: string,
  user: { id: string; email?: string; displayName?: string; username?: string; avatarUrl?: string | null },
  token: string | null,
  remember: boolean,
  cipher: SafeStorageCipher,
): void {
  const list = loadStoredAccounts(savedAccountsFile);
  const idx = list.findIndex(
    (a) =>
      a.id === user.id ||
      (user.email && a.email && a.email.toLowerCase() === user.email.toLowerCase()),
  );

  let encToken: string | undefined;
  if (remember && token && cipher.isEncryptionAvailable()) {
    try {
      encToken = cipher.encryptString(token).toString("base64");
    } catch {
      encToken = undefined;
    }
  }

  const entry: StoredAccount = {
    id: user.id,
    email: user.email || "",
    displayName: user.displayName || user.email?.split("@")[0] || "Moodm",
    username: user.username || user.email?.split("@")[0] || "user",
    avatarUrl: user.avatarUrl || null,
    lastActive: Date.now(),
    ...(encToken ? { encryptedToken: encToken } : {}),
  };

  if (idx >= 0) {
    const prev = { ...list[idx] };
    delete prev.encryptedToken;
    list[idx] = { ...prev, ...entry };
  } else {
    list.push(entry);
  }
  persistStoredAccounts(savedAccountsFile, list);
}

/**
 * Strips the encrypted session token from an account entry on logout or invalidation
 * while optionally preserving its non-secret email/username switcher entry.
 */
export function revokeStoredAccountToken(
  savedAccountsFile: string,
  matcher: { id?: string | null; email?: string | null },
): void {
  const id = (matcher.id || "").trim();
  const email = (matcher.email || "").trim().toLowerCase();
  if (!id && !email) return;

  const list = loadStoredAccounts(savedAccountsFile);
  let changed = false;
  const next = list.map((acc) => {
    const matches = (id && acc.id === id) || (email && acc.email?.toLowerCase() === email);
    if (matches && acc.encryptedToken) {
      changed = true;
      const copy = { ...acc };
      delete copy.encryptedToken;
      return copy;
    }
    return acc;
  });
  if (changed) {
    persistStoredAccounts(savedAccountsFile, next);
  }
}

export function removeStoredAccount(savedAccountsFile: string, targetId: string): void {
  const cleanId = targetId.trim();
  if (!cleanId) return;
  const list = loadStoredAccounts(savedAccountsFile);
  const filtered = list.filter((a) => a.id !== cleanId);
  if (filtered.length !== list.length) {
    persistStoredAccounts(savedAccountsFile, filtered);
  }
}

export function decryptStoredAccountToken(
  account: StoredAccount,
  cipher: SafeStorageCipher,
): string | null {
  if (!account.encryptedToken || !cipher.isEncryptionAvailable()) {
    return null;
  }
  try {
    return cipher.decryptString(Buffer.from(account.encryptedToken, "base64"));
  } catch {
    return null;
  }
}
