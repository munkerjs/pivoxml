import { describe, it, expect } from "vitest";
import { affiliateDigest, affiliatePages, affiliateThemePackage, wpLocale, themeLang, AF_PRESETS } from "./storeKit";

describe("affiliate mağaza kurucu", () => {
  it("seçili ürün kategorileri + ataları → ağaç ve C# özet", () => {
    const cats = [
      { id: "a", parentId: null, name: "Mutfak", count: 0 },
      { id: "b", parentId: "a", name: "Fritözler", count: 3 },
      { id: "c", parentId: null, name: "Ofis", count: 5 },
    ];
    const { tree, digest } = affiliateDigest(cats, new Set(["b"]));
    expect(tree.nodes).toEqual([{ key: "a", name: "Mutfak" }, { key: "b", name: "Fritözler", parentKey: "a" }]);
    expect(digest.categories.map((c) => [c.ref, c.name, c.parentRef, c.path])).toEqual([["C1", "Mutfak", null, "Mutfak"], ["C2", "Fritözler", "C1", "Mutfak > Fritözler"]]);
  });
  it("sayfalar: dil, kaçış, zorunlu ortaklık bildirimi", () => {
    const ctx = { siteName: "Kahve <Rehberi>", siteUrl: "https://x.com", operatorName: "Ali", email: "a@x.com", date: "3 Kasım 2026" };
    const tr = affiliatePages("tr", ctx);
    expect(tr.map((p) => p.slug)).toEqual(["hakkimizda", "iletisim", "ortaklik-bildirimi", "gizlilik-politikasi", "cerez-politikasi"]);
    expect(tr.find((p) => p.slug === "ortaklik-bildirimi")!.content).toContain("Bir Amazon ortağı olarak uygun alışverişlerden kazanç sağlıyoruz.");
    expect(tr[0].content).toContain("Kahve &lt;Rehberi&gt;");
    const en = affiliatePages("de", ctx);
    expect(en.find((p) => p.slug === "affiliate-disclosure")!.content).toContain("As an Amazon Associate we earn from qualifying purchases.");
    expect(tr.filter((p) => p.legal)).toHaveLength(3);
  });
  it("tema paketi: ayarlar, menüler, ana sayfa/blog sayfası", () => {
    const pkg = affiliateThemePackage(
      { lang: "tr", storeName: " Kahve Rehberi ", tagline: "Dürüst incelemeler", preset: "grid", colors: { primary: "#112233", secondary: "kırmızı" } },
      {
        categories: [{ slug: "mutfak", count: 3, top: true }, { slug: "fritoz", count: 9, top: false }, { slug: "ofis", count: 5, top: true }, { slug: "", count: 99, top: true }],
        pages: [{ slug: "hakkimizda", title: "Hakkımızda" }, { slug: "gizlilik-politikasi", title: "Gizlilik", legal: true }],
      },
    );
    expect(pkg.settings).toMatchObject({ lang: "tr", "home.layout": "grid", "home.hero_title": "Kahve Rehberi", "tokens.primary": "#112233", "disclosure.amazon": true });
    expect(pkg.settings).not.toHaveProperty("tokens.accent"); // geçersiz renk gönderilmez (tema reddederdi)
    expect(pkg.menus.primary).toEqual([{ type: "cat", slug: "ofis" }, { type: "cat", slug: "mutfak" }, { type: "blog", title: "Blog" }]);
    expect(pkg.menus.footer.map((m) => "slug" in m && m.slug)).toEqual(["hakkimizda", "gizlilik-politikasi"]);
    expect(pkg.front.home.slug).toBe("ana-sayfa");
    const en = affiliateThemePackage({ lang: "de", storeName: "X", tagline: "", preset: "market" }, { categories: [], pages: [] });
    expect(en.settings.lang).toBe("en");
    expect(en.settings["home.layout"]).toBe("editorial"); // eski (Pivomart) şablon kimliği → varsayılan düzen
    expect(en.front.home.slug).toBe("home");
    expect(AF_PRESETS.map((p) => p.id)).toEqual(["editorial", "grid", "compact"]);
  });
  it("yerel ayar ve tema dili", () => {
    expect(wpLocale("de")).toBe("de_DE");
    expect(wpLocale("xx")).toBe("en_US");
    expect(themeLang("tr")).toBe("tr");
    expect(themeLang("de")).toBe("en");
  });
});
