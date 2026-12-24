import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  canonicalizeExistingPath,
  isAllowedExternalUrl,
  isPathInsideBaseDirs,
  resolveSafeOpenTarget,
} from "./ipc-security.js";

describe("Electron IPC Security Helpers", () => {
  let tmpRoot = "";
  let allowedDir = "";
  let outsideDir = "";
  let allowedFile = "";
  let outsideFile = "";

  beforeAll(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "moodm-ipc-sec-"));
    allowedDir = path.join(tmpRoot, "downloads");
    outsideDir = path.join(tmpRoot, "outside");
    fs.mkdirSync(allowedDir, { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });
    allowedFile = path.join(allowedDir, "export.json");
    outsideFile = path.join(outsideDir, "secret.txt");
    fs.writeFileSync(allowedFile, "{}", "utf8");
    fs.writeFileSync(outsideFile, "top-secret", "utf8");
  });

  afterAll(() => {
    try {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    } catch {}
  });

  it("allows only strict https URLs on allowlisted domains for external shell opening", () => {
    expect(isAllowedExternalUrl("https://moodm.app/legal")).toBe(true);
    expect(isAllowedExternalUrl("https://open.spotify.com/track/123")).toBe(true);
    expect(isAllowedExternalUrl("https://t.me/MoodmOficial")).toBe(true);
    expect(isAllowedExternalUrl("https://evil.example/phish")).toBe(false);
    expect(isAllowedExternalUrl("https://user:pass@moodm.app/legal")).toBe(false);
    expect(isAllowedExternalUrl("http://moodm.app/legal")).toBe(false);
    expect(isAllowedExternalUrl("file:///C:/Windows/System32/calc.exe")).toBe(false);
    expect(isAllowedExternalUrl("javascript:alert(1)")).toBe(false);
    expect(isAllowedExternalUrl("ms-msdt:/id")).toBe(false);
    expect(isAllowedExternalUrl("")).toBe(false);
  });

  it("enforces canonical containment and blocks path traversal", () => {
    expect(isPathInsideBaseDirs(allowedFile, [allowedDir])).toBe(true);
    expect(isPathInsideBaseDirs(outsideFile, [allowedDir])).toBe(false);
    const traversal = path.join(allowedDir, "..", "outside", "secret.txt");
    expect(isPathInsideBaseDirs(traversal, [allowedDir])).toBe(false);
    expect(canonicalizeExistingPath("file\0.txt")).toBeNull();
  });

  it("rejects arbitrary custom paths when opening folders via shell", () => {
    expect(resolveSafeOpenTarget(outsideFile, null, [allowedDir])).toBeNull();
    expect(resolveSafeOpenTarget(allowedFile, null, [allowedDir])).toBe(
      fs.realpathSync(allowedFile),
    );
    // Explicitly recorded last export file is permitted even if saved outside downloads via SaveDialog
    expect(resolveSafeOpenTarget(outsideFile, outsideFile, [allowedDir])).toBe(
      fs.realpathSync(outsideFile),
    );
  });
});
