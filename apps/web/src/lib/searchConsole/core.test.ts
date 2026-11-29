import { describe, expect, it } from "vitest";
import { hostOf, normalizeCountry, pageRegexFor, propertyCovers, suggestProperty, syncWindows } from "./core";

describe("search console core", () => {
  it("host + mülk kapsamı", () => {
    expect(hostOf("https://www.Ornek.com/a")).toBe("ornek.com");
    expect(propertyCovers("sc-domain:ornek.com", "https://www.ornek.com")).toBe(true);
    expect(propertyCovers("sc-domain:ornek.com", "https://magaza.ornek.com")).toBe(true);
    expect(propertyCovers("sc-domain:ornek.com", "https://baskaornek.com")).toBe(false);
    expect(propertyCovers("https://www.ornek.com/", "https://ornek.com")).toBe(true);
    expect(propertyCovers("https://www.diger.com/", "https://ornek.com")).toBe(false);
  });
  it("öneri alan adı mülkünü tercih eder", () => {
    expect(suggestProperty("https://ornek.com", ["https://www.ornek.com/", "sc-domain:ornek.com", "sc-domain:x.com"])).toBe("sc-domain:ornek.com");
    expect(suggestProperty("https://ornek.com", ["https://www.ornek.com/"])).toBe("https://www.ornek.com/");
    expect(suggestProperty("https://ornek.com", ["sc-domain:x.com"])).toBeNull();
  });
  it("alan adı mülkünde sayfa süzgeci", () => {
    const re = new RegExp(pageRegexFor("sc-domain:ornek.com", "https://www.ornek.com")!);
    expect(re.test("https://ornek.com/urun/a")).toBe(true);
    expect(re.test("https://www.ornek.com/")).toBe(true);
    expect(re.test("https://blog.ornek.com/a")).toBe(false);
    expect(pageRegexFor("https://www.ornek.com/", "https://ornek.com")).toBeNull();
  });
  it("pencereler: ilk eşitleme 90 gün, sonra kaldığı yerden", () => {
    const w = syncWindows(null, "2026-11-26", 100);
    expect(w[0].start).toBe("2026-08-29");
    expect(w.at(-1)!.end).toBe("2026-11-26");
    expect(w.every((x) => x.start <= x.end)).toBe(true);
    expect(syncWindows("2026-11-20", "2026-11-26", 5)).toEqual([{ start: "2026-11-21", end: "2026-11-26" }]);
    expect(syncWindows("2026-11-26", "2026-11-26", 5)).toEqual([]);
    expect(syncWindows(null, "2026-11-26", 2)).toHaveLength(2);
  });
  it("ülke", () => {
    expect(normalizeCountry("TUR")).toBe("tur");
    expect(normalizeCountry("all")).toBe("all");
    expect(normalizeCountry("türkiye")).toBe("tur");
  });
});
