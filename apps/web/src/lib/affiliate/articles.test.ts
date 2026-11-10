import { describe, it, expect } from "vitest";
import {
  articlePrompt, normalizeArticleContent, articleContentUsable, renderArticleHtml, articleSlug, missingOnSite, multiSourceLimits,
  NEW_CONTENT_TYPES, defaultLabels, isArticleKind, articleWordCount, articleYoutubePrompt, ARTICLE_KIND_LABEL, stockImageOf, ideogramPrompts,
} from "./articles";
import { normalizeStyle, styleBlock, pagePrompt, youtubePrompt, sourceBlock, type ContentSource } from "./content";
import {
  normalizeArticleSettings, defaultArticleSettings, settingsPromptBlock, countWords, wordFit, wordRange, maxTokensForWords, timeoutForWords,
  settingsSummary,
} from "./articleSettings";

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
    // "En iyi X" listesinde karşılaştırma tablosu varsayılan açık; kapatılınca null istenir.
    expect(r.user).toContain('"criteria"');
    const off = articlePrompt("roundup", [src("A"), src("B"), src("C")], "en", { include: { comparisonTable: false } as never });
    expect(off.user).toContain('"comparison": null');
    expect(articlePrompt("guide", [src("A")], "de").user).toContain("BUYING GUIDE");
    expect(articlePrompt("guide", [src("A")], "de").user).toContain('"comparison": null');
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

// ── 2026-11-04: blog-öncelikli türler + ayrıntılı ayarlar + video ───────────────────────────────

describe("yeni türler", () => {
  it("blog türleri yazı (post), ürün sayfası/YouTube ürün başına", () => {
    const m = Object.fromEntries(NEW_CONTENT_TYPES.map((t) => [t.key, t]));
    expect(m.review.output).toBe("post");
    expect(m.review.multi).toBe(false);
    expect([m.versus.min, m.versus.max]).toEqual([2, 2]);
    expect(m.alternatives.min).toBe(2);
    expect(m.howto.output).toBe("post");
    expect(m.faq.output).toBe("post");
    expect(m.page.output).toBe("page");
    expect(m.youtube.output).toBe("youtube");
    for (const k of ["review", "compare", "versus", "roundup", "alternatives", "guide", "howto", "faq"]) {
      expect(isArticleKind(k)).toBe(true);
      expect(ARTICLE_KIND_LABEL[k]).toBeTruthy();
    }
    expect(isArticleKind("page")).toBe(false);
    expect(isArticleKind("youtube")).toBe(false);
  });
});

describe("ayarlar (articleSettings)", () => {
  it("bilinmeyen değerler varsayılana düşer, sınırlar uygulanır", () => {
    const s = normalizeArticleSettings({
      tone: "kızgın", words: 99999, audience: "uzaylılar", pov: "you_formal", headings: "h4", sections: 40, faqCount: 50,
      keywords: "A4 laminasyon, a4 LAMINASYON, ofis, , x".split(","), sites: ["yok", "11111111-1111-4111-8111-111111111111"],
      guidance: "Kısa\u0007 yaz", publishStatus: "publish", include: { faq: false, summary: "evet" },
    }, "review");
    expect(s.tone).toBe("neutral");
    expect(s.words).toBe(5000);
    expect(s.audience).toBe("general");
    expect(s.pov).toBe("you_formal");
    expect(s.headings).toBe("h2h3");
    expect(s.sections).toBe(12);
    expect(s.faqCount).toBe(12);
    expect(s.keywords).toEqual(["A4 laminasyon", "ofis", "x"]);
    expect(s.sites).toEqual(["11111111-1111-4111-8111-111111111111"]);
    expect(s.guidance).toBe("Kısa  yaz");
    expect(s.publishStatus).toBe("publish");
    expect(s.include.faq).toBe(false);
    expect(s.include.summary).toBe(true); // boolean değil → varsayılan
    expect(normalizeArticleSettings({ faqCount: 18 }, "faq").faqCount).toBe(18);
    expect(normalizeArticleSettings({ words: 10 }).words).toBe(300);
  });
  it("eski kayıt (length) kelime hedefine çevrilir; sections 0 = otomatik", () => {
    expect(normalizeArticleSettings({ length: "long", tone: "expert", topic: " laminasyon " }, "compare")).toMatchObject({ words: 2200, tone: "expert", topic: "laminasyon", sections: 0 });
    expect(normalizeArticleSettings({}, "faq").words).toBe(defaultArticleSettings("faq").words);
    expect(defaultArticleSettings("versus").titleStyle).toBe("versus");
    expect(defaultArticleSettings("review").include.comparisonTable).toBe(false);
  });
  it("kelime sayımı / uyum / bütçe", () => {
    expect(countWords("<h2>Başlık</h2><p>Bir iki — üç. 4 &amp; beş</p>")).toBe(6);
    expect(countWords("")).toBe(0);
    expect(wordRange(1000)).toEqual([850, 1150]);
    expect(wordFit(700, 1000)).toBe("short");
    expect(wordFit(1000, 1000)).toBe("ok");
    expect(wordFit(1400, 1000)).toBe("long");
    expect(maxTokensForWords(300, "en")).toBe(6000);
    expect(maxTokensForWords(5000, "tr")).toBe(16000);
    expect(maxTokensForWords(1500, "tr")).toBeGreaterThan(maxTokensForWords(1500, "en"));
    expect(timeoutForWords(300)).toBe(90_000);
    expect(timeoutForWords(5000)).toBe(240_000);
  });
  it("istem satırları: hedef kelime, kapalı bölümler boş istenir, SEO, başlık derinliği, güvenli mod", () => {
    const s = normalizeArticleSettings({
      words: 2000, focusKeyword: "laminasyon makinesi", keywords: ["A4"], seoMeta: false, headings: "h2", sections: 6, cta: "none", pov: "we",
      include: { summary: false, prosCons: false, faq: true, whoFor: false, verdict: true }, faqCount: 7, guidance: "Fiyat yaz",
    }, "review");
    const b = settingsPromptBlock(s, "review", 1);
    expect(b).toContain("about 2000 words");
    expect(b).toContain("1700-2300");
    expect(b).toContain('"laminasyon makinesi"');
    expect(b).not.toContain("meta description"); // seoMeta kapalı
    expect(b).toContain('Return "seoTitle" and "metaDescription" as empty strings.');
    expect(b).toContain("only <h2>");
    expect(b).toContain("about 6 <h2> sections");
    expect(b).toContain('"summary": return [].');
    expect(b).toContain("pros/cons: return []");
    expect(b).toContain('"faq": exactly 7 items.');
    expect(b).toContain('"whoFor": {"for": [], "notFor": []}');
    expect(b).toContain('"cta": return "".');
    expect(b).toContain('"comparison": null.');
    expect(b).toContain("never claim hands-on testing");
    expect(b).toContain("HARD RULES, which always win");
    expect(settingsPromptBlock(defaultArticleSettings("compare"), "compare", 3)).toContain('"comparison": required');
    expect(settingsSummary(s)).toContain("2.000 kelime");
  });
  it("yazı istemi ayarları ve kurallarını taşır (tekli inceleme / nasıl yapılır / X vs Y)", () => {
    const r = articlePrompt("review", [src("Saturn 3i")], "tr", { words: 1500, focusKeyword: "laminasyon" });
    expect(r.system).toContain("HARD RULES");
    expect(r.system).toContain("never mention prices");
    expect(r.user).toContain("single-product REVIEW");
    expect(r.user).toContain("about 1500 words");
    expect(r.user).toContain('"laminasyon"');
    expect(articlePrompt("howto", [src("A")], "tr", { topic: "belge lamine etme" }).user).toContain("HOW-TO");
    expect(articlePrompt("howto", [src("A")], "tr").user).toContain('"title": "step title"');
    expect(articlePrompt("versus", [src("A"), src("B")], "en").user).toContain('"X vs Y"');
    expect(articlePrompt("alternatives", [src("A"), src("B"), src("C")], "en").user).toContain("ALTERNATIVES TO P1");
    expect(articlePrompt("faq", [src("A")], "en").user).toContain("FREQUENTLY ASKED QUESTIONS");
  });
});

describe("yazı içeriği: yeni alanlar + kelime sayısı + YouTube", () => {
  const raw = {
    title: "Saturn 3i incelemesi", summary: ["Hızlı ısınır", "Hızlı ısınır", "Şimdi 999 TL indirimde"], intro: "<p>Giriş metni.</p>",
    items: [{ ref: "P1", heading: "Saturn 3i", summary: "Ofis için uygun.", pros: ["Hızlı"], cons: ["Büyük"] }],
    steps: [{ title: "Isıtın", text: "Makineyi açın." }, { title: "", text: "atılır" }, { title: "Yerleştirin", text: "En ucuz film bu. Belgeyi koyun." }],
    bodyHtml: "<h2>Tasarım</h2><h3>Gövde</h3><p>" + "Sağlam gövde. ".repeat(60) + "</p>",
    whoFor: { for: ["Küçük ofisler"], notFor: ["A3 isteyenler", "Fiyatı $49 olan arayanlar."] },
    verdict: "Küçük ofis için iyi.", cta: "Güncel ayrıntılara satıcı sayfasından bakabilirsiniz. Sadece bugün 10 € indirim!",
    faq: [{ q: "Kaç mikron?", a: "125 mikrona kadar." }],
    youtube: { title: "Saturn 3i", script: [{ section: "Hook", voiceover: "Merhaba." }] },
  };
  const c = normalizeArticleContent(raw, "review", [ids[0]], "tr");
  it("özet / adımlar / kimler için / CTA güvenli modda", () => {
    expect(c.summary).toEqual(["Hızlı ısınır"]);
    expect(c.steps).toEqual([{ title: "Isıtın", text: "Makineyi açın." }, { title: "Yerleştirin", text: "Belgeyi koyun." }]);
    expect(c.whoFor).toEqual({ for: ["Küçük ofisler"], notFor: ["A3 isteyenler"] });
    expect(c.cta).toBe("Güncel ayrıntılara satıcı sayfasından bakabilirsiniz.");
    expect(c.youtube?.title).toBe("Saturn 3i");
    expect(normalizeArticleContent({ ...raw, youtube: { title: "x", script: [] } }, "review", [ids[0]], "tr").youtube).toBeNull();
  });
  it("kelime sayısı okurun gördüğü metinden", () => {
    expect(c.wordCount).toBe(articleWordCount(c));
    expect(c.wordCount).toBeGreaterThan(120);
    expect(normalizeArticleContent({}, "guide", ids, "tr").wordCount).toBe(0);
  });
  it("yeterlilik: yeni türler", () => {
    expect(articleContentUsable(c, "review", 1)).toBeNull();
    expect(articleContentUsable({ ...c, bodyHtml: "<p>kısa</p>" }, "review", 1)).toMatch(/kısa/);
    expect(articleContentUsable({ ...c, steps: [] }, "howto", 1)).toMatch(/Adım/);
    expect(articleContentUsable({ ...c, faq: [] }, "faq", 1)).toMatch(/Soru/);
    const noVerdict = { ...c, verdict: "" };
    expect(articleContentUsable(noVerdict, "review", 1)).toMatch(/Sonuç/);
    expect(articleContentUsable(noVerdict, "review", 1, normalizeArticleSettings({ include: { verdict: false } }, "review"))).toBeNull();
  });
  it("YouTube istemi: yazıdan, bildirim + bağlantı + kurallar", () => {
    const p = articleYoutubePrompt(c, "review", { [ids[0]]: "Fellowes Saturn 3i" }, "tr", "https://amzn.to/x", "Bir Amazon ortağı olarak…", "short");
    expect(p.system).toContain("HARD RULES");
    expect(p.user).toContain("Fellowes Saturn 3i");
    expect(p.user).toContain("https://amzn.to/x");
    expect(p.user).toContain("Bir Amazon ortağı olarak");
    expect(p.user).toContain("about 2-3 minutes");
  });
});

describe("renderArticleHtml: ayarlar, özellik tablosu, iç bağlantı, video", () => {
  const c = normalizeArticleContent({
    title: "T", summary: ["A", "B"], intro: "<p>Giriş</p>", verdict: "Karar.", cta: "Ayrıntılara satıcı sayfasından bakın.",
    items: [{ ref: "P1", heading: "Saturn", summary: "Özet", pros: ["Artı"], cons: ["Eksi"] }],
    bodyHtml: "<h2>Bölüm</h2><h3>Alt</h3><p>Metin</p>", whoFor: { for: ["Ofis"], notFor: ["A3"] },
    faq: [{ q: "S?", a: "C." }],
  }, "review", [ids[0]], "tr");
  const base = { wooIds: { [ids[0]]: 101 }, names: { [ids[0]]: "Saturn" } };
  it("tekli inceleme düzeni: özet kutusu → giriş → ürün kutusu → gövde → artı/eksi → özellikler → kimler için → karar → CTA → SSS", () => {
    const h = renderArticleHtml(c, "review", { ...base, specs: { [ids[0]]: [{ name: "Genişlik", value: "A4" }, { name: "Fiyat", value: "999 TL" }] } });
    const order = ['class="pa-summary"', "<p>Giriş</p>", '[pa_product id="101"]', "<h2>Bölüm</h2>", "<h2>Artılar / Eksiler</h2>", "<h2>Teknik özellikler</h2>", "<h2>Kimler için uygun?</h2>", "<h2>Sonuç: hangisini seçmeli?</h2>", 'class="pa-cta"', "<h2>Sık sorulan sorular</h2>"];
    const pos = order.map((x) => h.indexOf(x));
    expect(pos.every((p) => p >= 0)).toBe(true);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
    expect(h).toContain("<tr><th>Genişlik</th><td>A4</td></tr>");
    expect(h).not.toContain("999 TL"); // fiyat içeren özellik değeri atılır
  });
  it("kapalı bölümler ve yalnız H2", () => {
    const s = normalizeArticleSettings({ headings: "h2", cta: "none", productBoxes: "none", include: { summary: false, whoFor: false, specsTable: false, prosCons: false } }, "review");
    const h = renderArticleHtml(c, "review", { ...base, settings: s, specs: { [ids[0]]: [{ name: "Genişlik", value: "A4" }] } });
    expect(h).not.toContain("pa-summary");
    expect(h).not.toContain("[pa_product");
    expect(h).not.toContain("<h3>");
    expect(h).toContain("<h2>Alt</h2>");
    expect(h).toContain("<p><strong>S?</strong></p>");
    expect(h).not.toContain("pa-cta");
    expect(h).not.toContain("Kimler için");
    expect(h).not.toContain("Teknik özellikler");
    expect(h).not.toContain("Artılar");
  });
  it("ürün kutuları sonda topluca", () => {
    const s = normalizeArticleSettings({ productBoxes: "end" }, "review");
    const h = renderArticleHtml(c, "review", { ...base, settings: s });
    expect(h.indexOf('[pa_product id="101"]')).toBeGreaterThan(h.indexOf("Kimler için"));
  });
  it("iç bağlantılar yalnız https, kaçışlı; video en altta", () => {
    const h = renderArticleHtml(c, "review", {
      ...base,
      related: [{ title: "Diğer <yazı>", url: "https://site.com/a?x=1&y=2" }, { title: "Kötü", url: "javascript:alert(1)" }, { title: "HTTP", url: "http://site.com/b" }],
      video: { url: "https://site.com/wp-content/uploads/v.mp4", poster: "https://app.x/p.jpg", title: "Tanıtım" },
    });
    expect(h).toContain('<a href="https://site.com/a?x=1&amp;y=2">Diğer &lt;yazı&gt;</a>');
    expect(h).not.toContain("javascript:");
    expect(h).not.toContain("http://site.com/b");
    expect(h).toMatch(/<h2>Video<\/h2>\n<figure class="wp-block-video pa-video"><video controls preload="none" playsinline src="https:\/\/site\.com\/wp-content\/uploads\/v\.mp4" poster="https:\/\/app\.x\/p\.jpg"><\/video><figcaption>Tanıtım<\/figcaption><\/figure>$/);
    // Uygulamanın göreli yolu yalnız önizlemede; sitede https şart.
    expect(renderArticleHtml(c, "review", { ...base, video: { url: "/uploads/videos/v-abc.mp4" } })).not.toContain("<video");
    expect(renderArticleHtml(c, "review", { ...base, preview: true, video: { url: "/uploads/videos/v-abc.mp4" } })).toContain('src="/uploads/videos/v-abc.mp4"');
    expect(renderArticleHtml(c, "review", { ...base, video: { url: 'https://x.com/a.mp4" onerror="x' } })).not.toContain("onerror");
  });
  it("SSS yazısı: sorular gövdeden hemen sonra; nasıl yapılır: adımlar numaralı", () => {
    const f = normalizeArticleContent({ title: "SSS", intro: "<p>G</p>", faq: [{ q: "A?", a: "B." }], items: [{ ref: "P1", heading: "Ürün", summary: "Ö" }] }, "faq", [ids[0]], "tr");
    const h = renderArticleHtml(f, "faq", base);
    expect(h.indexOf("<h2>Sık sorulan sorular</h2>")).toBeLessThan(h.indexOf("<h2>Öne çıkan ürünler</h2>"));
    expect((h.match(/Sık sorulan sorular/g) ?? []).length).toBe(1);
    const t = normalizeArticleContent({ title: "Nasıl", steps: [{ title: "Aç", text: "Düğmeye basın." }] }, "howto", [ids[0]], "tr");
    expect(renderArticleHtml(t, "howto", base)).toContain("<h2>Adım adım</h2>\n<ol><li><strong>Aç</strong> — Düğmeye basın.</li></ol>");
  });
});

describe("DIY proje yazısı", () => {
  const raw = {
    title: "Basket shelf", intro: "<p>Make it.</p>", bodyHtml: "<p>Wear gloves.</p>", verdict: "Done.", materials: ["Basket", "Drill"], heroQuery: "basket shelf",
    steps: [
      { title: "Cut", text: "Cut the board.", imageQuery: "cut wood", image: { url: "https://images.pexels.com/p/1.jpg", credit: "Ann", creditUrl: "https://www.pexels.com/@ann" } },
      { title: "Drill", text: "Drill two holes.", image: { url: "https://evil.example/x.jpg" } },
      { title: "Hang", text: "Hang it up." },
    ],
  };
  it("yalnız Pexels görselini kabul eder", () => {
    const c = normalizeArticleContent(raw, "project", ["a"], "en");
    expect(c.steps[0].image?.credit).toBe("Ann");
    expect(c.steps[1].image).toBeUndefined();
    expect(stockImageOf({ url: "javascript:alert(1)" })).toBeNull();
  });
  it("adım ve malzeme eksikse kullanılamaz", () => {
    const c = normalizeArticleContent({ ...raw, materials: [] }, "project", ["a"], "en");
    expect(articleContentUsable(c, "project", 1, normalizeArticleSettings({}, "project"))).toMatch(/Malzeme/);
  });
  it("malzeme listesi, numaralı adımlar ve görsel kaynağı yazıda çıkar", () => {
    const c = normalizeArticleContent(raw, "project", ["a"], "en");
    const html = renderArticleHtml(c, "project", { wooIds: {}, names: {}, disclosure: "", settings: normalizeArticleSettings({ productBoxes: "none" }, "project"), specs: {}, related: [], video: null });
    expect(html).toContain("Tools and materials");
    expect(html).toContain("1. Cut");
    expect(html).toContain("images.pexels.com/p/1.jpg");
    expect(html).toContain("/ Pexels");
  });
  it("panelin ürettiği görsel kabul edilir, kaynak satırı yerine AI notu çıkar", () => {
    const url = "/uploads/studio/11111111-1111-1111-1111-111111111111/abcdefabcdefabcdefabcdef.jpg";
    expect(stockImageOf({ url })?.ai).toBe(true);
    expect(stockImageOf({ url: "/uploads/videos/x.jpg" })).toBeNull();
    const c = normalizeArticleContent({ ...raw, steps: [{ title: "Cut", text: "Cut it.", image: { url } }, ...raw.steps.slice(1)] }, "project", ["a"], "en");
    const html = renderArticleHtml(c, "project", { wooIds: {}, names: {}, disclosure: "", settings: normalizeArticleSettings({}, "project"), specs: {}, related: [], video: null });
    expect(html).toContain("AI-generated");
    expect(html.split("/ Pexels").length).toBe(1);
  });
  it("Ideogram istemleri aynı sahneyi ve adım sırasını taşır", () => {
    const p = ideogramPrompts({ title: "Shelf", scene: "oak shelf in white room", heroQuery: "shelf", steps: [{ title: "A", text: "a", imagePrompt: "cutting oak" }, { title: "B", text: "b" }] });
    expect(p.steps[0]).toContain("Step 1 of 2");
    expect(p.steps[0]).toContain("cutting oak");
    expect(p.steps[1]).toContain("oak shelf in white room");
    expect(p.hero).toContain("finished project");
  });
  it("Ideogram istemi yazıdaki ürünün görünüşünü taşır, 'markasız eşya' demez", () => {
    const look = "a compact orange cordless drill with a black grip and battery";
    const p = ideogramPrompts({ title: "Shelf", scene: "s", heroQuery: "h", productLook: look, steps: [{ title: "A", text: "a" }] });
    expect(p.hero).toContain(look);
    expect(p.steps[0]).toContain(look);
    expect(p.steps[0]).not.toContain("unbranded");
    expect(normalizeArticleContent({ ...raw, productLook: look }, "project", ["a"], "en").productLook).toBe(look);
  });
  it("adım başlığındaki hazır numara atılır (yazıda 1. 1. çıkmasın)", () => {
    const c = normalizeArticleContent({ ...raw, steps: [{ title: "1. Cut", text: "x" }, { title: "Step 2: Drill", text: "y" }, { title: "3) Hang", text: "z" }] }, "project", ["a"], "en");
    expect(c.steps.map((st) => st.title)).toEqual(["Cut", "Drill", "Hang"]);
  });
});
