// Affiliate AI içeriği — SAF (ağ/db yok; birim testli): istem kurma, çıktı doğrulama ve "güvenli mod" temizliği.
// Güvenli mod (Amazon Ortaklık sözleşmesi + telif, kullanıcı kararı 2026-11-03): metin ÖZGÜN olmalı (Amazon açıklaması/
// yorumları birebir alıntılanmaz), fiyat/indirim/kargo/stok iddiası yok, Amazon puanı/yorum sayısı yok, uydurma bilgi yok,
// "en ucuz/en iyi fiyat" gibi doğrulanamaz üstünlük iddiası yok, "test ettik" gibi sahte deneyim yok.
// Kaynak veri (Amazon AI özeti, yorumlar, özellikler) yalnız BİLGİ kaynağıdır; AI kendi cümleleriyle yazar.
import DOMPurify from "isomorphic-dompurify";
import type { AffiliateProductRow, AffiliateReviewRow } from "@velocity/db";
import { EBAY_MARKETS, ebayMarketForDomain } from "./ebay";

export const CONTENT_LANGS: { code: string; label: string; name: string }[] = [
  { code: "tr", label: "Türkçe", name: "Turkish" },
  { code: "en", label: "English", name: "English" },
  { code: "de", label: "Deutsch", name: "German" },
  { code: "fr", label: "Français", name: "French" },
  { code: "es", label: "Español", name: "Spanish" },
  { code: "it", label: "Italiano", name: "Italian" },
  { code: "nl", label: "Nederlands", name: "Dutch" },
  { code: "pl", label: "Polski", name: "Polish" },
  { code: "sv", label: "Svenska", name: "Swedish" },
  { code: "pt", label: "Português (BR)", name: "Brazilian Portuguese" },
  { code: "ja", label: "日本語", name: "Japanese" },
  { code: "ar", label: "العربية", name: "Arabic" },
];

/** Pazaryerinin varsayılan içerik dili (amazon.de → de, ebay.fr → fr, etsy.com → en; ürünün kendi `lang`ı varsa o önce). */
export function marketplaceLang(domain: string): string {
  const ebay = ebayMarketForDomain(domain);
  if (ebay) return EBAY_MARKETS[ebay].lang;
  const m: Record<string, string> = {
    "amazon.com.tr": "tr", "amazon.de": "de", "amazon.fr": "fr", "amazon.com.be": "fr", "amazon.es": "es", "amazon.com.mx": "es",
    "amazon.it": "it", "amazon.nl": "nl", "amazon.pl": "pl", "amazon.se": "sv", "amazon.com.br": "pt", "amazon.co.jp": "ja",
    "amazon.sa": "ar", "amazon.eg": "ar",
  };
  return m[domain] ?? "en";
}
/** Ürünün içerik dili: ilanın kendi dili (Etsy/eBay; destekli dillerdense) → pazaryerinin dili. */
export function productLang(p: { marketplace: string; lang?: string | null }): string {
  return p.lang && CONTENT_LANGS.some((l) => l.code === p.lang) ? p.lang : marketplaceLang(p.marketplace);
}
export const langName = (code: string) => CONTENT_LANGS.find((l) => l.code === code)?.name ?? "English";

/**
 * Ortaklık bildirimi — video açıklaması ve sabit yorumda. Amazon ürününde Associates zorunlu ifadesinin yerel karşılığı; Etsy/eBay
 * ürününde genel ortaklık cümlesi (tr/en; diğer dillerde İngilizce — AI zaten hedef dilde yazar).
 */
export function disclosureFor(lang: string, platform: "amazon" | "etsy" | "ebay" = "amazon"): string {
  if (platform !== "amazon") {
    return lang === "tr"
      ? "Bu açıklamadaki bağlantılar ortaklık bağlantısıdır: uygun alışverişlerden, size ek maliyet olmadan komisyon kazanabilirim."
      : "The links in this description are affiliate links: I may earn a commission from qualifying purchases, at no extra cost to you.";
  }
  const d: Record<string, string> = {
    tr: "Bir Amazon ortağı olarak uygun alışverişlerden kazanç sağlıyorum.",
    en: "As an Amazon Associate I earn from qualifying purchases.",
    de: "Als Amazon-Partner verdiene ich an qualifizierten Verkäufen.",
    fr: "En tant que Partenaire Amazon, je réalise un bénéfice sur les achats remplissant les conditions requises.",
    es: "Como Afiliado de Amazon, obtengo ingresos por las compras adscritas que cumplen los requisitos aplicables.",
    it: "In qualità di Affiliato Amazon, ricevo un guadagno dagli acquisti idonei.",
    nl: "Als Amazon Partner verdien ik aan kwalificerende aankopen.",
    pl: "Jako partner Amazon zarabiam na kwalifikujących się zakupach.",
    sv: "Som Amazon-partner tjänar jag på kvalificerade köp.",
    pt: "Como associado da Amazon, recebo por compras qualificadas.",
    ja: "Amazonのアソシエイトとして、適格販売により収入を得ています。",
    ar: "بصفتي شريكًا في أمازون، أكسب من عمليات الشراء المؤهلة.",
  };
  return d[lang] ?? d.en;
}

// ── Şemalar ─────────────────────────────────────────────────────────────────

export interface PageContent {
  name: string; seoTitle: string; metaDescription: string; verdict: string; bestFor: string[];
  highlights: { title: string; tone: "positive" | "mixed" | "negative"; text: string }[];
  pros: string[]; cons: string[]; reviewHtml: string; faq: { q: string; a: string }[];
}
export interface YoutubeContent {
  title: string; description: string; tags: string[]; thumbnailText: string; pinnedComment: string;
  chapters: { time: string; title: string }[];
  script: { section: string; voiceover: string; onScreen: string; visual: string }[];
}

// ── Girdi ───────────────────────────────────────────────────────────────────

export interface ContentSource {
  product: Pick<AffiliateProductRow, "title" | "marketplace" | "features" | "specs" | "description" | "reviewInsights" | "categoryPath" | "rawBrand">;
  brandName: string | null;
  reviews: Pick<AffiliateReviewRow, "rating" | "title" | "body" | "isSelected">[];
}

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n) + "…" : s);

/** AI'a giden kaynak özeti (token bütçesi sınırlı: yorumlar 20 × 500 karakter). */
export function sourceBlock(src: ContentSource): string {
  const p = src.product;
  const lines: string[] = [];
  const platform = /^(www\.)?etsy\./i.test(p.marketplace) ? "Etsy listing" : /^(www\.)?ebay\./i.test(p.marketplace) ? "eBay listing" : "Amazon";
  lines.push(`PRODUCT TITLE (${platform}, may be keyword-stuffed): ${p.title}`);
  if (src.brandName || p.rawBrand) lines.push(`BRAND / MANUFACTURER: ${src.brandName ?? p.rawBrand}`);
  if (p.categoryPath?.length) lines.push(`CATEGORY: ${p.categoryPath.join(" > ")}`);
  if (p.features?.length) lines.push(`FEATURE BULLETS (source only, do not copy):\n- ${p.features.slice(0, 12).map((f) => cut(f, 400)).join("\n- ")}`);
  if (p.specs?.length) lines.push(`SPECIFICATIONS (facts you may state):\n${p.specs.slice(0, 40).map((s) => `- ${s.name}: ${s.value}`).join("\n")}`);
  if (p.description) lines.push(`MANUFACTURER DESCRIPTION (source only, do not copy):\n${cut(p.description, 2500)}`);
  const ins = p.reviewInsights;
  if (ins?.summary || ins?.aspects?.length) {
    lines.push(`CUSTOMER FEEDBACK SUMMARY (aggregated; never quote, never cite numbers):\n${ins.summary ?? ""}`);
    for (const a of (ins.aspects ?? []).slice(0, 12)) {
      lines.push(`- ASPECT "${a.label}" — sentiment: ${a.sentiment}${a.summary ? ` — ${cut(a.summary, 300)}` : ""}`);
    }
  }
  const reviews = src.reviews.filter((r) => r.isSelected && (r.body || r.title)).slice(0, 20);
  if (reviews.length) {
    lines.push(`INDIVIDUAL CUSTOMER REVIEWS (paraphrase only, never quote):\n${reviews.map((r) => `- [${r.rating ?? "?"}★] ${cut(`${r.title ? r.title + ". " : ""}${r.body}`, 500)}`).join("\n")}`);
  }
  return lines.join("\n\n");
}

const RULES = `HARD RULES (violations make the output unusable):
1. Write 100% ORIGINAL text in your own words. Never copy or closely paraphrase sentences from the bullets, description or reviews. No quotation marks around customer words.
2. No prices, currency amounts, discounts, deals, coupons, shipping/delivery promises, stock or availability claims.
3. Do not mention star ratings, review counts, "Amazon's Choice", "best seller" or any numbers taken from customer feedback.
4. Do not invent facts. State specifications only if they appear in the data. If something is unknown, leave it out.
5. No unverifiable superlatives ("the best", "cheapest", "number one", "unbeatable"). No medical or safety guarantees.
6. Never claim personal hands-on testing ("we tested", "in our lab"). Say the assessment is based on specifications and aggregated customer feedback.
7. Be balanced: include real drawbacks reported by customers. Do not hide negatives.
8. Do not say the site is the manufacturer or an official seller. Brand names only as product facts.
9. Output ONLY valid JSON matching the schema. No markdown fences, no commentary.`;

export function pagePrompt(src: ContentSource, lang: string): { system: string; user: string } {
  const system = `You are an expert product reviewer and SEO copywriter for an independent affiliate review website. You write in ${langName(lang)} for real shoppers: clear, specific, honest, scannable.
${RULES}`;
  const user = `Write the product page content in ${langName(lang)} using ONLY the data below.

${sourceBlock(src)}

Return JSON with exactly these keys:
{
  "name": "clean, readable product name (brand + model + key attribute), max 90 chars, no keyword stuffing",
  "seoTitle": "SEO title, max 60 chars, includes the product type",
  "metaDescription": "meta description, 120-155 chars, benefit-focused, no price",
  "verdict": "2-3 sentence bottom-line verdict: who should buy it and the main trade-off",
  "bestFor": ["3-5 short audience tags, max 4 words each"],
  "highlights": [{"title": "aspect name, 1-3 words", "tone": "positive | mixed | negative", "text": "1-2 sentence original explanation"}],
  "pros": ["4-6 concise pros"],
  "cons": ["2-4 concise cons — real drawbacks from feedback or specs"],
  "reviewHtml": "an in-depth review of 700-1100 words in HTML using only <h2>, <h3>, <p>, <ul>, <li>, <strong>. At least 4 <h2> sections covering: overview, design & build, performance/use, ease of use & maintenance, who it is for / alternatives to consider, conclusion",
  "faq": [{"q": "real shopper question", "a": "answer from the data, 1-3 sentences"}]
}
Use 4-8 highlights (mix tones honestly) and 4-6 FAQ items.`;
  return { system, user };
}

export function youtubePrompt(src: ContentSource, lang: string, affiliateUrl: string, disclosure: string): { system: string; user: string } {
  const system = `You are a YouTube scriptwriter for honest product review videos, writing in ${langName(lang)}. Videos are voiced by text-to-speech over product images and clips, so write natural spoken sentences.
${RULES}`;
  const user = `Create a YouTube review video package in ${langName(lang)} for this product, using ONLY the data below.

${sourceBlock(src)}

Return JSON with exactly these keys:
{
  "title": "video title, max 70 chars, curiosity + product name, no clickbait lies",
  "description": "video description, 3 short paragraphs; the FIRST line must be the affiliate disclosure: ${disclosure.replace(/"/g, "'")}; include the link ${affiliateUrl} once near the top; then a summary and the chapter list",
  "tags": ["10-15 search tags"],
  "thumbnailText": "2-4 punchy words for the thumbnail",
  "pinnedComment": "pinned comment with the disclosure and the link",
  "chapters": [{"time": "0:00", "title": "chapter title"}],
  "script": [{"section": "Hook | Overview | ...", "voiceover": "spoken text", "onScreen": "short on-screen text", "visual": "which product image/clip or b-roll to show"}]
}
The script should run about 4-6 minutes of speech: hook (10s), what it is, key features, real pros, real cons, who it is for, verdict, call to action to check the price via the link in the description.`;
  return { system, user };
}

// ── Doğrulama + güvenli mod temizliği ────────────────────────────────────────

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const strList = (v: unknown, n: number, max: number) =>
  (Array.isArray(v) ? v : []).map((x) => str(x, max)).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).slice(0, n);

export { scrubText } from "./scrub";
import { scrubText } from "./scrub";

const REVIEW_TAGS = ["h2", "h3", "p", "ul", "ol", "li", "strong", "em", "br"];

/**
 * reviewHtml: DOMPurify ile yalnız izinli etiketler, HİÇ öznitelik yok (regex temizleyici `<img/src=x onerror=…>` gibi
 * biçimlerle atlatılabiliyordu — kaynak Amazon yorumu/AI çıktısı güvenilmez); sonra fiyat/üstünlük cümleleri paragraflardan atılır.
 */
export function sanitizeReviewHtml(html: string): string {
  let h = String(DOMPurify.sanitize(html ?? "", { ALLOWED_TAGS: REVIEW_TAGS, ALLOWED_ATTR: [], KEEP_CONTENT: true }));
  h = h.replace(/<(p|li)>([\s\S]*?)<\/\1>/g, (_m, t: string, inner: string) => {
    const clean = scrubText(inner.replace(/\s+/g, " ").trim());
    return clean ? `<${t}>${clean}</${t}>` : "";
  });
  return h.replace(/<(ul|ol)>\s*<\/\1>/g, "").replace(/\n{3,}/g, "\n\n").trim();
}

export function normalizePageContent(raw: unknown): PageContent {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const tones = new Set(["positive", "mixed", "negative"]);
  return {
    name: str(o.name, 120),
    seoTitle: scrubText(str(o.seoTitle, 70)),
    metaDescription: scrubText(str(o.metaDescription, 170)),
    verdict: scrubText(str(o.verdict, 800)),
    bestFor: strList(o.bestFor, 6, 40).map(scrubText).filter(Boolean),
    highlights: (Array.isArray(o.highlights) ? o.highlights : []).map((h) => {
      const x = (h ?? {}) as Record<string, unknown>;
      const tone = str(x.tone, 10);
      return { title: str(x.title, 60), tone: (tones.has(tone) ? tone : "mixed") as PageContent["highlights"][number]["tone"], text: scrubText(str(x.text, 400)) };
    }).filter((h) => h.title).slice(0, 8),
    pros: strList(o.pros, 8, 200).map(scrubText).filter(Boolean),
    cons: strList(o.cons, 6, 200).map(scrubText).filter(Boolean),
    reviewHtml: sanitizeReviewHtml(typeof o.reviewHtml === "string" ? o.reviewHtml : ""),
    faq: (Array.isArray(o.faq) ? o.faq : []).map((f) => {
      const x = (f ?? {}) as Record<string, unknown>;
      return { q: str(x.q, 200), a: scrubText(str(x.a, 800)) };
    }).filter((f) => f.q && f.a).slice(0, 10),
  };
}

export function normalizeYoutubeContent(raw: unknown): YoutubeContent {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  // Açıklama ve sabit yorum link + ortaklık bildirimi taşır: fiyat cümlesi temizliği uygulanır ama satırlar korunur.
  const multi = (v: unknown, max: number) => (typeof v === "string" ? v.split("\n").map((l) => (l.trim() ? scrubText(l.trim()) : "")).join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max) : "");
  return {
    title: scrubText(str(o.title, 100)),
    description: multi(o.description, 4800),
    tags: strList(o.tags, 20, 40),
    thumbnailText: str(o.thumbnailText, 40),
    pinnedComment: multi(o.pinnedComment, 800),
    chapters: (Array.isArray(o.chapters) ? o.chapters : []).map((c) => {
      const x = (c ?? {}) as Record<string, unknown>;
      return { time: str(x.time, 8), title: str(x.title, 80) };
    }).filter((c) => /^\d{1,2}:\d{2}$/.test(c.time) && c.title).slice(0, 20),
    script: (Array.isArray(o.script) ? o.script : []).map((s) => {
      const x = (s ?? {}) as Record<string, unknown>;
      return { section: str(x.section, 60), voiceover: scrubText(str(x.voiceover, 3000)), onScreen: str(x.onScreen, 120), visual: str(x.visual, 300) };
    }).filter((s) => s.voiceover).slice(0, 30),
  };
}

/** Sayfa içeriği yayına yetecek kadar dolu mu? (boş AI yanıtı siteye gitmesin) */
export function pageContentUsable(c: PageContent): boolean {
  return !!(c.verdict && c.reviewHtml.length > 400 && c.pros.length >= 2);
}
