import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getStoredLocale, storeLocale, getBrowserLocale } from "./locale";

function createStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => values.delete(key),
    setItem: (key, value) => values.set(key, value),
  };
}

describe("locale", () => {
  beforeEach(() => {
    const storage = createStorage();
    vi.stubGlobal("window", { localStorage: storage, navigator: { language: "en-US", languages: ["en-US"] } });
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("navigator", { language: "en-US", languages: ["en-US"] });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("defaults to en", () => {
    expect(getStoredLocale()).toBe("en");
  });

  it("stores and retrieves all 8 app locales plus legacy locales", () => {
    for (const loc of ["es", "en", "pt", "it", "fr", "de", "ko", "ja", "ru", "uk"] as const) {
      storeLocale(loc);
      expect(getStoredLocale()).toBe(loc);
    }
  });

  it("migrates legacy 'ua' stored value to 'uk'", () => {
    localStorage.setItem("moodm_locale", "ua");
    expect(getStoredLocale()).toBe("uk");
    expect(localStorage.getItem("moodm_locale")).toBe("uk");
  });

  it("falls back to browser locale on invalid stored value", () => {
    localStorage.setItem("moodm_locale", "zz");
    expect(getStoredLocale()).toBe("en");
  });
});

describe("getBrowserLocale", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns ru when navigator.language is ru-RU", () => {
    vi.stubGlobal("window", { navigator: { language: "ru-RU", languages: ["ru-RU", "en-US"] } });
    vi.stubGlobal("navigator", {
      ...navigator,
      language: "ru-RU",
      languages: ["ru-RU", "en-US"],
    });
    expect(getBrowserLocale()).toBe("ru");
    vi.unstubAllGlobals();
  });

  it("returns es when navigator.language is es-ES", () => {
    vi.stubGlobal("window", { navigator: { language: "es-ES", languages: ["es-ES", "en-US"] } });
    vi.stubGlobal("navigator", {
      ...navigator,
      language: "es-ES",
      languages: ["es-ES", "en-US"],
    });
    expect(getBrowserLocale()).toBe("es");
    vi.unstubAllGlobals();
  });

  it("returns uk when navigator.language is uk-UA or ua-UA", () => {
    vi.stubGlobal("window", { navigator: { language: "uk-UA", languages: ["uk-UA", "ru-RU"] } });
    vi.stubGlobal("navigator", {
      ...navigator,
      language: "uk-UA",
      languages: ["uk-UA", "ru-RU"],
    });
    expect(getBrowserLocale()).toBe("uk");
    vi.unstubAllGlobals();
  });

  it("detects pt, it, fr, de, ko, ja from navigator.language", () => {
    const cases: Array<[string, string]> = [
      ["pt-BR", "pt"],
      ["it-IT", "it"],
      ["fr-FR", "fr"],
      ["de-DE", "de"],
      ["ko-KR", "ko"],
      ["ja-JP", "ja"],
    ];
    for (const [tag, expected] of cases) {
      vi.stubGlobal("window", { navigator: { language: tag, languages: [tag] } });
      vi.stubGlobal("navigator", { language: tag, languages: [tag] });
      expect(getBrowserLocale()).toBe(expected);
    }
  });

  it("falls back to es for unknown locales", () => {
    vi.stubGlobal("window", { navigator: { language: "zz-ZZ", languages: ["zz-ZZ"] } });
    vi.stubGlobal("navigator", {
      ...navigator,
      language: "zz-ZZ",
      languages: ["zz-ZZ"],
    });
    expect(getBrowserLocale()).toBe("es");
  });

  it("returns es on server side", () => {
    vi.stubGlobal("window", undefined);
    expect(getBrowserLocale()).toBe("es");
  });
});
