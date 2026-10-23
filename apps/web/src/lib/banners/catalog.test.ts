import { describe, it, expect } from "vitest";
import { bannerRatio, safeArea, buildBannerPrompt, sanitizeBannerSettings, sanitizeCopy, effectiveStyles, DEFAULT_BANNER_SETTINGS } from "./catalog";

describe("banner katalog", () => {
  it("oran: hedefe en yakın", () => {
    expect(bannerRatio(1920, 1080)).toBe("16:9");
    expect(bannerRatio(1920, 800)).toBe("21:9");
    expect(bannerRatio(1080, 1350)).toBe("4:5");
    expect(bannerRatio(1080, 1920)).toBe("9:16");
  });
  it("ayar temizleme: geçersiz renk/referans atılır, model varsayılana düşer", () => {
    const s = sanitizeBannerSettings({ references: ["/uploads/a.png", "javascript:x", "https://x.com/b.png"], palette: [{ name: "Lacivert", hex: "#0f1b4d" }, { hex: "red" }], modelId: "yok" });
    expect(s.references).toEqual(["/uploads/a.png", "https://x.com/b.png"]);
    expect(s.palette).toEqual([{ name: "Lacivert", hex: "#0F1B4D" }]);
    expect(s.modelId).toBe(DEFAULT_BANNER_SETTINGS.modelId);
  });
  it("metin: ikon listede yoksa check, en fazla 4 özellik", () => {
    const c = sanitizeCopy({ features: [{ label: "A", icon: "uzay" }, { label: "B", icon: "Shield" }, { label: "" }, { label: "C" }, { label: "D" }, { label: "E" }] });
    expect(c.features.map((f) => f.icon)).toEqual(["check", "shield", "check", "check"]);
    expect(c.features).toHaveLength(4);
  });
  it("istem: görsel sırası, yalnız açık bileşenler, Türkçe metin birebir", () => {
    const settings = sanitizeBannerSettings({ components: { tagline: false, brandLogo: true } });
    const p = buildBannerPrompt({
      siteName: "faksfotokopi.com", width: 1920, height: 1080, settings, refCount: 2, hasLogo: true,
      copy: sanitizeCopy({ eyebrow: "KESİNTİSİZ PERFORMANS", title: "Orijinal", titleAccent: "Kartuş ve Tonerler", subtitle: "Daha net baskılar", tagline: "gizli", features: [{ label: "Orijinal Kalite", icon: "shield" }] }),
      products: [{ name: "HP 47" }, { name: "Canon 46" }], direction: "on a desk",
    });
    expect(p).toContain("images 1–2 are style references");
    expect(p).toContain("logo from image 3");
    expect(p).toContain("images 4–5 are photos of the real products");
    expect(p).toContain('"KESİNTİSİZ PERFORMANS"');
    expect(p).toContain('"Kartuş ve Tonerler"');
    expect(p).not.toContain("gizli");
    expect(p).toContain("Scene for this banner: on a desk");
  });
  it("ayrı-dil modu: her dil kendi referansı + alanlarıyla, bileşenler ortak", () => {
    const s = sanitizeBannerSettings({
      styleMode: "separate", rules: "Kişi yok", components: { tagline: true },
      styles: [{ name: "Kırmızı", references: ["/uploads/a.png", "/uploads/x.png"], palette: [{ name: "Ana", hex: "#ff0000" }] }, { references: ["/uploads/b.png"], styleGuide: "koyu" }],
    });
    const st = effectiveStyles(s);
    expect(st.map((x) => x.name)).toEqual(["Kırmızı", "Tasarım dili 2"]);
    expect(st[0].settings.references).toEqual(["/uploads/a.png"]);
    expect(st[0].settings.palette[0].hex).toBe("#FF0000");
    expect(st[1].settings.styleGuide).toBe("koyu");
    expect(st[1].settings.rules).toBe("Kişi yok");
    expect(st[1].settings.components.tagline).toBe(true);
  });
  it("seri modu: tek dil = şablon", () => {
    const s = sanitizeBannerSettings({ references: ["/uploads/a.png"], styles: [{ references: ["/uploads/b.png"] }] });
    expect(effectiveStyles(s)).toHaveLength(1);
    expect(effectiveStyles(s)[0].settings.references).toEqual(["/uploads/a.png"]);
  });
  it("güvenli alan: şerit ölçüde dikey kırpma bandı, 16:9'da yok", () => {
    expect(safeArea(1920, 1080)).toBeNull();
    expect(safeArea(1920, 600)).toEqual({ pct: 72, axis: "height" });
    expect(safeArea(1200, 400)).toEqual({ pct: 77, axis: "height" });
    const p = buildBannerPrompt({ width: 1920, height: 600, settings: sanitizeBannerSettings({}), copy: sanitizeCopy({ title: "A" }), products: [], refCount: 0, hasLogo: false });
    expect(p).toContain("central 72% of the image height");
  });
});
