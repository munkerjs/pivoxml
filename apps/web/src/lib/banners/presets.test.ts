import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import { BANNER_PRESETS } from "./presets";
import { sanitizeBannerSettings, sanitizeCopy } from "./catalog";

describe("hazır banner şablonları", () => {
  it("benzersiz id + örnek görsel dosyası var", () => {
    expect(new Set(BANNER_PRESETS.map((p) => p.id)).size).toBe(BANNER_PRESETS.length);
    for (const p of BANNER_PRESETS) expect(existsSync(path.join(__dirname, "../../../public/banner-presets", `${p.id}.jpg`)), p.id).toBe(true);
  });
  it("tasarım dili ve örnek metin temizlemeden kayıpsız geçer", () => {
    for (const p of BANNER_PRESETS) {
      const s = sanitizeBannerSettings(p);
      expect(s.palette, p.id).toHaveLength(p.palette.length);
      expect(s.styleGuide.length, p.id).toBeGreaterThan(20);
      const c = sanitizeCopy(p.sample);
      expect(c.features.map((f) => f.icon), p.id).toEqual(p.sample.features.map((f) => f.icon));
    }
  });
});
