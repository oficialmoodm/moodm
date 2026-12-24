import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "./authStore";

describe("Account Switching functionality", () => {
  const accountMock = vi.fn();

  beforeEach(() => {
    accountMock.mockReset();
    Object.defineProperty(window, "moodmElectron", {
      value: { moodmAccount: accountMock },
      configurable: true,
    });
    useAuthStore.setState({ status: "local", user: null });
  });

  it("retrieves the list of saved accounts from electron bridge", async () => {
    accountMock.mockResolvedValue({
      ok: true,
      status: 200,
      accounts: [
        { id: "acc-1", email: "first@example.com", username: "first", displayName: "First User", lastActive: 1000 },
        { id: "acc-2", email: "second@example.com", username: "second", displayName: "Second User", lastActive: 2000 },
      ],
    });

    const accounts = await useAuthStore.getState().getSavedAccounts();
    expect(accounts).toHaveLength(2);
    expect(accounts[0].username).toBe("first");
    expect(accountMock).toHaveBeenCalledWith({ action: "accounts-list" });
  });

  it("switches to another account seamlessly when session token is valid", async () => {
    accountMock.mockResolvedValue({
      ok: true,
      status: 200,
      user: {
        id: "acc-2",
        email: "second@example.com",
        name: "Second User",
        username: "second",
      },
    });

    const res = await useAuthStore.getState().switchAccount("acc-2");
    expect(res.ok).toBe(true);
    expect(useAuthStore.getState().status).toBe("authenticated");
    expect(useAuthStore.getState().user?.id).toBe("acc-2");
    expect(accountMock).toHaveBeenCalledWith({ action: "switch-account", userId: "acc-2" });
  });

  it("returns requireCredentials when the targeted account requires password input", async () => {
    accountMock.mockResolvedValue({
      ok: false,
      status: 401,
      requireCredentials: true,
      account: {
        id: "acc-3",
        email: "third@example.com",
        username: "third",
      },
    });

    const res = await useAuthStore.getState().switchAccount("acc-3");
    expect(res.ok).toBe(false);
    expect(res.requireCredentials).toBe(true);
    expect(res.account?.email).toBe("third@example.com");
  });

  it("removes a saved account through the bridge", async () => {
    accountMock.mockResolvedValue({ ok: true, status: 200 });
    const success = await useAuthStore.getState().removeSavedAccount("acc-1");
    expect(success).toBe(true);
    expect(accountMock).toHaveBeenCalledWith({ action: "remove-saved-account", userId: "acc-1" });
  });
});
