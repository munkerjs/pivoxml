"use server";
import { getChannelCredentials, getActiveAiConfigForTenant, getImageProviderKeysForTenant, getChannel, type ChannelCredentials } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { wpV2Request } from "@/lib/woo/client";
import { generateText, extractJson } from "@/lib/ai/generate";
import { channelSeoPlugin } from "@/lib/channels/seoPlugin";
import { wooSeoMeta, seoMetaKeys, type SeoPlugin } from "@/lib/msc/seoMeta";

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

/** Sitede seçili SEO eklentisi (rankmath/seopress) veya null. */
async function siteSeoPlugin(channelId: string): Promise<SeoPlugin | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const ch = await getChannel(tid, channelId);
  return ch ? channelSeoPlugin({ settings: ch.settings }) : null;
}
export async function getBlogSeoPlugin(channelId: string): Promise<{ plugin: SeoPlugin | null }> {
  return { plugin: await siteSeoPlugin(channelId) };
}
/* eslint-disable @typescript-eslint/no-explicit-any */

// ————————————————————————————————— Yazılar (CRUD) —————————————————————————————————
export interface WpPost { id: number; title: string; status: string; date: string; link: string }
export interface WpPostDetail { id: number; title: string; content: string; excerpt: string; status: string; categoryIds: number[]; tagIds: number[]; featuredMediaId: number; featuredImageUrl: string | null; seoTitle: string; seoDescription: string; focusKeyword: string }
export interface WpPostInput { id?: number; title: string; content: string; excerpt?: string; status?: string; categoryIds?: number[]; tagIds?: number[]; featuredMediaId?: number | null; attachMediaIds?: number[]; seoTitle?: string; seoDescription?: string; focusKeyword?: string }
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
    const res = await wpV2Request(c, `/posts/${id}?context=edit&_embed=wp:featuredmedia`);
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    const p = (await res.json()) as Record<string, any>;
    const featuredMediaId = Number(p.featured_media ?? 0) || 0;
    const embedded = p._embedded?.["wp:featuredmedia"]?.[0];
    const featuredImageUrl = embedded?.source_url ? String(embedded.source_url) : null;
    // SEO meta'sını sitedeki eklentinin anahtarlarından oku (REST'te kayıtlıysa gelir).
    const plugin = await siteSeoPlugin(channelId);
    let seoTitle = "", seoDescription = "", focusKeyword = "";
    if (plugin && p.meta) { const k = seoMetaKeys(plugin); seoTitle = String(p.meta[k.title] ?? ""); seoDescription = String(p.meta[k.description] ?? ""); focusKeyword = String(p.meta[k.focus] ?? ""); }
    return { ok: true, item: {
      id: Number(p.id), title: String(p.title?.raw ?? p.title?.rendered ?? ""), content: String(p.content?.raw ?? ""), excerpt: String(p.excerpt?.raw ?? ""),
      status: String(p.status ?? "draft"), categoryIds: (p.categories ?? []).map(Number), tagIds: (p.tags ?? []).map(Number),
      featuredMediaId, featuredImageUrl, seoTitle, seoDescription, focusKeyword,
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
  // featured_media: sayı → ayarla, 0/null → temizle. undefined → dokunma.
  if (input.featuredMediaId !== undefined) body.featured_media = input.featuredMediaId ?? 0;
  // SEO meta'sını sitedeki eklentiye göre yaz (Rank Math / SEOPress). Eklenti yoksa gönderilmez.
  const plugin = await siteSeoPlugin(channelId);
  if (plugin && (input.seoTitle !== undefined || input.seoDescription !== undefined || input.focusKeyword !== undefined)) {
    const pairs = wooSeoMeta(plugin, { title: input.seoTitle, description: input.seoDescription, focusKeyword: input.focusKeyword });
    if (pairs.length) body.meta = Object.fromEntries(pairs.map((x) => [x.key, x.value]));
  }
  try {
    const res = input.id
      ? await wpV2Request(c, `/posts/${input.id}`, { method: "POST", body: JSON.stringify(body) })
      : await wpV2Request(c, "/posts", { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    const p = (await res.json()) as Record<string, any>;
    const postId = Number(p.id);
    // Bu oturumda yüklenen tüm medyayı yazıya bağla (post silinince ?parent ile temizlenebilsin).
    if (postId && input.attachMediaIds?.length) {
      await Promise.allSettled(input.attachMediaIds.map((mid) =>
        wpV2Request(c, `/media/${mid}`, { method: "POST", body: JSON.stringify({ post: postId }) })));
    }
    return { ok: true, id: postId, link: String(p.link ?? "") };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteWpPost(channelId: string, id: number): Promise<{ ok: boolean; error?: string; mediaDeleted?: number; mediaFailed?: number }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    // 1) Silmeden ÖNCE bu yazıya ait medya kimliklerini topla: öne çıkan + parent==postId ekleri.
    //    (WordPress yazıyı silince eklenmiş medyayı otomatik silmez.)
    const mediaIds = new Set<number>();
    try {
      const meta = await wpV2Request(c, `/posts/${id}?context=edit&_fields=featured_media`);
      if (meta.ok) { const fm = Number(((await meta.json()) as any)?.featured_media ?? 0); if (fm > 0) mediaIds.add(fm); }
    } catch { /* öne çıkan alınamadı — devam */ }
    try {
      for (let page = 1; page <= 10; page++) {
        const m = await wpV2Request(c, `/media?parent=${id}&per_page=100&page=${page}&_fields=id`);
        if (!m.ok) break;
        const arr = (await m.json()) as Record<string, any>[];
        arr.forEach((x) => { const mid = Number(x?.id ?? 0); if (mid > 0) mediaIds.add(mid); });
        if (arr.length < 100) break;
      }
    } catch { /* ekli medya listelenemedi — devam */ }

    // 2) Yazıyı sil.
    const res = await wpV2Request(c, `/posts/${id}?force=true`, { method: "DELETE" });
    if (!res.ok) return { ok: false, error: await errMsg(res) };

    // 3) Toplanan medyayı temizle (hatalar yazı silmeyi bozmaz).
    let mediaDeleted = 0, mediaFailed = 0;
    for (const mid of mediaIds) {
      try {
        const dm = await wpV2Request(c, `/media/${mid}?force=true`, { method: "DELETE" });
        if (dm.ok) mediaDeleted++; else mediaFailed++;
      } catch { mediaFailed++; }
    }
    return { ok: true, mediaDeleted, mediaFailed };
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

// ————————————————————————————————— Görseller (Pexels/Unsplash + WP medya) —————————————————————————————————
export type ImageSource = "pexels" | "unsplash";
export interface StockImage { id: string; thumb: string; full: string; alt: string; credit: string; creditUrl: string; downloadTrigger?: string }

/** Kiracının kayıtlı anahtarıyla Pexels/Unsplash görsel araması. channelId gereksiz — kiracı bağlamı yeterli. */
export async function searchStockImages(source: ImageSource, query: string, page = 1): Promise<{ ok: boolean; items?: StockImage[]; error?: string }> {
  if (!query.trim()) return { ok: false, error: "Arama terimi girin." };
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const keys = await getImageProviderKeysForTenant(tid);
  try {
    if (source === "pexels") {
      if (!keys.pexels) return { ok: false, error: "Pexels anahtarı yok. Araçlar → Yapay Zeka'dan ekleyin." };
      const res = await fetch(`https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=24&page=${page}&locale=tr-TR`, { headers: { Authorization: keys.pexels } });
      if (!res.ok) return { ok: false, error: `Pexels HTTP ${res.status}` };
      const j = (await res.json()) as any;
      const items: StockImage[] = (j.photos ?? []).map((p: any) => ({ id: String(p.id), thumb: String(p.src?.medium ?? p.src?.small ?? ""), full: String(p.src?.large2x ?? p.src?.large ?? p.src?.original ?? ""), alt: String(p.alt ?? query), credit: String(p.photographer ?? "Pexels"), creditUrl: String(p.url ?? "https://www.pexels.com") }));
      return { ok: true, items };
    }
    if (!keys.unsplash) return { ok: false, error: "Unsplash anahtarı yok. Araçlar → Yapay Zeka'dan ekleyin." };
    const res = await fetch(`https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&per_page=24&page=${page}`, { headers: { Authorization: `Client-ID ${keys.unsplash}` } });
    if (!res.ok) return { ok: false, error: `Unsplash HTTP ${res.status}` };
    const j = (await res.json()) as any;
    const items: StockImage[] = (j.results ?? []).map((p: any) => ({ id: String(p.id), thumb: String(p.urls?.small ?? p.urls?.thumb ?? ""), full: String(p.urls?.regular ?? p.urls?.full ?? ""), alt: String(p.alt_description ?? p.description ?? query), credit: String(p.user?.name ?? "Unsplash"), creditUrl: String(p.links?.html ?? "https://unsplash.com"), downloadTrigger: p.links?.download_location ? String(p.links.download_location) : undefined }));
    return { ok: true, items };
  } catch (e) { return { ok: false, error: "Görsel araması başarısız: " + (e as Error).message }; }
}

type UploadResult = { ok: boolean; mediaId?: number; sourceUrl?: string; error?: string };

/** Ham bayt'ı WP medya kütüphanesine yükler; alt metni + (varsa) yazıya (parent) bağlar. Ortak yükleme çekirdeği. */
async function pushBufferToWp(c: ChannelCredentials, buf: Uint8Array, contentType: string, alt: string, postId?: number): Promise<UploadResult> {
  const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : contentType.includes("gif") ? "gif" : "jpg";
  const safe = (alt || "gorsel").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "gorsel";
  const filename = `${safe}-${Date.now()}.${ext}`;
  const res = await wpV2Request(c, "/media", { method: "POST", headers: { "Content-Type": contentType, "Content-Disposition": `attachment; filename="${filename}"` }, body: buf as unknown as BodyInit });
  if (!res.ok) return { ok: false, error: await errMsg(res) };
  const m = (await res.json()) as Record<string, any>;
  const mediaId = Number(m.id);
  const patch: Record<string, unknown> = { alt_text: alt || "" };
  if (postId) patch.post = postId;
  try { await wpV2Request(c, `/media/${mediaId}`, { method: "POST", body: JSON.stringify(patch) }); } catch { /* meta güncellenemedi — kritik değil */ }
  return { ok: true, mediaId, sourceUrl: String(m.source_url ?? m.guid?.rendered ?? "") };
}

/**
 * Uzak görseli indirip WordPress medya kütüphanesine yükler. postId verilirse ekleme (parent) olarak bağlar
 * (yazı silinince ?parent ile temizlenebilsin). Unsplash için download_location tetiklenir (API kuralı).
 */
export async function uploadImageToWp(channelId: string, imageUrl: string, alt: string, postId?: number, downloadTrigger?: string): Promise<UploadResult> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    if (downloadTrigger) {
      const tid = await currentTenantId();
      const keys = tid ? await getImageProviderKeysForTenant(tid) : { unsplash: null };
      if (keys.unsplash) { try { await fetch(`${downloadTrigger}${downloadTrigger.includes("?") ? "&" : "?"}client_id=${keys.unsplash}`); } catch { /* tetikleme başarısız — kritik değil */ } }
    }
    const img = await fetch(imageUrl);
    if (!img.ok) return { ok: false, error: `Görsel indirilemedi (HTTP ${img.status}).` };
    const contentType = img.headers.get("content-type") || "image/jpeg";
    const buf = Buffer.from(await img.arrayBuffer());
    return await pushBufferToWp(c, buf, contentType, alt, postId);
  } catch (e) { return { ok: false, error: "Yükleme başarısız: " + (e as Error).message }; }
}

/** Kullanıcının cihazından seçtiği görseli (data URL) WP medya kütüphanesine yükler. */
export async function uploadLocalImageToWp(channelId: string, dataUrl: string, alt: string, postId?: number): Promise<UploadResult> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  const m = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(dataUrl);
  if (!m) return { ok: false, error: "Geçersiz görsel verisi." };
  const contentType = (m[1] || "image/jpeg").trim();
  if (!contentType.startsWith("image/")) return { ok: false, error: "Yalnız görsel dosyaları yüklenebilir." };
  try {
    const buf = m[2] ? Buffer.from(m[3], "base64") : Buffer.from(decodeURIComponent(m[3]), "utf8");
    if (!buf.length) return { ok: false, error: "Görsel boş." };
    return await pushBufferToWp(c, buf, contentType, alt, postId);
  } catch (e) { return { ok: false, error: "Yükleme başarısız: " + (e as Error).message }; }
}

/** Gemini 2.5 Flash Image ile prompt'tan görsel üretip WP medya kütüphanesine yükler. */
export async function generateAiBlogImage(channelId: string, prompt: string, postId?: number): Promise<UploadResult> {
  if (!prompt.trim()) return { ok: false, error: "Görsel için bir açıklama (prompt) girin." };
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const keys = await getImageProviderKeysForTenant(tid);
  if (!keys.gemini) return { ok: false, error: "Gemini anahtarı yok. Araçlar → Yapay Zeka'dan bir Gemini anahtarı kaydedin." };
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent", {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": keys.gemini },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt.trim() }] }], generationConfig: { responseModalities: ["IMAGE"] } }),
      signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok) return { ok: false, error: `Gemini ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}` };
    const j = (await res.json()) as any;
    const parts = (j.candidates?.[0]?.content?.parts ?? []) as any[];
    const inline = parts.find((p) => p?.inlineData?.data)?.inlineData;
    if (!inline?.data) return { ok: false, error: "Gemini görsel döndürmedi (içerik politikası veya model erişimi olabilir)." };
    const buf = Buffer.from(String(inline.data), "base64");
    return await pushBufferToWp(c, buf, String(inline.mimeType || "image/png"), prompt.trim().slice(0, 80), postId);
  } catch (e) { return { ok: false, error: "AI görsel üretilemedi: " + (e as Error).message }; }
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

export interface BlogSeo { seoTitle: string; seoDescription: string; focusKeyword: string }
/** Sitedeki SEO eklentisi (Rank Math/SEOPress) için SEO başlığı/açıklaması/odak kelime üretir. */
export async function generateBlogSeo(channelId: string, title: string, topic?: string, content?: string): Promise<{ ok: boolean; seo?: BlogSeo; error?: string }> {
  if (!title.trim()) return { ok: false, error: "Önce başlık girin/seçin." };
  const plugin = await siteSeoPlugin(channelId);
  if (!plugin) return { ok: false, error: "Sitede SEO eklentisi seçili değil (İzinler → SEO)." };
  const a = await aiCfg(); if (a.err) return { ok: false, error: a.err };
  const plain = (content ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1500);
  const system = "Sen bir SEO uzmanısın. Türkçe. YALNIZ şu biçimde JSON döndür: {\"seoTitle\":\"...\",\"seoDescription\":\"...\",\"focusKeyword\":\"...\"}. seoTitle ≤60 karakter, seoDescription ≤155 karakter, focusKeyword tek bir kısa öbek. Başka metin yok.";
  const user = `Başlık: "${title}".${topic ? ` Konu: "${topic}".` : ""}${plain ? `\nİçerik özeti: ${plain}` : ""}\nSERP ve GEO için optimize, tıklanabilir bir SEO başlığı, meta açıklaması ve odak anahtar kelime üret.`;
  try {
    const obj = extractJson<Partial<BlogSeo>>(await generateText(a.cfg, system, user, 400));
    const seo: BlogSeo = { seoTitle: String(obj?.seoTitle ?? "").trim(), seoDescription: String(obj?.seoDescription ?? "").trim(), focusKeyword: String(obj?.focusKeyword ?? "").trim() };
    if (!seo.seoTitle && !seo.seoDescription) return { ok: false, error: "SEO üretilemedi." };
    return { ok: true, seo };
  } catch (e) { return { ok: false, error: "SEO üretilemedi: " + (e as Error).message }; }
}
