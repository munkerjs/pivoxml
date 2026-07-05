import type { ActiveAiConfig } from "@velocity/db";
import { normalizeBlogTitle } from "@velocity/db";
import { generateText, extractJson } from "../ai/generate";

// Blog AI üretim çekirdeği — hem UI server action'ları hem worker (zamanlı planlar) tarafından kullanılır.
// Not: "use server" YOK; worker relative import ile çağırır.

export interface OutlineItem { level: "h2" | "h3" | "h4"; heading: string }
export interface BlogSeoFields { seoTitle: string; seoDescription: string; focusKeyword: string }

const prodCtx = (name?: string) => (name && name.trim() ? ` Bu içerik "${name.trim()}" ürününü doğal biçimde öne çıkarmalı (aşırıya kaçmadan, kullanım senaryolarıyla).` : "");

/** Başlık önerileri. avoid verilirse modele "bunları tekrarlama" denir. */
export async function generateTitlesCore(cfg: ActiveAiConfig, topic: string, productName?: string, avoid?: string[]): Promise<string[]> {
  const avoidLine = avoid && avoid.length ? `\nŞu başlıkları VE bunlara çok benzeyenleri KULLANMA: ${avoid.slice(0, 40).map((t) => `"${t}"`).join(", ")}.` : "";
  const system = "Sen bir SEO içerik stratejistisin. Türkçe, tıklanabilir ama spam olmayan blog başlıkları üretirsin. YALNIZ şu biçimde JSON döndür: {\"basliklar\":[\"...\",\"...\"]}. Başka metin yok.";
  const user = `Konu: "${topic}".${prodCtx(productName)} Bu konuda arama motoru (SERP) ve yapay zeka aramalarında (GEO) öne çıkacak 6 blog başlığı öner.${avoidLine}`;
  const obj = extractJson<{ basliklar?: string[] }>(await generateText(cfg, system, user, 400));
  return (obj?.basliklar ?? []).map(String).map((s) => s.trim()).filter(Boolean).slice(0, 8);
}

export async function generateOutlineCore(cfg: ActiveAiConfig, topic: string, title: string, productName?: string): Promise<OutlineItem[]> {
  const system = "Sen bir SEO içerik editörüsün. Türkçe blog için hiyerarşik outline üretirsin. YALNIZ şu biçimde JSON döndür: {\"outline\":[{\"level\":\"h2\",\"heading\":\"...\"}]}. level yalnız h2/h3/h4. Başka metin yok.";
  const user = `Konu: "${topic}". Başlık: "${title}".${prodCtx(productName)} Problemi tanıtan, çözüm sunan, kullanım senaryolarıyla ilerleyen ve SERP+GEO için uygun 5-9 maddelik bir outline üret.`;
  const obj = extractJson<{ outline?: Array<{ level?: string; heading?: string; title?: string }> }>(await generateText(cfg, system, user, 800));
  return (obj?.outline ?? []).map((x) => ({ level: (["h2", "h3", "h4"].includes(x?.level ?? "") ? x!.level : "h2") as OutlineItem["level"], heading: String(x?.heading ?? x?.title ?? "").trim() })).filter((x) => x.heading);
}

export async function generateContentCore(cfg: ActiveAiConfig, topic: string, title: string, outline: OutlineItem[], productName?: string, productUrl?: string): Promise<string> {
  const outlineText = outline.map((o) => `${o.level.toUpperCase()}: ${o.heading}`).join("\n");
  const cta = productUrl && productUrl.trim() ? `<a href="${productUrl.trim()}">Ürünü İncele →</a>` : "bir 'Ürünü İncele →' bağlantısı (yer tutucu #)";
  const productLine = productName && productName.trim()
    ? `\nİçeriğin SONUNDA, "${productName.trim()}" ürününü öne çıkaran bir ürün kartı ekle. Kartı MUTLAKA <blockquote> ile sar (div KULLANMA): <blockquote><p><strong>${productName.trim()}</strong> — kısa bir öneri cümlesi.</p><p>${cta}</p></blockquote>`
    : "";
  const system = "Sen deneyimli bir SEO+GEO içerik yazarısın. Türkçe, akıcı, özgün, arama motoru ve yapay zeka aramaları için optimize blog yazıları yazarsın. Çıktı YALNIZ şu HTML gövde etiketleri: h2/h3/h4/p/ul/ol/li/strong/em/a/blockquote. <div>, <span>, inline style, <html>/<head>/<body>, markdown veya kod bloğu KULLANMA.";
  const user = `Konu: "${topic}". Başlık: "${title}". Aşağıdaki outline'ı AYNI sırada ve verilen başlık seviyeleriyle (h2/h3/h4) kullan; her başlık altında bilgilendirici, doğal paragraflar yaz.${prodCtx(productName)} Metin problem→çözüm akışında, kullanım senaryolı ve güven verici olsun.${productLine}\n\nOutline:\n${outlineText}`;
  return (await generateText(cfg, system, user, 3500)).trim();
}

export async function generateSeoCore(cfg: ActiveAiConfig, title: string, topic?: string, contentHtml?: string): Promise<BlogSeoFields> {
  const plain = (contentHtml ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1500);
  const system = "Sen bir SEO uzmanısın. Türkçe. YALNIZ şu biçimde JSON döndür: {\"seoTitle\":\"...\",\"seoDescription\":\"...\",\"focusKeyword\":\"...\"}. seoTitle ≤60 karakter, seoDescription ≤155 karakter, focusKeyword tek bir kısa öbek. Başka metin yok.";
  const user = `Başlık: "${title}".${topic ? ` Konu: "${topic}".` : ""}${plain ? `\nİçerik özeti: ${plain}` : ""}\nSERP ve GEO için optimize, tıklanabilir bir SEO başlığı, meta açıklaması ve odak anahtar kelime üret.`;
  const obj = extractJson<Partial<BlogSeoFields>>(await generateText(cfg, system, user, 400));
  return { seoTitle: String(obj?.seoTitle ?? "").trim(), seoDescription: String(obj?.seoDescription ?? "").trim(), focusKeyword: String(obj?.focusKeyword ?? "").trim() };
}

/** İçerik HTML'inden kısa bir özet (ilk paragraf düz metni, ~160 karakter). */
export function excerptFromHtml(html: string, max = 160): string {
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim() + "…";
}

export interface GeneratedPost { title: string; content: string; excerpt: string; outline: OutlineItem[]; seo: BlogSeoFields; duplicate: boolean }
export interface GenerateOptions { topic: string; title?: string; productName?: string; productUrl?: string; avoidTitles?: string[]; withSeo?: boolean }

/** Tam otomatik: başlık→outline→içerik→(seo) zinciri; avoidTitles ile dedup. */
export async function generateOnePost(cfg: ActiveAiConfig, opts: GenerateOptions): Promise<GeneratedPost> {
  const avoid = opts.avoidTitles ?? [];
  const avoidNorm = new Set(avoid.map(normalizeBlogTitle).filter(Boolean));
  let title = opts.title?.trim() || "";
  if (!title) {
    const titles = await generateTitlesCore(cfg, opts.topic, opts.productName, avoid);
    title = titles.find((t) => !avoidNorm.has(normalizeBlogTitle(t))) || titles[0] || opts.topic;
  }
  const duplicate = avoidNorm.has(normalizeBlogTitle(title));
  const outline = await generateOutlineCore(cfg, opts.topic, title, opts.productName);
  const content = await generateContentCore(cfg, opts.topic, title, outline, opts.productName, opts.productUrl);
  const seo = opts.withSeo === false ? { seoTitle: "", seoDescription: "", focusKeyword: "" } : await generateSeoCore(cfg, title, opts.topic, content);
  return { title, content, excerpt: excerptFromHtml(content), outline, seo, duplicate };
}
