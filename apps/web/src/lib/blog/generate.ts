import type { ActiveAiConfig } from "@velocity/db";
import { normalizeBlogTitle } from "@velocity/db";
import { generateText, extractJson } from "../ai/generate";

// Blog AI üretim çekirdeği — hem sihirbaz (UI) hem worker (zamanlı planlar) tarafından kullanılır.
// "use server" YOK; worker relative import ile çağırır. Saf/testlenebilir tutulur.

export type ContentType = "blog" | "product";
export type Tone = "profesyonel" | "samimi" | "bilgilendirici" | "ikna" | "esprili" | "akademik" | "gazeteci" | "tarafsiz";
export type Person = "third" | "first_sg" | "first_pl";
export type LengthKey = "kisa" | "normal" | "uzun" | "cokuzun" | "ekstra";
export type HeadingLevel = "h2" | "h3" | "h4" | "h5" | "h6";
export interface OutlineItem { level: HeadingLevel; heading: string }
export interface Enrich { faq: boolean; boldKeywords: boolean; conclusion: boolean; youtube: boolean }
export interface BlogSeoFields { seoTitle: string; seoDescription: string; focusKeyword: string }

export interface ContentSettings {
  contentType: ContentType;
  language: string;   // "Türkçe" | "English" | …
  tone: Tone;
  person: Person;
  lengthKey: LengthKey;
  useH3: boolean;
  enrich: Enrich;
}
export const DEFAULT_SETTINGS: ContentSettings = {
  contentType: "blog", language: "Türkçe", tone: "profesyonel", person: "third", lengthKey: "normal", useH3: true,
  enrich: { faq: false, boldKeywords: true, conclusion: false, youtube: false },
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

const prodCtx = (name?: string) => (name && name.trim() ? ` Bu içerik "${name.trim()}" ürününü doğal biçimde öne çıkarmalı (aşırıya kaçmadan, kullanım senaryolarıyla).` : "");

/** URL slug (permalink). */
export function slugify(s: string): string {
  const tr: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", İ: "i" };
  return (s || "").toLowerCase().replace(/[çğıöşüİ]/g, (m) => tr[m] ?? m)
    .replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

/** Ürün Tanıtım türü: ürüne dair kısa bir anlatı/açı üretir (outline+içerik bunu kullanır). */
export async function generateProductStory(cfg: ActiveAiConfig, productName: string, topic: string, s: ContentSettings): Promise<string> {
  const system = `Sen bir içerik stratejistisin. ${s.language} dilinde, bir ürünü doğal biçimde tanıtacak blog yazısı için 3-4 cümlelik bir anlatı/açı (hikâye çerçevesi) üretirsin. YALNIZ düz metin döndür.`;
  const user = `Ürün: "${productName}". Konu/bağlam: "${topic}". Bu ürünü bir problem-çözüm hikâyesiyle tanıtacak kısa bir açı yaz (kullanım senaryosu, kime hitap ettiği).`;
  return (await generateText(cfg, system, user, 400)).trim();
}

/** Başlık önerileri. avoid verilirse "bunları tekrarlama" denir. */
export async function generateTitlesCore(cfg: ActiveAiConfig, topic: string, s: ContentSettings, productName?: string, avoid?: string[], story?: string): Promise<string[]> {
  const avoidLine = avoid && avoid.length ? `\nŞu başlıkları VE bunlara çok benzeyenleri KULLANMA: ${avoid.slice(0, 40).map((t) => `"${t}"`).join(", ")}.` : "";
  const system = `Sen bir SEO içerik stratejistisin. ${s.language} dilinde, tıklanabilir ama spam olmayan blog başlıkları üretirsin. YALNIZ JSON: {"basliklar":["...","..."]}. Başka metin yok.`;
  const user = `Konu: "${topic}".${prodCtx(productName)}${story ? ` Açı: ${story}` : ""} SERP ve GEO için öne çıkacak 6 blog başlığı öner.${avoidLine}`;
  const obj = extractJson<{ basliklar?: string[] }>(await generateText(cfg, system, user, 400));
  return (obj?.basliklar ?? []).map(String).map((x) => x.trim()).filter(Boolean).slice(0, 8);
}

export async function generateOutlineCore(cfg: ActiveAiConfig, topic: string, title: string, s: ContentSettings, productName?: string, story?: string): Promise<OutlineItem[]> {
  const len = LENGTH_MAP[s.lengthKey];
  const levels = s.useH3 ? "h2/h3/h4" : "yalnız h2";
  const system = `Sen bir SEO içerik editörüsün. ${s.language} dilinde hiyerarşik outline üretirsin. YALNIZ JSON: {"outline":[{"level":"h2","heading":"..."}]}. level ${levels} olabilir. Başka metin yok.`;
  const user = `Konu: "${topic}". Başlık: "${title}".${prodCtx(productName)}${story ? ` Açı: ${story}` : ""} ${styleDirectives(s)} Yaklaşık ${len.h2} ana bölüm (H2) içeren, problem→çözüm akışlı bir outline üret.`;
  const obj = extractJson<{ outline?: Array<{ level?: string; heading?: string; title?: string }> }>(await generateText(cfg, system, user, 900));
  const ok = ["h2", "h3", "h4", "h5", "h6"];
  return (obj?.outline ?? []).map((x) => ({ level: (ok.includes(x?.level ?? "") ? x!.level : "h2") as HeadingLevel, heading: String(x?.heading ?? x?.title ?? "").trim() })).filter((x) => x.heading);
}

export async function generateContentCore(cfg: ActiveAiConfig, topic: string, title: string, outline: OutlineItem[], s: ContentSettings, opts?: { productName?: string; productUrl?: string; internalLink?: { name: string; url: string }; keyword?: string; story?: string }): Promise<string> {
  const outlineText = outline.map((o) => `${o.level.toUpperCase()}: ${o.heading}`).join("\n");
  const { enrich } = s;
  const parts: string[] = [];
  if (opts?.productName?.trim()) {
    const cta = opts.productUrl?.trim() ? `<a href="${opts.productUrl.trim()}">Ürünü İncele →</a>` : "bir 'Ürünü İncele →' bağlantısı (#)";
    parts.push(`İçeriğin SONUNDA "${opts.productName.trim()}" ürününü öne çıkaran bir kart ekle (MUTLAKA <blockquote>, div KULLANMA): <blockquote><p><strong>${opts.productName.trim()}</strong> — kısa öneri.</p><p>${cta}</p></blockquote>`);
  }
  if (opts?.internalLink?.name?.trim() && opts.internalLink.url.trim()) parts.push(`İçeride uygun bir yerde "${opts.internalLink.name.trim()}" ürününe şu bağlantıyla doğal bir iç link ver: <a href="${opts.internalLink.url.trim()}">${opts.internalLink.name.trim()}</a>.`);
  if (enrich.boldKeywords && opts?.keyword?.trim()) parts.push(`Odak anahtar kelimeyi ("${opts.keyword.trim()}") ve önemli terimleri metinde <strong> ile vurgula (abartma).`);
  if (enrich.conclusion) parts.push(`En sonda "Sonuç" başlıklı (h2) özetleyici bir bölüm ekle.`);
  if (enrich.faq) parts.push(`En sonda "Sıkça Sorulan Sorular" başlıklı (h2) 3-5 soruluk bir SSS bölümü ekle (her soru <h3>, cevap <p>).`);
  const system = `Sen deneyimli bir SEO+GEO içerik yazarısın. ${styleDirectives(s)} Çıktı YALNIZ şu HTML gövde etiketleri: h2/h3/h4/h5/h6/p/ul/ol/li/strong/em/a/blockquote. <div>, <span>, inline style, <html>/<head>/<body>, markdown veya kod bloğu KULLANMA.`;
  const user = `Konu: "${topic}". Başlık: "${title}".${prodCtx(opts?.productName)}${opts?.story ? ` Açı: ${opts.story}` : ""} Aşağıdaki outline'ı AYNI sırada ve seviyelerle kullan; her başlık altında doğal, bilgilendirici paragraflar yaz. Problem→çözüm akışı.${parts.length ? "\n- " + parts.join("\n- ") : ""}\n\nOutline:\n${outlineText}`;
  return (await generateText(cfg, system, user, 4000)).trim();
}

export interface SeoResult extends BlogSeoFields { keywords: string[] }
export async function generateSeoCore(cfg: ActiveAiConfig, title: string, s: ContentSettings, topic?: string, contentHtml?: string): Promise<SeoResult> {
  const plain = (contentHtml ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1500);
  const system = `Sen bir SEO uzmanısın. ${s.language} dilinde. YALNIZ JSON: {"seoTitle":"...","seoDescription":"...","focusKeyword":"...","keywords":["...","..."]}. seoTitle ≤60, seoDescription ≤155 karakter; keywords 4-6 aday anahtar kelime. Başka metin yok.`;
  const user = `Başlık: "${title}".${topic ? ` Konu: "${topic}".` : ""}${plain ? `\nÖzet: ${plain}` : ""} SERP+GEO için optimize SEO başlığı, meta açıklaması, odak kelime ve aday anahtar kelimeler üret.`;
  const obj = extractJson<Partial<SeoResult>>(await generateText(cfg, system, user, 500));
  const kws = (obj?.keywords ?? []).map(String).map((x) => x.trim()).filter(Boolean);
  const focus = String(obj?.focusKeyword ?? kws[0] ?? "").trim();
  return { seoTitle: String(obj?.seoTitle ?? "").trim(), seoDescription: String(obj?.seoDescription ?? "").trim(), focusKeyword: focus, keywords: kws.length ? kws : (focus ? [focus] : []) };
}

/** İçerik HTML'inden kısa özet (ilk paragraf, ~160 karakter). */
export function excerptFromHtml(html: string, max = 160): string {
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim() + "…";
}

/** İçerik görsellerini seçilen başlıkların hemen ardına gömer (eşleşmezse sona). Saf/testlenebilir. */
export interface ImagePlacement { heading: string | null; url: string; alt: string }
export function insertImagesIntoContent(html: string, placements: ImagePlacement[]): string {
  let out = html;
  const tail: string[] = [];
  for (const p of placements) {
    if (!p.url) continue;
    const img = `<img src="${p.url}" alt="${(p.alt || "").replace(/"/g, "&quot;")}" />`;
    if (p.heading) {
      // Başlık metnini içeren ilk h2-h6 etiketinin kapanışından sonra ekle.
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

/** Tam otomatik: (hikâye)→başlık→outline→içerik→(seo). avoidTitles ile dedup. Worker + planlar için. */
export async function generateOnePost(cfg: ActiveAiConfig, opts: GenerateOptions): Promise<GeneratedPost> {
  const s = opts.settings ?? DEFAULT_SETTINGS;
  const avoid = opts.avoidTitles ?? [];
  const avoidNorm = new Set(avoid.map(normalizeBlogTitle).filter(Boolean));
  const story = s.contentType === "product" && opts.productName ? await generateProductStory(cfg, opts.productName, opts.topic, s) : undefined;
  let title = opts.title?.trim() || "";
  if (!title) {
    const titles = await generateTitlesCore(cfg, opts.topic, s, opts.productName, avoid, story);
    title = titles.find((t) => !avoidNorm.has(normalizeBlogTitle(t))) || titles[0] || opts.topic;
  }
  const duplicate = avoidNorm.has(normalizeBlogTitle(title));
  const outline = opts.outline?.length ? opts.outline : await generateOutlineCore(cfg, opts.topic, title, s, opts.productName, story);
  const seo = opts.withSeo === false ? { seoTitle: "", seoDescription: "", focusKeyword: "", keywords: [] } : await generateSeoCore(cfg, title, s, opts.topic);
  const content = await generateContentCore(cfg, opts.topic, title, outline, s, { productName: opts.productName, productUrl: opts.productUrl, internalLink: opts.internalLink, keyword: seo.focusKeyword, story });
  return { title, content, excerpt: excerptFromHtml(content), outline, seo, duplicate };
}
