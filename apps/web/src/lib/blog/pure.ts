// Blog üretimi — SAF, istemci-güvenli yardımcılar ve tipler.
// @velocity/db veya AI çağrısı İÇERMEZ (istemci bileşenleri buradan güvenle import eder).

export type ContentType = "blog" | "product";
export type Tone = "profesyonel" | "samimi" | "bilgilendirici" | "ikna" | "esprili" | "akademik" | "gazeteci" | "tarafsiz";
export type Person = "third" | "first_sg" | "first_pl";
export type LengthKey = "kisa" | "normal" | "uzun" | "cokuzun" | "ekstra";
export type HeadingLevel = "h2" | "h3" | "h4" | "h5" | "h6";
export interface OutlineItem { level: HeadingLevel; heading: string }
export interface Enrich { faq: boolean; boldKeywords: boolean; conclusion: boolean; youtube: boolean }
export interface BlogSeoFields { seoTitle: string; seoDescription: string; focusKeyword: string }
export interface SeoResult extends BlogSeoFields { keywords: string[] }
export interface TitleSuggestion { title: string; score: number } // score: 0-100 (SEO + tıklanabilirlik)

export interface GeoSettings {
  enabled: boolean;          // GEO (yapay zeka aramaları) optimizasyonu
  targetQuestions: string;   // hedeflenen sorular (satır satır)
  entityClarity: boolean;    // varlık/terim netliği
  citeStats: boolean;        // istatistik/kaynak vurgusu
  authorAuthority: boolean;  // E-E-A-T / otorite dili
  conversational: boolean;   // sohbet/soru-cevap tonu (AI cevaplarına uygun)
}
export interface ContentSettings {
  contentType: ContentType;
  language: string;
  tone: Tone;
  person: Person;
  lengthKey: LengthKey;
  useH3: boolean;
  humanize: boolean;         // AI Humanizer: insan yazımı gibi, dedektörlere yakalanmayan
  enrich: Enrich;
  geo: GeoSettings;
}
export const DEFAULT_GEO: GeoSettings = { enabled: true, targetQuestions: "", entityClarity: true, citeStats: true, authorAuthority: true, conversational: true };
export const DEFAULT_SETTINGS: ContentSettings = {
  contentType: "blog", language: "Türkçe", tone: "profesyonel", person: "third", lengthKey: "normal", useH3: true, humanize: true,
  enrich: { faq: false, boldKeywords: true, conclusion: false, youtube: false },
  geo: DEFAULT_GEO,
};

export const LENGTH_MAP: Record<LengthKey, { words: string; h2: string; label: string }> = {
  kisa: { words: "300-500", h2: "2-3", label: "Kısa" },
  normal: { words: "600-1000", h2: "4-6", label: "Normal" },
  uzun: { words: "1200-1800", h2: "7-10", label: "Uzun" },
  cokuzun: { words: "2000-3000", h2: "12-15", label: "Çok Uzun" },
  ekstra: { words: "3500+", h2: "20+", label: "Ekstra Uzun" },
};
const TONE_MAP: Record<Tone, string> = {
  profesyonel: "profesyonel ve güven veren", samimi: "samimi ve sıcak", bilgilendirici: "bilgilendirici ve açıklayıcı",
  ikna: "ikna edici ve harekete geçiren", esprili: "esprili ve eğlenceli", akademik: "akademik ve titiz",
  gazeteci: "gazeteci/haber dili", tarafsiz: "dürüst ve tarafsız",
};
const PERSON_MAP: Record<Person, string> = {
  third: "3. şahıs (objektif) anlatım", first_sg: "1. tekil şahıs (ben dili, kişisel deneyim)", first_pl: "1. çoğul şahıs (biz dili, kurumsal)",
};

/** Ayarları prompt yönergesine çevirir. */
export function styleDirectives(s: ContentSettings): string {
  const len = LENGTH_MAP[s.lengthKey];
  return [
    `Dil: ${s.language}.`,
    `Ton: ${TONE_MAP[s.tone]}.`,
    `Anlatım: ${PERSON_MAP[s.person]}.`,
    `Uzunluk: yaklaşık ${len.words} kelime, ${len.h2} adet H2 bölüm.`,
    s.useH3 ? "Gerektiğinde H3 alt başlıkları da kullan." : "Yalnız H2 seviyesinde kal, alt başlık kullanma.",
  ].join(" ");
}

/** URL slug (permalink). */
export function slugify(s: string): string {
  const tr: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", İ: "i" };
  return (s || "").toLowerCase().replace(/[çğıöşüİ]/g, (m) => tr[m] ?? m)
    .replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

/** İçerik HTML'inden kısa özet (ilk paragraf, ~160 karakter). */
export function excerptFromHtml(html: string, max = 160): string {
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim() + "…";
}

export interface ImagePlacement { heading: string | null; url: string; alt: string }
/** İçerik görsellerini seçilen başlıkların hemen ardına gömer (eşleşmezse sona). Saf/testlenebilir. */
export function insertImagesIntoContent(html: string, placements: ImagePlacement[]): string {
  let out = html;
  const tail: string[] = [];
  for (const p of placements) {
    if (!p.url) continue;
    const img = `<img src="${p.url}" alt="${(p.alt || "").replace(/"/g, "&quot;")}" />`;
    if (p.heading) {
      const re = new RegExp(`(<h[2-6][^>]*>\\s*${escapeReg(p.heading.trim())}\\s*</h[2-6]>)`, "i");
      if (re.test(out)) { out = out.replace(re, `$1\n${img}`); continue; }
    }
    tail.push(img);
  }
  return tail.length ? out + "\n" + tail.join("\n") : out;
}
function escapeReg(s: string): string { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

export interface GeneratedPost { title: string; content: string; excerpt: string; outline: OutlineItem[]; seo: BlogSeoFields; duplicate: boolean }
export interface GenerateOptions {
  topic: string; title?: string; settings?: ContentSettings;
  productName?: string; productUrl?: string; internalLink?: { name: string; url: string };
  avoidTitles?: string[]; withSeo?: boolean; outline?: OutlineItem[];
}
