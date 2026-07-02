"use server";
import {
  getChannelCredentials, getMasterStockCard, getFeedProduct,
  upsertPublication, getPublication, listPublicationsForMsc, listPublishedMscIds, setPublicationResult, listActivePricingRules,
  type PublicationRow, type PricingRuleRow, type ChannelCredentials, type MscRow,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { wooRequest, wpV2Request } from "@/lib/woo/client";
import { smartRequest } from "@/lib/smartstore/client";
import { computeMscPricing, type MarginType } from "@/lib/msc/pricing";
import { applyPricingRules, type PrRule } from "@/lib/msc/pricingRules";

/** MSC + kanal + kurallar → SmartStore'a gidecek fiyat (KDV dahil/hariç kanal ayarına göre). */
async function smartFinalPrice(tid: string, c: ChannelCredentials, msc: MscRow, channelId: string): Promise<number> {
  const pricing = computeMscPricing({
    listPrice: parseFloat(msc.listPrice ?? "") || 0, fxRate: parseFloat(msc.fxRate ?? "1") || 1,
    discounts: [msc.discount1, msc.discount2, msc.discount3, msc.discount4, msc.discount5].map((d) => parseFloat(d ?? "") || 0),
    supplierMargin: parseFloat(msc.supplierMargin ?? "") || 0, marginValue: parseFloat(msc.marginValue ?? "") || 0,
    marginType: msc.marginType as MarginType, vatRate: parseFloat(msc.vatRate ?? "") || 0, extraShipping: parseFloat(msc.extraShipping ?? "") || 0,
  });
  const rules = toPrRules(await listActivePricingRules(tid));
  const exVat = applyPricingRules(pricing.saleExVatTRY, prCtx(msc), rules, channelId).finalExVat;
  const vat = parseFloat(msc.vatRate ?? "") || 0;
  return c.pricesTaxInclusive ? exVat * (1 + vat / 100) : exVat;
}

/** SmartStore'da SKU ile ürünü bulur (varsa Id döner). */
async function smartFindBySku(c: ChannelCredentials, sku: string): Promise<number | null> {
  const filter = encodeURIComponent(`Sku eq '${sku.replace(/'/g, "''")}'`);
  const res = await smartRequest(c, `/Products?$filter=${filter}&$top=1&$select=Id`);
  if (!res.ok) return null;
  const j = (await res.json()) as { value?: { Id?: number }[] };
  return j.value?.[0]?.Id ?? null;
}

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

// ————————————————————————————————————————————————————————————————
// SmartStore (OData)
// ————————————————————————————————————————————————————————————————
export interface SmartTerm { id: number; name: string }
export interface SmartTaxonomy { ok: boolean; categories: SmartTerm[]; manufacturers: SmartTerm[]; quantityUnits: SmartTerm[]; taxCategories: SmartTerm[]; error?: string }

async function smartErr(res: Response): Promise<string> {
  let m = `HTTP ${res.status}`;
  try {
    const j = await res.json();
    const em = j?.error?.message;
    if (em) m = typeof em === "string" ? em : String(em?.value ?? m);
  } catch { /* json değil */ }
  return m;
}

/** SmartStore taksonomisi: kategoriler, markalar (Manufacturers), miktar birimleri, vergi kategorileri.
 *  NOT: SmartStore Web API MaxTop sınırı vardır (varsayılan ~120), bu yüzden 100'lük sayfalarla çekilir. */
export async function fetchSmartTaxonomy(channelId: string): Promise<SmartTaxonomy> {
  const empty: SmartTaxonomy = { ok: false, categories: [], manufacturers: [], quantityUnits: [], taxCategories: [] };
  const { c } = await cred(channelId);
  if (!c) return { ...empty, error: "Site bulunamadı." };
  let firstError = "";
  const get = async (entity: string, ordered = false): Promise<SmartTerm[]> => {
    const items: SmartTerm[] = [];
    for (let skip = 0; skip < 5000; skip += 100) {
      const r = await smartRequest(c, `/${entity}?$select=Id,Name&$top=100&$skip=${skip}${ordered ? "&$orderby=Name" : ""}`);
      if (!r.ok) { if (!firstError) firstError = `${entity}: ${await smartErr(r)}`; break; }
      const j = (await r.json()) as { value?: { Id?: number; Name?: string }[] };
      const page = (j.value ?? []).map((x) => ({ id: Number(x.Id), name: String(x.Name ?? "") })).filter((x) => x.name);
      items.push(...page);
      if (page.length < 100) break;
    }
    return items;
  };
  try {
    const [categories, manufacturers, quantityUnits, taxCategories] = await Promise.all([
      get("Categories", true), get("Manufacturers", true), get("QuantityUnits"), get("TaxCategories"),
    ]);
    return { ok: !firstError, categories, manufacturers, quantityUnits, taxCategories, error: firstError || undefined };
  } catch (e) { return { ...empty, error: (e as Error).message }; }
}

/** SmartStore'da bir SKU'ya ait ürün var mı? (yayın modalındaki otomatik kontrol için) */
export async function checkSmartSku(channelId: string, sku: string): Promise<{ ok: boolean; found: boolean; id?: number; name?: string; error?: string }> {
  const { c } = await cred(channelId);
  if (!c) return { ok: false, found: false, error: "Site bulunamadı." };
  if (!sku.trim()) return { ok: true, found: false };
  try {
    const filter = encodeURIComponent(`Sku eq '${sku.trim().replace(/'/g, "''")}'`);
    const r = await smartRequest(c, `/Products?$filter=${filter}&$top=1&$select=Id,Name`);
    if (!r.ok) return { ok: false, found: false, error: await smartErr(r) };
    const j = (await r.json()) as { value?: { Id?: number; Name?: string }[] };
    const p = j.value?.[0];
    return { ok: true, found: !!p, id: p?.Id, name: p?.Name ? String(p.Name) : undefined };
  } catch (e) { return { ok: false, found: false, error: (e as Error).message }; }
}

/** HTML'i düz metne çevirir (SmartStore ShortDescription düz metin bekler). */
function htmlToText(html: string): string {
  return (html || "")
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

/** Alan seçimi anahtarı → SmartStore ürün gövdesi özellikleri (güncelleme süzgeci için).
 *  API üzerinden gönderdiğimiz güncellenebilir tüm alanları kapsar. */
const FIELD_TO_SMART: Record<string, string[]> = {
  name: ["Name"],
  price: ["Price"],
  stock: ["StockQuantity"],
  shortDescription: ["ShortDescription"],
  longDescription: ["FullDescription"],
  barcode: ["Gtin"],
  modelNo: ["ManufacturerPartNumber"],
  unit: ["QuantityUnitId"],
  tax: ["TaxCategoryId"],
  minOrder: ["OrderMinimumQuantity"],
  maxOrder: ["OrderMaximumQuantity"],
  quantityStep: ["QuantityStep"],
  shipping: ["IsShippingEnabled"],
  metaTitle: ["MetaTitle"],
  metaDescription: ["MetaDescription"],
  dimensions: ["Weight", "Length", "Width", "Height", "AdditionalShippingCharge"],
};

/** Ürün görsellerini SmartStore'a yükler: POST /Products(id)/SaveFiles (multipart). Best-effort. */
async function smartUploadImages(c: ChannelCredentials, productId: number, urls: string[]): Promise<void> {
  const fd = new FormData();
  let n = 0;
  for (const u of urls.slice(0, 10)) {
    const abs = toAbsoluteImage(u);
    if (!abs) continue;
    try {
      const res = await fetch(abs);
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      const name = ((abs.split("/").pop() || `image-${n + 1}.jpg`).split("?")[0]) || `image-${n + 1}.jpg`;
      fd.append("files", new Blob([buf], { type: res.headers.get("content-type") || "image/jpeg" }), name);
      n++;
    } catch { /* atla */ }
  }
  if (n === 0) return;
  await smartRequest(c, `/Products(${productId})/SaveFiles`, { method: "POST", body: fd });
}

/** SmartStore'a yayınla: SKU'ya göre upsert. Fiyat kanal KDV ayarına göre.
 *  - Var olan ürün (bizim/müşterinin) → "Güncellenecek Alanlar" seçimine göre alanlar güncellenir (null = hepsi).
 *  - Yoksa → yeni ürün + görsel yükleme + kategori/marka bağlama. */
async function publishSmart(tid: string, c: ChannelCredentials, msc: MscRow, pub: PublicationRow | null, s: PublishSettings, channelId: string): Promise<{ ok: boolean; error?: string; wooProductId?: number }> {
  try {
    const targetSku = (s.externalSku && s.externalSku.trim()) ? s.externalSku.trim() : (msc.sku ?? "").trim();
    if (!targetSku) return { ok: false, error: "SKU yok. Ürünün SKU'su veya SmartStore SKU alanı gerekli." };
    const price = Number((await smartFinalPrice(tid, c, msc, channelId)).toFixed(2));
    const totalStock = (msc.stock ?? 0) + (s.manualStock || 0);
    const minOrder = Math.max(1, msc.minStock ?? 1);
    const num = (v: string | null | undefined) => parseFloat(v ?? "") || 0;

    const fullBody: Record<string, unknown> = {
      Name: msc.name, Sku: targetSku, Price: price, StockQuantity: totalStock, Published: true,
      ShortDescription: htmlToText(msc.shortDescription ?? ""), FullDescription: msc.longDescription ?? "",
      ProductTypeId: 1, ManageInventoryMethodId: 1, ProductTemplateId: 1,
      OrderMinimumQuantity: minOrder, OrderMaximumQuantity: totalStock, QuantityStep: 1,
      IsShippingEnabled: true,
    };
    if (msc.barcode) fullBody.Gtin = msc.barcode;
    if (msc.modelNo) fullBody.ManufacturerPartNumber = msc.modelNo;
    if (s.quantityUnitId) fullBody.QuantityUnitId = s.quantityUnitId;
    if (s.taxCategoryId) fullBody.TaxCategoryId = s.taxCategoryId;
    // Ağırlık/boyut: en=genişlik, boy=uzunluk, yükseklik=height
    if (num(msc.weight) > 0) fullBody.Weight = num(msc.weight);
    if (num(msc.boy) > 0) fullBody.Length = num(msc.boy);
    if (num(msc.en) > 0) fullBody.Width = num(msc.en);
    if (num(msc.yukseklik) > 0) fullBody.Height = num(msc.yukseklik);
    if (num(msc.extraShipping) > 0) fullBody.AdditionalShippingCharge = num(msc.extraShipping);
    if (msc.metaTitle) fullBody.MetaTitle = msc.metaTitle;
    if (msc.metaDescription) fullBody.MetaDescription = msc.metaDescription;
    // NOT: SeName body'de yazılamaz → aşağıda UrlRecord ile ayarlanır.

    const linkedId = pub?.wooProductId ?? null;
    const foundId = linkedId ?? await smartFindBySku(c, targetSku);
    let productId: number;

    if (foundId) {
      // Güncellemede yalnız seçili alanlar gönderilir (null = hepsi).
      let patchBody: Record<string, unknown>;
      if (Array.isArray(s.updateFields)) {
        patchBody = { Published: true };
        for (const [key, props] of Object.entries(FIELD_TO_SMART)) {
          if (s.updateFields.includes(key)) for (const p of props) if (p in fullBody) patchBody[p] = fullBody[p];
        }
      } else patchBody = { ...fullBody };
      const r = await smartRequest(c, `/Products(${foundId})`, { method: "PATCH", body: JSON.stringify(patchBody) });
      if (!r.ok && r.status !== 204) return { ok: false, error: await smartErr(r) };
      productId = foundId;
    } else {
      const r = await smartRequest(c, "/Products", { method: "POST", body: JSON.stringify(fullBody) });
      if (!r.ok) return { ok: false, error: await smartErr(r) };
      const j = (await r.json()) as { Id?: number };
      productId = Number(j.Id);
      // Kategori & marka bağlama + görsel yükleme yalnız yeni üründe (best-effort).
      if (s.categoryId) await smartRequest(c, "/ProductCategories", { method: "POST", body: JSON.stringify({ ProductId: productId, CategoryId: s.categoryId }) }).catch(() => {});
      if (s.brandId) await smartRequest(c, "/ProductManufacturers", { method: "POST", body: JSON.stringify({ ProductId: productId, ManufacturerId: s.brandId }) }).catch(() => {});
      // SEO slug'ı SmartStore ürün adından otomatik üretir — biz göndermeyiz (", / gibi karakterleri Smart temizler).
      let imgs = (msc.images ?? []).slice(0, 10);
      if (imgs.length === 0 && msc.sourceFeedProductId) {
        const src = await getFeedProduct(tid, msc.sourceFeedProductId);
        imgs = (src?.images ?? []).slice(0, 10);
      }
      if (imgs.length) await smartUploadImages(c, productId, imgs).catch(() => {});
    }
    if (pub) await setPublicationResult(tid, pub.id, { wooProductId: productId, status: "published", lastPublishedAt: new Date() });
    return { ok: true, wooProductId: productId };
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
  // SmartStore
  externalSku?: string | null; quantityUnitId?: number | null; taxCategoryId?: number | null;
  // Bu sitede güncellenecek alanlar (null = hepsi). Güncellemede/senkronda geçerli.
  updateFields?: string[] | null;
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
    externalSku: s.externalSku ?? null, quantityUnitId: s.quantityUnitId ?? null, taxCategoryId: s.taxCategoryId ?? null,
    updateFields: s.updateFields ?? null,
    saleEnabled: s.saleEnabled, salePercent: s.salePercent || null,
    saleFrom: s.saleFrom ? new Date(s.saleFrom) : null, saleTo: s.saleTo ? new Date(s.saleTo) : null,
  });
  const pub = await getPublication(tid, mscId, channelId);

  // SmartStore kanalı → ayrı yayın hattı.
  if (c.type === "smartstore") return publishSmart(tid, c, msc, pub, s, channelId);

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

  const existingId = pub?.wooProductId ?? null;
  // Güncellemede yalnız seçili alanlar gönderilir (null = hepsi); oluşturmada tümü.
  const gate = !!existingId && Array.isArray(s.updateFields);
  const want = (k: string) => !gate || (s.updateFields as string[]).includes(k);

  const body: Record<string, unknown> = { type: "simple", status: "publish" };
  if (want("name")) body.name = msc.name;
  if (want("longDescription")) body.description = msc.longDescription ?? "";
  if (want("shortDescription")) body.short_description = msc.shortDescription ?? "";
  if (want("price")) {
    body.regular_price = regular.toFixed(2);
    const pct = parseFloat(s.salePercent) || 0;
    if (s.saleEnabled && pct > 0) {
      body.sale_price = (regular * (1 - pct / 100)).toFixed(2);
      if (s.saleFrom) body.date_on_sale_from = new Date(s.saleFrom).toISOString();
      if (s.saleTo) body.date_on_sale_to = new Date(s.saleTo).toISOString();
    } else body.sale_price = "";
  }
  if (want("stock")) { body.manage_stock = true; body.stock_quantity = totalStock; }
  if (want("category") && s.categoryId) body.categories = [{ id: s.categoryId }];
  if (want("brand") && s.brandId) body.brands = [{ id: s.brandId }];
  // Öne çıkan / vergi sınıfı / SKU / slug yalnız oluşturmada.
  if (!existingId) {
    body.featured = !!s.featured;
    body.tax_class = s.taxClass ?? "";
    if (msc.sku) body.sku = msc.sku;
    if (msc.sefUrl) body.slug = msc.sefUrl;
  }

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
    // Sadece "fiyat"/"stok" seçili alanlar senkronda gönderilir (null = ikisi de).
    const uf = pub.updateFields;
    const wantPrice = !Array.isArray(uf) || uf.includes("price");
    const wantStock = !Array.isArray(uf) || uf.includes("stock");
    if (!wantPrice && !wantStock) continue;
    if (c.type === "smartstore") {
      // SmartStore: KDV dahil/hariç kanal ayarına göre fiyat; hep pub'daki ürün/SKU güncellenir.
      const priceExOrInc = applyPricingRules(pricing.saleExVatTRY, prCtx(msc), rules, pub.channelId).finalExVat;
      const vat = parseFloat(msc.vatRate ?? "") || 0;
      const price = c.pricesTaxInclusive ? priceExOrInc * (1 + vat / 100) : priceExOrInc;
      const id = pub.wooProductId ?? await smartFindBySku(c, pub.externalSku || msc.sku || "");
      if (!id) continue;
      const body: Record<string, unknown> = { Published: true };
      if (wantPrice) body.Price = Number(price.toFixed(2));
      if (wantStock) body.StockQuantity = (msc.stock ?? 0) + (pub.manualStock || 0);
      try {
        const r = await smartRequest(c, `/Products(${id})`, { method: "PATCH", body: JSON.stringify(body) });
        if (r.ok || r.status === 204) updated++;
        else if (r.status === 404) await setPublicationResult(tid, pub.id, { wooProductId: null, mediaIds: [], status: "draft", lastPublishedAt: null });
      } catch { /* atla */ }
      continue;
    }
    // WooCommerce: her site için kendi (+ tüm-site) fiyat kurallarını uygula.
    const regular = applyPricingRules(pricing.saleExVatTRY, prCtx(msc), rules, pub.channelId).finalExVat;
    const body: Record<string, unknown> = {};
    if (wantPrice) {
      body.regular_price = regular.toFixed(2);
      const pct = parseFloat(pub.salePercent ?? "") || 0;
      body.sale_price = pub.saleEnabled && pct > 0 ? (regular * (1 - pct / 100)).toFixed(2) : "";
    }
    if (wantStock) { body.manage_stock = true; body.stock_quantity = (msc.stock ?? 0) + (pub.manualStock || 0); }
    try {
      const r = await wooRequest(c, `/products/${pub.wooProductId}`, { method: "PUT", body: JSON.stringify(body) });
      if (r.ok) updated++;
      else if (r.status === 404) await setPublicationResult(tid, pub.id, { wooProductId: null, mediaIds: [], status: "draft", lastPublishedAt: null });
    } catch { /* atla */ }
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

/** Yayın kayıtlarını sitedeki gerçek durumla uzlaştırır: ürün sitede yoksa (404) yayından düşürür. */
export async function verifyPublications(mscId: string): Promise<{ ok: boolean; reconciled: number; checked: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, reconciled: 0, checked: 0 };
  const pubs = (await listPublicationsForMsc(tid, mscId)).filter((p) => p.wooProductId);
  let reconciled = 0;
  for (const pub of pubs) {
    const c = await getChannelCredentials(tid, pub.channelId);
    if (!c) continue;
    let notFound = false;
    try {
      const r = c.type === "smartstore"
        ? await smartRequest(c, `/Products(${pub.wooProductId})?$select=Id`)
        : await wooRequest(c, `/products/${pub.wooProductId}`);
      // Yalnız kesin 404'te düşür; diğer hatalarda (401/500/ağ) dokunma.
      notFound = r.status === 404;
    } catch { notFound = false; }
    if (notFound) {
      await setPublicationResult(tid, pub.id, { wooProductId: null, mediaIds: [], status: "draft", lastPublishedAt: null });
      reconciled++;
    }
  }
  return { ok: true, reconciled, checked: pubs.length };
}

export async function unpublishFromChannel(mscId: string, channelId: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  const pub = await getPublication(tid, mscId, channelId);
  if (!pub || !pub.wooProductId) return { ok: false, error: "Yayın kaydı yok." };
  // SmartStore: ürün müşteriye ait olabilir → silme, yalnız yayından kaldır (Published=false).
  if (c.type === "smartstore") {
    try {
      await smartRequest(c, `/Products(${pub.wooProductId})`, { method: "PATCH", body: JSON.stringify({ Published: false }) });
      await setPublicationResult(tid, pub.id, { wooProductId: null, mediaIds: [], status: "draft", lastPublishedAt: null });
      return { ok: true };
    } catch (e) { return { ok: false, error: (e as Error).message }; }
  }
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
