import { describe, expect, it } from "vitest";
import { stripClaims, textClaims } from "../merchantFacts";
import { applyFixes, buildFixPrompt, collectRisky, parseFixes } from "./merchantFix";

describe("Merchant otomatik düzeltme", () => {
  const plan = {
    preset: "market", tagline: "En ucuz fidanlar burada", about: "<p>%100 orijinal ürünler, 7/24 destek.</p>",
    sections: [{ id: "h", items: [{ c: "promo-banner", p: { title: "Koşulsuz iade", link: { kind: "cat", key: "C1", label: "" } } }] }],
    lists: [{ slug: "en-ucuz", title: "Yeni ürünler", text: "Taze gelenler" }],
  };
  it("riskli metinleri yollarıyla bulur; kimlik alanlarını atlar", () => {
    const r = collectRisky(plan, 2);
    expect(r.map((x) => x.path.join("."))).toEqual(["tagline", "about", "sections.0.items.0.p.title"]);
  });
  it("AI karşılığı uygulanır; hâlâ riskliyse ya da karşılık yoksa kuralla temizlenir", () => {
    const p = structuredClone(plan);
    const items = collectRisky(p, 2);
    const fixes = parseFixes(JSON.stringify({ fixes: [{ i: 0, text: "Uygun fiyatlı fidanlar burada" }, { i: 1, text: "<p>Orijinal ürünler</p>" }, { i: 9, text: "x" }] }), items.length);
    expect(applyFixes(p, items, fixes, 2)).toBe(3);
    expect(p.tagline).toBe("Uygun fiyatlı fidanlar burada");
    expect(p.about).toBe("<p>ürünler</p>");
    expect(p.sections[0].items[0].p.title).toBe("Kolay iade");
    expect(collectRisky(p, 2)).toEqual([]);
  });
  it("kural temizliği riskli ifade bırakmaz; aynı gün kargo 0 günde korunur", () => {
    for (const t of ["En ucuz ve %100 orijinal", "Binlerce mutlu müşteri", "Yetkili satıcı olarak 24 saatte kargo", "Son 2 gün kaçırmayın!", "%50'ye varan indirim"]) {
      expect(textClaims("", stripClaims(t, 2), 2)).toEqual([]);
    }
    expect(stripClaims("Aynı gün kargo", 0)).toBe("Aynı gün kargo");
    expect(stripClaims("Aynı gün kargo", 2)).toBe("Hızlı kargo");
  });
  it("istem metinleri numaralar", () => {
    const { user } = buildFixPrompt(collectRisky(plan, 2), { storeName: "X", niche: "fidan" });
    expect(user.split("\n")[0]).toMatch(/^0\) \[.*en ucuz.*\] En ucuz fidanlar burada$/);
  });
});
