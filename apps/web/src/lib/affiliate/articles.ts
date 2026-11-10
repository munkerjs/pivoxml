// Affiliate BLOG YAZISI (affiliate_articles) — SAF (ağ/db yok; birim testli; istemci önizlemesi de kullanır).
// Türler: tekli inceleme yazısı (review), karşılaştırma (compare), X vs Y (versus), "en iyi X" listesi (roundup), alternatifleri
// (alternatives), satın alma rehberi (guide), nasıl yapılır / kullanım rehberi (howto), SSS yazısı (faq). Hepsi sitede WordPress
// YAZISI olur (articlePublish.ts). Ürün sayfası içeriği (page) ve YouTube senaryosu ürün başına affiliate_contents'te kalır.
// Ayrıntılı ayarlar (kelime hedefi, kitle, bakış açısı, SEO, bölümler, CTA, ürün kutusu yeri…) articleSettings.ts'te; burada
// istem + çıktı doğrulama + güvenli mod (content.ts kuralları AYNEN: fiyat/indirim/"en ucuz" yok, uydurma özellik yok, birebir
// alıntı yok, sahte deneyim yok) + WordPress yazısı HTML'i (PivoAffiliate kısa kodları: [pa_product id] ürün kutusu,
// [pa_compare ids] ortak teknik özellik tablosu — tema en çok 4 ürün gösterir; id = sitedeki Woo ürün id'si).
import {
  RULES, langName, sourceBlock, scrubText, sanitizeReviewHtml, styleBlock, normalizeYoutubeContent, CONTENT_LANGS,
  type ContentSource, type ContentLength, type SourceLimits, type YoutubeContent,
} from "./content";
import {
  normalizeArticleSettings, settingsPromptBlock, countWords, defaultArticleSettings,
  type ArticleKind, type ArticleSettings, type ArticleIncludes,
} from "./articleSettings";

export type { ArticleKind } from "./articleSettings";
/** "Yeni Üret" içerik türleri: yazı türleri (affiliate_articles) + ürün sayfası içeriği / YouTube senaryosu (ürün başına, affiliate_contents). */
export type NewContentType = ArticleKind | "page" | "youtube";

export interface NewContentTypeMeta {
  key: NewContentType; label: string; desc: string; min: number; max: number;
  /** true = seçili ürünlerin hepsinden TEK yazı; false = ürün başına ayrı içerik. */
  multi: boolean;
  /** post = WordPress blog yazısı; page = ürün inceleme sayfasının içeriği; youtube = video senaryosu (siteye gitmez). */
  output: "post" | "page" | "youtube";
}

export const NEW_CONTENT_TYPES: NewContentTypeMeta[] = [
  { key: "review", label: "Tekli inceleme yazısı", desc: "Her ürün için ayrı blog yazısı: özet, detaylı inceleme, artı/eksi, teknik özellikler, kimler için, SSS, karar.", min: 1, max: 50, multi: false, output: "post" },
  { key: "compare", label: "Karşılaştırma", desc: "2–6 ürünü yan yana koyan yazı: karşılaştırma tablosu, ürün ürün değerlendirme ve “hangisi kime uygun” kararı.", min: 2, max: 6, multi: true, output: "post" },
  { key: "versus", label: "X vs Y", desc: "Tam iki ürün kafa kafaya: ölçüt ölçüt fark, kime hangisi.", min: 2, max: 2, multi: true, output: "post" },
  { key: "roundup", label: "“En iyi X” listesi", desc: "Ör. “2026'nın en iyi 5 laminasyon makinesi”: kullanım senaryosuna göre seçilmiş ürünler, her biri için kısa değerlendirme.", min: 3, max: 10, multi: true, output: "post" },
  { key: "alternatives", label: "Alternatifleri", desc: "İlk seçilen ürün referans; diğerleri onun alternatifleri olarak anlatılır (“X'e alternatif 4 ürün”).", min: 2, max: 8, multi: true, output: "post" },
  { key: "guide", label: "Satın alma rehberi", desc: "Neye dikkat edilmeli? Ölçütleri anlatan rehber + seçili ürünlerden öneriler.", min: 1, max: 10, multi: true, output: "post" },
  { key: "howto", label: "Nasıl yapılır / kullanım rehberi", desc: "Adım adım anlatım, ipuçları ve sık yapılan hatalar; seçili ürünler uygun yerde önerilir.", min: 1, max: 5, multi: true, output: "post" },
  { key: "project", label: "DIY proje anlatımı", desc: "Pinterest'te iyi çalışan biçim: kısa giriş, malzeme listesi, görselli numaralı adımlar. Seçili ürünler malzeme olarak önerilir.", min: 1, max: 5, multi: true, output: "post" },
  { key: "faq", label: "Sık sorulan sorular yazısı", desc: "Alışveriş öncesi en çok sorulan soruların cevaplarından oluşan yazı (FAQPage uyumlu).", min: 1, max: 5, multi: true, output: "post" },
  { key: "page", label: "Ürün sayfası içeriği", desc: "Sitedeki ürün inceleme SAYFASININ içeriği (karar, kimler için, artı/eksi, detaylı inceleme, SSS). Blog yazısı değil; ürün siteye gönderilince sayfa bununla dolar.", min: 1, max: 200, multi: false, output: "page" },
  { key: "youtube", label: "YouTube senaryosu (ürün başına)", desc: "Her ürün için başlık, açıklama (ortaklık bildirimi + link), etiketler, bölümler ve seslendirme senaryosu.", min: 1, max: 200, multi: false, output: "youtube" },
];
export const ARTICLE_KINDS: ArticleKind[] = ["review", "compare", "versus", "roundup", "alternatives", "guide", "howto", "faq", "project"];
export const ARTICLE_KIND_LABEL: Record<string, string> = {
  page: "Ürün sayfası içeriği", youtube: "YouTube senaryosu", review: "İnceleme yazısı", compare: "Karşılaştırma", versus: "X vs Y",
  roundup: "“En iyi X” listesi", alternatives: "Alternatifleri", guide: "Satın alma rehberi", howto: "Nasıl yapılır", faq: "SSS yazısı", project: "DIY proje",
};
export const isArticleKind = (k: unknown): k is ArticleKind => typeof k === "string" && (ARTICLE_KINDS as string[]).includes(k);

/** Eski çağrılarla uyumlu seçenekler: ayarların herhangi bir alt kümesi (+ eski `length`). */
export type ArticleOptions = Partial<ArticleSettings> & { length?: ContentLength; year?: number };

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
export interface ArticleLabels {
  table: string; specs: string; picks: string; pros: string; cons: string; verdict: string; faq: string; criterion: string;
  summary: string; whoFor: string; notFor: string; steps: string; video: string; related: string; materials: string; aiImages: string;
}
/** Pexels stok görseli (bağlantı + zorunlu kaynak gösterimi). Amazon görseli DEĞİL: Pinterest'e bununla gidilir. */
export interface StockImage { url: string; credit: string; creditUrl: string; ai?: boolean }

export interface ArticleContent {
  title: string; seoTitle: string; metaDescription: string; slug: string;
  /** Özet kutusu maddeleri (TL;DR). */
  summary: string[];
  /** Giriş (izinli HTML: p/ul/ol/li/strong/em). */
  intro: string;
  items: ArticleItem[];
  comparison: ArticleComparison | null;
  /** Nasıl yapılır adımları. */
  steps: { title: string; text: string; imageQuery?: string; imagePrompt?: string; image?: StockImage | null }[];
  /** DIY proje: tüm görsellerde ortak sahne (Ideogram sıralı görselleri tutarlı olsun). */
  scene: string;
  /** DIY proje: yazıdaki ürün(ler)in görünüşü (tür/renk/biçim; marka adı yok) → Ideogram görsellerinde O ürün kullanılır. */
  productLook?: string;
  /** DIY proje: malzeme ve araçlar. */
  materials: string[];
  /** Öne çıkan stok görsel (dikey; yazı kapağı + Pinterest). */
  hero: StockImage | null;
  heroQuery: string;
  /** Gövde / rehber / inceleme bölümleri (izinli HTML: h2/h3/p/ul/ol/li/strong/em). */
  bodyHtml: string;
  whoFor: { for: string[]; notFor: string[] };
  verdict: string;
  /** Kapanış cümlesi (yumuşak / nötr; fiyat ve aciliyet yok). */
  cta: string;
  faq: { q: string; a: string }[];
  labels: ArticleLabels;
  /** Yazı metninin kelime sayısı (normalizasyonda hesaplanır). */
  wordCount: number;
  /** Bu yazı için üretilen YouTube senaryosu (isteğe bağlı; siteye gitmez, panelde yazının altında). */
  youtube: YoutubeContent | null;
}

const DEFAULT_LABELS: Record<string, ArticleLabels> = {
  tr: {
    table: "Karşılaştırma tablosu", specs: "Teknik özellikler", picks: "Öne çıkan ürünler", pros: "Artılar", cons: "Eksiler", verdict: "Sonuç: hangisini seçmeli?",
    faq: "Sık sorulan sorular", criterion: "Özellik", summary: "Kısaca", whoFor: "Kimler için uygun?", notFor: "Kimler başka bir seçeneğe bakmalı?",
    steps: "Adım adım", materials: "Malzemeler ve araçlar", aiImages: "Görseller yapay zekâ ile oluşturulmuştur; adımları temsil eder.", video: "Video", related: "İlgili yazılar",
  },
  en: {
    table: "Comparison table", specs: "Specifications", picks: "Our picks", pros: "Pros", cons: "Cons", verdict: "Verdict: which one should you choose?",
    faq: "Frequently asked questions", criterion: "Feature", summary: "At a glance", whoFor: "Who is it for?", notFor: "Who should look elsewhere?",
    steps: "Step by step", materials: "Tools and materials", aiImages: "Images are AI-generated and illustrate the steps.", video: "Video", related: "Related articles",
  },
  de: {
    table: "Vergleichstabelle", specs: "Technische Daten", picks: "Unsere Auswahl", pros: "Vorteile", cons: "Nachteile", verdict: "Fazit: Welches passt zu Ihnen?",
    faq: "Häufige Fragen", criterion: "Merkmal", summary: "Auf einen Blick", whoFor: "Für wen eignet es sich?", notFor: "Wer sollte sich anderweitig umsehen?",
    steps: "Schritt für Schritt", materials: "Material und Werkzeug", aiImages: "Die Bilder sind KI-generiert und veranschaulichen die Schritte.", video: "Video", related: "Weitere Artikel",
  },
};
export const defaultLabels = (lang: string): ArticleLabels => DEFAULT_LABELS[lang] ?? DEFAULT_LABELS.en;

// ── İstem ───────────────────────────────────────────────────────────────────

/** Çok ürünlü istekte ürün başına kaynak sınırı (10 ürün token bütçesine sığsın). Tek üründe tam kaynak. */
export function multiSourceLimits(n: number): SourceLimits {
  return n <= 1
    ? { features: 12, specs: 40, description: 2500, aspects: 12, reviews: 20, reviewChars: 500 }
    : n <= 3
      ? { features: 8, specs: 25, description: 900, aspects: 8, reviews: 8, reviewChars: 300 }
      : n <= 6
        ? { features: 6, specs: 18, description: 500, aspects: 6, reviews: 5, reviewChars: 240 }
        : { features: 5, specs: 12, description: 300, aspects: 5, reviews: 3, reviewChars: 200 };
}

const KIND_BRIEF: Record<ArticleKind, (n: number, topic: string, year: number) => string> = {
  review: (_n, topic) => `Write an in-depth single-product REVIEW blog post about P1${topic ? ` (${topic})` : ""}. Put the detailed review in bodyHtml as sections (overview, design & build, features and everyday use, ease of use & maintenance, things to consider before buying). "items" must contain exactly one entry for P1 (its short evaluation, pros and cons).`,
  compare: (n, topic) => `Write a head-to-head COMPARISON article of these ${n} products${topic ? ` (${topic})` : ""}. Include a comparison matrix with criteria that matter to buyers (values taken only from the data; write "—" when unknown), one evaluation section per product, and a verdict explaining which product suits which kind of buyer. Do not declare an absolute winner; explain trade-offs.`,
  versus: (_n, topic) => `Write an "X vs Y" article: P1 versus P2${topic ? ` (${topic})` : ""}. Go criterion by criterion (comparison matrix, values only from the data, "—" when unknown), one section per product, and a verdict on which one suits which buyer. Never declare an absolute winner.`,
  roundup: (n, topic, year) => `Write a curated LIST article ("best ${topic || "products"} ${year}" style) featuring these ${n} products. The title may follow the pattern "${n} Best ${topic || "Products"} (${year})" in the target language as an editorial list title, but in the body NEVER claim any product is objectively the best, number one or unbeatable — present them as editorial picks, each with a short "best for" label (use case). One section per product, ordered from the broadest appeal to the most specialised. Add a short "how we chose" paragraph in bodyHtml stating that picks are based on specifications and aggregated customer feedback.`,
  alternatives: (n, topic) => `Write an "ALTERNATIVES TO P1" article${topic ? ` (${topic})` : ""}. P1 is the reference product: describe it briefly in the intro and why a shopper might look for alternatives (only reasons supported by the data, e.g. size, features, use case). Then one section per alternative (P2..P${n}) explaining how it differs from P1 and who it suits better. "items" must contain P2..P${n}; P1 may be included as the first item labelled as the reference.`,
  guide: (n, topic) => `Write a BUYING GUIDE${topic ? ` for ${topic}` : ""}: explain the criteria a shopper should consider (in bodyHtml: key features to look for, common mistakes, maintenance/consumables, how to match the product to the use case), then recommend the ${n} product(s) below as examples, each with a short "best for" label. Generic advice must stay true for the category; product facts only from the data.`,
  howto: (n, topic) => `Write a HOW-TO / USAGE GUIDE${topic ? ` about: ${topic}` : ""}. Put 5-10 practical steps in "steps" (each a short title + 1-3 sentence explanation) and tips, safety notes and common mistakes in bodyHtml. Recommend the ${n} product(s) below only where they genuinely fit, using facts from the data; when unsure keep steps general for the category — never invent product-specific instructions.`,
  project: (n, topic) => `Write a DIY PROJECT TUTORIAL${topic ? ` about: ${topic}` : ""}. Choose one concrete, realistic home project a beginner can finish with common tools. Keep the intro to 2-3 sentences saying what the reader will make and why it is useful. Put 5-10 tools and materials in "materials", 4-7 numbered actions in "steps" (short title + 2-4 sentences of clear instructions + "imageQuery": 2-4 English words for a stock photo of that action or result, no brand names) and one short closing paragraph plus safety notes in bodyHtml. Set "heroQuery" to 2-4 English words for a vertical stock photo of the finished result. Address the reader as "you". NEVER write as if the author personally built, tested or photographed anything, and never invent results, durations or costs. Do not choose projects that involve mains electricity, gas, structural changes, hazardous chemicals or health benefits. Recommend the ${n} product(s) below only where they genuinely fit as a material or tool, using one short "items" entry per product.`,
  faq: (n, topic) => `Write a FREQUENTLY ASKED QUESTIONS article${topic ? ` about ${topic}` : ""}. The questions in "faq" are the main body: real pre-purchase questions with clear answers from the data and general category knowledge. Keep the intro short; bodyHtml may hold one short overview section. Mention the ${n} product(s) below where relevant (one short item each).`,
};

/** Yalnız Pexels adresi ya da panelin ürettiği görsel kabul edilir (AI ya da düzenleyici başka adres yazamaz). */
export function stockImageOf(raw: unknown): StockImage | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const url = String(o.url ?? "");
  const creditUrl = String(o.creditUrl ?? "");
  if (/^\/uploads\/studio\/[0-9a-f-]{36}\/[0-9a-f]{24}\.(?:jpg|png|webp)$/i.test(url)) return { url, credit: "", creditUrl: "", ai: true };
  if (!/^https:\/\/images\.pexels\.com\/[^\s"'<>]+$/.test(url)) return null;
  return { url, credit: String(o.credit ?? "").replace(/[<>"]/g, "").slice(0, 80), creditUrl: /^https:\/\/www\.pexels\.com\/[^\s"'<>]*$/.test(creditUrl) ? creditUrl : "https://www.pexels.com/" };
}

export function articlePrompt(kind: ArticleKind, sources: ContentSource[], lang: string, opts: ArticleOptions = {}): { system: string; user: string } {
  const n = sources.length;
  const limits = multiSourceLimits(n);
  const s = normalizeArticleSettings(opts, kind);
  const year = opts.year ?? s.year ?? new Date().getFullYear();
  const system = `You are an expert editor of an independent product review blog. You write in ${langName(lang)} for real shoppers: clear, specific, honest, scannable. You describe products only with the data you are given.
${RULES}
10. Refer to products ONLY by their reference (P1, P2 …) in the "ref" fields. Never mix up facts between products.
11. In comparison values write short facts (max 8 words) or "—" when the data does not say. Never guess a number.
12. The "cta" must never mention prices, deals, urgency or stock.`;
  const blocks = sources.map((src, i) => `=== P${i + 1} ===\n${sourceBlock(src, limits)}`).join("\n\n");
  const withCmp = n >= 2 && (kind === "compare" || kind === "versus" || s.include.comparisonTable);
  const user = `${KIND_BRIEF[kind](n, s.topic, year)}
Language: ${langName(lang)}.

PRODUCTS:
${blocks}

SETTINGS:
${settingsPromptBlock(s, kind, n)}

Return JSON with exactly these keys:
{
  "title": "article title, max 90 chars",
  "seoTitle": "SEO title, max 60 chars",
  "metaDescription": "120-155 chars, no price",
  "slug": "url-slug-in-latin-letters",
  "summary": ["3-5 key takeaways (or [])"],
  "intro": "2-3 short paragraphs in HTML (<p>, <strong>, <em> only)",
  "items": [{"ref": "P1", "heading": "section heading (clean product name, optionally with its use case)", "label": "best-for label, max 5 words", "summary": "original evaluation, 2-6 sentences", "pros": ["2-4 pros"], "cons": ["1-3 real cons"]}],
  "comparison": ${withCmp ? `{"criteria": ["criteria names"], "rows": [{"ref": "P1", "values": ["one short value per criterion"]}]}` : "null"},
  "steps": ${kind === "howto" ? `[{"title": "step title", "text": "1-3 sentences"}]` : kind === "project" ? `[{"title": "step title", "text": "2-4 sentences", "imageQuery": "english stock photo words", "imagePrompt": "english, one sentence: exactly what is visible at this stage of the same project, hands at work, no text; when a featured product (P1..) is used in this step, show THAT product as described in productLook, never a different tool"}]` : "[]"},
  "materials": ${kind === "project" ? `["item name"]` : "[]"},
  "heroQuery": ${kind === "project" ? `"english stock photo words"` : `""`},
  "scene": ${kind === "project" ? `"english, one sentence: the same materials, colors, room and light used in every image of this project"` : `""`},
  "productLook": ${kind === "project" ? `"english, 1-2 sentences: what each featured product (P1..) physically looks like — product type, main colors, shape, size, distinctive parts — based on its data; no brand, model or logo text"` : `""`},
  "bodyHtml": "main sections in HTML (<h2>, <h3>, <p>, <ul>, <ol>, <li>, <strong>, <em>)",
  "whoFor": {"for": ["kinds of buyers it suits"], "notFor": ["kinds of buyers who should look elsewhere"]},
  "verdict": "3-5 sentence conclusion: which product suits whom",
  "cta": "closing sentence or empty string",
  "faq": [{"q": "real shopper question", "a": "1-3 sentence answer from the data"}],
  "labels": {"table": "heading for the comparison table", "specs": "heading for the specifications table", "picks": "heading for the product list", "pros": "word for Pros", "cons": "word for Cons", "verdict": "heading for the conclusion", "faq": "heading for the FAQ", "criterion": "word for Feature", "summary": "title of the quick summary box", "whoFor": "heading: who is it for", "notFor": "heading: who should look elsewhere", "steps": "heading for the steps", "video": "word for Video", "related": "heading for related articles"}
}
Every product in "items" must appear at most once. All label texts in ${langName(lang)}.`;
  return { system, user };
}

/** Yazı için YouTube senaryosu istemi: kaynak = üretilmiş yazı (zaten güvenli modda); bağlantı ilk ürünün ortaklık linki. */
export function articleYoutubePrompt(c: ArticleContent, kind: ArticleKind, names: Record<string, string>, lang: string, link: string, disclosure: string, length: ContentLength = "normal", tone?: string): { system: string; user: string } {
  const minutes: Record<ContentLength, string> = { short: "2-3", normal: "4-6", long: "7-9" };
  const items = c.items.map((it) => `- ${names[it.productId] ?? it.heading}: ${it.summary}${it.pros.length ? ` | + ${it.pros.join("; ")}` : ""}${it.cons.length ? ` | − ${it.cons.join("; ")}` : ""}`).join("\n");
  const body = c.bodyHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 4000);
  const system = `You are a YouTube scriptwriter for honest product videos, writing in ${langName(lang)}. Videos are voiced by text-to-speech over product images, so write natural spoken sentences.
${RULES}`;
  const user = `Turn this ${ARTICLE_KIND_LABEL[kind] ?? kind} blog article into a YouTube video package in ${langName(lang)}. Use ONLY the facts in the article.

ARTICLE TITLE: ${c.title}
SUMMARY: ${c.summary.join("; ")}
INTRO: ${c.intro.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()}
PRODUCTS:
${items}
${c.steps.length ? `STEPS:\n${c.steps.map((s, i) => `${i + 1}. ${s.title}: ${s.text}`).join("\n")}\n` : ""}BODY: ${body}
VERDICT: ${c.verdict}

Return JSON with exactly these keys:
{
  "title": "video title, max 70 chars, no clickbait lies",
  "description": "video description, 3 short paragraphs; the FIRST line must be the affiliate disclosure: ${disclosure.replace(/"/g, "'")}; ${link ? `include the link ${link} once near the top; ` : ""}then a summary and the chapter list",
  "tags": ["10-15 search tags"],
  "thumbnailText": "2-4 punchy words for the thumbnail",
  "pinnedComment": "pinned comment with the disclosure${link ? " and the link" : ""}",
  "chapters": [{"time": "0:00", "title": "chapter title"}],
  "script": [{"section": "Hook | Overview | ...", "voiceover": "spoken text", "onScreen": "short on-screen text", "visual": "which product image or b-roll to show"}]
}
The script should run about ${minutes[length]} minutes of speech and follow the article's structure; end with a neutral call to action to check the details via the link in the description.${styleBlock(tone ? { tone } : undefined)}`;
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

/** Yazı metninin kelime sayısı (başlık/SEO/etiketler hariç; okurun gördüğü metin). */
export function articleWordCount(c: Omit<ArticleContent, "wordCount" | "labels" | "youtube">): number {
  const parts: string[] = [
    ...c.summary, c.intro, c.bodyHtml, c.verdict, c.cta, ...c.whoFor.for, ...c.whoFor.notFor,
    ...c.items.flatMap((i) => [i.heading, i.label, i.summary, ...i.pros, ...i.cons]),
    ...c.steps.flatMap((s) => [s.title, s.text]),
    ...c.faq.flatMap((f) => [f.q, f.a]),
  ];
  return parts.reduce((n, p) => n + countWords(p), 0);
}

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
      summary: scrubText(str(x.summary, 2500)), pros: list(x.pros, 6, 200), cons: list(x.cons, 5, 200),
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
  const wf = (o.whoFor && typeof o.whoFor === "object" ? o.whoFor : {}) as Record<string, unknown>;
  const yt = o.youtube && typeof o.youtube === "object" ? normalizeYoutubeContent(o.youtube) : null;
  const base = {
    title,
    seoTitle: scrubText(str(o.seoTitle, 70)),
    metaDescription: scrubText(str(o.metaDescription, 170)),
    slug: articleSlug(str(o.slug, 120) || title),
    summary: list(o.summary, 6, 240),
    intro: sanitizeIntro(typeof o.intro === "string" ? o.intro : ""),
    items,
    comparison,
    steps: (Array.isArray(o.steps) ? o.steps : []).map((st) => {
      const x = (st ?? {}) as Record<string, unknown>;
      const imageQuery = str(x.imageQuery, 80); const imagePrompt = str(x.imagePrompt, 400); const image = stockImageOf(x.image);
      return { title: scrubText(str(x.title, 140)).replace(/^\s*(?:step\s*)?\d+\s*[.):\-–]\s*/i, ""), text: scrubText(str(x.text, 800)), ...(imageQuery ? { imageQuery } : {}), ...(imagePrompt ? { imagePrompt } : {}), ...(image ? { image } : {}) };
    }).filter((st) => st.title && st.text).slice(0, 15),
    materials: list(o.materials, 15, 120),
    hero: stockImageOf(o.hero),
    heroQuery: str(o.heroQuery, 80),
    scene: str(o.scene, 400),
    productLook: str(o.productLook, 500),
    bodyHtml: sanitizeReviewHtml(typeof o.bodyHtml === "string" ? o.bodyHtml : ""),
    whoFor: { for: list(wf.for, 6, 160), notFor: list(wf.notFor, 5, 160) },
    verdict: scrubText(str(o.verdict, 1500)),
    cta: scrubText(str(o.cta, 300)),
    faq: (Array.isArray(o.faq) ? o.faq : []).map((f) => {
      const x = (f ?? {}) as Record<string, unknown>;
      return { q: str(x.q, 200), a: scrubText(str(x.a, 800)) };
    }).filter((f) => f.q && f.a).slice(0, 20),
  };
  return { ...base, labels, wordCount: articleWordCount(base), youtube: yt && yt.title && yt.script.length ? yt : null };
}

/** Yazı yayına yetecek kadar dolu mu? (boş AI yanıtı kaydedilmesin) Hata metni ya da null. */
export function articleContentUsable(c: ArticleContent, kind: ArticleKind, productCount: number, settings?: ArticleSettings): string | null {
  const inc: ArticleIncludes = settings?.include ?? defaultArticleSettings(kind).include;
  if (!c.title) return "Başlık boş.";
  if (inc.verdict && !c.verdict) return "Sonuç bölümü boş.";
  const withSummary = c.items.filter((i) => i.summary).length;
  const text = (h: string) => h.replace(/<[^>]+>/g, "").length;
  switch (kind) {
    case "review":
      if (withSummary < 1) return "Ürün değerlendirmesi eksik.";
      if (text(c.bodyHtml) < 600) return "İnceleme bölümleri çok kısa.";
      return null;
    case "compare": case "versus":
      if (withSummary < Math.min(productCount, 2)) return "Ürün bölümleri eksik.";
      if (!c.comparison) return "Karşılaştırma tablosu eksik.";
      return null;
    case "roundup":
      return withSummary < Math.min(productCount, 3) ? "Ürün bölümleri eksik." : null;
    case "alternatives":
      return withSummary < Math.min(productCount - 1, 2) ? "Alternatif bölümleri eksik." : null;
    case "guide":
      if (withSummary < Math.min(1, productCount)) return "Ürün bölümleri eksik.";
      return text(c.bodyHtml) < 300 ? "Rehber bölümü çok kısa." : null;
    case "howto":
      return c.steps.length < 3 ? "Adımlar eksik." : null;
    case "project":
      return c.steps.length < 3 ? "Adımlar eksik." : c.materials.length < 2 ? "Malzeme listesi eksik." : null;
    case "faq":
      return c.faq.length < 3 ? "Sorular eksik." : null;
  }
  return null;
}

// ── WordPress yazısı HTML'i ─────────────────────────────────────────────────

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const httpsUrl = (u: string | null | undefined) => (u && /^https:\/\/[^\s"'<>]+$/i.test(u) ? u : null);
/** Video adresi: https ya da (panel önizlemesi için) uygulamanın kendi /uploads/videos yolu. */
const videoSrc = (u: string | null | undefined, preview?: boolean) =>
  httpsUrl(u) ?? (preview && u && /^\/uploads\/videos\/[\w./-]+$/.test(u) ? u : null);

export interface RenderContext {
  /** productId → sitedeki Woo ürün id'si (yalnız yayındakiler; yoksa ürün kutusu konmaz). */
  wooIds: Record<string, number>;
  /** productId → ürün adı (tablo başlığı / önizleme). */
  names: Record<string, string>;
  /** Yazı başında gösterilecek ortaklık bildirimi (boş = yok). */
  disclosure?: string;
  /** Panel önizlemesi: kısa kodlar yerine yer tutucu kutu. */
  preview?: boolean;
  /** Yazının ayarları (yoksa eski davranış: tüm bölümler, ürün kutusu bölüm başında, H2+H3). */
  settings?: ArticleSettings;
  /** productId → ürünün teknik bilgileri (tek ürünlü özellik tablosu; yalnız toplanan veri). */
  specs?: Record<string, { name: string; value: string }[]>;
  /** Sitedeki ilgili yayındaki yazılar (iç bağlantı). */
  related?: { title: string; url: string }[];
  /** Yazının en altına gömülecek video (AI ürün videosu; site medyası ya da uygulamanın https adresi). */
  video?: { url: string; poster?: string | null; title?: string } | null;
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

const ulList = (xs: string[]) => `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;

/** Kısa kodlu WordPress yazısı gövdesi (Gutenberg'siz klasik HTML; tema kısa kodları işler). */
/** Ideogram istemleri: her görselde aynı sahne, adım adım ilerleyen aynı proje. Saf. */
export function ideogramPrompts(c: Pick<ArticleContent, "title" | "scene" | "heroQuery" | "steps" | "productLook">): { hero: string; steps: string[] } {
  const scene = c.scene || c.title;
  // Yazıdaki ürün görünüşüyle tarif edilir; "rastgele eşya" denirse Ideogram başka araç çizer. Logo/yazı yine yok.
  const product = c.productLook ? ` The featured product must appear exactly as described, not a different item: ${c.productLook}` : "";
  const look = `Realistic home DIY photograph, natural daylight, no readable text or logos.${product}`;
  return {
    hero: `${look} The finished project: ${c.heroQuery || c.title}. Same project throughout: ${scene}. Styled vertical composition.`,
    steps: c.steps.map((st, i) => `${look} Step ${i + 1} of ${c.steps.length} of the same project: ${st.imagePrompt || `${st.title}. ${st.text}`.slice(0, 400)}. Same project throughout: ${scene}.`),
  };
}

export function renderArticleHtml(c: ArticleContent, kind: ArticleKind, ctx: RenderContext): string {
  const s: ArticleSettings = ctx.settings ?? { ...defaultArticleSettings(kind), include: { summary: true, prosCons: true, comparisonTable: true, specsTable: true, faq: true, whoFor: true, verdict: true } };
  const inc = s.include;
  const flat = s.headings === "h2";
  const sub = flat ? "h2" : "h3";
  const body = flat ? c.bodyHtml.replace(/<(\/?)h3>/g, "<$1h2>") : c.bodyHtml;
  const out: string[] = [];
  let compareDone = false;
  if (ctx.disclosure) out.push(`<p class="pa-disclosure"><em>${esc(ctx.disclosure)}</em></p>`);
  if (inc.summary && c.summary.length) out.push(`<div class="pa-summary"><p><strong>${esc(c.labels.summary)}</strong></p>${ulList(c.summary)}</div>`);
  if (c.intro) out.push(c.intro);

  const wooList = () => c.items.map((i) => ctx.wooIds[i.productId]).filter((x): x is number => !!x).slice(0, 4);
  const themeCompare = (): string[] => {
    const woo = wooList();
    if (compareDone || woo.length < 2) return [];
    compareDone = true;
    return [`<h2>${esc(c.labels.specs)}</h2>`, ctx.preview ? `<div class="pa-preview-box">[pa_compare] ${woo.length} ürün</div>` : `[pa_compare ids="${woo.join(",")}"]`];
  };
  const table = (): string[] => {
    const parts: string[] = [];
    const want = kind === "compare" || kind === "versus" || inc.comparisonTable;
    if (want && c.comparison && c.comparison.rows.length >= 2) {
      const head = `<tr><th>${esc(c.labels.criterion)}</th>${c.comparison.rows.map((r) => `<th>${esc(ctx.names[r.productId] ?? "")}</th>`).join("")}</tr>`;
      const rows = c.comparison.criteria.map((cr, i) => `<tr><th>${esc(cr)}</th>${c.comparison!.rows.map((r) => `<td>${esc(r.values[i] ?? "—")}</td>`).join("")}</tr>`).join("");
      parts.push(`<h2>${esc(c.labels.table)}</h2>`, `<figure class="wp-block-table pa-ctable"><table><thead>${head}</thead><tbody>${rows}</tbody></table></figure>`);
    }
    // Tema tablosu: aynı kategorideki ortak teknik özellikler (fiyatsız; en çok 4 ürün).
    if (inc.specsTable) parts.push(...themeCompare());
    return parts;
  };
  const boxes = s.productBoxes;
  const prosCons = (it: ArticleItem, heading: boolean): string[] => {
    if (!inc.prosCons) return [];
    const p: string[] = [];
    if (heading && (it.pros.length || it.cons.length)) p.push(`<h2>${esc(c.labels.pros)} / ${esc(c.labels.cons)}</h2>`);
    if (it.pros.length) p.push(`<p><strong>${esc(c.labels.pros)}</strong></p>${ulList(it.pros)}`);
    if (it.cons.length) p.push(`<p><strong>${esc(c.labels.cons)}</strong></p>${ulList(it.cons)}`);
    return p;
  };
  const itemSections = (): string[] => {
    const p: string[] = [];
    if (!c.items.length) return p;
    const top = kind === "compare" || kind === "versus";
    if (!top) p.push(`<h2>${esc(c.labels.picks)}</h2>`);
    const tag = top ? "h2" : sub;
    c.items.forEach((it, i) => {
      const h = kind === "roundup" ? `${i + 1}. ${it.heading}` : it.heading;
      p.push(`<${tag}>${esc(h)}</${tag}>`);
      if (it.label) p.push(`<p><strong>${esc(it.label)}</strong></p>`);
      if (boxes === "section") { const b = productBox(it.productId, ctx); if (b) p.push(b); }
      if (it.summary) p.push(`<p>${esc(it.summary)}</p>`);
      p.push(...prosCons(it, false));
    });
    return p;
  };

  if (kind === "review") {
    const it = c.items[0];
    if (it && boxes === "section") { const b = productBox(it.productId, ctx); if (b) out.push(b); }
    if (it?.summary) out.push(`<p>${esc(it.summary)}</p>`);
    if (body) out.push(body);
    if (it) out.push(...prosCons(it, true));
  } else {
    if (kind === "compare" || kind === "versus") out.push(...table());
    if (kind === "howto" && c.steps.length) out.push(`<h2>${esc(c.labels.steps)}</h2>`, `<ol>${c.steps.map((st) => `<li><strong>${esc(st.title)}</strong> — ${esc(st.text)}</li>`).join("")}</ol>`);
    if (kind === "project") {
      if (c.materials.length) out.push(`<h2>${esc(c.labels.materials)}</h2>`, ulList(c.materials));
      if (boxes !== "none") out.push(...c.items.map((it) => productBox(it.productId, ctx)).filter(Boolean));
      c.steps.forEach((st, i) => {
        out.push(`<h2>${i + 1}. ${esc(st.title)}</h2>`, `<p>${esc(st.text)}</p>`);
        if (st.image) out.push(`<figure class="wp-block-image"><img src="${esc(st.image.url)}" alt="${esc(st.title)}" loading="lazy"/>${st.image.ai ? "" : `<figcaption>Photo: <a href="${esc(st.image.creditUrl)}" rel="nofollow noopener">${esc(st.image.credit || "Pexels")}</a> / Pexels</figcaption>`}</figure>`);
      });
      if (body) out.push(body);
      if (c.steps.some((st) => st.image?.ai)) out.push(`<p><small>${esc(c.labels.aiImages)}</small></p>`);
    }
    if ((kind === "guide" || kind === "howto") && body) out.push(body);
    if (kind === "faq") {
      if (body) out.push(body);
      if (inc.faq && c.faq.length) out.push(`<h2>${esc(c.labels.faq)}</h2>`, ...c.faq.map((f) => (flat ? `<p><strong>${esc(f.q)}</strong></p><p>${esc(f.a)}</p>` : `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`)));
    }
    if (kind !== "project") out.push(...itemSections());
    if (kind === "roundup" || kind === "alternatives" || kind === "guide" || kind === "howto" || kind === "faq") out.push(...table());
    if ((kind === "compare" || kind === "versus" || kind === "roundup" || kind === "alternatives") && body) out.push(body);
  }

  // Tek ürünlü teknik özellik tablosu (toplanan veri; birden çok yayında ürün varsa tema tablosu yukarıda).
  if (inc.specsTable && !compareDone) {
    const pid = c.items[0]?.productId;
    const rows = (pid ? ctx.specs?.[pid] ?? [] : []).map((x) => ({ name: str(x.name, 80), value: scrubText(str(x.value, 200)) })).filter((x) => x.name && x.value).slice(0, 15);
    if (rows.length) out.push(`<h2>${esc(c.labels.specs)}</h2>`, `<figure class="wp-block-table pa-specs"><table><tbody>${rows.map((r) => `<tr><th>${esc(r.name)}</th><td>${esc(r.value)}</td></tr>`).join("")}</tbody></table></figure>`);
  }
  if (inc.whoFor && (c.whoFor.for.length || c.whoFor.notFor.length)) {
    if (c.whoFor.for.length) out.push(`<h2>${esc(c.labels.whoFor)}</h2>`, ulList(c.whoFor.for));
    if (c.whoFor.notFor.length) out.push(`<${sub}>${esc(c.labels.notFor)}</${sub}>`, ulList(c.whoFor.notFor));
  }
  if (boxes === "end") { const bs = c.items.map((it) => productBox(it.productId, ctx)).filter(Boolean); out.push(...bs); }
  if (inc.verdict && c.verdict) out.push(`<h2>${esc(c.labels.verdict)}</h2>`, `<p>${esc(c.verdict)}</p>`);
  if (s.cta !== "none" && c.cta) out.push(`<p class="pa-cta"><strong>${esc(c.cta)}</strong></p>`);
  if (kind !== "faq" && inc.faq && c.faq.length) out.push(`<h2>${esc(c.labels.faq)}</h2>`, ...c.faq.map((f) => (flat ? `<p><strong>${esc(f.q)}</strong></p><p>${esc(f.a)}</p>` : `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`)));
  const related = (ctx.related ?? []).map((r) => ({ title: str(r.title, 140), url: httpsUrl(r.url) })).filter((r): r is { title: string; url: string } => !!r.title && !!r.url).slice(0, 6);
  if (s.internalLinks && related.length) out.push(`<h2>${esc(c.labels.related)}</h2>`, `<ul class="pa-related">${related.map((r) => `<li><a href="${esc(r.url)}">${esc(r.title)}</a></li>`).join("")}</ul>`);
  const v = ctx.video;
  const src = videoSrc(v?.url, ctx.preview);
  if (v && src) {
    const poster = videoSrc(v.poster, ctx.preview);
    out.push(`<h2>${esc(c.labels.video)}</h2>`, `<figure class="wp-block-video pa-video"><video controls preload="none" playsinline src="${esc(src)}"${poster ? ` poster="${esc(poster)}"` : ""}></video>${v.title ? `<figcaption>${esc(str(v.title, 140))}</figcaption>` : ""}</figure>`);
  }
  return out.join("\n");
}

/** Yazıdaki ürünlerden sitede yayında OLMAYANLAR (ürün kutusu/teknik tablo eksik kalır → panel uyarır). */
export function missingOnSite(productIds: string[], wooIds: Record<string, number>): string[] {
  return productIds.filter((id) => !wooIds[id]);
}

/** Desteklenen dil kodu mu? */
export const isContentLang = (l: unknown): l is string => typeof l === "string" && CONTENT_LANGS.some((x) => x.code === l);
