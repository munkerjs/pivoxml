"use server";
import { getChannelCredentials, getActiveAiConfigForTenant, type ChannelCredentials } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { wpV2Request, vstRequest } from "@/lib/woo/client";
import { generateSeoCore, DEFAULT_SETTINGS } from "@/lib/blog/generate";

// ————————————————————————————————————————————————————————————————
// Sayfa/Kategori/Marka SEO meta (Rank Math / SeoPress) + AI üretimi.
// SEO okuma/yazma eklenti ucundan (velocity/v1/seo-meta) — eklenti anahtar eşlemesini yapar.
// Yalnız WooCommerce/WordPress kanallarında; DB'de saklama yok.
// ————————————————————————————————————————————————————————————————

/** Eklentinin normalize SEO alanları (sayfa + term ortak). */
export interface SeoFields { title: string; description: string; focus: string; noindex: boolean; ogTitle: string; ogDescription: string }
export interface WpPageRow { id: number; title: string; slug: string; status: string; link: string }
export type SeoObjType = "post" | "term";

/* eslint-disable @typescript-eslint/no-explicit-any */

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
/** SEO ucu (velocity/v1/seo-meta) hatası: 404 = eklenti bu ucu desteklemiyor (eski sürüm). */
async function seoErr(res: Response): Promise<string> {
  if (res.status === 404) return "Bu sitedeki eklenti SEO ucunu desteklemiyor (≥0.51.11 gerekir) — Site → Tasarım'dan güncelleyin.";
  return errMsg(res);
}

/** Sitenin WP sayfalarını listeler (wp/v2/pages). */
export async function listSitePages(channelId: string): Promise<{ ok: boolean; items?: WpPageRow[]; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const items: WpPageRow[] = [];
    for (let page = 1; page <= 10; page++) {
      const res = await wpV2Request(c, `/pages?per_page=100&page=${page}&status=publish,draft,pending,private,future&orderby=menu_order&order=asc&_fields=id,title,slug,link,status`);
      // Tam 100 katı sayfada, sıradaki istek WP'de 400 (rest_post_invalid_page_number) döner → önceki sayfalar
      // elde varsa hata verme, döngüyü bitir. Yalnız İLK istekte hata gerçek hatadır.
      if (!res.ok) { if (page > 1) break; return { ok: false, error: await errMsg(res) }; }
      const arr = (await res.json()) as Record<string, any>[];
      items.push(...arr.map((p) => ({ id: Number(p.id), title: String(p.title?.rendered ?? "(başlıksız)"), slug: String(p.slug ?? ""), status: String(p.status ?? ""), link: String(p.link ?? "") })));
      if (arr.length < 100) break;
    }
    return { ok: true, items };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Bir nesnenin (sayfa/term) mevcut SEO alanları + sitedeki SEO eklentisi. */
export async function getSeo(channelId: string, type: SeoObjType, id: number): Promise<{ ok: boolean; plugin?: string; seo?: SeoFields; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const res = await vstRequest(c, `/seo-meta?type=${type}&id=${id}`);
    if (!res.ok) return { ok: false, error: await seoErr(res) };
    const j = (await res.json()) as { plugin?: string; seo?: SeoFields };
    return { ok: true, plugin: j.plugin ?? "", seo: j.seo };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** SEO alanlarını yazar (yalnız verilen alanlar). */
export async function saveSeo(channelId: string, type: SeoObjType, id: number, seo: Partial<SeoFields>): Promise<{ ok: boolean; plugin?: string; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const res = await vstRequest(c, "/seo-meta", { method: "POST", body: JSON.stringify({ type, id, seo }) });
    if (!res.ok) return { ok: false, error: await seoErr(res) };
    const j = (await res.json()) as { plugin?: string };
    return { ok: true, plugin: j.plugin ?? "" };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** AI ile SEO alanları üret (meta başlık ≤60 + açıklama ≤155 + odak kelime; OG = meta başlık/açıklama). */
export async function generateSeo(channelId: string, opts: { kind: "page" | "category" | "brand"; name: string }): Promise<{ ok: boolean; seo?: Omit<SeoFields, "noindex">; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const name = (opts.name ?? "").trim();
  if (!name) return { ok: false, error: "Önce ad/başlık girin." };
  const cfg = await getActiveAiConfigForTenant(tid);
  if (!cfg) return { ok: false, error: "AI yapılandırması yok. Araçlar → Entegrasyonlar'dan API anahtarı + model seçin." };
  const ctx = opts.kind === "page" ? "web sitesi sayfası" : opts.kind === "category" ? "ürün kategorisi sayfası" : "marka sayfası";
  try {
    const r = await generateSeoCore(cfg, name, DEFAULT_SETTINGS, ctx);
    return { ok: true, seo: { title: r.seoTitle, description: r.seoDescription, focus: r.focusKeyword, ogTitle: r.seoTitle, ogDescription: r.seoDescription } };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
