"use server";
import { getChannelCredentials, getActiveAiConfigForTenant, getImageProviderKeysForTenant, getChannel, setChannelSettings, listGeneratedTitles, listPublishedProductLinksForChannel, logAiUsage, type ChannelCredentials } from "@velocity/db";
import { randomUUID } from "node:crypto";
import { currentTenantId } from "@/lib/tenant";
import { safeFetch } from "@/lib/safeFetch";
import { wpV2Request } from "@/lib/woo/client";
import { channelSeoPlugin } from "@/lib/channels/seoPlugin";
import { wooSeoMeta, seoMetaKeys, type SeoPlugin } from "@/lib/msc/seoMeta";
import {
  generateTitlesCore, generateOutlineCore, generateContentCore, generateSeoCore, generateProductStory, generateTopicWithTitles, generateGeoQuestions, generateOnePost,
  DEFAULT_SETTINGS,
  type OutlineItem, type BlogSeoFields, type GeneratedPost, type ContentSettings, type SeoResult, type ContentType, type TitleSuggestion,
} from "@/lib/blog/generate";

export type { OutlineItem, BlogSeoFields, GeneratedPost, ContentSettings, SeoResult, ContentType, Tone, Person, LengthKey, HeadingLevel, Enrich, ImagePlacement, TitleSuggestion, GeoSettings } from "@/lib/blog/generate";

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

/** AI hazırlık durumu — içerik üretimi Gemini anahtarı gerektirir (görsel üretimi için zorunlu). */
export async function getAiReadiness(): Promise<{ aiConfigured: boolean; geminiConfigured: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { aiConfigured: false, geminiConfigured: false };
  const [cfg, keys] = await Promise.all([getActiveAiConfigForTenant(tid), getImageProviderKeysForTenant(tid)]);
  return { aiConfigured: !!cfg, geminiConfigured: !!keys.gemini };
}

// ————————————————————————————————— IndexNow (hızlı indeksleme) —————————————————————————————————
function host(url: string): string { try { return new URL(url).host; } catch { return ""; } }

// IndexNow anahtarı SİTE (kanal) düzeyinde — her sitenin kök dizininde <key>.txt barındırılmalı.
export async function getIndexNowInfo(channelId: string): Promise<{ key: string | null; host: string }> {
  const tid = await currentTenantId();
  if (!tid) return { key: null, host: "" };
  const ch = await getChannel(tid, channelId);
  return { key: ch?.settings?.indexnow?.key ?? null, host: ch ? host(ch.storeUrl) : "" };
}
export async function saveIndexNowKey(channelId: string, key?: string): Promise<{ ok: boolean; key?: string; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    const ch = await getChannel(tid, channelId);
    if (!ch) return { ok: false, error: "Site bulunamadı." };
    const trimmed = (key ?? "").trim();
    const finalKey = trimmed || ch.settings?.indexnow?.key || randomUUID().replace(/-/g, "");
    await setChannelSettings(tid, channelId, { indexnow: { key: finalKey } });
    return { ok: true, key: finalKey };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
/** IndexNow'a URL bildirir (Bing/Yandex vb.). Anahtar dosyası <host>/<key>.txt sitede yayında olmalı. */
export async function submitIndexNow(channelId: string, urls: string[]): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ch = await getChannel(tid, channelId);
  if (!ch) return { ok: false, error: "Site bulunamadı." };
  const key = ch.settings?.indexnow?.key;
  const h = host(ch.storeUrl);
  if (!key || !h) return { ok: false, error: "IndexNow anahtarı ayarlanmadı (Site Ayarları)." };
  const list = urls.filter(Boolean);
  if (!list.length) return { ok: false, error: "Bildirilecek URL yok." };
  try {
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ host: h, key, keyLocation: `https://${h}/${key}.txt`, urlList: list }),
    });
    if (!res.ok && res.status !== 202 && res.status !== 200) return { ok: false, error: `IndexNow HTTP ${res.status}` };
    return { ok: true };
  } catch (e) { return { ok: false, error: "IndexNow gönderilemedi: " + (e as Error).message }; }
}
/* eslint-disable @typescript-eslint/no-explicit-any */

// ————————————————————————————————— Yazılar (CRUD) —————————————————————————————————
export interface WpPost { id: number; title: string; status: string; date: string; link: string; categoryIds: number[] }
export interface WpPostDetail { id: number; title: string; content: string; excerpt: string; status: string; categoryIds: number[]; tagIds: number[]; featuredMediaId: number; featuredImageUrl: string | null; seoTitle: string; seoDescription: string; focusKeyword: string }
export interface WpPostInput { id?: number; title: string; content: string; excerpt?: string; status?: string; slug?: string; date?: string; categoryIds?: number[]; tagIds?: number[]; featuredMediaId?: number | null; attachMediaIds?: number[]; seoTitle?: string; seoDescription?: string; focusKeyword?: string }
export interface WpTerm { id: number; name: string }

export async function listWpPosts(channelId: string): Promise<{ ok: boolean; items?: WpPost[]; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const items: WpPost[] = [];
    for (let page = 1; page <= 10; page++) {
      const res = await wpV2Request(c, `/posts?per_page=100&page=${page}&status=publish,draft,pending,private,future&orderby=date&order=desc&_fields=id,title,status,date,link,categories`);
      if (!res.ok) return { ok: false, error: await errMsg(res) };
      const arr = (await res.json()) as Record<string, any>[];
      items.push(...arr.map((p) => ({ id: Number(p.id), title: String(p.title?.rendered ?? "(başlıksız)"), status: String(p.status ?? ""), date: String(p.date ?? ""), link: String(p.link ?? ""), categoryIds: (p.categories ?? []).map(Number) })));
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
  if (input.slug?.trim()) body.slug = input.slug.trim();
  if (input.date) body.date = input.date; // "Planla" için ileri tarih (ISO)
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
      if (!keys.pexels) return { ok: false, error: "Pexels anahtarı yok. Araçlar → Entegrasyonlar'dan ekleyin." };
      const res = await fetch(`https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=24&page=${page}&locale=tr-TR`, { headers: { Authorization: keys.pexels } });
      if (!res.ok) return { ok: false, error: `Pexels HTTP ${res.status}` };
      const j = (await res.json()) as any;
      const items: StockImage[] = (j.photos ?? []).map((p: any) => ({ id: String(p.id), thumb: String(p.src?.medium ?? p.src?.small ?? ""), full: String(p.src?.large2x ?? p.src?.large ?? p.src?.original ?? ""), alt: String(p.alt ?? query), credit: String(p.photographer ?? "Pexels"), creditUrl: String(p.url ?? "https://www.pexels.com") }));
      return { ok: true, items };
    }
    if (!keys.unsplash) return { ok: false, error: "Unsplash anahtarı yok. Araçlar → Entegrasyonlar'dan ekleyin." };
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
    const img = await safeFetch(imageUrl);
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

/** Gemini 2.5 Flash Image ile prompt'tan görsel üretip WP medya kütüphanesine yükler.
 * referenceImageUrl verilirse (ör. ürünün ilk görseli) referans olarak eklenir → daha tutarlı/ilgili görsel. */
export async function generateAiBlogImage(channelId: string, prompt: string, postId?: number, referenceImageUrl?: string): Promise<UploadResult> {
  if (!prompt.trim()) return { ok: false, error: "Görsel için bir açıklama (prompt) girin." };
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const keys = await getImageProviderKeysForTenant(tid);
  if (!keys.gemini) return { ok: false, error: "Gemini anahtarı yok. Araçlar → Entegrasyonlar'dan bir Gemini anahtarı kaydedin." };
  try {
    // Referans görseli (ürün) indirip parça olarak ekle → ürüne sadık, konuyla ilgili görsel.
    const reqParts: any[] = [];
    let promptText = prompt.trim();
    if (referenceImageUrl) {
      try {
        const ri = await safeFetch(referenceImageUrl, { signal: AbortSignal.timeout(20_000) });
        if (ri.ok) {
          const ct = ri.headers.get("content-type") || "image/jpeg";
          if (ct.startsWith("image/")) {
            const b64 = Buffer.from(await ri.arrayBuffer()).toString("base64");
            reqParts.push({ inlineData: { mimeType: ct, data: b64 } });
            promptText = `Referans görseldeki ürünü/nesneyi koruyarak, ona sadık ve konuyla tutarlı yeni bir blog görseli üret. ${promptText}`;
          }
        }
      } catch { /* referans indirilemedi → prompt-only devam */ }
    }
    // Görsel üzerinde KESİNLİKLE metin/yazı olmasın.
    promptText = `${promptText} ÇOK ÖNEMLİ: Görselin üzerinde HİÇBİR yazı, harf, kelime, rakam, başlık, alt yazı, filigran veya logo OLMASIN — yalnızca saf görsel/fotoğraf üret.`;
    reqParts.push({ text: promptText });
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent", {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": keys.gemini },
      body: JSON.stringify({ contents: [{ role: "user", parts: reqParts }], generationConfig: { responseModalities: ["IMAGE"] } }),
      signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok) return { ok: false, error: `Gemini ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}` };
    const j = (await res.json()) as any;
    const um = j.usageMetadata ?? {};
    void logAiUsage({
      tenantId: tid, feature: "blog_image", provider: "gemini", modelId: "gemini-2.5-flash-image",
      inputTokens: um.promptTokenCount ?? 0, outputTokens: (um.candidatesTokenCount ?? 0) + (um.thoughtsTokenCount ?? 0),
    }).catch(() => {});
    const parts = (j.candidates?.[0]?.content?.parts ?? []) as any[];
    const inline = parts.find((p) => p?.inlineData?.data)?.inlineData;
    if (!inline?.data) return { ok: false, error: "Gemini görsel döndürmedi (içerik politikası veya model erişimi olabilir)." };
    const buf = Buffer.from(String(inline.data), "base64");
    return await pushBufferToWp(c, buf, String(inline.mimeType || "image/png"), prompt.trim().slice(0, 80), postId);
  } catch (e) { return { ok: false, error: "AI görsel üretilemedi: " + (e as Error).message }; }
}

/** İçerik için AI ile birden çok (varsayılan 3) TUTARLI ve konuyla ilgili görsel üretir. */
export async function generateContentImages(channelId: string, topic: string, title: string, count = 3, referenceImageUrl?: string): Promise<{ ok: boolean; images?: { mediaId: number; sourceUrl: string; alt: string }[]; error?: string }> {
  if (!topic.trim() && !title.trim()) return { ok: false, error: "Önce konu/başlık girin." };
  const n = Math.max(3, Math.min(5, count));
  const base = (title || topic).trim();
  const style = "Tümü AYNI görsel stil, tutarlı renk paleti ve ışık; fotogerçekçi, yüksek kalite; birbiriyle uyumlu bir görsel seri.";
  try {
    const jobs = Array.from({ length: n }, (_, i) =>
      generateAiBlogImage(channelId, `"${base}" konulu blog yazısı için ${i + 1}/${n} numaralı içerik görseli. Konu: "${topic}". Görsel doğrudan bu konuyla İLGİLİ olmalı; alakasız sahne kullanma. ${style}`, undefined, referenceImageUrl));
    const results = await Promise.all(jobs);
    const images = results.filter((r) => r.ok && r.mediaId && r.sourceUrl).map((r, i) => ({ mediaId: r.mediaId!, sourceUrl: r.sourceUrl!, alt: `${topic || title} ${i + 1}` }));
    if (!images.length) return { ok: false, error: results.find((r) => !r.ok)?.error ?? "Görsel üretilemedi." };
    return { ok: true, images };
  } catch (e) { return { ok: false, error: "Görseller üretilemedi: " + (e as Error).message }; }
}

// ————————————————————————————————— AI içerik üretimi —————————————————————————————————
async function aiCfg() {
  const tid = await currentTenantId();
  if (!tid) return { err: "Oturum yok." as const };
  const cfg = await getActiveAiConfigForTenant(tid);
  if (!cfg) return { err: "AI yapılandırması yok. Araçlar → Entegrasyonlar'dan API anahtarı + model seçin." as const };
  return { cfg };
}

/** Dedup için "tekrarlanmayacak" başlıklar: sitedeki mevcut WP yazı başlıkları + üretim logu. */
async function gatherAvoidTitles(channelId: string, tid: string): Promise<string[]> {
  const set = new Set<string>();
  try { const r = await listWpPosts(channelId); if (r.ok) r.items?.forEach((p) => { if (p.title) set.add(p.title); }); } catch { /* WP okunamadı */ }
  try { (await listGeneratedTitles(tid, channelId)).forEach((g) => { if (g.title) set.add(g.title); }); } catch { /* log okunamadı */ }
  return [...set];
}

const sett = (s?: ContentSettings): ContentSettings => s ?? DEFAULT_SETTINGS;

/** Konu önerisi + o konuya puanlı başlıklar (tek AI çağrısı). Blogda site bağlamını (yazı+ürün) kullanır. */
export async function suggestTopic(channelId: string, contentType: ContentType, productName?: string, language?: string): Promise<{ ok: boolean; topic?: string; titles?: TitleSuggestion[]; error?: string }> {
  const tid = await currentTenantId(); if (!tid) return { ok: false, error: "Oturum yok." };
  const a = await aiCfg(); if (a.err) return { ok: false, error: a.err };
  if (contentType === "product" && !productName?.trim()) return { ok: false, error: "Önce tanıtılacak ürünü seçin." };
  try {
    let existingTitles: string[] | undefined; let productNames: string[] | undefined;
    if (contentType !== "product") {
      try { const r = await listWpPosts(channelId); if (r.ok) existingTitles = (r.items ?? []).map((p) => p.title).filter(Boolean); } catch { /* yok */ }
      try { productNames = (await listPublishedProductLinksForChannel(tid, channelId)).map((p) => p.name); } catch { /* yok */ }
    }
    const { topic, titles } = await generateTopicWithTitles(a.cfg, { contentType, language: language || "Türkçe", productName, existingTitles, productNames });
    if (!topic) return { ok: false, error: "Konu üretilemedi." };
    return { ok: true, topic, titles };
  } catch (e) { return { ok: false, error: "Konu önerilemedi: " + (e as Error).message }; }
}

/** GEO hedeflenen sorular: başlık+konu+outline'dan AI ile üretir. */
export async function generateGeoQuestionsAction(title: string, topic: string, outline: OutlineItem[], settings?: ContentSettings): Promise<{ ok: boolean; questions?: string[]; error?: string }> {
  if (!title.trim() && !topic.trim()) return { ok: false, error: "Önce başlık/konu girin." };
  const a = await aiCfg(); if (a.err) return { ok: false, error: a.err };
  try {
    const qs = await generateGeoQuestions(a.cfg, { title, topic, outline, language: sett(settings).language });
    if (!qs.length) return { ok: false, error: "Soru üretilemedi." };
    return { ok: true, questions: qs };
  } catch (e) { return { ok: false, error: "Sorular üretilemedi: " + (e as Error).message }; }
}

/** Ürün Tanıtım türü için kısa anlatı/açı (outline+içerik bunu kullanır). */
export async function generateStoryAction(productName: string, topic: string, settings?: ContentSettings): Promise<{ ok: boolean; story?: string; error?: string }> {
  if (!productName.trim()) return { ok: false, error: "Ürün seçin." };
  const a = await aiCfg(); if (a.err) return { ok: false, error: a.err };
  try { return { ok: true, story: await generateProductStory(a.cfg, productName, topic, sett(settings)) }; }
  catch (e) { return { ok: false, error: "Hikâye üretilemedi: " + (e as Error).message }; }
}

export async function generateBlogTitles(channelId: string, topic: string, settings?: ContentSettings, productName?: string, story?: string): Promise<{ ok: boolean; titles?: TitleSuggestion[]; error?: string }> {
  if (!topic.trim()) return { ok: false, error: "Önce konu girin." };
  const tid = await currentTenantId(); if (!tid) return { ok: false, error: "Oturum yok." };
  const a = await aiCfg(); if (a.err) return { ok: false, error: a.err };
  try {
    const avoid = await gatherAvoidTitles(channelId, tid);
    const titles = await generateTitlesCore(a.cfg, topic, sett(settings), productName, avoid, story);
    if (!titles.length) return { ok: false, error: "Başlık üretilemedi." };
    return { ok: true, titles };
  } catch (e) { return { ok: false, error: "Başlıklar üretilemedi: " + (e as Error).message }; }
}

export async function generateBlogOutline(topic: string, title: string, settings?: ContentSettings, productName?: string, story?: string): Promise<{ ok: boolean; outline?: OutlineItem[]; error?: string }> {
  if (!title.trim()) return { ok: false, error: "Önce başlık girin/seçin." };
  const a = await aiCfg(); if (a.err) return { ok: false, error: a.err };
  try {
    const outline = await generateOutlineCore(a.cfg, topic, title, sett(settings), productName, story);
    if (!outline.length) return { ok: false, error: "Outline boş döndü." };
    return { ok: true, outline };
  } catch (e) { return { ok: false, error: "Outline üretilemedi: " + (e as Error).message }; }
}

export interface ContentOpts { productName?: string; productUrl?: string; internalLink?: { name: string; url: string }; keyword?: string; story?: string }
export async function generateBlogContent(topic: string, title: string, outline: OutlineItem[], settings?: ContentSettings, opts?: ContentOpts): Promise<{ ok: boolean; html?: string; error?: string }> {
  if (!title.trim()) return { ok: false, error: "Önce başlık girin/seçin." };
  const a = await aiCfg(); if (a.err) return { ok: false, error: a.err };
  try {
    const html = await generateContentCore(a.cfg, topic, title, outline, sett(settings), opts);
    return { ok: true, html };
  } catch (e) { return { ok: false, error: "İçerik üretilemedi: " + (e as Error).message }; }
}

export type BlogSeo = SeoResult;
/** SEO başlığı/açıklaması/odak kelime + aday anahtar kelimeler üretir. */
export async function generateBlogSeo(channelId: string, title: string, settings?: ContentSettings, topic?: string, content?: string): Promise<{ ok: boolean; seo?: SeoResult; error?: string }> {
  if (!title.trim()) return { ok: false, error: "Önce başlık girin/seçin." };
  const a = await aiCfg(); if (a.err) return { ok: false, error: a.err };
  try {
    const seo = await generateSeoCore(a.cfg, title, sett(settings), topic, content);
    if (!seo.seoTitle && !seo.seoDescription) return { ok: false, error: "SEO üretilemedi." };
    return { ok: true, seo };
  } catch (e) { return { ok: false, error: "SEO üretilemedi: " + (e as Error).message }; }
}

export interface FullPostOpts { title?: string; settings?: ContentSettings; productName?: string; productUrl?: string; internalLink?: { name: string; url: string }; outline?: OutlineItem[] }
/** Tam otomatik: (hikâye)→başlık→outline→içerik→SEO; site+log başlıklarını tekrarlamaz. */
export async function generateFullPost(channelId: string, topic: string, opts?: FullPostOpts): Promise<{ ok: boolean; post?: GeneratedPost; error?: string }> {
  if (!topic.trim()) return { ok: false, error: "Önce konu girin." };
  const tid = await currentTenantId(); if (!tid) return { ok: false, error: "Oturum yok." };
  const a = await aiCfg(); if (a.err) return { ok: false, error: a.err };
  try {
    const avoid = await gatherAvoidTitles(channelId, tid);
    const withSeo = !!(await siteSeoPlugin(channelId));
    const post = await generateOnePost(a.cfg, { topic, title: opts?.title, settings: opts?.settings, productName: opts?.productName, productUrl: opts?.productUrl, internalLink: opts?.internalLink, outline: opts?.outline, avoidTitles: avoid, withSeo });
    return { ok: true, post };
  } catch (e) { return { ok: false, error: "İçerik üretilemedi: " + (e as Error).message }; }
}
