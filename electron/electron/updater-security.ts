import crypto from "node:crypto";

export const DEFAULT_UPDATER_PUBLIC_KEY_SPKI_HEX =
  "302a300506032b65700321005d0c98a2c30fcbbc520465d2adcfc1b58ba3219fa8ee346a5852780a0454fda6";

export interface HostedReleaseManifestLike {
  version: string;
  installer?: string;
  installer_sha256?: string;
  package_sha256?: string;
  package_bytes?: number;
  parts?: number;
  release_notes?: string;
  release_date?: string;
  signature?: string;
}

export function isStrictHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function isSafeArtifactFilename(name: string): boolean {
  if (!name || typeof name !== "string") return false;
  if (name.includes("/") || name.includes("\\") || name.includes("..")) return false;
  return /^[a-zA-Z0-9._-]{3,128}$/.test(name);
}

export function normalizeSha256Hex(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toUpperCase();
  return /^[A-F0-9]{64}$/.test(cleaned) ? cleaned : null;
}

export function verifySha256Match(actualHex: string, expectedHex: string | undefined): boolean {
  const actual = normalizeSha256Hex(actualHex);
  const expected = normalizeSha256Hex(expectedHex);
  if (!actual || !expected) return false;
  return crypto.timingSafeEqual(Buffer.from(actual, "ascii"), Buffer.from(expected, "ascii"));
}

/**
 * Deterministic canonical JSON payload covered by the Ed25519 release signature.
 */
export function buildCanonicalManifestPayload(manifest: HostedReleaseManifestLike): Buffer {
  const canonical = {
    version: String(manifest.version || ""),
    installer: String(manifest.installer || ""),
    installer_sha256: normalizeSha256Hex(manifest.installer_sha256) || "",
    package_sha256: normalizeSha256Hex(manifest.package_sha256) || "",
    package_bytes: Number(manifest.package_bytes || 0),
    parts: Number(manifest.parts || 0),
    release_date: String(manifest.release_date || ""),
  };
  return Buffer.from(JSON.stringify(canonical), "utf8");
}

function decodeSignatureBytes(sig: string): Buffer | null {
  const trimmed = sig.trim();
  if (!trimmed || /^notsigned$/i.test(trimmed)) return null;
  if (/^[0-9a-fA-F]{128}$/.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }
  try {
    const buf = Buffer.from(trimmed, "base64");
    return buf.length === 64 ? buf : null;
  } catch {
    return null;
  }
}

export function verifyManifestAuthenticity(
  manifest: HostedReleaseManifestLike,
  options: {
    publicKeyHex?: string;
    allowUnsignedDev?: boolean;
  } = {},
): { ok: true } | { ok: false; reason: string } {
  if (!manifest?.version || !/^\d+\.\d+\.\d+([.-][0-9A-Za-z.-]+)?$/.test(manifest.version)) {
    return { ok: false, reason: "Manifest version is missing or malformed." };
  }

  const installerName = manifest.installer || `Moodm-v${manifest.version}-Windows.exe`;
  if (!isSafeArtifactFilename(installerName)) {
    return { ok: false, reason: "Manifest installer filename contains invalid characters." };
  }

  if (!normalizeSha256Hex(manifest.installer_sha256)) {
    return { ok: false, reason: "Manifest is missing a valid SHA-256 checksum for the installer." };
  }

  if (typeof manifest.parts === "number" && manifest.parts > 0 && !normalizeSha256Hex(manifest.package_sha256)) {
    return { ok: false, reason: "Manifest defines split package parts without a valid package SHA-256." };
  }

  const sigRaw = manifest.signature || "";
  if (options.allowUnsignedDev && (!sigRaw || /^notsigned$/i.test(sigRaw))) {
    return { ok: true };
  }

  const sigBytes = decodeSignatureBytes(sigRaw);
  if (!sigBytes) {
    return { ok: false, reason: "Update rejected: missing or unsigned Ed25519 manifest signature." };
  }

  try {
    const pubKeyHex = (
      options.publicKeyHex ||
      process.env.MOODM_UPDATER_PUBLIC_KEY ||
      DEFAULT_UPDATER_PUBLIC_KEY_SPKI_HEX
    ).trim();
    const publicKey = crypto.createPublicKey({
      key: Buffer.from(pubKeyHex, "hex"),
      format: "der",
      type: "spki",
    });
    const payload = buildCanonicalManifestPayload(manifest);
    const verified = crypto.verify(null, payload, publicKey, sigBytes);
    if (!verified) {
      return { ok: false, reason: "Update rejected: Ed25519 manifest signature verification failed." };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: "Update rejected: invalid updater public key or signature format." };
  }
}
