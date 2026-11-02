import { describe, it, expect } from "vitest";
import { scrubText, sanitizeReviewHtml, normalizePageContent, normalizeYoutubeContent, pageContentUsable, marketplaceLang, sourceBlock, pagePrompt } from "./content";

describe("güvenli mod temizliği", () => {
  it("fiyat ve üstünlük cümlelerini atar, diğerlerini korur", () => {
    expect(scrubText("Kahveyi sıcak tutuyor. Şu an 1.299 TL'ye satılıyor! Temizliği kolay.")).toBe("Kahveyi sıcak tutuyor. Temizliği kolay.");
    expect(scrubText("It brews fast. This is the cheapest option. Only $49.99 today.")).toBe("It brews fast.");
    expect(scrubText("Ücretsiz kargo ile gelir.")).toBe("");
    expect(scrubText("Capacity is 1.3 litres.")).toBe("Capacity is 1.3 litres.");
  });
  it("HTML: izinli etiketler, öznitelik yok, script yok, fiyatlı paragraf atılır", () => {
    const h = sanitizeReviewHtml('<h2 id="x">Tasarım</h2><p class="a">Sade bir gövde.</p><script>alert(1)</script><p>Fiyatı 999 TL.</p><a href="http://x">link</a><ul><li>Hızlı</li><li>€20 indirim</li></ul><img src=x>');
    expect(h).toBe("<h2>Tasarım</h2><p>Sade bir gövde.</p>link<ul><li>Hızlı</li></ul>");
  });
  it("öznitelik/olay işleyici atlatma biçimleri temizlenir", () => {
    const h = sanitizeReviewHtml('<p>ok <img/src=x onerror=alert(1)> text</p><svg/onload=alert(2)><p onclick="x()">a</p><a href="javascript:alert(3)">b</a>');
    expect(h).not.toMatch(/onerror|onload|onclick|javascript:|<img|<svg/i);
    expect(h).toBe("<p>ok text</p><p>a</p>b");
  });
});

describe("normalizePageContent", () => {
  it("şemaya zorlar, tonu düzeltir, boşları atar", () => {
    const c = normalizePageContent({
      name: "  Philips Café Gaia  ", seoTitle: "Philips Café Gaia incelemesi", metaDescription: "Sade filtre kahve makinesi.", verdict: "Günlük kullanım için iyi. En ucuz seçenek.",
      bestFor: ["Ofisler", "", "Ofisler"], highlights: [{ title: "Lezzet", tone: "harika", text: "Aromalı." }, { title: "", text: "x" }],
      pros: ["Sıcak tutar", "Kolay temizlik"], cons: ["Zamanlayıcı yok"], reviewHtml: "<p>" + "a".repeat(500) + "</p>",
      faq: [{ q: "Garanti?", a: "Üretici garantisi vardır." }, { q: "Cevapsız" }],
    });
    expect(c.name).toBe("Philips Café Gaia");
    expect(c.verdict).toBe("Günlük kullanım için iyi.");
    expect(c.bestFor).toEqual(["Ofisler"]);
    expect(c.highlights).toEqual([{ title: "Lezzet", tone: "mixed", text: "Aromalı." }]);
    expect(c.faq).toHaveLength(1);
    expect(pageContentUsable(c)).toBe(true);
    expect(pageContentUsable(normalizePageContent({}))).toBe(false);
  });
});

describe("normalizeYoutubeContent", () => {
  it("bölüm zamanı biçimi, senaryo, açıklama satırları korunur", () => {
    const y = normalizeYoutubeContent({
      title: "Philips Café Gaia — dürüst inceleme", description: "Bu bağlantı ortaklık bağlantısıdır.\nhttps://amzn.to/x\n\nÖzet.",
      tags: ["kahve", "kahve"], chapters: [{ time: "0:00", title: "Giriş" }, { time: "sonra", title: "x" }],
      script: [{ section: "Hook", voiceover: "Merhaba!", onScreen: "Café Gaia", visual: "ana görsel" }, { section: "x", voiceover: "" }],
    });
    expect(y.description).toBe("Bu bağlantı ortaklık bağlantısıdır.\nhttps://amzn.to/x\n\nÖzet.");
    expect(y.tags).toEqual(["kahve"]);
    expect(y.chapters).toEqual([{ time: "0:00", title: "Giriş" }]);
    expect(y.script).toHaveLength(1);
  });
});

describe("kaynak + istem", () => {
  it("pazaryeri dili", () => {
    expect(marketplaceLang("amazon.de")).toBe("de");
    expect(marketplaceLang("amazon.com")).toBe("en");
    expect(marketplaceLang("amazon.com.mx")).toBe("es");
  });
  it("yalnız seçili yorumlar, AI özeti, kurallar ve dil", () => {
    const src = {
      product: { title: "X", marketplace: "amazon.de", features: ["f1"], specs: [{ name: "Renk", value: "Siyah" }], description: "d", categoryPath: ["A", "B"], rawBrand: "Philips",
        reviewInsights: { summary: "Müşteriler beğeniyor.", aspects: [{ label: "Lezzet", sentiment: "positive", mentions: 10, positive: 9, percent: 50, summary: "İyi.", snippets: [], images: [] }] } },
      brandName: null,
      reviews: [{ rating: "5", title: "Süper", body: "Harika", isSelected: true }, { rating: "1", title: "Kötü", body: "Gizli", isSelected: false }],
    };
    const b = sourceBlock(src as never);
    expect(b).toContain("Süper. Harika");
    expect(b).not.toContain("Gizli");
    expect(b).toContain('ASPECT "Lezzet"');
    expect(b).toContain("CATEGORY: A > B");
    const p = pagePrompt(src as never, "de");
    expect(p.system).toContain("German");
    expect(p.system).toContain("No prices");
    expect(p.user).toContain('"reviewHtml"');
  });
});
