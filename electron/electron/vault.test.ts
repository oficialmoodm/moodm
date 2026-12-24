import { describe, it, expect } from "vitest";
import crypto from "node:crypto";
import {
  packVaultContainerWithKey,
  unpackVaultFullWithKeys,
  unpackVaultMetadataWithKeys,
  type VaultContainerMeta,
} from "./vault-codec.js";

describe("Desktop Vault Codec (AES-256-GCM + gzip)", () => {
  const key = crypto.randomBytes(32);
  const wrongKey = crypto.randomBytes(32);
  const sampleAudio = Buffer.from("ID3-MOCK-AUDIO-PAYLOAD-WITH-REPEATED-BYTES-000011112222");
  const sampleMeta: VaultContainerMeta = {
    id: "track-vault-1",
    title: "Cifrado Real",
    artist: "Moodm Studio",
    album: "Test Suite",
    durationMs: 184000,
    savedAt: "2026-11-14T00:00:00.000Z",
    lyrics: { plainLyrics: "Verso protegido" },
    audioMime: "audio/mpeg",
  };

  it("encrypts metadata and audio so plaintext never appears in the .moodm container", () => {
    const packed = packVaultContainerWithKey(sampleMeta, sampleAudio, key);
    expect(packed.subarray(0, 7).toString("utf8")).toBe("MDMPKG1");
    expect(packed.includes(Buffer.from("Cifrado Real"))).toBe(false);
    expect(packed.includes(Buffer.from("MOCK-AUDIO-PAYLOAD"))).toBe(false);

    const meta = unpackVaultMetadataWithKeys(packed, [key]);
    expect(meta.title).toBe("Cifrado Real");

    const full = unpackVaultFullWithKeys(packed, [key]);
    expect(full.audio.equals(sampleAudio)).toBe(true);
  });

  it("rejects wrong keys and tampered ciphertext/auth tags", () => {
    const packed = packVaultContainerWithKey(sampleMeta, sampleAudio, key);
    expect(() => unpackVaultFullWithKeys(packed, [wrongKey])).toThrow();

    const tampered = Buffer.from(packed);
    tampered[tampered.length - 1] ^= 0xff;
    expect(() => unpackVaultFullWithKeys(tampered, [key])).toThrow();
  });

  it("rejects absurd metadata lengths before allocation", () => {
    const bogus = Buffer.alloc(64);
    Buffer.from("MDMPKG1").copy(bogus, 0);
    bogus.writeUInt32BE(0x7fffffff, 7);
    expect(() => unpackVaultMetadataWithKeys(bogus, [key])).toThrow();
  });
});
