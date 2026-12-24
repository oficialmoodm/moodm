import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const VAULT_META_KEY = 'mesh_mobile_vault_meta_v1';
const VAULT_PRIV_KEY = 'mesh_mobile_privkey_v1';

export interface MobileAuthenticatorIdentity {
  deviceId: string;
  userId: string;
  accountEmail: string;
  deviceName: string;
  platform: 'ios' | 'android';
  publicKeySpki: string;
  signCounter: number;
  apiBaseUrl: string;
  enrolledAt: string;
}

const webMemoryStore = new Map<string, string>();

async function secureSet(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    webMemoryStore.set(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value, {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
}

async function secureGet(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return webMemoryStore.get(key) ?? null;
  }
  return await SecureStore.getItemAsync(key);
}

async function secureDelete(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    webMemoryStore.delete(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

/**
 * Prompts Face ID / Touch ID / Android BiometricPrompt before accessing the hardware-backed
 * private key for approving a login or unlocking MESH Mobile.
 */
export async function requireBiometricVerification(promptMessage: string): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  const hasHw = await LocalAuthentication.hasHardwareAsync();
  const enrolled = await LocalAuthentication.isEnrolledAsync();
  if (!hasHw || !enrolled) {
    return true;
  }
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage,
    cancelLabel: 'Cancelar',
    disableDeviceFallback: false,
  });
  return result.success;
}

export async function saveAuthenticatorVault(
  meta: MobileAuthenticatorIdentity,
  privateKeyHex: string,
): Promise<void> {
  await secureSet(VAULT_PRIV_KEY, privateKeyHex);
  await secureSet(VAULT_META_KEY, JSON.stringify(meta));
}

export async function loadAuthenticatorMeta(): Promise<MobileAuthenticatorIdentity | null> {
  const raw = await secureGet(VAULT_META_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as MobileAuthenticatorIdentity;
  } catch {
    return null;
  }
}

export async function loadPrivateKeyWithBiometrics(promptMessage: string): Promise<string | null> {
  const ok = await requireBiometricVerification(promptMessage);
  if (!ok) return null;
  return await secureGet(VAULT_PRIV_KEY);
}

export async function advanceStoredSignCounter(): Promise<number> {
  const meta = await loadAuthenticatorMeta();
  if (!meta) throw new Error('Autenticador no configurado.');
  const next = meta.signCounter + 1;
  await secureSet(VAULT_META_KEY, JSON.stringify({ ...meta, signCounter: next }));
  return next;
}

export async function clearAuthenticatorVault(): Promise<void> {
  await secureDelete(VAULT_PRIV_KEY);
  await secureDelete(VAULT_META_KEY);
}
