// Çok ürünlü affiliate içeriği — SAF (ağ/db yok; birim testli; istemci önizlemesi de kullanır):
// karşılaştırma (compare, 2-6 ürün) / "en iyi X" listesi (roundup) / satın alma rehberi (guide).
// İstem + çıktı doğrulama + güvenli mod (content.ts'deki kurallar AYNEN: fiyat/indirim/"en ucuz" yok, uydurma özellik yok,
// birebir alıntı yok, sahte deneyim yok) + WordPress yazısı HTML'i (PivoAffiliate kısa kodları: [pa_product id] ürün kutusu,
// [pa_compare ids] ortak teknik özellik tablosu — tema en çok 4 ürün gösterir; id = sitedeki Woo ürün id'si).
import {
  RULES, langName, sourceBlock, scrubText, sanitizeReviewHtml, styleBlock, CONTENT_LANGS,
  type ContentSource, type ContentStyle, type ContentLength, type SourceLimits,
} from "./content";

export type ArticleKind = "compare" | "roundup" | "guide";
/** "Yeni Üret" içerik türleri: review/youtube ürün başına (affiliate_contents), diğerleri tek çok ürünlü yazı (affiliate_articles). */
export type NewContentType = "review" | "compare" | "roundup" | "guide" | "youtube";

export const NEW_CONTENT_TYPES: { key: NewContentType; label: string; desc: string; min: number; max: number; multi: boolean }[] = [
  { key: "review", label: "Tekli tanıtım / inceleme", desc: "Her ürün için ayrı inceleme sayfası içeriği (karar, kimler için, artı/eksi, detaylı inceleme, SSS). Sitede ürün inceleme sayfasına gider.", min: 1, max: 200, multi: false },
  { key: "compare", label: "Karşılaştırma", desc: "2–6 ürünü yan yana koyan yazı: karşılaştırma tablosu, ürün ürün değerlendirme ve “hangisi kime uygun” kararı.", min: 2, max: 6, multi: true },
  { key: "roundup", label: "“En iyi X” listesi", desc: "Ör. “2026'nın en iyi 5 laminasyon makinesi”: kullanım senaryosuna göre seçilmiş ürünler, her biri için kısa değerlendirme.", min: 3, max: 10, multi: true },
  { key: "guide", label: "Satın alma rehberi", desc: "Neye dikkat edilmeli? Ölçütleri anlatan rehber + seçili ürünlerden öneriler.", min: 1, max: 10, multi: true },
  { key: "youtube", label: "YouTube video senaryosu", desc: "Her ürün için başlık, açıklama (ortaklık bildirimi + link), etiketler, bölümler ve seslendirme senaryosu.", min: 1, max: 200, multi: false },
];
export const ARTICLE_KIND_LABEL: Record<string, string> = {
  page: "Tekli inceleme", youtube: "YouTube senaryosu", compare: "Karşılaştırma", roundup: "“En iyi X” listesi", guide: "Satın alma rehberi",
};
export const isArticleKind = (k: unknown): k is ArticleKind => k === "compare" || k === "roundup" || k === "guide";

export interface ArticleOptions extends ContentStyle {
  /** Konu / ürün türü (ör. "laminasyon makinesi"); başlıkta kullanılır. */
  topic?: string;
  /** Yazının yılı (ör. "2026'nın en iyi …"); üretim anında verilir. */
  year?: number;
}

export interface ArticleItem {
  productId: string;
  /** Bölüm başlığı (ürünün temiz adı ya da "X: küçük ofisler için"). */
  heading: string;
  /** Kısa rozet: kime uygun (ör. "Küçük ofisler için"). */
  label: string;
  summary: string;
  pros: string[]; cons: string[];
}
export interface ArticleComparison { criteria: string[]; rows: { productId: string; values: string[] }[] }
/** Yazıdaki bölüm başlıkları (hedef dilde; AI üretir, yoksa varsayılan). */
export interface ArticleLabels { table: string; specs: string; picks: string; pros: string; cons: string; verdict: string; faq: string; criterion: string }
export interface ArticleContent {
  title: string; seoTitle: string; metaDescription: string; slug: string;
  /** Giriş (izinli HTML: p/ul/ol/li/strong/em). */
  intro: string;
  items: ArticleItem[];
  comparison: ArticleComparison | null;
  /** Rehber gövdesi / ek bölümler (izinli HTML: h2/h3/p/ul/ol/li/strong/em). */
  bodyHtml: string;
  verdict: string;
  faq: { q: string; a: string }[];
  labels: ArticleLabels;
}

const DEFAULT_LABELS: Record<string, ArticleLabels> = {
  tr: { table: "Karşılaştırma tablosu", specs: "Teknik özellikler", picks: "Öne çıkan ürünler", pros: "Artılar", cons: "Eksiler", verdict: "Sonuç: hangisini seçmeli?", faq: "Sık sorulan sorular", criterion: "Özellik" },
  en: { table: "Comparison table", specs: "Specifications", picks: "Our picks", pros: "Pros", cons: "Cons", verdict: "Verdict: which one should you choose?", faq: "Frequently asked questions", criterion: "Feature" },
  de: { table: "Vergleichstabelle", specs: "Technische Daten", picks: "Unsere Auswahl", pros: "Vorteile", cons: "Nachteile", verdict: "Fazit: Welches passt zu Ihnen?", faq: "Häufige Fragen", criterion: "Merkmal" },
};
export const defaultLabels = (lang: string): ArticleLabels => DEFAULT_LABELS[lang] ?? DEFAULT_LABELS.en;

// ── İstem ───────────────────────────────────────────────────────────────────

/** Çok ürünlü istekte ürün başına kaynak sınırı (10 ürün token bütçesine sığsın). */
export function multiSourceLimits(n: number): SourceLimits {
  return n <= 3
    ? { features: 8, specs: 25, description: 900, aspects: 8, reviews: 8, reviewChars: 300 }
    : n <= 6
      ? { features: 6, specs: 18, description: 500, aspects: 6, reviews: 5, reviewChars: 240 }
      : { features: 5, specs: 12, description: 300, aspects: 5, reviews: 3, reviewChars: 200 };
}
const ARTICLE_WORDS: Record<ContentLength, string> = { short: "700-1000", normal: "1200-1700", long: "1900-2600" };

const KIND_BRIEF: Record<ArticleKind, (n: number, topic: string, year: number) => string> = {
  compare: (n, topic) => `Write a head-to-head COMPARISON article of these ${n} products${topic ? ` (${topic})` : ""}. Include a comparison matrix with 5-9 criteria that matter to buyers (values taken only from the data; write "—" when unknown), one evaluation section per product, and a verdict explaining which product suits which kind of buyer. Do not declare an absolute winner; explain trade-offs.`,
  roundup: (n, topic, year) => `Write a curated LIST article ("best ${topic || "products"} ${year}" style) featuring these ${n} products. The title may follow the pattern "${n} Best ${topic || "Products"} (${year})" in the target language as an editorial list title, but in the body NEVER claim any product is objectively the best, number one or unbeatable — present them as editorial picks, each with a short "best for" label (use case). One section per product, ordered from the broadest appeal to the most specialised. Add a short "how we chose" paragraph stating that picks are based on specifications and aggregated customer feedback.`,
  guide: (n, topic) => `Write a BUYING GUIDE${topic ? ` for ${topic}` : ""}: explain the criteria a shopper should consider (in bodyHtml with <h2>/<h3> sections: key features to look for, common mistakes, maintenance/consumables, how to match the product to the use case), then recommend the ${n} product(s) below as examples, each with a short "best for" label. Generic advice must stay true for the category; product facts only from the data.`,
};

export function articlePrompt(kind: ArticleKind, sources: ContentSource[], lang: string, opts: ArticleOptions = {}): { system: string; user: string } {
  const n = sources.length;
  const limits = multiSourceLimits(n);
  const year = opts.year ?? new Date().getFullYear();
  const topic = (opts.topic ?? "").trim().slice(0, 120);
  const system = `You are an expert editor of an independent product review website. You write in ${langName(lang)} for real shoppers: clear, specific, honest, scannable. You compare products only on the data you are given.
${RULES}
10. Refer to products ONLY by their reference (P1, P2 …) in the "ref" fields. Never mix up facts between products.
11. In comparison values write short facts (max 8 words) or "—" when the data does not say. Never guess a number.`;
  const blocks = sources.map((s, i) => `=== P${i + 1} ===\n${sourceBlock(s, limits)}`).join("\n\n");
  const user = `${KIND_BRIEF[kind](n, topic, year)}
Language: ${langName(lang)}. Total length about ${ARTICLE_WORDS[opts.length ?? "normal"]} words.

PRODUCTS:
${blocks}

Return JSON with exactly these keys:
{
  "title": "article title, max 90 chars",
  "seoTitle": "SEO title, max 60 chars",
  "metaDescription": "120-155 chars, no price",
  "slug": "url-slug-in-latin-letters",
  "intro": "2-3 short paragraphs in HTML (<p>, <strong>, <em> only)",
  "items": [{"ref": "P1", "heading": "section heading (clean product name, optionally with its use case)", "label": "best-for label, max 5 words", "summary": "2-4 sentence original evaluation", "pros": ["2-4 pros"], "cons": ["1-3 real cons"]}],
  "comparison": ${kind === "compare" ? `{"criteria": ["5-9 criteria names"], "rows": [{"ref": "P1", "values": ["one short value per criterion"]}]}` : "null"},
  "bodyHtml": "${kind === "guide" ? "the buying guide sections in HTML (<h2>, <h3>, <p>, <ul>, <li>, <strong>)" : "optional extra sections in HTML (<h2>, <h3>, <p>, <ul>, <li>, <strong>) or empty string"}",
  "verdict": "3-5 sentence conclusion: which product suits whom",
  "faq": [{"q": "real shopper question", "a": "1-3 sentence answer from the data"}],
  "labels": {"table": "heading for the comparison table", "specs": "heading for the specifications table", "picks": "heading for the product list", "pros": "word for Pros", "cons": "word for Cons", "verdict": "heading for the conclusion", "faq": "heading for the FAQ", "criterion": "word for Feature"}
}
Every product must appear exactly once in "items". Use 3-6 FAQ items. All label texts in ${langName(lang)}.${styleBlock(opts)}`;
  return { system, user };
}

// ── Doğrulama + güvenli mod ─────────────────────────────────────────────────

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const list = (v: unknown, n: number, max: number) =>
  (Array.isArray(v) ? v : []).map((x) => scrubText(str(x, max))).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).slice(0, n);
/** "P2" / "p2" / 2 → 1 (sıfır tabanlı) ya da -1. */
const refIndex = (v: unknown, n: number): number => {
  const m = String(v ?? "").trim().match(/^p?\s*(\d{1,2})$/i);
  const i = m ? Number(m[1]) - 1 : -1;
  return i >= 0 && i < n ? i : -1;
};
/** Latin harfli URL kısa adı (Türkçe karakterler sadeleşir). */
export function articleSlug(s: string): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", İ: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", Ö: "o", Ş: "s", Ü: "u" };
  return s.replace(/[çğıİöşüÇĞÖŞÜ]/g, (c) => map[c] ?? c).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 90);
}
/** Giriş: yalnız paragraf düzeyi (başlık yok). */
const sanitizeIntro = (html: string) => sanitizeReviewHtml(String(html ?? "").replace(/<\/?h[1-6][^>]*>/gi, (t) => (t.startsWith("</") ? "</p>" : "<p>")));

/**
 * AI (ya da elle düzenlenmiş) çıktıyı şemaya zorlar. `productIds` sırası = P1..Pn. Ürün başına en çok bir bölüm;
 * tabloda bilinmeyen ürün satırı atılır, değer sayısı ölçüt sayısına eşitlenir. Elle düzenlenen veri `productId` ile de gelebilir.
 */
export function normalizeArticleContent(raw: unknown, kind: ArticleKind, productIds: string[], lang: string): ArticleContent {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const n = productIds.length;
  const idOf = (x: Record<string, unknown>): string | null => {
    if (typeof x.productId === "string" && productIds.includes(x.productId)) return x.productId;
    const i = refIndex(x.ref, n);
    return i >= 0 ? productIds[i] : null;
  };
  const seen = new Set<string>();
  const items: ArticleItem[] = [];
  for (const it of Array.isArray(o.items) ? o.items : []) {
    const x = (it ?? {}) as Record<string, unknown>;
    const id = idOf(x);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    items.push({
      productId: id, heading: scrubText(str(x.heading, 140)) || str(x.heading, 140), label: scrubText(str(x.label, 60)),
      summary: scrubText(str(x.summary, 1500)), pros: list(x.pros, 6, 200), cons: list(x.cons, 5, 200),
    });
  }
  let comparison: ArticleComparison | null = null;
  const cmp = (o.comparison && typeof o.comparison === "object" ? o.comparison : null) as Record<string, unknown> | null;
  if (cmp) {
    const criteria = (Array.isArray(cmp.criteria) ? cmp.criteria : []).map((c) => str(c, 60)).filter(Boolean).slice(0, 12);
    const rowSeen = new Set<string>();
    const rows: ArticleComparison["rows"] = [];
    for (const r of Array.isArray(cmp.rows) ? cmp.rows : []) {
      const x = (r ?? {}) as Record<string, unknown>;
      const id = idOf(x);
      if (!id || rowSeen.has(id)) continue;
      rowSeen.add(id);
      const vals = (Array.isArray(x.values) ? x.values : []).map((v) => scrubText(str(v, 120)) || "—");
      rows.push({ productId: id, values: criteria.map((_, i) => vals[i] ?? "—") });
    }
    if (criteria.length && rows.length >= 2) comparison = { criteria, rows };
  }
  const lbl = (o.labels && typeof o.labels === "object" ? o.labels : {}) as Record<string, unknown>;
  const def = defaultLabels(lang);
  const labels = Object.fromEntries((Object.keys(def) as (keyof ArticleLabels)[]).map((k) => [k, str(lbl[k], 80) || def[k]])) as unknown as ArticleLabels;
  const title = scrubText(str(o.title, 120)) || str(o.title, 120);
  return {
    title,
    seoTitle: scrubText(str(o.seoTitle, 70)),
    metaDescription: scrubText(str(o.metaDescription, 170)),
    slug: articleSlug(str(o.slug, 120) || title),
    intro: sanitizeIntro(typeof o.intro === "string" ? o.intro : ""),
    items,
    comparison: kind === "compare" ? comparison : comparison && comparison.rows.length >= 2 ? comparison : null,
    bodyHtml: sanitizeReviewHtml(typeof o.bodyHtml === "string" ? o.bodyHtml : ""),
    verdict: scrubText(str(o.verdict, 1500)),
    faq: (Array.isArray(o.faq) ? o.faq : []).map((f) => {
      const x = (f ?? {}) as Record<string, unknown>;
      return { q: str(x.q, 200), a: scrubText(str(x.a, 800)) };
    }).filter((f) => f.q && f.a).slice(0, 10),
    labels,
  };
}

/** Yazı yayına yetecek kadar dolu mu? (boş AI yanıtı kaydedilmesin) */
export function articleContentUsable(c: ArticleContent, kind: ArticleKind, productCount: number): string | null {
  if (!c.title) return "Başlık boş.";
  if (!c.verdict) return "Sonuç bölümü boş.";
  const needItems = kind === "guide" ? Math.min(1, productCount) : Math.min(productCount, kind === "compare" ? 2 : 3);
  if (c.items.filter((i) => i.summary).length < needItems) return "Ürün bölümleri eksik.";
  if (kind === "compare" && !c.comparison) return "Karşılaştırma tablosu eksik.";
  if (kind === "guide" && c.bodyHtml.replace(/<[^>]+>/g, "").length < 300) return "Rehber bölümü çok kısa.";
  return null;
}

// ── WordPress yazısı HTML'i ─────────────────────────────────────────────────

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface RenderContext {
  /** productId → sitedeki Woo ürün id'si (yalnız yayındakiler; yoksa ürün kutusu konmaz). */
  wooIds: Record<string, number>;
  /** productId → ürün adı (tablo başlığı / önizleme). */
  names: Record<string, string>;
  /** Yazı başında gösterilecek ortaklık bildirimi (boş = yok). */
  disclosure?: string;
  /** Panel önizlemesi: kısa kodlar yerine yer tutucu kutu. */
  preview?: boolean;
}

const productBox = (productId: string, ctx: RenderContext): string => {
  const woo = ctx.wooIds[productId];
  if (ctx.preview) {
    const name = esc(ctx.names[productId] ?? "");
    return woo
      ? `<div class="pa-preview-box">[pa_product] ${name}</div>`
      : `<div class="pa-preview-box pa-preview-missing">${name} — bu sitede yayında değil; ürün kutusu konmaz</div>`;
  }
  return woo ? `[pa_product id="${woo}"]` : "";
};

/** Kısa kodlu WordPress yazısı gövdesi (Gutenberg'siz klasik HTML; tema kısa kodları işler). */
export function renderArticleHtml(c: ArticleContent, kind: ArticleKind, ctx: RenderContext): string {
  const out: string[] = [];
  if (ctx.disclosure) out.push(`<p class="pa-disclosure"><em>${esc(ctx.disclosure)}</em></p>`);
  if (c.intro) out.push(c.intro);
  const table = (): string[] => {
    const parts: string[] = [];
    if (c.comparison && c.comparison.rows.length >= 2) {
      const head = `<tr><th>${esc(c.labels.criterion)}</th>${c.comparison.rows.map((r) => `<th>${esc(ctx.names[r.productId] ?? "")}</th>`).join("")}</tr>`;
      const body = c.comparison.criteria.map((cr, i) => `<tr><th>${esc(cr)}</th>${c.comparison!.rows.map((r) => `<td>${esc(r.values[i] ?? "—")}</td>`).join("")}</tr>`).join("");
      parts.push(`<h2>${esc(c.labels.table)}</h2>`, `<figure class="wp-block-table pa-ctable"><table><thead>${head}</thead><tbody>${body}</tbody></table></figure>`);
    }
    // Tema tablosu: aynı kategorideki ortak teknik özellikler (fiyatsız; en çok 4 ürün).
    const woo = c.items.map((i) => ctx.wooIds[i.productId]).filter((x): x is number => !!x).slice(0, 4);
    if (woo.length >= 2) {
      parts.push(`<h2>${esc(c.labels.specs)}</h2>`, ctx.preview ? `<div class="pa-preview-box">[pa_compare] ${woo.length} ürün</div>` : `[pa_compare ids="${woo.join(",")}"]`);
    }
    return parts;
  };
  if (kind === "compare") out.push(...table());
  if (kind === "guide" && c.bodyHtml) out.push(c.bodyHtml);
  if (c.items.length) {
    if (kind !== "compare") out.push(`<h2>${esc(c.labels.picks)}</h2>`);
    c.items.forEach((it, i) => {
      const h = kind === "roundup" ? `${i + 1}. ${it.heading}` : it.heading;
      out.push(`<${kind === "compare" ? "h2" : "h3"}>${esc(h)}</${kind === "compare" ? "h2" : "h3"}>`);
      if (it.label) out.push(`<p><strong>${esc(it.label)}</strong></p>`);
      const box = productBox(it.productId, ctx);
      if (box) out.push(box);
      if (it.summary) out.push(`<p>${esc(it.summary)}</p>`);
      if (it.pros.length) out.push(`<p><strong>${esc(c.labels.pros)}</strong></p><ul>${it.pros.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`);
      if (it.cons.length) out.push(`<p><strong>${esc(c.labels.cons)}</strong></p><ul>${it.cons.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`);
    });
  }
  if (kind === "roundup") out.push(...table());
  if (kind !== "guide" && c.bodyHtml) out.push(c.bodyHtml);
  if (c.verdict) out.push(`<h2>${esc(c.labels.verdict)}</h2>`, `<p>${esc(c.verdict)}</p>`);
  if (c.faq.length) out.push(`<h2>${esc(c.labels.faq)}</h2>`, ...c.faq.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`));
  return out.join("\n");
}

/** Yazıdaki ürünlerden sitede yayında OLMAYANLAR (ürün kutusu/teknik tablo eksik kalır → panel uyarır). */
export function missingOnSite(productIds: string[], wooIds: Record<string, number>): string[] {
  return productIds.filter((id) => !wooIds[id]);
}

/** Desteklenen dil kodu mu? */
export const isContentLang = (l: unknown): l is string => typeof l === "string" && CONTENT_LANGS.some((x) => x.code === l);
