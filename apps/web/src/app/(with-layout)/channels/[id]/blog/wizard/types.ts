import type { ContentType, Tone, Person, LengthKey, Enrich, OutlineItem, TitleSuggestion, GeoSettings } from "../../blogActions";

export interface ContentImage { mediaId: number; url: string; alt: string; heading: string | null }

export interface WizardDraft {
  // 1 · Konsept
  contentType: ContentType;
  productId: string; productName: string; productUrl: string;
  topic: string; story: string;
  // 2 · Ayarlar
  language: string; tone: Tone; person: Person; lengthKey: LengthKey; useH3: boolean; humanize: boolean;
  geo: GeoSettings;
  // 3 · Yapı
  title: string; outline: OutlineItem[]; titles: TitleSuggestion[];
  // 4 · Meta & SEO
  seoTitle: string; seoDescription: string; focusKeyword: string; keywords: string[]; slug: string;
  // 5 · Görsel & Zenginleştirme
  featuredMediaId: number; featuredUrl: string | null;
  contentImages: ContentImage[];
  enrich: Enrich;
  // 6 · Yayınla
  categoryIds: number[]; tagIds: number[];
  internalLinkEnabled: boolean; internalProductId: string; internalName: string; internalUrl: string;
  publishMode: "draft" | "publish" | "schedule"; scheduleAt: string;
  indexNow: boolean;
  // üretilen
  content: string;
}

export const EMPTY_DRAFT: WizardDraft = {
  contentType: "blog", productId: "", productName: "", productUrl: "", topic: "", story: "",
  language: "Türkçe", tone: "profesyonel", person: "third", lengthKey: "normal", useH3: true, humanize: true,
  geo: { enabled: true, targetQuestions: "", entityClarity: true, citeStats: true, authorAuthority: true, conversational: true },
  title: "", outline: [], titles: [],
  seoTitle: "", seoDescription: "", focusKeyword: "", keywords: [], slug: "",
  featuredMediaId: 0, featuredUrl: null, contentImages: [],
  enrich: { faq: false, boldKeywords: true, conclusion: false, youtube: false },
  categoryIds: [], tagIds: [],
  internalLinkEnabled: false, internalProductId: "", internalName: "", internalUrl: "",
  publishMode: "draft", scheduleAt: "", indexNow: false,
  content: "",
};

export const LANGUAGES = ["Türkçe", "English", "Deutsch", "Français", "Español", "العربية", "Русский"];
export const TONES: { key: Tone; label: string }[] = [
  { key: "profesyonel", label: "Profesyonel" }, { key: "samimi", label: "Samimi" },
  { key: "bilgilendirici", label: "Bilgilendirici" }, { key: "ikna", label: "İkna Edici" },
  { key: "esprili", label: "Esprili" }, { key: "akademik", label: "Akademik" },
  { key: "gazeteci", label: "Gazeteci Dili" }, { key: "tarafsiz", label: "Dürüst & Tarafsız" },
];
export const PERSONS: { key: Person; label: string; desc: string }[] = [
  { key: "third", label: "Genel (3. Şahıs)", desc: "Objektif anlatım." },
  { key: "first_sg", label: "Ben Dili (1. Tekil)", desc: "Kişisel deneyim." },
  { key: "first_pl", label: "Biz Dili (1. Çoğul)", desc: "Kurumsal/Ekip dili." },
];
export const LENGTHS: { key: LengthKey; label: string; words: string; h2: string }[] = [
  { key: "kisa", label: "Kısa", words: "300-500 kelime", h2: "2–3 H2" },
  { key: "normal", label: "Normal", words: "600-1000 kelime", h2: "4–6 H2" },
  { key: "uzun", label: "Uzun", words: "1200-1800 kelime", h2: "7–10 H2" },
  { key: "cokuzun", label: "Çok Uzun", words: "2000-3000 kelime", h2: "12–15 H2" },
  { key: "ekstra", label: "Ekstra Uzun", words: "3500+ kelime", h2: "20+ H2" },
];
export const HEADING_LEVELS = ["h2", "h3", "h4", "h5", "h6"] as const;

/** Draft → engine ContentSettings (server action'lara geçmek için). */
export function draftSettings(d: WizardDraft) {
  return { contentType: d.contentType, language: d.language, tone: d.tone, person: d.person, lengthKey: d.lengthKey, useH3: d.useH3, humanize: d.humanize, enrich: d.enrich, geo: d.geo };
}
