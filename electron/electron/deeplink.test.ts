import { describe, expect, it } from "vitest";
import { findDeeplinkArg, parseDeeplink } from "./deeplink";

describe("parseDeeplink", () => {
  it("accepts real share targets and PKCE auth callbacks", () => {
    expect(parseDeeplink("moodm://artist?id=UCGtGpOIGHfRu1KYL9pi-mNQ")).toEqual({
      type: "artist",
      id: "UCGtGpOIGHfRu1KYL9pi-mNQ",
    });
    expect(parseDeeplink("moodm://album?id=MPREb_xCxkOKReFZv")).toEqual({
      type: "album",
      id: "MPREb_xCxkOKReFZv",
    });
    expect(
      parseDeeplink("moodm://playlist?id=VLPLD8jNKEyHYB2DHh5vXSI4USLFo29vzUYl"),
    ).toEqual({ type: "playlist", id: "VLPLD8jNKEyHYB2DHh5vXSI4USLFo29vzUYl" });
    expect(parseDeeplink("moodm://track?id=RGdkabupfPI")).toEqual({
      type: "track",
      id: "RGdkabupfPI",
    });
    expect(parseDeeplink("moodm://auth?code=AbCdEfGhIjKlMnOpQrStUvWxYz012345")).toEqual({
      type: "auth",
      code: "AbCdEfGhIjKlMnOpQrStUvWxYz012345",
    });
  });

  it("rejects smuggled urls", () => {
    expect(parseDeeplink("https://evil.com")).toBeNull();
    expect(parseDeeplink("javascript:alert(1)")).toBeNull();
    expect(parseDeeplink("moodm://artist?id=UCaaaaaaaaaaaaaaaaaaaaaa&x=1&y=2")).toEqual({
      type: "artist",
      id: "UCaaaaaaaaaaaaaaaaaaaaaa",
    });
    expect(
      parseDeeplink("moodm://artist?id=UCaaaaaaaaaaaaaaaaaaaaaa&id=UCbbbbbbbbbbbbbbbbbbbbbb"),
    ).toBeNull();
    expect(parseDeeplink("moodm://artist")).toBeNull();
    expect(parseDeeplink("moodm://evil?id=RGdkabupfPI")).toBeNull();
    expect(parseDeeplink("moodm://track?id=RGdkabupfPIextra")).toBeNull();
    expect(parseDeeplink("moodm://artist?id=ABaaaaaaaaaaaaaaaaaaaaaa")).toBeNull();
    expect(parseDeeplink("moodm://artist?id=UCaaa/../../../../etc")).toBeNull();
    expect(parseDeeplink("moodm://auth")).toBeNull();
    expect(parseDeeplink("moodm://auth?code=short")).toBeNull();
    expect(parseDeeplink("moodm://auth?code=AbCdEfGhIjKlMnOpQr&code=DuplicateCode123456")).toBeNull();
    expect(parseDeeplink("not a url")).toBeNull();
  });

  it("finds the deeplink arg anywhere in argv", () => {
    expect(
      findDeeplinkArg(["/usr/bin/moodm", "moodm://track?id=RGdkabupfPI"]),
    ).toBe("moodm://track?id=RGdkabupfPI");
    expect(findDeeplinkArg(["/usr/bin/moodm", "--no-sandbox"])).toBeUndefined();
  });
});
