import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/features/player", () => ({ usePlayerStore: { getState: () => ({}) }, playerRuntime: null }));
import { useAuthStore } from "./authStore";
import { getAuthSession, setAuthSession } from "@/shared/api";

describe("Moodm accounts", () => {
  const account = vi.fn();
  beforeEach(() => {
    account.mockReset();
    Object.defineProperty(window, "moodmElectron", { value: { moodmAccount: account }, configurable: true });
    useAuthStore.setState({ status: "initializing", user: null });
  });
  it("restores only a verified Moodm session and discards the reference app session", async () => {
    setAuthSession({ accessToken: "old", refreshToken: "old", accessTokenExpiresAt: "", user: { id: "other" } });
    account.mockResolvedValue({ ok: true, status: 200, user: { id: "moodm-user" } });
    await useAuthStore.getState().initialize();
    expect(getAuthSession()).toBeNull();
    expect(useAuthStore.getState().user?.id).toBe("moodm-user");
    expect(account).toHaveBeenCalledWith({ action: "session" });
  });
  it("sends login only to the Moodm account bridge", async () => {
    account.mockResolvedValue({ ok: true, status: 200, user: { id: "existing" } });
    await useAuthStore.getState().login("test@example.com", "123456");
    expect(account).toHaveBeenCalledWith({ action: "login", email: "test@example.com", password: "123456", remember: true });
    expect(useAuthStore.getState().user?.id).toBe("existing");
    expect(getAuthSession()).toBeNull();
  });
  it("does not authenticate a rejected login", async () => {
    account.mockResolvedValue({ ok: false, status: 401, code: "INVALID_CREDENTIALS" });
    await expect(useAuthStore.getState().login("test@example.com", "bad")).rejects.toMatchObject({ status: 401 });
    expect(useAuthStore.getState().status).not.toBe("authenticated");
  });
  it("passes the remember-session choice to the secure account bridge", async () => {
    account.mockResolvedValue({ ok: true, status: 200, user: { id: "existing" } });
    await useAuthStore.getState().login("test@example.com", "123456", false);
    expect(account).toHaveBeenCalledWith({ action: "login", email: "test@example.com", password: "123456", remember: false });
  });
  it("keeps local history available without pretending an offline account is signed in", async () => {
    account.mockResolvedValue({ ok: false, status: 0 });
    await useAuthStore.getState().initialize();
    expect(useAuthStore.getState()).toMatchObject({ status: "local", user: null });
  });
  it("does not restore an account when Moodm rejects its saved session", async () => {
    account.mockResolvedValue({ ok: true, status: 200, user: null });
    await useAuthStore.getState().initialize();
    expect(useAuthStore.getState()).toMatchObject({ status: "anonymous", user: null });
  });
});
