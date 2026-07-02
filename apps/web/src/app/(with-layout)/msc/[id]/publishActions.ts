"use server";
import {
  getChannelCredentials, getMasterStockCard, getFeedProduct,
  upsertPublication, getPublication, listPublicationsForMsc, listPublishedMscIds, setPublicationResult, listActivePricingRules,
  type PublicationRow, type PricingRuleRow,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { wooRequest, wpV2Request } from "@/lib/woo/client";
import { computeMscPricing, type MarginType } from "@/lib/msc/pricing";
import { applyPricingRules, type PrRule } from "@/lib/msc/pricingRules";

/** DB kural satırlarını saf motor formatına çevirir. */
function toPrRules(rules: PricingRuleRow[]): PrRule[] {
  return rules.map((r) => ({
    id: r.id, name: r.name, channelId: r.channelId, conditionLogic: r.conditionLogic,
    effectType: r.effectType, effectValue: r.effectValue, priority: r.priority, isActive: r.isActive,
    conditions: r.conditions.map((c) => ({ field: c.field, operator: c.operator, value: c.value })),
  }));
}
type PricedMsc = { sku: string | null; category: string | null; brand: string | null; name: string };
const prCtx = (msc: PricedMsc) => ({ sku: msc.sku ?? "", category: msc.category ?? "", brand: msc.brand ?? "", name: msc.name ?? "" });

export interface WooTerm { id: number; name: string }
export interface WooCategory { id: number; name: string; parent: number }
export interface WooTaxClass { slug: string; name: string }

async function cred(channelId: string) {
  const tid = await currentTenantId();
  if (!tid) return { tid: null, c: null };
  return { tid, c: await getChannelCredentials(tid, channelId) };
}
async function errMsg(res: Response): Promise<string> {
  let m = `HTTP ${res.status}`;
  try { const j = await res.json(); if (j?.message) m = String(j.message); } catch { /* */ }
  return m;
}

/**
 * WooCommerce görseli URL'den indirir → mutlak + erişilebilir URL şart.
 * http(s) mutlak → aynen. Göreli (/uploads/...) → BASE_URL ile mutlaklaştır; yoksa null (atla).
 */
function toAbsoluteImage(u: string): string | null {
  if (/^https?:\/\//i.test(u)) return u;
  const base = (process.env.BASE_URL || process.env.PUBLIC_APP_URL || process.env.APP_URL || "").trim();
  if (u.startsWith("/") && /^https?:\/\//i.test(base)) return base.replace(/\/+$/, "") + u;
  return null; // mutlaklaştırılamayan göreli görsel → WooCommerce indiremez, atla
}

export async function fetchWooTaxonomy(channelId: string): Promise<{ ok: boolean; brands: WooTerm[]; categories: WooCategory[]; taxClasses: WooTaxClass[]; error?: string }> {
  const { c } = await cred(channelId);
  if (!c) return { ok: false, brands: [], categories: [], taxClasses: [], error: "Site bulunamadı." };
  const out = { ok: true, brands: [] as WooTerm[], categories: [] as WooCategory[], taxClasses: [] as WooTaxClass[] };
  try {
    // Kategoriler sayfalı olabilir (>100) — hepsini çek.
    const catsAll: WooCategory[] = [];
    for (let page = 1; page <= 10; page++) {
      const r = await wooRequest(c, `/products/categories?per_page=100&page=${page}&orderby=name&order=asc`);
      if (!r.ok) break;
      const arr = (await r.json()) as Record<string, unknown>[];
      catsAll.push(...arr.map((t) => ({ id: Number(t.id), name: String(t.name), parent: Number(t.parent ?? 0) })));
      if (arr.length < 100) break;
    }
    out.categories = catsAll;
    const [tax, brands] = await Promise.all([
      wooRequest(c, "/taxes/classes"),
      wooRequest(c, "/products/brands?per_page=100&orderby=name&order=asc").catch(() => null),
    ]);
    if (tax.ok) out.taxClasses = ((await tax.json()) as Record<string, unknown>[]).map((t) => ({ slug: String(t.slug), name: String(t.name) }));
    if (brands && brands.ok) out.brands = ((await brands.json()) as Record<string, unknown>[]).map((t) => ({ id: Number(t.id), name: String(t.name) }));
    return out;
  } catch (e) { return { ...out, ok: false, error: (e as Error).message }; }
}

export async function createWooBrand(channelId: string, name: string): Promise<{ ok: boolean; brand?: WooTerm; error?: string }> {
  const { c } = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const res = await wooRequest(c, "/products/brands", { method: "POST", body: JSON.stringify({ name }) });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    const b = (await res.json()) as Record<string, unknown>;
    return { ok: true, brand: { id: Number(b.id), name: String(b.name) } };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function createWooCategory(channelId: string, name: string, parentId: number): Promise<{ ok: boolean; category?: WooCategory; error?: string }> {
  const { c } = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const res = await wooRequest(c, "/products/categories", { method: "POST", body: JSON.stringify({ name, parent: parentId || 0 }) });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    const cat = (await res.json()) as Record<string, unknown>;
    return { ok: true, category: { id: Number(cat.id), name: String(cat.name), parent: Number(cat.parent ?? 0) } };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function getPublications(mscId: string): Promise<PublicationRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listPublicationsForMsc(tid, mscId);
}

export interface PublishSettings {
  taxClass: string; brandId: number | null; brandName: string | null;
  categoryId: number | null; categoryName: string | null; manualStock: number; featured: boolean;
  saleEnabled: boolean; salePercent: string; saleFrom: string; saleTo: string;
}

export async function publishToChannel(mscId: string, channelId: string, s: PublishSettings): Promise<{ ok: boolean; error?: string; wooProductId?: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };

  // Ayarları kaydet.
  await upsertPublication(tid, {
    mscId, channelId, taxClass: s.taxClass, brandId: s.brandId, brandName: s.brandName,
    categoryId: s.categoryId, categoryName: s.categoryName, manualStock: s.manualStock, featured: s.featured,
    saleEnabled: s.saleEnabled, salePercent: s.salePercent || null,
    saleFrom: s.saleFrom ? new Date(s.saleFrom) : null, saleTo: s.saleTo ? new Date(s.saleTo) : null,
  });
  const pub = await getPublication(tid, mscId, channelId);

  // Fiyat (KDV hariç satış) + stok toplamı (XML/MSC stoğu + manuel).
  const pricing = computeMscPricing({
    listPrice: parseFloat(msc.listPrice ?? "") || 0, fxRate: parseFloat(msc.fxRate ?? "1") || 1,
    discounts: [msc.discount1, msc.discount2, msc.discount3, msc.discount4, msc.discount5].map((d) => parseFloat(d ?? "") || 0),
    supplierMargin: parseFloat(msc.supplierMargin ?? "") || 0, marginValue: parseFloat(msc.marginValue ?? "") || 0,
    marginType: msc.marginType as MarginType, vatRate: parseFloat(msc.vatRate ?? "") || 0, extraShipping: parseFloat(msc.extraShipping ?? "") || 0,
  });
  // Fiyat kuralları: KDV-hariç satış fiyatının üzerine, bu siteye uygun kurallar.
  const rules = toPrRules(await listActivePricingRules(tid));
  const regular = applyPricingRules(pricing.saleExVatTRY, prCtx(msc), rules, channelId).finalExVat;
  const totalStock = (msc.stock ?? 0) + (s.manualStock || 0);

  const body: Record<string, unknown> = {
    name: msc.name, type: "simple", status: "publish",
    description: msc.longDescription ?? "", short_description: msc.shortDescription ?? "",
    regular_price: regular.toFixed(2), manage_stock: true, stock_quantity: totalStock,
    featured: !!s.featured, tax_class: s.taxClass ?? "",
  };
  if (msc.sku) body.sku = msc.sku;
  if (msc.sefUrl) body.slug = msc.sefUrl;
  if (s.categoryId) body.categories = [{ id: s.categoryId }];
  if (s.brandId) body.brands = [{ id: s.brandId }];
  const pct = parseFloat(s.salePercent) || 0;
  if (s.saleEnabled && pct > 0) {
    body.sale_price = (regular * (1 - pct / 100)).toFixed(2);
    if (s.saleFrom) body.date_on_sale_from = new Date(s.saleFrom).toISOString();
    if (s.saleTo) body.date_on_sale_to = new Date(s.saleTo).toISOString();
  } else body.sale_price = "";

  const existingId = pub?.wooProductId ?? null;
  // Görseller yalnız ilk oluşturmada. Önce MSC görselleri; boşsa kaynak feed ürünü.
  if (!existingId) {
    let imgs = (msc.images ?? []).slice(0, 10);
    if (imgs.length === 0 && msc.sourceFeedProductId) {
      const src = await getFeedProduct(tid, msc.sourceFeedProductId);
      imgs = (src?.images ?? []).slice(0, 10);
    }
    // WooCommerce görseli URL'den çeker → sadece mutlak/erişilebilir URL'ler gönderilir.
    const abs = imgs.map(toAbsoluteImage).filter((u): u is string => !!u);
    if (abs.length) body.images = abs.map((srcUrl) => ({ src: srcUrl }));
  }

  try {
    const res = existingId
      ? await wooRequest(c, `/products/${existingId}`, { method: "PUT", body: JSON.stringify(body) })
      : await wooRequest(c, "/products", { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    const j = (await res.json()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const mediaIds = ((j.images ?? []) as { id?: number }[]).map((i) => Number(i.id)).filter(Boolean);
    if (pub) await setPublicationResult(tid, pub.id, { wooProductId: Number(j.id), mediaIds: existingId ? pub.mediaIds : mediaIds, status: "published", lastPublishedAt: new Date() });
    return { ok: true, wooProductId: Number(j.id) };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** MSC kaydedilince (marj/fiyat değişmiş olabilir) yayındaki tüm sitelerde fiyat + stoğu günceller. */
export async function syncPublishedPrices(mscId: string): Promise<{ ok: boolean; updated: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, updated: 0, error: "Oturum yok." };
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc) return { ok: false, updated: 0, error: "Ürün yok." };
  const pubs = (await listPublicationsForMsc(tid, mscId)).filter((p) => p.wooProductId);
  if (pubs.length === 0) return { ok: true, updated: 0 };
  const pricing = computeMscPricing({
    listPrice: parseFloat(msc.listPrice ?? "") || 0, fxRate: parseFloat(msc.fxRate ?? "1") || 1,
    discounts: [msc.discount1, msc.discount2, msc.discount3, msc.discount4, msc.discount5].map((d) => parseFloat(d ?? "") || 0),
    supplierMargin: parseFloat(msc.supplierMargin ?? "") || 0, marginValue: parseFloat(msc.marginValue ?? "") || 0,
    marginType: msc.marginType as MarginType, vatRate: parseFloat(msc.vatRate ?? "") || 0, extraShipping: parseFloat(msc.extraShipping ?? "") || 0,
  });
  const rules = toPrRules(await listActivePricingRules(tid));
  let updated = 0;
  for (const pub of pubs) {
    const c = await getChannelCredentials(tid, pub.channelId);
    if (!c) continue;
    // Her site için kendi (+ tüm-site) fiyat kurallarını uygula.
    const regular = applyPricingRules(pricing.saleExVatTRY, prCtx(msc), rules, pub.channelId).finalExVat;
    const body: Record<string, unknown> = {
      regular_price: regular.toFixed(2), manage_stock: true, stock_quantity: (msc.stock ?? 0) + (pub.manualStock || 0),
    };
    const pct = parseFloat(pub.salePercent ?? "") || 0;
    body.sale_price = pub.saleEnabled && pct > 0 ? (regular * (1 - pct / 100)).toFixed(2) : "";
    try { const r = await wooRequest(c, `/products/${pub.wooProductId}`, { method: "PUT", body: JSON.stringify(body) }); if (r.ok) updated++; } catch { /* atla */ }
  }
  return { ok: true, updated };
}

/** Fiyat kuralı değişince: yayında olan TÜM ürünlerin site fiyatlarını yeniden hesaplayıp gönderir. */
export async function syncAllPublishedPrices(): Promise<{ ok: boolean; products: number; updated: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, products: 0, updated: 0 };
  const ids = await listPublishedMscIds(tid);
  let updated = 0;
  for (const id of ids) {
    const r = await syncPublishedPrices(id);
    if (r.ok) updated += r.updated;
  }
  return { ok: true, products: ids.length, updated };
}

export async function unpublishFromChannel(mscId: string, channelId: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  const pub = await getPublication(tid, mscId, channelId);
  if (!pub || !pub.wooProductId) return { ok: false, error: "Yayın kaydı yok." };
  try {
    await wooRequest(c, `/products/${pub.wooProductId}?force=true`, { method: "DELETE" });
    // DİKKAT: siteden ürün kaldırılınca o ürüne ait galeri görsellerini de sil (best-effort; app password gerekir).
    for (const mid of pub.mediaIds) {
      try { await wpV2Request(c, `/media/${mid}?force=true`, { method: "DELETE" }); } catch { /* atla */ }
    }
    await setPublicationResult(tid, pub.id, { wooProductId: null, mediaIds: [], status: "draft", lastPublishedAt: null });
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
