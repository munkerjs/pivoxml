import { describe, it, expect } from "vitest";
import { affiliateDigest, affiliatePages, wpLocale, themeLang } from "./storeKit";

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
  it("yerel ayar ve tema dili", () => {
    expect(wpLocale("de")).toBe("de_DE");
    expect(wpLocale("xx")).toBe("en_US");
    expect(themeLang("tr")).toBe("tr");
    expect(themeLang("de")).toBe("en");
  });
});
