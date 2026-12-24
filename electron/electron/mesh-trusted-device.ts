import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { SafeStorage } from "electron";

export interface StoredMeshDeviceRecord {
  userId: string;
  email: string;
  deviceId: string;
  displayName: string;
  platform: "windows" | "macos" | "linux";
  publicKeySpki: string;
  encryptedPrivateKeyB64: string;
  plainPrivateKeyPem?: string;
  signCounter: number;
  enrolledAt: string;
}

function toBase64Url(buf: Uint8Array | Buffer): string {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function detectDesktopPlatform(): "windows" | "macos" | "linux" {
  if (process.platform === "darwin") return "macos";
  if (process.platform === "linux") return "linux";
  return "windows";
}

function loadRecords(filePath: string): StoredMeshDeviceRecord[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRecords(filePath: string, records: StoredMeshDeviceRecord[]): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(records, null, 2), { mode: 0o600 });
}

function decryptPrivateKeyPem(rec: StoredMeshDeviceRecord, safeStorage: SafeStorage): string | null {
  try {
    if (rec.encryptedPrivateKeyB64 && safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(Buffer.from(rec.encryptedPrivateKeyB64, "base64"));
    }
    return rec.plainPrivateKeyPem || null;
  } catch {
    return rec.plainPrivateKeyPem || null;
  }
}

function encryptPrivateKeyPem(pem: string, safeStorage: SafeStorage): { encryptedPrivateKeyB64: string; plainPrivateKeyPem?: string } {
  if (safeStorage.isEncryptionAvailable()) {
    return {
      encryptedPrivateKeyB64: safeStorage.encryptString(pem).toString("base64"),
    };
  }
  return {
    encryptedPrivateKeyB64: "",
    plainPrivateKeyPem: pem,
  };
}

export function getStoredMeshDevice(filePath: string, userId: string): StoredMeshDeviceRecord | null {
  const list = loadRecords(filePath);
  return list.find((r) => r.userId === userId) || null;
}

export async function fetchPendingChallengesForDesktop(params: {
  accountOrigin: string;
  accountToken: string | null;
  filePath: string;
  safeStorage: SafeStorage;
  userId: string;
  email: string;
}): Promise<{
  ok: boolean;
  status: number;
  enrolled: boolean;
  deviceId: string | null;
  deviceName: string | null;
  challenges: Array<{
    id: string;
    kind: string;
    requestingPlatform: string;
    requestingDeviceLabel: string;
    locationHint: string;
    challengeNonce: string;
    expiresAt: string;
    createdAt: string;
  }>;
  code?: string;
}> {
  const stored = getStoredMeshDevice(params.filePath, params.userId);
  const headers: Record<string, string> = {
    Origin: params.accountOrigin,
  };

  if (params.accountToken) {
    headers["Authorization"] = `Bearer ${params.accountToken}`;
  } else if (stored) {
    const pem = decryptPrivateKeyPem(stored, params.safeStorage);
    if (pem) {
      const ts = Date.now();
      const nonce = crypto.randomBytes(12).toString("hex");
      const emailLower = params.email.trim().toLowerCase();
      const msg = `MESH-DEVICE-AUTH-V1|${stored.deviceId}|${ts}|GET|/v1/mesh/challenges/pending|${emailLower}|${nonce}`;
      const sig = toBase64Url(crypto.createSign("SHA256").update(msg).sign(pem));
      headers["X-Mesh-Device-Id"] = stored.deviceId;
      headers["X-Mesh-Device-Timestamp"] = String(ts);
      headers["X-Mesh-Device-Nonce"] = nonce;
      headers["X-Mesh-Device-Signature"] = sig;
      headers["X-Mesh-Account-Email"] = emailLower;
    }
  }

  if (!headers["Authorization"] && !headers["X-Mesh-Device-Id"]) {
    return {
      ok: false,
      status: 401,
      enrolled: Boolean(stored),
      deviceId: stored?.deviceId || null,
      deviceName: stored?.displayName || null,
      challenges: [],
      code: "NOT_AUTHENTICATED",
    };
  }

  try {
    const res = await fetch(`${params.accountOrigin}/v1/mesh/challenges/pending`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    });
    const data: any = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        enrolled: Boolean(stored),
        deviceId: stored?.deviceId || null,
        deviceName: stored?.displayName || null,
        challenges: [],
        code: data?.code,
      };
    }
    return {
      ok: true,
      status: 200,
      enrolled: Boolean(stored),
      deviceId: stored?.deviceId || null,
      deviceName: stored?.displayName || null,
      challenges: Array.isArray(data?.challenges) ? data.challenges : [],
    };
  } catch {
    return {
      ok: false,
      status: 0,
      enrolled: Boolean(stored),
      deviceId: stored?.deviceId || null,
      deviceName: stored?.displayName || null,
      challenges: [],
      code: "SERVER_UNAVAILABLE",
    };
  }
}

export async function enrollDesktopAsTrustedDevice(params: {
  accountOrigin: string;
  accountToken: string;
  filePath: string;
  safeStorage: SafeStorage;
  userId: string;
  email: string;
  password?: string;
}): Promise<{ ok: boolean; status: number; code?: string; message?: string; deviceId?: string }> {
  if (!params.accountToken) {
    return { ok: false, status: 401, code: "NOT_AUTHENTICATED", message: "Inicia sesión en Moodm primero." };
  }

  const headers = {
    Origin: params.accountOrigin,
    Authorization: `Bearer ${params.accountToken}`,
    "Content-Type": "application/json",
  };

  if (params.password) {
    const stepRes = await fetch(`${params.accountOrigin}/v1/mesh/step-up/password`, {
      method: "POST",
      headers,
      body: JSON.stringify({ password: params.password }),
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    });
    const stepData: any = await stepRes.json().catch(() => null);
    if (!stepRes.ok) {
      return {
        ok: false,
        status: stepRes.status,
        code: stepData?.code || "STEP_UP_FAILED",
        message: stepData?.message || "Contraseña incorrecta.",
      };
    }
  }

  const startRes = await fetch(`${params.accountOrigin}/v1/mesh/enrollment/start`, {
    method: "POST",
    headers,
    body: JSON.stringify({}),
    signal: AbortSignal.timeout(10000),
    redirect: "error",
  });
  const startData: any = await startRes.json().catch(() => null);
  if (!startRes.ok || !startData?.qrPayload || !startData?.ticketId) {
    return {
      ok: false,
      status: startRes.status,
      code: startData?.code || "ENROLL_START_FAILED",
      message: startData?.message || "No se pudo iniciar la vinculación MESH.",
    };
  }

  const parsedUrl = new URL(String(startData.qrPayload).replace(/^mesh:\/\//, "https://mesh.local/"));
  const ticketId = parsedUrl.searchParams.get("ticket") || startData.ticketId;
  const ephemeralSecret = parsedUrl.searchParams.get("secret") || "";

  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const spkiDer = publicKey.export({ type: "spki", format: "der" });
  const publicKeySpki = toBase64Url(spkiDer);
  const privateKeyPem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

  const platform = detectDesktopPlatform();
  const displayName = `Moodm Desktop (${os.hostname()})`.slice(0, 64);

  const proofMsg = `MESH-ENROLL-V1|${ticketId}|${ephemeralSecret}|${params.userId}|${platform}|${publicKeySpki}`;
  const proofSignature = toBase64Url(crypto.createSign("SHA256").update(proofMsg).sign(privateKeyPem));

  const completeRes = await fetch(`${params.accountOrigin}/v1/mesh/enrollment/complete`, {
    method: "POST",
    headers: { Origin: params.accountOrigin, "Content-Type": "application/json" },
    body: JSON.stringify({
      ticketId,
      ephemeralSecret,
      deviceName: displayName,
      platform,
      keyAlgorithm: "ES256",
      publicKeySpki,
      proofSignature,
    }),
    signal: AbortSignal.timeout(10000),
    redirect: "error",
  });
  const completeData: any = await completeRes.json().catch(() => null);
  if (!completeRes.ok || !completeData?.confirmationCode) {
    return {
      ok: false,
      status: completeRes.status,
      code: completeData?.code || "ENROLL_COMPLETE_FAILED",
      message: completeData?.message || "Error al registrar llave pública.",
    };
  }

  const confirmRes = await fetch(`${params.accountOrigin}/v1/mesh/enrollment/${encodeURIComponent(ticketId)}/confirm`, {
    method: "POST",
    headers,
    body: JSON.stringify({ confirmationCode: completeData.confirmationCode }),
    signal: AbortSignal.timeout(10000),
    redirect: "error",
  });
  const confirmData: any = await confirmRes.json().catch(() => null);
  if (!confirmRes.ok || !confirmData?.deviceId) {
    return {
      ok: false,
      status: confirmRes.status,
      code: confirmData?.code || "ENROLL_CONFIRM_FAILED",
      message: confirmData?.message || "No se pudo confirmar el dispositivo de confianza.",
    };
  }

  const encrypted = encryptPrivateKeyPem(privateKeyPem, params.safeStorage);
  const nextRecord: StoredMeshDeviceRecord = {
    userId: params.userId,
    email: params.email,
    deviceId: confirmData.deviceId,
    displayName,
    platform,
    publicKeySpki,
    ...encrypted,
    signCounter: 0,
    enrolledAt: new Date().toISOString(),
  };
  const existing = loadRecords(params.filePath).filter((r) => r.userId !== params.userId);
  existing.push(nextRecord);
  saveRecords(params.filePath, existing);

  return { ok: true, status: 200, deviceId: confirmData.deviceId };
}

export async function resolveDesktopMeshChallenge(params: {
  accountOrigin: string;
  filePath: string;
  safeStorage: SafeStorage;
  userId: string;
  challengeId: string;
  challengeNonce: string;
  decision: "approve" | "deny";
  matchCode?: string;
}): Promise<{ ok: boolean; status: number; challengeStatus?: string; code?: string; message?: string }> {
  const list = loadRecords(params.filePath);
  const idx = list.findIndex((r) => r.userId === params.userId);
  if (idx === -1) {
    return {
      ok: false,
      status: 403,
      code: "DEVICE_NOT_ENROLLED",
      message: "Este equipo aún no está vinculado como dispositivo de confianza MESH.",
    };
  }

  const rec = list[idx];
  const pem = decryptPrivateKeyPem(rec, params.safeStorage);
  if (!pem) {
    return {
      ok: false,
      status: 500,
      code: "KEY_UNAVAILABLE",
      message: "No se pudo desbloquear la llave criptográfica local.",
    };
  }

  const nextCounter = rec.signCounter + 1;
  rec.signCounter = nextCounter;
  list[idx] = rec;
  saveRecords(params.filePath, list);

  const codeToSign = params.decision === "approve" ? (params.matchCode || "").trim() : "DENY";
  const canonical = `MESH-CHALLENGE-RESOLVE-V1|${params.challengeId}|${params.userId}|${params.challengeNonce}|${codeToSign}|${params.decision}|${rec.deviceId}|${nextCounter}`;
  const signature = toBase64Url(crypto.createSign("SHA256").update(canonical).sign(pem));

  try {
    const res = await fetch(`${params.accountOrigin}/v1/mesh/challenges/${encodeURIComponent(params.challengeId)}/resolve`, {
      method: "POST",
      headers: { Origin: params.accountOrigin, "Content-Type": "application/json" },
      body: JSON.stringify({
        decision: params.decision,
        matchCode: params.decision === "approve" ? codeToSign : undefined,
        deviceId: rec.deviceId,
        signCounter: nextCounter,
        signature,
      }),
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    });
    const data: any = await res.json().catch(() => null);
    if (!res.ok) {
      if (data?.code === "INVALID_DEVICE") {
        // Device was revoked remotely; remove stale local record
        saveRecords(params.filePath, list.filter((r) => r.userId !== params.userId));
      }
      return {
        ok: false,
        status: res.status,
        code: data?.code,
        message: data?.message || "No se pudo resolver la solicitud MESH.",
      };
    }
    return {
      ok: true,
      status: 200,
      challengeStatus: data?.challengeStatus || params.decision,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      code: "SERVER_UNAVAILABLE",
      message: "Sin conexión con la autoridad MESH.",
    };
  }
}
