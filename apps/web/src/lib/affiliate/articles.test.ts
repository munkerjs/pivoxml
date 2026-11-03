import { describe, it, expect } from "vitest";
import {
  articlePrompt, normalizeArticleContent, articleContentUsable, renderArticleHtml, articleSlug, missingOnSite, multiSourceLimits,
  NEW_CONTENT_TYPES, defaultLabels,
} from "./articles";
import { normalizeStyle, styleBlock, pagePrompt, youtubePrompt, sourceBlock, type ContentSource } from "./content";

const src = (title: string, extra: Partial<ContentSource["product"]> = {}): ContentSource => ({
  product: {
    title, marketplace: "amazon.com.tr", features: ["A4 laminasyon", "4 dakikada ısınır"], specs: [{ name: "Laminasyon genişliği", value: "A4" }],
    description: "Üretici açıklaması ".repeat(200), reviewInsights: null, categoryPath: ["Ofis", "Laminasyon"], rawBrand: "Fellowes", ...extra,
  },
  brandName: "Fellowes",
  reviews: Array.from({ length: 30 }, (_, i) => ({ rating: "5.0", title: `Yorum ${i}`, body: "Çok iyi ".repeat(100), isSelected: true })),
});
const ids = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"];

describe("içerik türleri", () => {
  it("ürün sayısı sınırları", () => {
    const m = Object.fromEntries(NEW_CONTENT_TYPES.map((t) => [t.key, t]));
    expect([m.compare.min, m.compare.max]).toEqual([2, 6]);
    expect(m.roundup.min).toBe(3);
    expect(m.review.multi).toBe(false);
    expect(m.guide.multi).toBe(true);
  });
});

describe("üslup (ton / uzunluk / yönlendirme)", () => {
  it("bilinmeyenleri atar, yönlendirmeyi kırpar", () => {
    expect(normalizeStyle({ tone: "kızgın", length: "dev", guidance: "  Kısa paragraflar\u0007 kullan  " })).toEqual({ guidance: "Kısa paragraflar  kullan" });
    expect(normalizeStyle({ tone: "friendly", length: "long", guidance: "x".repeat(2000) }).guidance).toHaveLength(1000);
    expect(normalizeStyle(null)).toEqual({});
  });
  it("istemde ton + editör notu; kurallar her zaman üstün", () => {
    expect(styleBlock(undefined)).toBe("");
    const b = styleBlock({ tone: "friendly", guidance: "Öğrencilere hitap et" });
    expect(b).toContain("TONE OF VOICE: warm");
    expect(b).toContain("HARD RULES, which always win");
    expect(b).toContain("Öğrencilere hitap et");
  });
  it("sayfa / video istemi uzunluğa göre değişir, üslupsuz istem eskisiyle aynı", () => {
    const s = src("Fellowes Lamineo");
    expect(pagePrompt(s, "tr").user).toContain("700-1100 words");
    expect(pagePrompt(s, "tr", { length: "long" }).user).toContain("1300-1800 words");
    expect(pagePrompt(s, "tr").user).not.toContain("TONE OF VOICE");
    expect(youtubePrompt(s, "tr", "https://x", "bildirim", { length: "short" }).user).toContain("about 2-3 minutes");
  });
  it("kaynak sınırları: çok ürünlüde ürün başına daha az yorum", () => {
    const full = sourceBlock(src("A"));
    const small = sourceBlock(src("A"), multiSourceLimits(8));
    expect((full.match(/\[5\.0★\]/g) ?? []).length).toBe(20);
    expect((small.match(/\[5\.0★\]/g) ?? []).length).toBe(3);
    expect(small.length).toBeLessThan(full.length / 3);
  });
});

describe("çok ürünlü istem", () => {
  it("P1..Pn başvuruları, tür tarifi, kurallar", () => {
    const p = articlePrompt("compare", [src("Lamineo"), src("Saturn")], "tr", { topic: "laminasyon makinesi", tone: "expert" });
    expect(p.system).toContain("HARD RULES");
    expect(p.system).toContain("P1, P2");
    expect(p.user).toContain("=== P1 ===");
    expect(p.user).toContain("=== P2 ===");
    expect(p.user).toContain("COMPARISON");
    expect(p.user).toContain('"criteria"');
    expect(p.user).toContain("TONE OF VOICE: expert");
    const r = articlePrompt("roundup", [src("A"), src("B"), src("C")], "en", { topic: "laminators", year: 2026 });
    expect(r.user).toContain("2026");
    expect(r.user).toContain("NEVER claim any product is objectively the best");
    expect(r.user).toContain('"comparison": null');
    expect(articlePrompt("guide", [src("A")], "de").user).toContain("BUYING GUIDE");
  });
});

describe("normalizeArticleContent (güvenli mod)", () => {
  const raw = {
    title: "Lamineo mu Saturn mu?", seoTitle: "Lamineo vs Saturn", metaDescription: "İki laminasyon makinesinin karşılaştırması. Şimdi 999 TL!",
    slug: "Lamineo mu Saturn mu?", intro: "<h2>Giriş</h2><p>İki model.</p><script>x()</script><p>En ucuz olanı bu.</p>",
    items: [
      { ref: "P2", heading: "Saturn 3i", label: "Yoğun kullanım", summary: "Hızlı ısınır. Sadece $49 değerinde.", pros: ["Hızlı", "Hızlı", "A3"], cons: ["Büyük"] },
      { ref: "P1", heading: "Lamineo", label: "Ev için", summary: "Kompakt.", pros: ["Küçük"], cons: [] },
      { ref: "P2", heading: "tekrar", summary: "atılır" },
      { ref: "P9", heading: "yok", summary: "atılır" },
      { productId: ids[2], heading: "Elle eklenen", summary: "Elle." },
    ],
    comparison: { criteria: ["Boyut", "Isınma"], rows: [{ ref: "P1", values: ["A4"] }, { ref: "p2", values: ["A3", "1 dk", "fazla"] }, { ref: "P7", values: ["x", "y"] }] },
    bodyHtml: '<h2 onclick="x">Ek</h2><p>Bilgi.</p><img src=x onerror=alert(1)>',
    verdict: "Ev için Lamineo, ofis için Saturn. En iyi fiyat burada.",
    faq: [{ q: "Hangisi hızlı?", a: "Saturn." }, { q: "" , a: "x" }],
    labels: { table: "Tablo", pros: "" },
  };
  const c = normalizeArticleContent(raw, "compare", ids, "tr");
  it("ref → ürün id, tekrar/bilinmeyen atılır, elle productId kabul", () => {
    expect(c.items.map((i) => i.productId)).toEqual([ids[1], ids[0], ids[2]]);
    expect(c.items[0].pros).toEqual(["Hızlı", "A3"]);
  });
  it("fiyat / üstünlük cümleleri atılır, HTML temiz", () => {
    expect(c.metaDescription).toBe("İki laminasyon makinesinin karşılaştırması.");
    expect(c.items[0].summary).toBe("Hızlı ısınır.");
    expect(c.verdict).toBe("Ev için Lamineo, ofis için Saturn.");
    expect(c.intro).not.toMatch(/<h2|script|En ucuz/);
    expect(c.intro).toContain("<p>İki model.</p>");
    expect(c.bodyHtml).toBe("<h2>Ek</h2><p>Bilgi.</p>");
    expect(c.slug).toBe("lamineo-mu-saturn-mu");
  });
  it("tablo: değer sayısı ölçüte eşitlenir, bilinmeyen satır atılır", () => {
    expect(c.comparison).toEqual({ criteria: ["Boyut", "Isınma"], rows: [{ productId: ids[0], values: ["A4", "—"] }, { productId: ids[1], values: ["A3", "1 dk"] }] });
  });
  it("etiketler: AI'ınki ya da dil varsayılanı", () => {
    expect(c.labels.table).toBe("Tablo");
    expect(c.labels.pros).toBe(defaultLabels("tr").pros);
    expect(normalizeArticleContent({}, "guide", ids, "ja").labels.faq).toBe(defaultLabels("en").faq);
  });
  it("yeterlilik denetimi", () => {
    expect(articleContentUsable(c, "compare", 3)).toBeNull();
    expect(articleContentUsable({ ...c, comparison: null }, "compare", 3)).toMatch(/tablo/i);
    expect(articleContentUsable(normalizeArticleContent({ title: "x", verdict: "y" }, "guide", ids, "tr"), "guide", 1)).toMatch(/Ürün|Rehber/);
    expect(articleContentUsable(normalizeArticleContent({}, "roundup", ids, "tr"), "roundup", 3)).toMatch(/Başlık/);
  });
  it("slug Türkçe karakterleri sadeleştirir", () => {
    expect(articleSlug("2026'nın En İyi 5 Laminasyon Makinesi")).toBe("2026-nin-en-iyi-5-laminasyon-makinesi");
  });
});

describe("renderArticleHtml", () => {
  const c = normalizeArticleContent({
    title: "T", intro: "<p>Giriş</p>", verdict: "Karar.",
    items: [{ ref: "P1", heading: "A <b>", label: "Ev", summary: "Özet A", pros: ["Artı"], cons: ["Eksi"] }, { ref: "P2", heading: "B", summary: "Özet B" }, { ref: "P3", heading: "C", summary: "Özet C" }],
    comparison: { criteria: ["Boyut"], rows: [{ ref: "P1", values: ["A4"] }, { ref: "P2", values: ["A3"] }] },
    faq: [{ q: "S?", a: "C." }],
  }, "compare", ids, "tr");
  const names = { [ids[0]]: "Ürün A", [ids[1]]: "Ürün B & co", [ids[2]]: "Ürün C" };
  it("kısa kodlar yalnız sitede yayındaki ürünler için; tema tablosu ≥2 ürün", () => {
    const h = renderArticleHtml(c, "compare", { wooIds: { [ids[0]]: 101, [ids[1]]: 202 }, names, disclosure: "Bir Amazon ortağı olarak…" });
    expect(h).toContain('[pa_product id="101"]');
    expect(h).toContain('[pa_product id="202"]');
    expect(h).toContain('[pa_compare ids="101,202"]');
    expect(h).not.toContain("[pa_product id=\"undefined\"]");
    expect(h.startsWith('<p class="pa-disclosure"><em>Bir Amazon ortağı olarak…</em></p>')).toBe(true);
    expect(h).toContain("<th>Ürün B &amp; co</th>");
    expect(h).toContain("<h2>A &lt;b&gt;</h2>");
    expect(h).toContain("<h2>Sonuç: hangisini seçmeli?</h2>");
    expect(h).toContain("<h3>S?</h3><p>C.</p>");
  });
  it("tek ürün yayında → tema tablosu yok; liste numaralı", () => {
    const h = renderArticleHtml(c, "roundup", { wooIds: { [ids[0]]: 101 }, names });
    expect(h).not.toContain("[pa_compare");
    expect(h).toContain("<h3>1. A &lt;b&gt;</h3>");
    expect(h).toContain("<h3>3. C</h3>");
  });
  it("önizleme: kısa kod yerine yer tutucu + eksik uyarısı", () => {
    const h = renderArticleHtml(c, "compare", { wooIds: { [ids[0]]: 101 }, names, preview: true });
    expect(h).not.toContain("[pa_product id=");
    expect(h).toContain("bu sitede yayında değil");
    expect(missingOnSite(ids, { [ids[0]]: 1 })).toEqual([ids[1], ids[2]]);
  });
});
