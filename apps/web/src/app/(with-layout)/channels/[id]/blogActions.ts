"use server";
import { getChannelCredentials, getActiveAiConfigForTenant, type ChannelCredentials } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { wpV2Request } from "@/lib/woo/client";
import { generateText, extractJson } from "@/lib/ai/generate";

// ————————————————————————————————————————————————————————————————
// WordPress Yazılar (Blog) + AI içerik üretimi — canlı WP REST (/wp/v2).
// Yalnız WooCommerce/WordPress kanallarında; DB'de saklama yok.
// ————————————————————————————————————————————————————————————————

async function cred(channelId: string): Promise<ChannelCredentials | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return getChannelCredentials(tid, channelId);
}
async function errMsg(res: Response): Promise<string> {
  let m = `HTTP ${res.status}`;
  try { const j = await res.json(); if (j?.message) m = String(j.message); } catch { /* json değil */ }
  return m;
}
/* eslint-disable @typescript-eslint/no-explicit-any */

// ————————————————————————————————— Yazılar (CRUD) —————————————————————————————————
export interface WpPost { id: number; title: string; status: string; date: string; link: string }
export interface WpPostDetail { id: number; title: string; content: string; excerpt: string; status: string; categoryIds: number[]; tagIds: number[] }
export interface WpPostInput { id?: number; title: string; content: string; excerpt?: string; status?: string; categoryIds?: number[]; tagIds?: number[] }
export interface WpTerm { id: number; name: string }

export async function listWpPosts(channelId: string): Promise<{ ok: boolean; items?: WpPost[]; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const items: WpPost[] = [];
    for (let page = 1; page <= 10; page++) {
      const res = await wpV2Request(c, `/posts?per_page=100&page=${page}&status=publish,draft,pending,private,future&orderby=date&order=desc&_fields=id,title,status,date,link`);
      if (!res.ok) return { ok: false, error: await errMsg(res) };
      const arr = (await res.json()) as Record<string, any>[];
      items.push(...arr.map((p) => ({ id: Number(p.id), title: String(p.title?.rendered ?? "(başlıksız)"), status: String(p.status ?? ""), date: String(p.date ?? ""), link: String(p.link ?? "") })));
      if (arr.length < 100) break;
    }
    return { ok: true, items };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function getWpPost(channelId: string, id: number): Promise<{ ok: boolean; item?: WpPostDetail; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const res = await wpV2Request(c, `/posts/${id}?context=edit`);
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    const p = (await res.json()) as Record<string, any>;
    return { ok: true, item: {
      id: Number(p.id), title: String(p.title?.raw ?? p.title?.rendered ?? ""), content: String(p.content?.raw ?? ""), excerpt: String(p.excerpt?.raw ?? ""),
      status: String(p.status ?? "draft"), categoryIds: (p.categories ?? []).map(Number), tagIds: (p.tags ?? []).map(Number),
    } };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function saveWpPost(channelId: string, input: WpPostInput): Promise<{ ok: boolean; id?: number; link?: string; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (!input.title.trim()) return { ok: false, error: "Başlık zorunlu." };
  const body: Record<string, unknown> = {
    title: input.title, content: input.content ?? "", excerpt: input.excerpt ?? "", status: input.status || "draft",
    categories: input.categoryIds ?? [], tags: input.tagIds ?? [],
  };
  try {
    const res = input.id
      ? await wpV2Request(c, `/posts/${input.id}`, { method: "POST", body: JSON.stringify(body) })
      : await wpV2Request(c, "/posts", { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    const p = (await res.json()) as Record<string, any>;
    return { ok: true, id: Number(p.id), link: String(p.link ?? "") };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteWpPost(channelId: string, id: number): Promise<{ ok: boolean; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const res = await wpV2Request(c, `/posts/${id}?force=true`, { method: "DELETE" });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

async function listTerms(c: ChannelCredentials, kind: "categories" | "tags"): Promise<WpTerm[]> {
  const all: WpTerm[] = [];
  for (let page = 1; page <= 10; page++) {
    const res = await wpV2Request(c, `/${kind}?per_page=100&page=${page}&orderby=name&order=asc&_fields=id,name`);
    if (!res.ok) throw new Error(await errMsg(res));
    const arr = (await res.json()) as Record<string, any>[];
    all.push(...arr.map((t) => ({ id: Number(t.id), name: String(t.name ?? "") })));
    if (arr.length < 100) break;
  }
  return all;
}
export async function listWpCategories(channelId: string): Promise<{ ok: boolean; items?: WpTerm[]; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try { return { ok: true, items: await listTerms(c, "categories") }; } catch (e) { return { ok: false, error: (e as Error).message }; }
}
export async function listWpTags(channelId: string): Promise<{ ok: boolean; items?: WpTerm[]; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try { return { ok: true, items: await listTerms(c, "tags") }; } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ————————————————————————————————— AI içerik üretimi —————————————————————————————————
export interface OutlineItem { level: "h2" | "h3" | "h4"; heading: string }

async function aiCfg() {
  const tid = await currentTenantId();
  if (!tid) return { err: "Oturum yok." as const };
  const cfg = await getActiveAiConfigForTenant(tid);
  if (!cfg) return { err: "AI yapılandırması yok. Araçlar → Yapay Zeka'dan API anahtarı + model seçin." as const };
  return { cfg };
}
const prodCtx = (name?: string) => (name && name.trim() ? ` Bu içerik "${name.trim()}" ürününü doğal biçimde öne çıkarmalı (aşırıya kaçmadan, kullanım senaryolarıyla).` : "");

export async function generateBlogTitles(topic: string, productName?: string): Promise<{ ok: boolean; titles?: string[]; error?: string }> {
  if (!topic.trim()) return { ok: false, error: "Önce konu girin." };
  const a = await aiCfg(); if (a.err) return { ok: false, error: a.err };
  const system = "Sen bir SEO içerik stratejistisin. Türkçe, tıklanabilir ama spam olmayan blog başlıkları üretirsin. YALNIZ şu biçimde JSON döndür: {\"basliklar\":[\"...\",\"...\"]}. Başka metin yok.";
  const user = `Konu: "${topic}".${prodCtx(productName)} Bu konuda arama motoru (SERP) ve yapay zeka aramalarında (GEO) öne çıkacak 5 blog başlığı öner.`;
  try {
    const obj = extractJson<{ basliklar?: string[] }>(await generateText(a.cfg, system, user, 400));
    const titles = (obj?.basliklar ?? []).map(String).filter(Boolean).slice(0, 8);
    if (!titles.length) return { ok: false, error: "Başlık üretilemedi." };
    return { ok: true, titles };
  } catch (e) { return { ok: false, error: "Başlıklar üretilemedi: " + (e as Error).message }; }
}

export async function generateBlogOutline(topic: string, title: string, productName?: string): Promise<{ ok: boolean; outline?: OutlineItem[]; error?: string }> {
  if (!title.trim()) return { ok: false, error: "Önce başlık girin/seçin." };
  const a = await aiCfg(); if (a.err) return { ok: false, error: a.err };
  const system = "Sen bir SEO içerik editörüsün. Türkçe blog için hiyerarşik outline üretirsin. YALNIZ şu biçimde JSON döndür: {\"outline\":[{\"level\":\"h2\",\"heading\":\"...\"}]}. level yalnız h2/h3/h4. Başka metin yok.";
  const user = `Konu: "${topic}". Başlık: "${title}".${prodCtx(productName)} Problemi tanıtan, çözüm sunan, kullanım senaryolarıyla ilerleyen ve SERP+GEO için uygun 5-9 maddelik bir outline üret.`;
  try {
    const obj = extractJson<{ outline?: any[] }>(await generateText(a.cfg, system, user, 800));
    const outline: OutlineItem[] = (obj?.outline ?? []).map((x: any) => ({ level: (["h2", "h3", "h4"].includes(x?.level) ? x.level : "h2") as OutlineItem["level"], heading: String(x?.heading ?? x?.title ?? "").trim() })).filter((x: OutlineItem) => x.heading);
    if (!outline.length) return { ok: false, error: "Outline boş döndü." };
    return { ok: true, outline };
  } catch (e) { return { ok: false, error: "Outline üretilemedi: " + (e as Error).message }; }
}

export async function generateBlogContent(topic: string, title: string, outline: OutlineItem[], productName?: string, productUrl?: string): Promise<{ ok: boolean; html?: string; error?: string }> {
  if (!title.trim()) return { ok: false, error: "Önce başlık girin/seçin." };
  const a = await aiCfg(); if (a.err) return { ok: false, error: a.err };
  const outlineText = outline.map((o) => `${o.level.toUpperCase()}: ${o.heading}`).join("\n");
  const cta = productUrl && productUrl.trim() ? `<a href="${productUrl.trim()}">Ürünü İncele →</a>` : "bir 'Ürünü İncele →' bağlantısı (yer tutucu #)";
  const productLine = productName && productName.trim()
    ? `\nİçeriğin SONUNDA, "${productName.trim()}" ürününü öne çıkaran bir ürün kartı ekle. Kartı MUTLAKA <blockquote> ile sar (div KULLANMA): <blockquote><p><strong>${productName.trim()}</strong> — kısa bir öneri cümlesi.</p><p>${cta}</p></blockquote>`
    : "";
  const system = "Sen deneyimli bir SEO+GEO içerik yazarısın. Türkçe, akıcı, özgün, arama motoru ve yapay zeka aramaları için optimize blog yazıları yazarsın. Çıktı YALNIZ şu HTML gövde etiketleri: h2/h3/h4/p/ul/ol/li/strong/em/a/blockquote. <div>, <span>, inline style, <html>/<head>/<body>, markdown veya kod bloğu KULLANMA.";
  const user = `Konu: "${topic}". Başlık: "${title}". Aşağıdaki outline'ı AYNI sırada ve verilen başlık seviyeleriyle (h2/h3/h4) kullan; her başlık altında bilgilendirici, doğal paragraflar yaz.${prodCtx(productName)} Metin problem→çözüm akışında, kullanım senaryolı ve güven verici olsun.${productLine}\n\nOutline:\n${outlineText}`;
  try {
    const html = await generateText(a.cfg, system, user, 3500);
    return { ok: true, html: html.trim() };
  } catch (e) { return { ok: false, error: "İçerik üretilemedi: " + (e as Error).message }; }
}
