import { describe, expect, it, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  decryptStoredAccountToken,
  loadStoredAccounts,
  recordAccountLogin,
  removeStoredAccount,
  revokeStoredAccountToken,
  validateDesktopPassword,
  type SafeStorageCipher,
} from "./account-storage";

const mockCipher: SafeStorageCipher = {
  isEncryptionAvailable: () => true,
  encryptString: (plain: string) => Buffer.from(`enc:${plain}`, "utf8"),
  decryptString: (buf: Buffer) => {
    const s = buf.toString("utf8");
    if (!s.startsWith("enc:")) throw new Error("invalid");
    return s.slice(4);
  },
};

describe("account-storage security", () => {
  const tmpFiles: string[] = [];
  const makeTmpFile = () => {
    const f = path.join(os.tmpdir(), `moodm-acct-test-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
    tmpFiles.push(f);
    return f;
  };

  afterEach(() => {
    for (const f of tmpFiles.splice(0)) {
      try {
        fs.rmSync(f, { force: true });
      } catch {}
    }
  });

  it("never stores encryptedToken when remember=false and strips any prior token", () => {
    const file = makeTmpFile();
    recordAccountLogin(file, { id: "u1", email: "a@moodm.app", username: "a" }, "secret-tok-1", true, mockCipher);
    expect(loadStoredAccounts(file)[0].encryptedToken).toBeDefined();

    // Now log in with remember=false -> old encryptedToken must be erased.
    recordAccountLogin(file, { id: "u1", email: "a@moodm.app", username: "a" }, "secret-tok-2", false, mockCipher);
    const after = loadStoredAccounts(file);
    expect(after).toHaveLength(1);
    expect(after[0].encryptedToken).toBeUndefined();
    expect(decryptStoredAccountToken(after[0], mockCipher)).toBeNull();
  });

  it("revokes saved session token on explicit logout while keeping non-secret switcher metadata", () => {
    const file = makeTmpFile();
    recordAccountLogin(file, { id: "u1", email: "a@moodm.app", username: "alice" }, "tok-a", true, mockCipher);
    revokeStoredAccountToken(file, { id: "u1" });
    const list = loadStoredAccounts(file);
    expect(list).toHaveLength(1);
    expect(list[0].email).toBe("a@moodm.app");
    expect(list[0].encryptedToken).toBeUndefined();
  });

  it("removes deleted account completely from registry", () => {
    const file = makeTmpFile();
    recordAccountLogin(file, { id: "u1", email: "a@moodm.app", username: "a" }, "tok-a", true, mockCipher);
    recordAccountLogin(file, { id: "u2", email: "b@moodm.app", username: "b" }, "tok-b", true, mockCipher);
    removeStoredAccount(file, "u1");
    const list = loadStoredAccounts(file);
    expect(list.map((a) => a.id)).toEqual(["u2"]);
  });

  it("rejects whitespace-only, trivial, and email-matching passwords", () => {
    expect(validateDesktopPassword("short")).not.toBeNull();
    expect(validateDesktopPassword("        ")).not.toBeNull();
    expect(validateDesktopPassword("12345678")).not.toBeNull();
    expect(validateDesktopPassword("alice123", "alice123@moodm.app")).not.toBeNull();
    expect(validateDesktopPassword("StrongKey#2026", "alice@moodm.app")).toBeNull();
  });
});
