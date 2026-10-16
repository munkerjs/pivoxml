import { describe, expect, it } from "vitest";
import { THEME_V2_DEFAULT, contrast, sanitizeThemeV2, strongOn, brightOn, themeV2Css, themeV2Vars } from "./themeV2";

describe("themeV2", () => {
  it("sanitize: geçersiz renk/değerleri varsayılana çeker, <style> kırılmasını engeller", () => {
    const t = sanitizeThemeV2({ accent: "red;}body{x:y", radius: 99, font: "comic", ctaMode: "neutral", mode: "dark" });
    expect(t.accent).toBe(THEME_V2_DEFAULT.accent);
    expect(t.radius).toBe(14);
    expect(t.font).toBe("inter");
    expect(t.ctaMode).toBe("neutral");
    expect(t.mode).toBe("dark");
    expect(sanitizeThemeV2(null)).toEqual(THEME_V2_DEFAULT);
  });
  it("buton zemini beyaz metinle en az 4.5:1", () => {
    for (const c of ["#ff7a1a", "#facc15", "#22c55e", "#ffffff"]) expect(contrast(strongOn(c), "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(brightOn("#18181b"), "#121214")).toBeGreaterThanOrEqual(4.5);
  });
  it("varsayılan tema mevcut v2 değerlerini korur", () => {
    const v = themeV2Vars(THEME_V2_DEFAULT, "light");
    expect(v["--brand"]).toBe("#ff7a1a");
    expect(v["--topbar"]).toBe("#0f1b2d");
    expect(v["--sidebar"]).toBe("#eff6ff");
    expect(v["--canvas"]).toBe("#f3f4f6");
    expect(v["--radius"]).toBe("6px");
  });
  it("css hem açık hem koyu seçiciyi üretir", () => {
    const css = themeV2Css(THEME_V2_DEFAULT);
    expect(css).toContain(':root[data-ui="v2"]:has([data-shell="v2"]){');
    expect(css).toContain(':root.dark[data-ui="v2"]');
    expect(css).not.toContain("undefined");
  });
});
