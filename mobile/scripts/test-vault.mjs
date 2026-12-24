import assert from "node:assert/strict";
import {
  VAULT_ENVELOPE_MAGIC,
  decryptVaultPayload,
  encryptVaultPayload,
  getRandomBytes,
  sha256Hex,
} from "../src/vault-crypto.ts";

const key = getRandomBytes(32);
const wrongKey = getRandomBytes(32);

const samplePayload = JSON.stringify({
  t: "Secreto Nocturno",
  a: "Artista de Prueba",
  au: "https://cdn.example.com/private/track.mp3",
  l: { plainLyrics: "Linea secreta uno" },
});

const envelope = encryptVaultPayload(samplePayload, key);

// 1. Plaintext must never appear in ciphertext/envelope
const rawBytesText = Buffer.from(envelope, "base64").toString("utf8");
assert.ok(rawBytesText.startsWith(VAULT_ENVELOPE_MAGIC), "Header magic must be present");
assert.ok(!envelope.includes("Secreto Nocturno"), "Base64 envelope must not leak title");
assert.ok(!rawBytesText.includes("Artista de Prueba"), "Raw envelope must not leak artist");
assert.ok(!rawBytesText.includes("private/track.mp3"), "Raw envelope must not leak audio URL");

// 2. Round-trip with correct key succeeds
const decrypted = decryptVaultPayload(envelope, key);
assert.equal(decrypted, samplePayload);

// 3. Wrong key must be rejected by GCM authentication tag
assert.throws(() => decryptVaultPayload(envelope, wrongKey));

// 4. Single-bit tampering must be rejected by GCM authentication tag
const tamperedBytes = Buffer.from(envelope, "base64");
tamperedBytes[tamperedBytes.length - 1] ^= 0x01;
assert.throws(() => decryptVaultPayload(tamperedBytes.toString("base64"), key));

// 5. Truncated envelope must fail
assert.throws(() => decryptVaultPayload("short", key));

// 6. Cryptographic SHA-256 digest
const digest = await sha256Hex(envelope);
assert.equal(digest.length, 64);

console.log("6 verificaciones de cifrado AES-256-GCM de la bóveda móvil correctas.");
