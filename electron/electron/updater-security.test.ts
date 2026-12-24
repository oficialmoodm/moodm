import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  buildCanonicalManifestPayload,
  isSafeArtifactFilename,
  isStrictHttpsUrl,
  verifyManifestAuthenticity,
  verifySha256Match,
} from "./updater-security.js";

describe("updater-security", () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const pubSpkiHex = publicKey.export({ format: "der", type: "spki" }).toString("hex");

  const baseManifest = {
    version: "15.1.0",
    installer: "Moodm-v15.1.0-Windows.exe",
    installer_sha256: "A".repeat(64),
    package_sha256: "B".repeat(64),
    package_bytes: 123456,
    parts: 2,
    release_date: "2026-11-14T00:00:00Z",
  };

  it("rejects NotSigned or tampered manifests by default", () => {
    const unsigned = verifyManifestAuthenticity({ ...baseManifest, signature: "NotSigned" }, { publicKeyHex: pubSpkiHex });
    expect(unsigned.ok).toBe(false);

    const payload = buildCanonicalManifestPayload(baseManifest);
    const sig = crypto.sign(null, payload, privateKey).toString("base64");

    expect(
      verifyManifestAuthenticity({ ...baseManifest, signature: sig }, { publicKeyHex: pubSpkiHex }).ok,
    ).toBe(true);

    const tampered = verifyManifestAuthenticity(
      { ...baseManifest, installer_sha256: "C".repeat(64), signature: sig },
      { publicKeyHex: pubSpkiHex },
    );
    expect(tampered.ok).toBe(false);
  });

  it("blocks path traversal installer filenames, missing SHA-256, and non-HTTPS URLs", () => {
    expect(isSafeArtifactFilename("Moodm-v15.1.0-Windows.exe")).toBe(true);
    expect(isSafeArtifactFilename("../evil.exe")).toBe(false);
    expect(isSafeArtifactFilename("..\\evil.exe")).toBe(false);
    expect(isStrictHttpsUrl("https://moodm.app/downloads/release-10.json")).toBe(true);
    expect(isStrictHttpsUrl("http://moodm.app/downloads/release-10.json")).toBe(false);
    expect(verifySha256Match("a".repeat(64), "A".repeat(64))).toBe(true);
    expect(verifySha256Match("a".repeat(64), undefined)).toBe(false);
  });
});
