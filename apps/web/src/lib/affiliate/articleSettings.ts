// Affiliate blog yazısı AYARLARI — SAF (ağ/db yok; birim testli; istemci de import eder: "Yeni Üret" 3. adım + düzenleyici özeti).
// Ayarlar `affiliate_articles.options` (jsonb) içinde saklanır; yeniden üretim aynı ayarlarla yapılır. Eski kayıtların
// {tone, length, guidance, topic, year} biçimi `normalizeArticleSettings` ile yeni biçime çevrilir (length → kelime hedefi).
// İstem satırları (`settingsPromptBlock`) GÜVENLİ MODU EZEMEZ: "biz" anlatımında da "test ettik" yok, CTA'da fiyat/aciliyet yok,
// odak anahtar kelime doğal kullanılır (doldurma yok). Editör notu yine styleBlock'tan ("HARD RULES always win").
import { CONTENT_TONES, styleBlock, type ContentLength } from "./content";

export type ArticleKind = "review" | "compare" | "versus" | "roundup" | "alternatives" | "guide" | "howto" | "faq" | "project";

export type Audience = "general" | "beginner" | "enthusiast" | "professional" | "business" | "parents" | "students";
export type ReadingLevel = "simple" | "standard" | "advanced";
export type PointOfView = "we" | "you_informal" | "you_formal" | "neutral";
export type TitleStyle = "auto" | "question" | "howto" | "list" | "benefit" | "versus" | "year";
export type IntroStyle = "auto" | "direct" | "problem" | "question" | "scenario";
export type CtaStyle = "soft" | "neutral" | "none";
export type BoxPlacement = "section" | "end" | "none";
export type HeadingDepth = "h2" | "h2h3";

export interface ArticleIncludes {
  /** Yazı başında "Özet / kısaca" kutusu (3-5 madde). */
  summary: boolean;
  prosCons: boolean;
  /** Karşılaştırma tablosu (AI matrisi; tek üründe yok). */
  comparisonTable: boolean;
  /** Teknik özellik tablosu: tek üründe ürün verisinden, ≥2 üründe tema tablosu [pa_compare]. */
  specsTable: boolean;
  faq: boolean;
  /** "Kimler için / kimler almamalı". */
  whoFor: boolean;
  verdict: boolean;
}

export interface ArticleSettings {
  tone: string;
  /** Hedef kelime sayısı (300–5000). */
  words: number;
  audience: Audience;
  readingLevel: ReadingLevel;
  pov: PointOfView;
  titleStyle: TitleStyle;
  focusKeyword: string;
  keywords: string[];
  /** SEO başlığı + meta açıklama üretilsin mi. */
  seoMeta: boolean;
  headings: HeadingDepth;
  /** Ana bölüm (H2) sayısı; 0 = otomatik. */
  sections: number;
  intro: IntroStyle;
  include: ArticleIncludes;
  /** SSS soru sayısı (include.faq açıkken). */
  faqCount: number;
  cta: CtaStyle;
  productBoxes: BoxPlacement;
  /** Sitedeki diğer yayındaki yazılara "İlgili yazılar" bağlantıları. */
  internalLinks: boolean;
  /** Öne çıkan görsel = ilk ürünün görseli. */
  featuredImage: boolean;
  /** Yazı başında ortaklık bildirimi. */
  disclosure: boolean;
  publishStatus: "draft" | "publish";
  /** Üretimden sonra gönderilecek affiliate siteleri. */
  sites: string[];
  topic: string;
  guidance: string;
  year?: number;
}

// ── Panel seçenekleri (etiket + AI tarifi) ───────────────────────────────────

export const WORD_PRESETS = [600, 1000, 1500, 2000, 3000];
export const WORDS_MIN = 300;
export const WORDS_MAX = 5000;

export const AUDIENCES: { key: Audience; label: string; prompt: string }[] = [
  { key: "general", label: "Genel okur", prompt: "general shoppers with no special background" },
  { key: "beginner", label: "Yeni başlayanlar", prompt: "first-time buyers who need terms explained simply" },
  { key: "enthusiast", label: "Meraklılar / hobi", prompt: "enthusiasts who already know the basics and want details" },
  { key: "professional", label: "Profesyoneller", prompt: "professionals who use this kind of product for work" },
  { key: "business", label: "Küçük işletme / ofis", prompt: "small businesses and offices choosing for shared daily use" },
  { key: "parents", label: "Ebeveynler / aile", prompt: "parents and families" },
  { key: "students", label: "Öğrenciler", prompt: "students on a practical, everyday use case" },
];
export const READING_LEVELS: { key: ReadingLevel; label: string; prompt: string }[] = [
  { key: "simple", label: "Kolay (kısa cümleler)", prompt: "simple: short sentences, everyday words, explain every technical term" },
  { key: "standard", label: "Standart", prompt: "standard: clear, moderately detailed" },
  { key: "advanced", label: "İleri (teknik)", prompt: "advanced: precise technical vocabulary is fine, assume prior knowledge" },
];
export const POVS: { key: PointOfView; label: string; prompt: string }[] = [
  { key: "we", label: "Biz (editör ekibi)", prompt: 'first person plural as an editorial team ("we"). "We" summarise specifications and aggregated feedback; never claim hands-on testing' },
  { key: "you_informal", label: "Sen (samimi)", prompt: "address the reader directly and informally (Turkish: \"sen\", German: \"du\")" },
  { key: "you_formal", label: "Siz (resmi)", prompt: "address the reader directly and politely (Turkish: \"siz\", German: \"Sie\")" },
  { key: "neutral", label: "Tarafsız (3. şahıs)", prompt: "neutral third person, no \"I/we\"" },
];
export const TITLE_STYLES: { key: TitleStyle; label: string; prompt: string }[] = [
  { key: "auto", label: "Otomatik", prompt: "" },
  { key: "question", label: "Soru", prompt: "phrase the title as a question the shopper asks" },
  { key: "howto", label: "Nasıl…?", prompt: 'start the title with a "how to" phrase in the target language' },
  { key: "list", label: "Sayılı liste", prompt: "a numbered list title (the number = number of products or tips)" },
  { key: "benefit", label: "Fayda odaklı", prompt: "lead with the main benefit for the reader (no exaggeration)" },
  { key: "versus", label: "X vs Y", prompt: 'use the "X vs Y" pattern with the product names' },
  { key: "year", label: "Yıl içeren", prompt: "include the current year in the title" },
];
export const INTRO_STYLES: { key: IntroStyle; label: string; prompt: string }[] = [
  { key: "auto", label: "Otomatik", prompt: "" },
  { key: "direct", label: "Doğrudan cevap", prompt: "answer the reader's main question in the first two sentences, then explain" },
  { key: "problem", label: "Sorun → çözüm", prompt: "start with the problem the reader wants to solve, then how this kind of product helps" },
  { key: "question", label: "Soru ile", prompt: "open with a short question to the reader" },
  { key: "scenario", label: "Kullanım senaryosu", prompt: "open with a short, realistic everyday usage scenario (no invented statistics)" },
];
export const CTA_STYLES: { key: CtaStyle; label: string; prompt: string }[] = [
  { key: "soft", label: "Yumuşak", prompt: "one friendly closing sentence inviting the reader to check the current details on the retailer's page — no price, no urgency, no pressure" },
  { key: "neutral", label: "Nötr / bilgi verici", prompt: "one neutral informative closing sentence (e.g. that details and availability can be checked on the retailer's page) — no price, no urgency" },
  { key: "none", label: "Yok", prompt: "" },
];
export const BOX_PLACEMENTS: { key: BoxPlacement; label: string }[] = [
  { key: "section", label: "Her ürün bölümünde (başlığın altında)" },
  { key: "end", label: "Yazının sonunda topluca" },
  { key: "none", label: "Ürün kutusu yok" },
];
export const INCLUDE_LABELS: Record<keyof ArticleIncludes, string> = {
  summary: "Özet / kısaca kutusu (TL;DR)",
  prosCons: "Artılar – eksiler",
  comparisonTable: "Karşılaştırma tablosu",
  specsTable: "Teknik özellik tablosu",
  faq: "Sık sorulan sorular",
  whoFor: "Kimler için / kimler almamalı",
  verdict: "Sonuç / karar",
};

// ── Varsayılanlar ────────────────────────────────────────────────────────────

const ALL_ON: ArticleIncludes = { summary: true, prosCons: true, comparisonTable: true, specsTable: true, faq: true, whoFor: true, verdict: true };
const KIND_WORDS: Record<ArticleKind, number> = {
  review: 1500, compare: 1800, versus: 1500, roundup: 2000, alternatives: 1600, guide: 2000, howto: 1200, faq: 1000, project: 900,
};
const LENGTH_WORDS: Record<ContentLength, number> = { short: 850, normal: 1450, long: 2200 };

export function defaultArticleSettings(kind: ArticleKind = "review"): ArticleSettings {
  return {
    tone: "neutral", words: KIND_WORDS[kind] ?? 1500, audience: "general", readingLevel: "standard", pov: "neutral",
    titleStyle: kind === "versus" ? "versus" : kind === "roundup" ? "list" : kind === "howto" ? "howto" : kind === "faq" ? "question" : "auto",
    focusKeyword: "", keywords: [], seoMeta: true, headings: "h2h3", sections: 0, intro: "auto",
    include: { ...ALL_ON, comparisonTable: kind === "compare" || kind === "versus" || kind === "roundup" || kind === "alternatives" },
    faqCount: kind === "faq" ? 10 : 5, cta: "soft", productBoxes: "section", internalLinks: true, featuredImage: true, disclosure: true,
    publishStatus: "draft", sites: [], topic: "", guidance: "",
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// eslint-disable-next-line no-control-regex
const cleanLine = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
/** Büyük/küçük harf ve Türkçe ı/i farkı gözetmeyen karşılaştırma anahtarı. */
const fold = (s: string) => s.toLocaleLowerCase("tr").replace(/ı/g, "i");
const pick = <T extends string>(v: unknown, list: { key: T }[], d: T): T => (list.some((x) => x.key === v) ? (v as T) : d);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const int = (v: unknown, min: number, max: number, d: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && v !== null && v !== "" ? Math.max(min, Math.min(max, n)) : d;
};

/** Panelden (ya da eski kayıttan) gelen ayar → güvenli, tam biçim. Bilinmeyen değerler türün varsayılanına düşer. */
export function normalizeArticleSettings(raw: unknown, kind: ArticleKind = "review"): ArticleSettings {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = defaultArticleSettings(kind);
  const legacyWords = o.length === "short" || o.length === "normal" || o.length === "long" ? LENGTH_WORDS[o.length] : d.words;
  const inc = (o.include && typeof o.include === "object" ? o.include : {}) as Record<string, unknown>;
  const include = Object.fromEntries((Object.keys(ALL_ON) as (keyof ArticleIncludes)[]).map((k) => [k, bool(inc[k], d.include[k])])) as unknown as ArticleIncludes;
  const keywords = (Array.isArray(o.keywords) ? o.keywords : typeof o.keywords === "string" ? o.keywords.split(",") : [])
    .map((k) => cleanLine(k, 60)).filter(Boolean).filter((k, i, a) => a.findIndex((x) => fold(x) === fold(k)) === i).slice(0, 8);
  const sites = (Array.isArray(o.sites) ? o.sites : []).filter((x): x is string => typeof x === "string" && UUID.test(x)).slice(0, 20);
  // eslint-disable-next-line no-control-regex
  const guidance = typeof o.guidance === "string" ? o.guidance.replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").trim().slice(0, 1000) : "";
  const year = int(o.year, 2000, 2100, 0);
  return {
    tone: CONTENT_TONES.some((t) => t.key === o.tone) ? String(o.tone) : d.tone,
    words: int(o.words, WORDS_MIN, WORDS_MAX, legacyWords),
    audience: pick(o.audience, AUDIENCES, d.audience),
    readingLevel: pick(o.readingLevel, READING_LEVELS, d.readingLevel),
    pov: pick(o.pov, POVS, d.pov),
    titleStyle: pick(o.titleStyle, TITLE_STYLES, d.titleStyle),
    focusKeyword: cleanLine(o.focusKeyword, 80),
    keywords,
    seoMeta: bool(o.seoMeta, d.seoMeta),
    headings: o.headings === "h2" || o.headings === "h2h3" ? o.headings : d.headings,
    sections: o.sections === 0 || o.sections === "0" ? 0 : int(o.sections, 2, 12, d.sections),
    intro: pick(o.intro, INTRO_STYLES, d.intro),
    include,
    faqCount: int(o.faqCount, 1, kind === "faq" ? 20 : 12, d.faqCount),
    cta: pick(o.cta, CTA_STYLES, d.cta),
    productBoxes: pick(o.productBoxes, BOX_PLACEMENTS, d.productBoxes),
    internalLinks: bool(o.internalLinks, d.internalLinks),
    featuredImage: bool(o.featuredImage, d.featuredImage),
    disclosure: bool(o.disclosure, d.disclosure),
    publishStatus: o.publishStatus === "publish" ? "publish" : "draft",
    sites,
    topic: cleanLine(o.topic, 120),
    guidance,
    ...(year ? { year } : {}),
  };
}

// ── Kelime sayısı / bütçe ────────────────────────────────────────────────────

/** HTML/düz metindeki kelime sayısı (etiketler atılır; harf/rakam içeren parçalar sayılır). */
export function countWords(text: string | null | undefined): number {
  const t = String(text ?? "").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ");
  return t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** Hedefe göre izin verilen aralık (±%15). */
export const wordRange = (words: number): [number, number] => [Math.round(words * 0.85), Math.round(words * 1.15)];

/** Gerçek kelime sayısı hedefe göre: "ok" (±%25 içinde), "short", "long". */
export function wordFit(actual: number, target: number): "ok" | "short" | "long" {
  if (!target) return "ok";
  if (actual < target * 0.75) return "short";
  if (actual > target * 1.35) return "long";
  return "ok";
}

/** Kelime başına token (Türkçe/Almanca/Arapça/Japonca daha çok parçalanır). */
const DENSE = new Set(["tr", "de", "ar", "ja", "pl", "nl", "sv"]);
/** Çıktı token tavanı: metin + JSON/HTML payı; sağlayıcı sınırlarına takılmasın diye 16k ile sınırlı. */
export function maxTokensForWords(words: number, lang: string): number {
  const per = DENSE.has(lang) ? 2.2 : 1.6;
  return Math.max(6000, Math.min(16000, Math.round(words * per * 1.25 + 2500)));
}
/** AI isteğinin zaman aşımı (uzun yazı tek istekte 90 sn'yi aşabilir; nginx sınırı 300 sn). */
export const timeoutForWords = (words: number): number => Math.max(90_000, Math.min(240_000, 60_000 + words * 45));

// ── İstem satırları ─────────────────────────────────────────────────────────

const label = <T extends string>(list: { key: T; prompt: string }[], k: T) => list.find((x) => x.key === k)?.prompt ?? "";

/**
 * Ayarların isteme eklenen bölümü. Hariç tutulan bölümler için AI'dan BOŞ değer istenir (render da ayarı uygular).
 * `n` = ürün sayısı (tek üründe karşılaştırma tablosu istenmez).
 */
export function settingsPromptBlock(s: ArticleSettings, kind: ArticleKind, n: number): string {
  const [lo, hi] = wordRange(s.words);
  const out: string[] = [];
  out.push(`TARGET LENGTH: about ${s.words} words of article text in total (acceptable range ${lo}-${hi}). Distribute the words across the sections; do not pad with repetition.`);
  out.push(`AUDIENCE: ${label(AUDIENCES, s.audience)}.`);
  out.push(`READING LEVEL: ${label(READING_LEVELS, s.readingLevel)}.`);
  out.push(`POINT OF VIEW: ${label(POVS, s.pov)}.`);
  const ts = label(TITLE_STYLES, s.titleStyle);
  if (ts) out.push(`TITLE STYLE: ${ts}.`);
  const intro = label(INTRO_STYLES, s.intro);
  if (intro) out.push(`INTRO STYLE: ${intro}.`);
  if (s.focusKeyword) {
    out.push(`SEO FOCUS KEYWORD: "${s.focusKeyword}" — use it naturally in the title, in the first paragraph, in one <h2> heading${s.seoMeta ? " and in the meta description" : ""}. Never stuff keywords.`);
  }
  if (s.keywords.length) out.push(`SECONDARY KEYWORDS (use each at most twice, only where natural): ${s.keywords.map((k) => `"${k}"`).join(", ")}.`);
  if (!s.seoMeta) out.push(`Return "seoTitle" and "metaDescription" as empty strings.`);
  out.push(s.headings === "h2"
    ? "HEADINGS: use only <h2> headings inside bodyHtml (no <h3>)."
    : "HEADINGS: use <h2> for main sections and <h3> for sub-sections where helpful.");
  if (s.sections) out.push(`STRUCTURE: bodyHtml must contain about ${s.sections} <h2> sections.`);
  const inc = s.include;
  out.push(inc.summary ? `"summary": 3-5 short key takeaways for a "quick summary" box at the top.` : `"summary": return [].`);
  out.push(inc.prosCons ? "pros/cons: fill them for every item." : `pros/cons: return [] for every item.`);
  if (n >= 2 && (kind === "compare" || kind === "versus")) out.push(`"comparison": required (5-9 criteria).`);
  else if (n >= 2 && inc.comparisonTable) out.push(`"comparison": include a criteria matrix (5-8 criteria) for all products.`);
  else out.push(`"comparison": null.`);
  out.push(inc.whoFor ? `"whoFor": {"for": 2-5 kinds of buyers it suits, "notFor": 1-4 kinds of buyers who should look elsewhere}.` : `"whoFor": {"for": [], "notFor": []}.`);
  out.push(inc.faq ? `"faq": exactly ${s.faqCount} items.` : `"faq": return [].`);
  out.push(inc.verdict ? `"verdict": required.` : `"verdict": return "".`);
  const cta = label(CTA_STYLES, s.cta);
  out.push(cta ? `"cta": ${cta}.` : `"cta": return "".`);
  return out.join("\n") + styleBlock({ tone: s.tone, guidance: s.guidance });
}

/** Düzenleyici/sihirbaz için kısa Türkçe özet satırı. */
export function settingsSummary(s: ArticleSettings): string {
  const name = <T extends string>(list: { key: T; label: string }[], k: T) => list.find((x) => x.key === k)?.label ?? k;
  return [
    `${s.words.toLocaleString("tr-TR")} kelime`,
    CONTENT_TONES.find((t) => t.key === s.tone)?.label ?? s.tone,
    name(AUDIENCES, s.audience), name(READING_LEVELS, s.readingLevel), name(POVS, s.pov),
    s.focusKeyword ? `odak: “${s.focusKeyword}”` : "",
    s.headings === "h2" ? "yalnız H2" : "H2 + H3",
  ].filter(Boolean).join(" · ");
}
