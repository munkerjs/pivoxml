import { describe, expect, it } from "vitest";
import { buildPageMetaPrompt, buildTermContentPrompt, cleanDescription, parsePageMeta, parseTermContent } from "./content";
import { DIGEST } from "./fixtures";

describe("terim içeriği", () => {
  it("istem kategori yolunu, markaları ve örnek ürünleri içerir", () => {
    const { system, user } = buildTermContentPrompt("category", ["C1", "C9"], DIGEST, { niche: "fidan", storeName: "Fidan Evi" });
    expect(system).toContain("| Fidan Evi");
    expect(user).toContain("C1 | Bahçe › Ağaçlar | 2 ürün | markalar: Acme, Beta | örnek ürünler: Ürün a1; Ürün a2");
    expect(user).not.toContain("C9");
    const b = buildTermContentPrompt("brand", ["B2"], DIGEST, { niche: "fidan", storeName: "Fidan Evi" });
    expect(b.user).toContain("B2 | Beta | 1 ürün | kategoriler: Ağaçlar");
    expect(b.system).toContain("marka adına konuşma");
  });
  it("yanıt doğrulanır: bilinmeyen/yinelenen ref atılır, HTML temizlenir, uzunluk kırpılır, riskli ifade uyarılır", () => {
    const raw = JSON.stringify({ items: [
      { ref: "C1", description: "<h2>Başlık</h2><p class='x'>Ağaçlar <b>güzel</b> <strong>en ucuz</strong></p><script>x</script>", seoTitle: "Ağaçlar | Fidan Evi", seoDesc: "a".repeat(300), focus: "ağaç" },
      { ref: "C1", description: "<p>tekrar</p>" }, { ref: "C9", description: "<p>yok</p>" },
    ] });
    const { items, warnings } = parseTermContent(raw, ["C1", "C2"]);
    expect(items).toHaveLength(1);
    expect(items[0].description).toBe("Başlık<p>Ağaçlar güzel <strong>en ucuz</strong></p>");
    expect(items[0].seoDesc.length).toBe(170);
    expect(warnings.map((w) => w.why).join()).toContain("en ucuz");
  });
  it("cleanDescription liste etiketlerini korur", () => {
    expect(cleanDescription("<ul data-x='1'><li>a</li></ul><img src=x>")).toBe("<ul><li>a</li></ul>");
  });
});

describe("sayfa meta", () => {
  it("istem + doğrulama; ana sayfa boş slug", () => {
    const { user } = buildPageMetaPrompt([{ slug: "", title: "Fidan Evi" }, { slug: "iletisim", title: "İletişim" }], { niche: "fidan", storeName: "Fidan Evi" });
    expect(user).toContain("(ana sayfa) | Fidan Evi");
    const raw = JSON.stringify({ pages: [{ slug: "(ana sayfa)", seoTitle: "Fidan Evi — Fidan", seoDesc: "Fidanlar" }, { slug: "yok", seoTitle: "x" }, { slug: "iletisim", seoTitle: "İletişim | Fidan Evi", seoDesc: "Bize ulaşın" }] });
    expect(parsePageMeta(raw, ["", "iletisim"]).pages).toEqual([
      { slug: "", seoTitle: "Fidan Evi — Fidan", seoDesc: "Fidanlar" },
      { slug: "iletisim", seoTitle: "İletişim | Fidan Evi", seoDesc: "Bize ulaşın" },
    ]);
  });
});
