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
  setChannelSettings, getChannel, getAffiliateApiConfig, linkAffiliateOffer, unlinkAffiliateOffer, setAffiliatePrimary, suggestAffiliateOffers,
  listAffiliateOffers, type AffiliateContentKind, type AffiliateSettingsInput,
  listAffiliateProductsPage, listAffiliateProductIds, getAffiliateProductBriefs, bulkUpdateAffiliateProducts, getAffiliateListFacets,
  listAffiliateCategoriesPage, listAffiliateCategoryIds, listAffiliateBrandsPage, listAffiliateBrandIds,
  listAffiliatePublicationsPage, listAffiliatePublicationPairs, listAffiliatePublicationIds,
  listAffiliateContentsPage, listAffiliateContentIds, getAffiliateContentKeys,
  getAffiliateArticle, saveAffiliateArticle, deleteAffiliateArticle, listAffiliateArticlePublications, patchAffiliateArticleOptions,
  listAffiliateTrendSearches, saveAffiliateTrendSearch, deleteAffiliateTrendSearch,
  getTenantAiSettings, getActiveAiConfigForTenant,
  type AffiliateProductFilters, type AffiliateCategoryFilters, type AffiliateBrandFilters, type AffiliatePublicationFilters, type AffiliateContentFilters,
  type AffiliatePlatformInput, type AffiliateScrapeMode, type AffiliateCategoryInput, type AffiliateBrandInput, type AffiliateProductStatus,
} from "@velocity/db";
import { auth } from "@/auth";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { importAffiliateUrl, affiliateLinkKind, scrapeAffiliateProduct, applyAmazonHtml, expandAmazonListing, type ImportResult } from "@/lib/affiliate/importProduct";
import { affiliateKindOf } from "@/lib/affiliate/links";
import { EBAY_MARKETS } from "@/lib/affiliate/ebay";
import { testEtsyConnection } from "@/lib/affiliate/etsyApi";
import { testEbayConnection } from "@/lib/affiliate/ebayApi";
import { publishAffiliateProduct, unpublishAffiliateProduct, type PublishResult } from "@/lib/affiliate/publish";
import { generateAffiliateContent, type GenerateResult } from "@/lib/affiliate/generateContent";
import { discoverAffiliateTrends, loadAffiliateTrendNode, type DiscoverRequest } from "@/lib/affiliate/trendsRun";
import { CONTENT_LANGS, normalizePageContent, normalizeYoutubeContent, normalizeStyle } from "@/lib/affiliate/content";
import { normalizeArticleContent, isArticleKind, type ArticleKind } from "@/lib/affiliate/articles";
import { normalizeArticleSettings } from "@/lib/affiliate/articleSettings";
import { attachIdeogramImages } from "@/lib/affiliate/ideogramImages";
import { generateAffiliateArticle, generateArticleYoutube, type GenerateArticleResult } from "@/lib/affiliate/generateArticle";
import { draftVideoJob, startVideoRender } from "@/lib/productVideo/draft";
import { defaultVideoOptions, VIDEO_LANGS, VOICES, voiceFits } from "@/lib/productVideo/plan";
import { localVoiceEngines } from "@/lib/productVideo/tts";
import { publishAffiliateArticle, unpublishAffiliateArticle, type ArticlePublishResult } from "@/lib/affiliate/articlePublish";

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

/** Linkin platformunun ön koşulu: Amazon → ortaklık kimliği; Etsy → API anahtarı; eBay → client id/secret. */
async function requirePlatform(tid: string, url: string): Promise<void> {
  const kind = affiliateLinkKind(url);
  if (!kind) throw new Error("Desteklenen bir ürün linki değil (Amazon …/dp/ASIN, Etsy …/listing/<no>, eBay …/itm/<no>).");
  if (kind === "amazon") return requireTag(tid);
  const api = await getAffiliateApiConfig(tid);
  if (kind === "etsy" && !api.etsy.keystring) throw new Error("Etsy ürünü eklemek için Platformlar > Etsy'de API anahtarınızı kaydedin.");
  if (kind === "ebay" && (!api.ebay.clientId || !api.ebay.clientSecret)) throw new Error("eBay ürünü eklemek için Platformlar > eBay'de client id ve client secret'ı kaydedin.");
}

/** Tek link (istemci döngüsü ilerlemeyi gösterir; her ürün ayrı istek → sunucu zaman sınırına takılmaz). Amazon / Etsy / eBay. */
export async function importAffiliateLink(url: string): Promise<{ ok: true; data?: ImportResult } | { ok: false; error: string }> {
  if (!/^https?:\/\//i.test(url.trim())) return { ok: false, error: "Geçersiz link." };
  return run(async (tid) => { await requirePlatform(tid, url.trim()); return importAffiliateUrl(tid, url.trim()); }, [`${P}/products`]);
}

/** Trend Ürün Keşfi: kategori listesi ya da kelime araması → süzülmüş sonuç (önbellekli; refresh = yeniden çek, en erken 15 dk sonra). */
export async function discoverAffiliateTrendsAction(req: DiscoverRequest) {
  return run(async (tid) => {
    const r = await discoverAffiliateTrends(tid, {
      mode: req.mode === "search" ? "search" : "list", marketplace: clip(req.marketplace, 40), list: clip(req.list, 40), category: clip(req.category, 100),
      keyword: clip(req.keyword, 200), sort: clip(req.sort, 60), pages: Number(req.pages) || 1, priceToAmazon: req.priceToAmazon === true,
      refresh: req.refresh === true, cacheOnly: req.cacheOnly === true, filters: req.filters,
    });
    if (!r.ok) throw new Error(r.error);
    return r.view;
  });
}

/** Trend Ürün Keşfi: kategori ağacı düğümünün menü linkleri ("" = ülkenin departmanları). */
export async function loadAffiliateTrendNodeAction(marketplace: string, slug: string) {
  return run(async (tid) => {
    const r = await loadAffiliateTrendNode(tid, marketplace, slug);
    if (!r.ok) throw new Error(r.error);
    return { links: r.links, cached: r.cached };
  });
}

/** Trend Ürün Keşfi: kayıtlı aramalar. */
export async function listAffiliateTrendSearchesAction() {
  return run((tid) => listAffiliateTrendSearches(tid));
}
export async function saveAffiliateTrendSearchAction(name: string, params: Record<string, unknown>) {
  const n = clip(name, 80);
  if (!n) return { ok: false as const, error: "Aramaya bir ad verin." };
  const json = JSON.stringify(params ?? {});
  if (json.length > 8000) return { ok: false as const, error: "Arama ayarı çok büyük." };
  return run((tid) => saveAffiliateTrendSearch(tid, n, JSON.parse(json) as Record<string, unknown>));
}
export async function deleteAffiliateTrendSearchAction(id: string) {
  return run((tid) => deleteAffiliateTrendSearch(tid, id));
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
    if (affiliateKindOf(d.product.marketplace) !== "amazon") throw new Error("HTML yükleme yalnız Amazon ürünlerinde; Etsy/eBay verisi resmi API'den toplanır.");
    return applyAmazonHtml(tid, id, d.product.marketplace, html, d.product.externalId);
  }, [`${P}/products`, `${P}/products/${id}`]);
}

export async function saveAffiliateProductMeta(id: string, patch: { title?: string; categoryId?: string | null; brandId?: string | null; platformId?: string | null; status?: AffiliateProductStatus }) {
  const clean = { ...patch, ...(patch.title !== undefined ? { title: clip(patch.title, 500) } : {}) };
  if (clean.status && !["draft", "ready", "archived"].includes(clean.status)) return { ok: false as const, error: "Geçersiz durum." };
  return run((tid) => updateAffiliateProduct(tid, id, clean), [`${P}/products`, `${P}/products/${id}`]);
}

/** Ürünü siler; önce sitelerdeki yayınlarını sitede çöpe atar (yetim ürün kalmasın). Kaldırılamayan site varsa silmez.
 *  Teklifse ana ürünün sayfaları güncellenir (düğme kalksın); ana ürünse teklifleri bağımsız ürüne döner. */
export async function removeAffiliateProduct(id: string) {
  return run(async (tid) => {
    const primaryId = (await getAffiliateProduct(tid, id))?.product.primaryId ?? null;
    const pubs = (await listAffiliatePublications(tid, id)).filter((p) => p.status !== "removed");
    const failed: string[] = [];
    for (const p of pubs) {
      const r = await unpublishAffiliateProduct(tid, id, p.channelId);
      if (!r.ok) failed.push(`${p.channelName}: ${r.error}`);
    }
    if (failed.length) throw new Error(`Ürün şu sitelerden kaldırılamadı, silinmedi — ${failed.join("; ")}`);
    await deleteAffiliateProduct(tid, id);
    if (primaryId) await republishPublished(tid, primaryId);
  }, [`${P}/products`, `${P}/publications`]);
}

// ── Teklifler: aynı ürün başka platformda (0192) ─────────────────────────────

/** Ana ürünün yayındaki sayfalarını günceller ("nereden alınır" düğmeleri). Hata yayını bozmaz; sayılar döner. */
async function republishPublished(tid: string, productId: string): Promise<{ updated: number; failed: string[] }> {
  const pubs = (await listAffiliatePublications(tid, productId)).filter((p) => p.status === "published");
  let updated = 0; const failed: string[] = [];
  for (const p of pubs) {
    const r = await publishAffiliateProduct(tid, productId, p.channelId).catch((e) => ({ ok: false, error: (e as Error).message }));
    if (r.ok) updated++; else failed.push(`${p.channelName}: ${r.error ?? "başarısız"}`);
  }
  return { updated, failed };
}

export interface OfferChangeResult {
  /** Sitede güncellenen sayfa sayısı + hatalar. */
  updated: number; failed: string[];
  /** Teklif olarak bağlanan ürün sitede AYRICA yayında (ayrı sayfa) — kaldırmak kullanıcı kararı. */
  separatelyPublished?: number;
  offerId?: string;
}

async function afterLink(tid: string, primaryId: string, offerId: string): Promise<OfferChangeResult> {
  const r = await republishPublished(tid, primaryId);
  const own = (await listAffiliatePublications(tid, offerId)).filter((p) => p.status === "published").length;
  return { ...r, separatelyPublished: own, offerId };
}

/** "Başka platformdaki karşılığını ekle": URL → ilgili platformdan çek → teklif olarak bağla → ana ürünün sayfalarını güncelle. */
export async function addAffiliateOfferFromUrlAction(primaryId: string, url: string): Promise<{ ok: true; data?: OfferChangeResult & { import: ImportResult } } | { ok: false; error: string }> {
  if (!/^https?:\/\//i.test(url.trim())) return { ok: false, error: "Geçersiz link." };
  return run(async (tid) => {
    const primary = await getAffiliateProduct(tid, primaryId);
    if (!primary) throw new Error("Ürün bulunamadı.");
    if (primary.product.primaryId) throw new Error("Bu ürün zaten başka bir ürünün teklifi; teklifi ana ürüne ekleyin.");
    await requirePlatform(tid, url.trim());
    const imp = await importAffiliateUrl(tid, url.trim());
    if (!imp.id) throw new Error(imp.error ?? "Ürün eklenemedi.");
    await linkAffiliateOffer(tid, primaryId, imp.id);
    return { ...(await afterLink(tid, primaryId, imp.id)), import: imp };
  }, [`${P}/products`, `${P}/products/${primaryId}`]);
}

/** Mevcut bir ürünü (öneriden) teklif olarak bağlar — kullanıcı onayıyla. */
export async function linkAffiliateOfferAction(primaryId: string, offerId: string) {
  return run(async (tid) => {
    await linkAffiliateOffer(tid, primaryId, offerId);
    return afterLink(tid, primaryId, offerId);
  }, [`${P}/products`, `${P}/products/${primaryId}`, `${P}/products/${offerId}`]);
}

/** Teklifi ayırır (bağımsız ürün olur); ana ürünün sayfalarından düğmesi kalkar. */
export async function unlinkAffiliateOfferAction(offerId: string) {
  return run(async (tid) => {
    const primaryId = await unlinkAffiliateOffer(tid, offerId);
    return primaryId ? republishPublished(tid, primaryId) : { updated: 0, failed: [] };
  }, [`${P}/products`, `${P}/products/${offerId}`]);
}

/** Teklifi ana ürün yapar: sitedeki inceleme sayfası yeni ana ürüne taşınır ve güncellenir. */
export async function makeAffiliatePrimaryAction(offerId: string) {
  return run(async (tid) => {
    const r = await setAffiliatePrimary(tid, offerId);
    const up = await republishPublished(tid, offerId);
    return { ...up, oldPrimaryId: r.oldPrimaryId, moved: r.movedChannelIds.length, kept: r.keptChannelIds.length };
  }, [`${P}/products`, `${P}/publications`, `${P}/products/${offerId}`]);
}

/** Teklif önerileri (başlık benzerliği + marka + model no). Bağlama YALNIZ kullanıcı onayıyla. */
export async function getAffiliateOfferSuggestionsAction(productId: string) {
  return run((tid) => suggestAffiliateOffers(tid, productId));
}

export async function getAffiliateOffersAction(primaryId: string) {
  return run(async (tid) => (await listAffiliateOffers(tid, primaryId)).map((o) => ({ id: o.product.id, marketplace: o.product.marketplace, ownPublished: o.ownPublished })));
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
  const kind = input.kind ?? "amazon";
  if (!["amazon", "etsy", "ebay"].includes(kind)) return { ok: false as const, error: "Geçersiz platform türü." };
  if (kind === "amazon" && !/^amazon\.[a-z.]{2,10}$/.test(domain)) return { ok: false as const, error: "Amazon alan adı amazon.com.tr gibi olmalı." };
  if (kind === "etsy" && domain !== "etsy.com") return { ok: false as const, error: "Etsy alan adı etsy.com olmalı." };
  if (kind === "ebay" && !/^ebay\.[a-z.]{2,10}$/.test(domain)) return { ok: false as const, error: "eBay alan adı ebay.de gibi olmalı." };
  const trackingTag = clip(input.trackingTag, 120);
  if (trackingTag && !/^[\w.-]+$/.test(trackingTag)) return { ok: false as const, error: "Takip etiketi yalnız harf, rakam, - ve _ içerebilir." };
  return run((tid) => saveAffiliatePlatform(tid, { ...input, name, domain, trackingTag }), [`${P}/platforms`, `${P}/products`]);
}
export async function removeAffiliatePlatform(id: string) { return run((tid) => deleteAffiliatePlatform(tid, id), [`${P}/platforms`]); }

// ── Hesap ayarları: Amazon Ortaklık kimliği + scrape.do ─────────────────────

export async function getAffiliateSettingsAction() { return run((tid) => getAffiliateSettings(tid)); }

/** Gizli alanlar (token, etsyKeystring, etsySecret, ebayClientSecret): undefined = değiştirme, "" = sil. */
export async function saveAffiliateSettingsAction(input: AffiliateSettingsInput) {
  const amazonTag = input.amazonTag === undefined ? undefined : clip(input.amazonTag, 120);
  if (amazonTag && !/^[\w.-]+$/.test(amazonTag)) return { ok: false as const, error: "Ortaklık kimliği yalnız harf, rakam, - ve _ içerebilir (ör. magazam-20)." };
  const token = input.token === undefined ? undefined : input.token.trim();
  if (token && !/^[A-Za-z0-9_-]{16,128}$/.test(token)) return { ok: false as const, error: "scrape.do token biçimi geçersiz görünüyor." };
  if (input.scrapeMode && !["auto", "always"].includes(input.scrapeMode)) return { ok: false as const, error: "Geçersiz mod." };
  const int = (v: number | undefined, min: number, max: number) => (v === undefined ? undefined : Math.max(min, Math.min(max, Math.round(Number(v) || min))));
  input = { ...input, refreshDays: int(input.refreshDays, 1, 90), refreshDailyLimit: int(input.refreshDailyLimit, 1, 500), refreshHour: int(input.refreshHour, 0, 23) };
  const bad = validateApiFields(input);
  if (bad) return { ok: false as const, error: bad };
  for (const k of ["etsyKeystring", "etsySecret", "awinPublisherId", "awinEtsyMid", "ebayClientId", "ebayClientSecret", "ebayCampaignId", "ebayMarketplace"] as const) {
    if (input[k] !== undefined) input = { ...input, [k]: String(input[k]).trim() };
  }
  return run(async (tid) => { await saveAffiliateSettings(tid, { ...input, amazonTag, token }); return getAffiliateSettings(tid); }, [`${P}/platforms`, `${P}/products`]);
}

/** Etsy / eBay alanları (boş = sil / girilmedi). Hata mesajı ya da null. */
function validateApiFields(i: AffiliateSettingsInput): string | null {
  const t = (v: string | undefined) => (v === undefined ? undefined : v.trim());
  const chk = (v: string | undefined, re: RegExp) => v === undefined || v === "" || re.test(v);
  if (!chk(t(i.etsyKeystring), /^[A-Za-z0-9_-]{8,128}$/)) return "Etsy keystring biçimi geçersiz görünüyor.";
  if (!chk(t(i.etsySecret), /^[A-Za-z0-9_-]{4,128}$/)) return "Etsy shared secret biçimi geçersiz görünüyor.";
  if (!chk(t(i.awinPublisherId), /^\d{1,12}$/)) return "Awin yayıncı kimliği yalnız rakamdan oluşur.";
  if (!chk(t(i.awinEtsyMid), /^\d{1,12}$/)) return "Awin Etsy reklamveren kimliği yalnız rakamdan oluşur.";
  if (!chk(t(i.ebayClientId), /^[A-Za-z0-9._-]{8,128}$/)) return "eBay client id (App ID) biçimi geçersiz görünüyor.";
  if (!chk(t(i.ebayClientSecret), /^[A-Za-z0-9._-]{8,128}$/)) return "eBay client secret (Cert ID) biçimi geçersiz görünüyor.";
  if (!chk(t(i.ebayCampaignId), /^\d{6,15}$/)) return "EPN kampanya numarası 6-15 haneli bir sayıdır.";
  if (i.ebayMarketplace !== undefined && !EBAY_MARKETS[i.ebayMarketplace.trim()]) return "Geçersiz eBay pazarı.";
  return null;
}

/** "Bağlantıyı test et": formda yazılan (kaydedilmemiş) değer varsa onunla, yoksa kayıtlı anahtarla. Anahtar istemciye dönmez. */
export async function testEtsyConnectionAction(override: { keystring?: string; secret?: string } = {}) {
  return run(async (tid) => {
    const api = await getAffiliateApiConfig(tid);
    const keystring = override.keystring?.trim() || api.etsy.keystring;
    const secret = override.secret?.trim() || api.etsy.secret;
    if (!keystring) throw new Error("Önce Etsy keystring girin.");
    return testEtsyConnection({ keystring, secret });
  });
}

export async function testEbayConnectionAction(override: { clientId?: string; clientSecret?: string; marketplace?: string; campaignId?: string } = {}) {
  return run(async (tid) => {
    const api = await getAffiliateApiConfig(tid);
    const keys = {
      clientId: override.clientId?.trim() || api.ebay.clientId,
      clientSecret: override.clientSecret?.trim() || api.ebay.clientSecret,
      campaignId: override.campaignId?.trim() ?? api.ebay.campaignId,
      marketplace: override.marketplace && EBAY_MARKETS[override.marketplace] ? override.marketplace : api.ebay.marketplace,
    };
    if (!keys.clientId || !keys.clientSecret) throw new Error("Önce eBay client id ve client secret girin.");
    return testEbayConnection(keys);
  });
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

/** Tek ürün × dil × tür (istemci döngüsü toplu üretimde ilerlemeyi gösterir). style = Yeni Üret akışının ton/uzunluk/yönlendirmesi. */
export async function generateAffiliateContentAction(productId: string, lang: string, kind: AffiliateContentKind, force = false, style?: unknown): Promise<{ ok: true; data?: GenerateResult } | { ok: false; error: string }> {
  if (!LANG_CODES.has(lang) || !KINDS.has(kind)) return { ok: false, error: "Geçersiz dil ya da içerik türü." };
  const st = style === undefined ? undefined : normalizeStyle(style);
  return run((tid) => generateAffiliateContent(tid, productId, lang, kind, { force, style: st }), [`${P}/contents`, `${P}/products/${productId}`]);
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

// ── Liste ekranları (DataGrid: sunucu taraflı sayfalama / süzgeç / sıralama) ─────────────────────────

interface GridQuery { pageIndex: number; pageSize: number; sorting: { id: string; desc: boolean }[]; globalFilter: string }
/** DataGrid fetcher'ı: hata fırlatır (grid "Veri yüklenemedi" der). */
async function grid<T>(fn: (tid: string) => Promise<T>): Promise<T> {
  const r = await run(fn);
  if (!r.ok) throw new Error(r.error);
  return r.data as T;
}
const pq = <F,>(q: GridQuery, filters: F) => ({ pageIndex: q.pageIndex, pageSize: q.pageSize, sorts: q.sorting, search: q.globalFilter || undefined, filters });

export async function fetchAffiliateProductsPage(q: GridQuery, filters: AffiliateProductFilters) { return grid((tid) => listAffiliateProductsPage(tid, pq(q, filters))); }
export async function fetchAffiliateProductIds(filters: AffiliateProductFilters, search?: string) { return grid((tid) => listAffiliateProductIds(tid, filters, search || undefined)); }
export async function fetchAffiliateCategoriesPage(q: GridQuery, filters: AffiliateCategoryFilters) { return grid((tid) => listAffiliateCategoriesPage(tid, pq(q, filters))); }
export async function fetchAffiliateCategoryIds(filters: AffiliateCategoryFilters, search?: string) { return grid((tid) => listAffiliateCategoryIds(tid, filters, search || undefined)); }
export async function fetchAffiliateBrandsPage(q: GridQuery, filters: AffiliateBrandFilters) { return grid((tid) => listAffiliateBrandsPage(tid, pq(q, filters))); }
export async function fetchAffiliateBrandIds(filters: AffiliateBrandFilters, search?: string) { return grid((tid) => listAffiliateBrandIds(tid, filters, search || undefined)); }
export async function fetchAffiliatePublicationsPage(q: GridQuery, filters: AffiliatePublicationFilters) { return grid((tid) => listAffiliatePublicationsPage(tid, pq(q, filters))); }
export async function fetchAffiliatePublicationIds(filters: AffiliatePublicationFilters, search?: string) { return grid((tid) => listAffiliatePublicationIds(tid, filters, search || undefined)); }
export async function fetchAffiliateContentsPage(q: GridQuery, filters: AffiliateContentFilters) { return grid((tid) => listAffiliateContentsPage(tid, pq(q, filters))); }
export async function fetchAffiliateContentIds(filters: AffiliateContentFilters, search?: string) { return grid((tid) => listAffiliateContentIds(tid, filters, search || undefined)); }

/** Süzgeç seçenekleri (pazar yerleri, kategori ağacı, markalar, affiliate siteleri, içerik dilleri). */
export async function getAffiliateFacetsAction() { return run((tid) => getAffiliateListFacets(tid)); }
/** Seçili ürünlerin kısa bilgisi (seçici / sihirbaz). */
export async function getAffiliateProductBriefsAction(ids: string[]) { return run((tid) => getAffiliateProductBriefs(tid, (ids ?? []).slice(0, 500))); }
/** Seçili yayınların (ürün, site) çiftleri — toplu güncelle / kaldır döngüsü için. */
export async function getAffiliatePublicationPairsAction(ids: string[]) { return run((tid) => listAffiliatePublicationPairs(tid, (ids ?? []).slice(0, 5000))); }

/** Toplu durum / kategori / marka (undefined = dokunma, null = boşalt). */
export async function bulkUpdateAffiliateProductsAction(ids: string[], patch: { status?: AffiliateProductStatus; categoryId?: string | null; brandId?: string | null }) {
  if (patch.status && !["draft", "ready", "archived"].includes(patch.status)) return { ok: false as const, error: "Geçersiz durum." };
  return run((tid) => bulkUpdateAffiliateProducts(tid, (ids ?? []).slice(0, 5000), patch), [`${P}/products`]);
}

/** İçerikler grid'i: "c:<id>" (ürün içeriği) ve "a:<id>" (çok ürünlü yazı) silme. Yazı sitede yayındaysa önce sitede çöpe atılır. */
export async function deleteAffiliateContentItemsAction(ids: string[]) {
  return run(async (tid) => {
    const list = (ids ?? []).slice(0, 1000);
    const contentIds = list.filter((i) => i.startsWith("c:")).map((i) => i.slice(2));
    const articleIds = list.filter((i) => i.startsWith("a:")).map((i) => i.slice(2));
    let deleted = 0; const failed: string[] = [];
    for (const k of await getAffiliateContentKeys(tid, contentIds)) {
      await deleteAffiliateContent(tid, k.productId, k.lang, k.kind as AffiliateContentKind);
      deleted++;
    }
    for (const id of articleIds) {
      const err = await removeArticle(tid, id);
      if (err) failed.push(err); else deleted++;
    }
    return { deleted, failed };
  }, [`${P}/contents`]);
}

/** Yazıyı siler: önce sitelerdeki yazılar çöpe (kaldırılamayan site varsa silmez → hata metni). */
async function removeArticle(tid: string, id: string): Promise<string | null> {
  const pubs = (await listAffiliateArticlePublications(tid, id)).filter((p) => p.status !== "removed" && p.wpPostId);
  const failed: string[] = [];
  for (const p of pubs) {
    const r = await unpublishAffiliateArticle(tid, id, p.channelId);
    if (!r.ok) failed.push(`${p.channelName}: ${r.error}`);
  }
  if (failed.length) return `Yazı şu sitelerden kaldırılamadı, silinmedi — ${failed.join("; ")}`;
  await deleteAffiliateArticle(tid, id);
  return null;
}

// ── Çok ürünlü içerikler (karşılaştırma / "en iyi X" / satın alma rehberi) ──────────────────────────

/** Yeni Üret: yazıyı üretir (id verilirse o kaydı yeniden üretir; elle düzenlenmişse force ister). Ayarlar sunucuda normalize edilir. */
export async function generateAffiliateArticleAction(input: { id?: string; kind: string; lang: string; productIds: string[]; options: Record<string, unknown>; force?: boolean }): Promise<{ ok: true; data?: GenerateArticleResult } | { ok: false; error: string }> {
  if (!isArticleKind(input.kind) || !LANG_CODES.has(input.lang)) return { ok: false, error: "Geçersiz içerik türü ya da dil." };
  return run(async (tid) => {
    let o: Record<string, unknown> = input.options ?? {};
    // Yeniden üretimde ayar verilmediyse kayıtlı ayarlar (kelime / ton / kitle / SEO / bölümler …) kullanılır.
    if (input.id && !Object.keys(o).length) o = (await getAffiliateArticle(tid, input.id))?.options ?? {};
    const kind = input.kind as ArticleKind;
    const options = normalizeArticleSettings(o, kind);
    return generateAffiliateArticle(tid, { id: input.id, kind, lang: input.lang, productIds: (input.productIds ?? []).slice(0, 20), options, force: !!input.force });
  }, [`${P}/contents`]);
}

/** Yazının altına YouTube senaryosu (başlık, açıklama + ortaklık bildirimi, etiketler, bölümler, seslendirme). */
export async function generateArticleYoutubeAction(articleId: string, length: "short" | "normal" | "long" = "normal") {
  const len = length === "short" || length === "long" ? length : "normal";
  return run((tid) => generateArticleYoutube(tid, articleId, len), [`${P}/contents`, `${P}/contents/articles/${articleId}`]);
}

/** Video ortamı (sihirbaz / düzenleyici): sunucudaki ücretsiz ses motorları + hesabın anahtarları + AI hazır mı. */
export async function getVideoEnvAction() {
  return run(async (tid) => {
    const [s, ai] = await Promise.all([getTenantAiSettings(tid), getActiveAiConfigForTenant(tid)]);
    return { engines: localVoiceEngines(), keys: { gemini: s.geminiKeySet, elevenlabs: s.elevenlabsKeySet, pexels: s.pexelsKeySet, pixabay: s.pixabayKeySet }, aiReady: !!ai };
  });
}

export interface ArticleVideoRequest { length?: string; aspect?: string; voice?: { provider?: string; voiceId?: string }; template?: string; stock?: boolean }
/**
 * Yazı için AI ürün videosu: sahip = yazının ana (ilk) ürünü. Senaryo AI ile yazılır (yazının konusu yönlendirme olarak verilir),
 * render kuyruğa alınır (worker `video-runs`); iş yazıya bağlanır (options.video). Bitince yazı sitede yayındaysa video en alta
 * eklenerek otomatik yeniden gönderilir (run.ts → onProductVideoDone).
 */
export async function startArticleVideoAction(articleId: string, req: ArticleVideoRequest): Promise<{ ok: true; data?: { jobId: string; status: string } } | { ok: false; error: string }> {
  return run(async (tid) => {
    const a = await getAffiliateArticle(tid, articleId);
    if (!a || !isArticleKind(a.kind)) throw new Error("İçerik bulunamadı.");
    const productId = a.productIds[0];
    if (!productId) throw new Error("Yazıda ürün yok.");
    if (!VIDEO_LANGS.some((l) => l.code === a.lang)) throw new Error(`Bu dilde (${a.lang.toUpperCase()}) video üretilemiyor; desteklenen diller: ${VIDEO_LANGS.map((l) => l.label).join(", ")}.`);
    const d = defaultVideoOptions(a.lang);
    // Ses verilmediyse (sihirbazda "otomatik") bu dile uyan ve bu sunucuda/hesapta kullanılabilen ilk ses.
    let voice = req.voice?.provider ? req.voice : null;
    if (!voice) {
      const [s, eng] = [await getTenantAiSettings(tid), localVoiceEngines()];
      const v = VOICES.find((x) => voiceFits(x, a.lang) && (x.provider === "ema" ? eng.ema : x.provider === "piper" ? eng.piper.includes(x.id) : x.provider === "gemini" ? s.geminiKeySet : false));
      if (!v) throw new Error(`${a.lang.toUpperCase()} için kullanılabilir ses yok: sunucuda ücretsiz ses yalnız Türkçe/İngilizce; Entegrasyonlar'dan Gemini anahtarı ekleyin.`);
      voice = { provider: v.provider, voiceId: v.id };
    }
    const raw = {
      ...d, lang: a.lang,
      length: req.length, aspect: req.aspect, voice,
      template: req.template ?? (a.kind === "howto" ? "usage" : d.template),
      sources: { ...d.sources, stock: req.stock === true },
      brief: `Bu video “${a.title}” başlıklı blog yazısının en altında yer alacak; yazının ana fikrini kısaca anlat.`,
    };
    const draft = await draftVideoJob(tid, { kind: "affiliate", id: productId }, raw, await currentUserId());
    if (!draft.ok || !draft.job) throw new Error(draft.error ?? "Senaryo yazılamadı.");
    await patchAffiliateArticleOptions(tid, articleId, { video: { jobId: draft.job.id, productId } });
    const r = await startVideoRender(tid, draft.job);
    if (!r.ok) throw new Error(`Senaryo yazıldı ama üretim başlatılamadı: ${r.error ?? "bilinmeyen hata"} (İçerikler > yazı > Video bölümünden tekrar deneyin).`);
    return { jobId: draft.job.id, status: r.job?.status ?? "queued" };
  }, [`${P}/contents`, `${P}/contents/articles/${articleId}`]);
}

/** Videoyu yazıdan ayırır (video işi ve dosyası silinmez; sitede güncellemek için yazıyı yeniden gönderin). */
export async function detachArticleVideoAction(articleId: string) {
  return run((tid) => patchAffiliateArticleOptions(tid, articleId, { video: null }), [`${P}/contents`, `${P}/contents/articles/${articleId}`]);
}

/** Elle düzenleme: aynı doğrulama + güvenli mod temizliğinden geçer, "düzenlendi" işaretlenir. */
export async function saveAffiliateArticleAction(id: string, data: unknown) {
  return run(async (tid) => {
    const cur = await getAffiliateArticle(tid, id);
    if (!cur || !isArticleKind(cur.kind)) throw new Error("İçerik bulunamadı.");
    const clean = normalizeArticleContent(data, cur.kind, cur.productIds, cur.lang);
    if (!clean.title) throw new Error("Başlık boş olamaz.");
    // YouTube senaryosu düzenleyicide düzenlenmez (ayrı üretilir): kayıttaki korunur, eski sekmenin boş değeri onu silmesin.
    clean.youtube = normalizeArticleContent(cur.data, cur.kind, cur.productIds, cur.lang).youtube ?? clean.youtube;
    await saveAffiliateArticle(tid, { id, kind: cur.kind, lang: cur.lang, title: clean.title, productIds: cur.productIds, options: cur.options, data: clean as unknown as Record<string, unknown>, edited: true });
    return clean;
  }, [`${P}/contents`, `${P}/contents/articles/${id}`]);
}

/** DIY proje yazısına Ideogram ile sıralı adım görselleri üretir (eksik olanları; ücret Ideogram hesabından). */
export async function generateArticleImagesAction(id: string) {
  return run(async (tid) => {
    const r = await attachIdeogramImages(tid, id);
    if (!r.content || !r.made) throw new Error(r.error || "Görsel üretilemedi.");
    return { content: r.content, made: r.made, failed: r.failed };
  }, [`${P}/contents/articles/${id}`]);
}

export async function deleteAffiliateArticleAction(id: string) {
  return run(async (tid) => { const err = await removeArticle(tid, id); if (err) throw new Error(err); }, [`${P}/contents`]);
}

/** Yazıyı bir affiliate sitesinde WordPress yazısı olarak yayınla / güncelle (taslak ya da yayında). */
export async function publishAffiliateArticleAction(articleId: string, channelId: string, opts: { status: "draft" | "publish"; publishMissing: boolean; disclosure: boolean }): Promise<{ ok: true; data?: ArticlePublishResult } | { ok: false; error: string }> {
  const o = { status: opts?.status === "publish" ? "publish" as const : "draft" as const, publishMissing: !!opts?.publishMissing, disclosure: opts?.disclosure !== false };
  return run((tid) => publishAffiliateArticle(tid, articleId, channelId, o), [`${P}/contents`, `${P}/contents/articles/${articleId}`, `${P}/publications`]);
}

export async function unpublishAffiliateArticleAction(articleId: string, channelId: string) {
  return run((tid) => unpublishAffiliateArticle(tid, articleId, channelId), [`${P}/contents`, `${P}/contents/articles/${articleId}`]);
}
