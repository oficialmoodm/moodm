import { describe, it, expect, vi } from "vitest";
import { getAuthSession, setAuthSession, getValidAccessToken, refreshAuthSession } from "./auth-session";

describe("legacy reference-service sessions", () => {
  it("cannot be stored, restored or refreshed", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    setAuthSession({ accessToken: "old", refreshToken: "old", accessTokenExpiresAt: "", user: { id: "old" } });
    expect(getAuthSession()).toBeNull();
    expect(await getValidAccessToken()).toBeNull();
    expect(await refreshAuthSession()).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("keeps active sessions in memory only and never auto-registers on refresh failure", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ message: "Unauthorized" }), { status: 401 }),
    );
    const futureIso = new Date(Date.now() + 60_000).toISOString();
    setAuthSession({
      accessToken: "mem-access-token",
      refreshToken: "mem-refresh-token",
      accessTokenExpiresAt: futureIso,
      user: { id: "user-1", email: "user@moodm.app" },
    });
    expect(getAuthSession()?.accessToken).toBe("mem-access-token");
    if (typeof window !== "undefined") {
      expect(window.localStorage.getItem("moodm_catalog_session_v10")).toBeNull();
    }

    const refreshed = await refreshAuthSession();
    expect(refreshed).toBeNull();
    expect(getAuthSession()).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain("/v1/auth/refresh");
    fetchSpy.mockRestore();
  });
});
