"use server";
import { revalidatePath } from "next/cache";
import {
  tenantHasModule,
  listAffiliatePlatforms, saveAffiliatePlatform, deleteAffiliatePlatform,
  listAffiliateCategories, saveAffiliateCategory, deleteAffiliateCategory,
  listAffiliateBrands, saveAffiliateBrand, deleteAffiliateBrand,
  listAffiliateProducts, getAffiliateProduct, updateAffiliateProduct, deleteAffiliateProduct,
  setAffiliateReviewSelected, deleteAffiliateReview, getAffiliateSettings, saveAffiliateSettings,
  listAffiliatePublications, listChannelsPage, listAffiliateContents, listAffiliateContentIndex, saveAffiliateContent, deleteAffiliateContent,
  setChannelSettings, getChannel, type AffiliateContentKind,
  type AffiliatePlatformInput, type AffiliateScrapeMode, type AffiliateCategoryInput, type AffiliateBrandInput, type AffiliateProductStatus,
} from "@velocity/db";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { importAmazonLink, scrapeAffiliateProduct, applyAmazonHtml, expandAmazonListing, type ImportResult } from "@/lib/affiliate/importProduct";
import { publishAffiliateProduct, unpublishAffiliateProduct, type PublishResult } from "@/lib/affiliate/publish";
import { generateAffiliateContent, type GenerateResult } from "@/lib/affiliate/generateContent";
import { loadAffiliateTrend, loadAffiliateTrendDepartments } from "@/lib/affiliate/trendsRun";
import { CONTENT_LANGS, normalizePageContent, normalizeYoutubeContent } from "@/lib/affiliate/content";

type Res<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

/** Oturum + tenant + "affiliate" paket modülü (platform admini muaf). */
async function tenant(): Promise<string> {
  const session = await auth();
  const user = session?.user as { id?: string; isPlatformAdmin?: boolean; memberships?: { tenantId: string; role: string }[] } | undefined;
  const tid = await currentTenantId();
  if (!user?.id || !tid || !user.memberships?.some((m) => m.tenantId === tid && m.role !== "supplier"))
    throw new Error("Bu işlem için yetkili oturum gerekiyor.");
  if (!user.isPlatformAdmin && !(await tenantHasModule(tid, "affiliate")))
    throw new Error("Affiliate Marketing paketinizde yok.");
  return tid;
}

async function run<T>(fn: (tid: string) => Promise<T>, paths: string[] = []): Promise<Res<T>> {
  try {
    const data = await fn(await tenant());
    for (const p of paths) revalidatePath(p);
    return { ok: true, data };
  } catch (e) {
    const msg = (e as Error).message ?? "İşlem başarısız.";
    if (/unique|duplicate/i.test(msg)) return { ok: false, error: "Aynı adla bir kayıt zaten var." };
    return { ok: false, error: msg };
  }
}

const P = "/affiliate";
const clip = (s: string | null | undefined, n: number) => (s ?? "").trim().slice(0, n);

// ── Ürünler ─────────────────────────────────────────────────────────────────

export async function getAffiliateProducts() { return run((tid) => listAffiliateProducts(tid)); }

async function requireTag(tid: string) {
  if (!(await getAffiliateSettings(tid)).amazonTag) throw new Error("Önce Platformlar sayfasından Amazon Ortaklık kimliğinizi (tag) kaydedin.");
}

/** Tek link (istemci döngüsü ilerlemeyi gösterir; her ürün ayrı istek → sunucu zaman sınırına takılmaz). */
export async function importAffiliateLink(url: string): Promise<{ ok: true; data?: ImportResult } | { ok: false; error: string }> {
  if (!/^https?:\/\//i.test(url.trim())) return { ok: false, error: "Geçersiz link." };
  return run(async (tid) => { await requireTag(tid); return importAmazonLink(tid, url.trim()); }, [`${P}/products`]);
}

/** Trend Ürün Keşfi: liste (önbellekli; refresh = yeniden çek, en erken 15 dk sonra). */
export async function loadAffiliateTrendAction(marketplace: string, list: string, category: string, refresh = false) {
  return run(async (tid) => {
    const r = await loadAffiliateTrend(tid, marketplace, list, category, refresh);
    if (!r.ok) throw new Error(r.error);
    return r.view;
  });
}

/** Trend Ürün Keşfi: ülkenin kategori (departman) listesi. */
export async function loadAffiliateTrendDepartmentsAction(marketplace: string) {
  return run(async (tid) => {
    const r = await loadAffiliateTrendDepartments(tid, marketplace);
    if (!r.ok) throw new Error(r.error);
    return r.departments;
  });
}

/** Arama / kategori / çok satanlar linki → içindeki ürün linkleri (en çok 50). */
export async function expandAffiliateListingAction(url: string, max: number) {
  return run(async (tid) => {
    await requireTag(tid);
    const r = await expandAmazonListing(tid, url, max);
    if (!r.ok) throw new Error(r.error ?? "Liste okunamadı.");
    return r.links ?? [];
  });
}

export async function rescrapeAffiliateProduct(id: string) {
  return run((tid) => scrapeAffiliateProduct(tid, id), [`${P}/products`, `${P}/products/${id}`]);
}

/** Tarayıcıdan kaydedilen Amazon sayfası (ürün sayfası ya da "tüm yorumlar" sayfası) HTML'i. */
export async function importAffiliateHtml(id: string, html: string) {
  if (!html || html.length < 200) return { ok: false as const, error: "HTML boş görünüyor." };
  if (html.length > 15_000_000) return { ok: false as const, error: "HTML çok büyük (en çok 15 MB)." };
  return run(async (tid) => {
    const d = await getAffiliateProduct(tid, id);
    if (!d) throw new Error("Ürün bulunamadı.");
    return applyAmazonHtml(tid, id, d.product.marketplace, html, d.product.externalId);
  }, [`${P}/products`, `${P}/products/${id}`]);
}

export async function saveAffiliateProductMeta(id: string, patch: { title?: string; categoryId?: string | null; brandId?: string | null; platformId?: string | null; status?: AffiliateProductStatus }) {
  const clean = { ...patch, ...(patch.title !== undefined ? { title: clip(patch.title, 500) } : {}) };
  if (clean.status && !["draft", "ready", "archived"].includes(clean.status)) return { ok: false as const, error: "Geçersiz durum." };
  return run((tid) => updateAffiliateProduct(tid, id, clean), [`${P}/products`, `${P}/products/${id}`]);
}

/** Ürünü siler; önce sitelerdeki yayınlarını sitede çöpe atar (yetim ürün kalmasın). Kaldırılamayan site varsa silmez. */
export async function removeAffiliateProduct(id: string) {
  return run(async (tid) => {
    const pubs = (await listAffiliatePublications(tid, id)).filter((p) => p.status !== "removed");
    const failed: string[] = [];
    for (const p of pubs) {
      const r = await unpublishAffiliateProduct(tid, id, p.channelId);
      if (!r.ok) failed.push(`${p.channelName}: ${r.error}`);
    }
    if (failed.length) throw new Error(`Ürün şu sitelerden kaldırılamadı, silinmedi — ${failed.join("; ")}`);
    await deleteAffiliateProduct(tid, id);
  }, [`${P}/products`, `${P}/publications`]);
}

export async function toggleAffiliateReview(productId: string, reviewId: string, selected: boolean) {
  return run((tid) => setAffiliateReviewSelected(tid, reviewId, selected), [`${P}/products/${productId}`]);
}
export async function removeAffiliateReview(productId: string, reviewId: string) {
  return run((tid) => deleteAffiliateReview(tid, reviewId), [`${P}/products/${productId}`]);
}

// ── Kategoriler / Markalar / Platformlar ────────────────────────────────────

export async function getAffiliateCategories() { return run((tid) => listAffiliateCategories(tid)); }
export async function saveAffiliateCategoryAction(input: AffiliateCategoryInput) {
  const name = clip(input.name, 200);
  if (!name) return { ok: false as const, error: "Kategori adı girin." };
  return run((tid) => saveAffiliateCategory(tid, { ...input, name, slug: clip(input.slug, 120), description: clip(input.description, 5000) }), [`${P}/categories`]);
}
export async function removeAffiliateCategory(id: string) { return run((tid) => deleteAffiliateCategory(tid, id), [`${P}/categories`]); }

export async function getAffiliateBrands() { return run((tid) => listAffiliateBrands(tid)); }
export async function saveAffiliateBrandAction(input: AffiliateBrandInput) {
  const name = clip(input.name, 200);
  if (!name) return { ok: false as const, error: "Marka adı girin." };
  const website = clip(input.website, 500);
  if (website && !/^https?:\/\//i.test(website)) return { ok: false as const, error: "Web sitesi http(s):// ile başlamalı." };
  return run((tid) => saveAffiliateBrand(tid, { ...input, name, website, slug: clip(input.slug, 120), logoUrl: clip(input.logoUrl, 1000), description: clip(input.description, 5000) }), [`${P}/brands`]);
}
export async function removeAffiliateBrand(id: string) { return run((tid) => deleteAffiliateBrand(tid, id), [`${P}/brands`]); }

export async function getAffiliatePlatforms() { return run((tid) => listAffiliatePlatforms(tid)); }
export async function saveAffiliatePlatformAction(input: AffiliatePlatformInput) {
  const name = clip(input.name, 120);
  const domain = clip(input.domain, 120).toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  if (!name || !domain) return { ok: false as const, error: "Ad ve alan adı zorunlu." };
  if ((input.kind ?? "amazon") === "amazon" && !/^amazon\.[a-z.]{2,10}$/.test(domain)) return { ok: false as const, error: "Amazon alan adı amazon.com.tr gibi olmalı." };
  const trackingTag = clip(input.trackingTag, 120);
  if (trackingTag && !/^[\w.-]+$/.test(trackingTag)) return { ok: false as const, error: "Takip etiketi yalnız harf, rakam, - ve _ içerebilir." };
  return run((tid) => saveAffiliatePlatform(tid, { ...input, name, domain, trackingTag }), [`${P}/platforms`, `${P}/products`]);
}
export async function removeAffiliatePlatform(id: string) { return run((tid) => deleteAffiliatePlatform(tid, id), [`${P}/platforms`]); }

// ── Hesap ayarları: Amazon Ortaklık kimliği + scrape.do ─────────────────────

export async function getAffiliateSettingsAction() { return run((tid) => getAffiliateSettings(tid)); }

/** token: undefined = değiştirme, "" = sil. */
export async function saveAffiliateSettingsAction(input: {
  amazonTag?: string; token?: string; scrapeMode?: AffiliateScrapeMode; scrapeSuper?: boolean;
  autoRefresh?: boolean; refreshDays?: number; refreshDailyLimit?: number; refreshHour?: number;
}) {
  const amazonTag = input.amazonTag === undefined ? undefined : clip(input.amazonTag, 120);
  if (amazonTag && !/^[\w.-]+$/.test(amazonTag)) return { ok: false as const, error: "Ortaklık kimliği yalnız harf, rakam, - ve _ içerebilir (ör. magazam-20)." };
  const token = input.token === undefined ? undefined : input.token.trim();
  if (token && !/^[A-Za-z0-9_-]{16,128}$/.test(token)) return { ok: false as const, error: "scrape.do token biçimi geçersiz görünüyor." };
  if (input.scrapeMode && !["auto", "always"].includes(input.scrapeMode)) return { ok: false as const, error: "Geçersiz mod." };
  const int = (v: number | undefined, min: number, max: number) => (v === undefined ? undefined : Math.max(min, Math.min(max, Math.round(Number(v) || min))));
  input = { ...input, refreshDays: int(input.refreshDays, 1, 90), refreshDailyLimit: int(input.refreshDailyLimit, 1, 500), refreshHour: int(input.refreshHour, 0, 23) };
  return run(async (tid) => { await saveAffiliateSettings(tid, { ...input, amazonTag, token }); return getAffiliateSettings(tid); }, [`${P}/platforms`, `${P}/products`]);
}

// ── Yayınlar ────────────────────────────────────────────────────────────────

/** Yayın yapılabilecek siteler (WooCommerce). */
export async function getAffiliateSites() {
  return run(async (tid) => {
    const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 500, kind: "site", purpose: "affiliate" });
    return rows.filter((c) => c.type === "woocommerce").map((c) => ({ id: c.id, name: c.name, storeUrl: c.storeUrl }));
  });
}

export async function getAffiliatePublications(productId?: string) { return run((tid) => listAffiliatePublications(tid, productId)); }

/** Tek ürün → tek site (istemci döngüsü ilerlemeyi gösterir; her çağrı kısa kalır). */
export async function publishAffiliateToSite(productId: string, channelId: string): Promise<{ ok: true; data?: PublishResult } | { ok: false; error: string }> {
  return run((tid) => publishAffiliateProduct(tid, productId, channelId), [`${P}/publications`, `${P}/products/${productId}`]);
}

export async function unpublishAffiliateFromSite(productId: string, channelId: string) {
  return run((tid) => unpublishAffiliateProduct(tid, productId, channelId), [`${P}/publications`, `${P}/products/${productId}`]);
}

// ── İçerikler (AI) ──────────────────────────────────────────────────────────

const LANG_CODES = new Set(CONTENT_LANGS.map((l) => l.code));
const KINDS = new Set(["page", "youtube"]);

export async function getAffiliateContentsAction(productId: string) { return run((tid) => listAffiliateContents(tid, productId)); }
export async function getAffiliateContentIndexAction() { return run((tid) => listAffiliateContentIndex(tid)); }

/** Tek ürün × dil × tür (istemci döngüsü toplu üretimde ilerlemeyi gösterir). */
export async function generateAffiliateContentAction(productId: string, lang: string, kind: AffiliateContentKind, force = false): Promise<{ ok: true; data?: GenerateResult } | { ok: false; error: string }> {
  if (!LANG_CODES.has(lang) || !KINDS.has(kind)) return { ok: false, error: "Geçersiz dil ya da içerik türü." };
  return run((tid) => generateAffiliateContent(tid, productId, lang, kind, { force }), [`${P}/contents`, `${P}/products/${productId}`]);
}

/** Elle düzenlenen içerik: aynı doğrulama/güvenli mod temizliğinden geçer, "düzenlendi" işaretlenir. */
export async function saveAffiliateContentAction(productId: string, lang: string, kind: AffiliateContentKind, data: unknown) {
  if (!LANG_CODES.has(lang) || !KINDS.has(kind)) return { ok: false as const, error: "Geçersiz dil ya da içerik türü." };
  const clean = kind === "page" ? normalizePageContent(data) : normalizeYoutubeContent(data);
  return run((tid) => saveAffiliateContent(tid, { productId, lang, kind, data: clean as unknown as Record<string, unknown>, edited: true }), [`${P}/contents`, `${P}/products/${productId}`]);
}

export async function deleteAffiliateContentAction(productId: string, lang: string, kind: AffiliateContentKind) {
  return run((tid) => deleteAffiliateContent(tid, productId, lang, kind), [`${P}/contents`, `${P}/products/${productId}`]);
}

/** Sitenin içerik dili (yayında bu dildeki içerik gider). */
export async function setAffiliateSiteLangAction(channelId: string, lang: string) {
  if (!LANG_CODES.has(lang)) return { ok: false as const, error: "Geçersiz dil." };
  return run(async (tid) => {
    const ch = await getChannel(tid, channelId);
    if (!ch || ch.type !== "woocommerce" || ch.purpose !== "affiliate") throw new Error("Affiliate sitesi bulunamadı.");
    await setChannelSettings(tid, channelId, { affiliate: { lang } });
  }, [`${P}/sites`, `${P}/contents`, `${P}/publications`]);
}

/** Site × pazaryeri takip kimlikleri ("amazon.com=site-20" satırları). Boş liste = kaldır. */
export async function setAffiliateSiteTagsAction(channelId: string, tags: Record<string, string>) {
  const clean: Record<string, string> = {};
  for (const [d, t] of Object.entries(tags ?? {})) {
    const dom = d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
    const tag = String(t ?? "").trim();
    if (!dom && !tag) continue;
    if (!/^amazon\.[a-z.]{2,10}$/.test(dom)) return { ok: false as const, error: `Geçersiz pazaryeri: ${d}` };
    if (!/^[\w.-]{2,120}$/.test(tag)) return { ok: false as const, error: `Geçersiz takip kimliği: ${t}` };
    clean[dom] = tag;
  }
  return run(async (tid) => {
    const ch = await getChannel(tid, channelId);
    if (!ch || ch.type !== "woocommerce" || ch.purpose !== "affiliate") throw new Error("Affiliate sitesi bulunamadı.");
    await setChannelSettings(tid, channelId, { affiliate: { tags: clean } });
  }, [`${P}/sites`, `${P}/contents`, `${P}/publications`]);
}
