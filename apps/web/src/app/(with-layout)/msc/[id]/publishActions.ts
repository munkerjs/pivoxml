"use server";
import {
  getChannelCredentials, getChannel, getMasterStockCard, getFeedProduct, listCustomFields, getSupplier,
  upsertPublication, getPublication, listPublicationsForMsc, listPublishedMscIds, setPublicationResult, listActivePricingRules,
  insertSyncLogs,
  type PublicationRow, type ChannelCredentials, type MscRow,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { wooRequest, wpV2Request, wooSideloadImages } from "@/lib/woo/client";
import { smartRequest } from "@/lib/smartstore/client";
import { channelSeoPlugin } from "@/lib/channels/seoPlugin";
import { wooSeoMeta } from "@/lib/msc/seoMeta";
import { customFieldMeta } from "@/lib/msc/customFieldMeta";
import {
  smartFindProduct, smartMatchValue, smartMatchColumn, toPrRules, channelExVatPrice, smartExVatPrice, smartAdditionalShipping, marketplaceExVatPrice, marketplaceSalePrice, channelStock, marketplaceQuantity, fieldGate, mscPricingOf, toAbsoluteImage,
  syncPublishedPricesFor, syncManyPublished,
} from "@/lib/msc/publishCore";
import { isMarketplace, getMarketplaceAdapter } from "@/lib/marketplace/registry";
import type { MpBatchResult } from "@/lib/marketplace/types";

/** MSC + kanal + kurallar → SmartStore'a gidecek fiyat (KDV dahil/hariç kanal ayarına göre). */
async function smartFinalPrice(tid: string, c: ChannelCredentials, msc: MscRow, channelId: string): Promise<number> {
  const rules = toPrRules(await listActivePricingRules(tid));
  const exVat = smartExVatPrice(msc, rules, channelId); // yalnız ürün fiyatı — ek kargo AYRI (AdditionalShippingCharge)
  const vat = parseFloat(msc.vatRate ?? "") || 0;
  return c.pricesTaxInclusive ? exVat * (1 + vat / 100) : exVat;
}

/** SmartStore'da SKU ile ürünü bulur (varsa Id döner). */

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
// toAbsoluteImage artık publishCore'dan geliyor (içerik senkronu ile TEK kaynak).

export async function fetchWooTaxonomy(channelId: string): Promise<{ ok: boolean; brands: WooTerm[]; categories: WooCategory[]; taxClasses: WooTaxClass[]; error?: string }> {
  const { c } = await cred(channelId);
  if (!c) return { ok: false, brands: [], categories: [], taxClasses: [], error: "Site bulunamadı." };
  const out = { ok: true, brands: [] as WooTerm[], categories: [] as WooCategory[], taxClasses: [] as WooTaxClass[] };
  try {
    // Kategoriler sayfalı olabilir (>100). Çok kategorili mağazalarda SIRALI çekmek çok yavaş —
    // önce 1. sayfayı çekip X-WP-TotalPages başlığından toplam sayfayı okuruz, kalanları PARALEL çekeriz.
    const mapCat = (t: Record<string, unknown>): WooCategory => ({ id: Number(t.id), name: String(t.name), parent: Number(t.parent ?? 0) });
    const catsAll: WooCategory[] = [];
    const CAT_URL = (page: number) => `/products/categories?per_page=100&page=${page}&orderby=name&order=asc`;
    const first = await wooRequest(c, CAT_URL(1));
    if (first.ok) {
      catsAll.push(...((await first.json()) as Record<string, unknown>[]).map(mapCat));
      const totalPages = Math.min(Number(first.headers.get("x-wp-totalpages") ?? "1") || 1, 50); // güvenlik: en fazla 5000 kategori
      if (totalPages > 1) {
        const rest = await Promise.all(
          Array.from({ length: totalPages - 1 }, (_, i) =>
            wooRequest(c, CAT_URL(i + 2)).then((r) => (r.ok ? r.json() : [])).catch(() => [])),
        );
        for (const arr of rest) catsAll.push(...(arr as Record<string, unknown>[]).map(mapCat));
      }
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
    // Kanalın eşleştirme alanına göre ara: SKU ya da ManufacturerPartNumber (Web Servis No).
    const filter = encodeURIComponent(`${smartMatchColumn(c)} eq '${sku.trim().replace(/'/g, "''")}'`);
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
  additionalShipping: ["AdditionalShippingCharge"], // AYRI kapı: yalnız "Ek Kargo Ücreti" seçiliyse gider (fiyattan bağımsız)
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
  dimensions: ["Weight", "Length", "Width", "Height"],
};

const smartImgName = (abs: string, n: number) => ((abs.split("/").pop() || `image-${n + 1}.jpg`).split("?")[0]) || `image-${n + 1}.jpg`;

/** Ürün görsellerini SmartStore'a yükler: POST /Products(id)/SaveFiles (multipart). Best-effort.
 *  skipNames verilirse (mevcut medya adları) o adlar ATLANIR → yıkıcı olmayan EKLEME (var olanları silmez, çoğaltmaz). */
async function smartUploadImages(c: ChannelCredentials, productId: number, urls: string[], skipNames?: Set<string>): Promise<void> {
  const fd = new FormData();
  let n = 0;
  for (const u of urls.slice(0, 10)) {
    const abs = toAbsoluteImage(u);
    if (!abs) continue;
    const name = smartImgName(abs, n);
    if (skipNames?.has(name.toLowerCase())) continue; // zaten mağazada var → atla
    try {
      const res = await fetch(abs);
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      fd.append("files", new Blob([buf], { type: res.headers.get("content-type") || "image/jpeg" }), name);
      n++;
    } catch { /* atla */ }
  }
  if (n === 0) return;
  await smartRequest(c, `/Products(${productId})/SaveFiles`, { method: "POST", body: fd });
}

/** Ürünün SmartStore'daki mevcut görsel dosya adları (yıkıcı olmayan ekleme için dedup). Best-effort. */
async function smartExistingImageNames(c: ChannelCredentials, productId: number): Promise<Set<string>> {
  try {
    const res = await smartRequest(c, `/ProductMediaFiles?$filter=ProductId eq ${productId}&$expand=MediaFile($select=Name)&$select=Id`);
    if (!res.ok) return new Set();
    const j = (await res.json()) as { value?: { MediaFile?: { Name?: string } }[] };
    return new Set((j.value ?? []).map((m) => (m.MediaFile?.Name ?? "").toLowerCase()).filter(Boolean));
  } catch { return new Set(); }
}

/** Ürünün MSC görsellerini çözer: önce MSC.images, boşsa kaynak feed ürünü. */
async function resolveMscImages(tid: string, msc: MscRow): Promise<string[]> {
  let imgs = (msc.images ?? []).slice(0, 10);
  if (imgs.length === 0 && msc.sourceFeedProductId) {
    const src = await getFeedProduct(tid, msc.sourceFeedProductId);
    imgs = (src?.images ?? []).slice(0, 10);
  }
  return imgs;
}

/** SmartStore'a yayınla: SKU'ya göre upsert. Fiyat kanal KDV ayarına göre.
 *  - Var olan ürün (bizim/müşterinin) → "Güncellenecek Alanlar" seçimine göre alanlar güncellenir (null = hepsi).
 *  - Yoksa → yeni ürün + görsel yükleme + kategori/marka bağlama. */
async function publishSmart(tid: string, c: ChannelCredentials, msc: MscRow, pub: PublicationRow | null, s: PublishSettings, channelId: string): Promise<{ ok: boolean; error?: string; wooProductId?: number }> {
  try {
    // Eşleştirme değeri kanal ayarına göre (SKU ya da ManufacturerPartNumber/Web Servis No).
    const matchValue = smartMatchValue(c, msc, s.externalSku);
    if (!matchValue) return { ok: false, error: `Eşleştirme değeri yok. Ürünün ${c.smartMatchField === "mpn" ? "Web Servis No (model no)" : "SKU"}'su veya mağaza eşleştirme alanı gerekli.` };
    const targetSku = c.smartMatchField === "sku" ? matchValue : ((msc.sku ?? "").trim() || matchValue);
    const price = Number((await smartFinalPrice(tid, c, msc, channelId)).toFixed(2));
    const totalStock = channelStock(msc, s.manualStock);
    const minOrder = Math.max(1, msc.minStock ?? 1);
    const num = (v: string | null | undefined) => parseFloat(v ?? "") || 0;

    const fullBody: Record<string, unknown> = {
      Name: msc.name, Sku: targetSku, Price: price, StockQuantity: totalStock, Published: true,
      AdditionalShippingCharge: smartAdditionalShipping(msc, !!c.pricesTaxInclusive),
      ShortDescription: htmlToText(msc.shortDescription ?? ""), FullDescription: msc.longDescription ?? "",
      ProductTypeId: 1, ManageInventoryMethodId: 1, ProductTemplateId: 1,
      OrderMinimumQuantity: minOrder, OrderMaximumQuantity: totalStock, QuantityStep: 1,
      IsShippingEnabled: true,
    };
    if (msc.barcode) fullBody.Gtin = msc.barcode;
    // MPN eşleştirmede eşleşme değeri = Web Servis No; onu yaz. Aksi halde ürünün model no'su.
    { const mpn = c.smartMatchField === "mpn" ? matchValue : msc.modelNo; if (mpn) fullBody.ManufacturerPartNumber = mpn; }
    if (s.quantityUnitId) fullBody.QuantityUnitId = s.quantityUnitId;
    if (s.taxCategoryId) fullBody.TaxCategoryId = s.taxCategoryId;
    // Ağırlık/boyut: en=genişlik, boy=uzunluk, yükseklik=height
    if (num(msc.weight) > 0) fullBody.Weight = num(msc.weight);
    if (num(msc.boy) > 0) fullBody.Length = num(msc.boy);
    if (num(msc.en) > 0) fullBody.Width = num(msc.en);
    if (num(msc.yukseklik) > 0) fullBody.Height = num(msc.yukseklik);
    // Ek Kargo Ücreti fiyata GÖMÜLMEZ → SmartStore'un kendi AdditionalShippingCharge alanına yazılır (yukarıda).
    if (msc.metaTitle) fullBody.MetaTitle = msc.metaTitle;
    if (msc.metaDescription) fullBody.MetaDescription = msc.metaDescription;
    // NOT: SeName body'de yazılamaz → aşağıda UrlRecord ile ayarlanır.

    const linkedId = pub?.wooProductId ?? null;
    const foundId = linkedId ?? await smartFindProduct(c, matchValue);
    let productId: number;

    // SmartStore isteği: VARSAYILAN yalnız FİYAT + STOK güncellenir — İLK yayında da. Site stok kodu
    // (Sku / TM kodu) HİÇBİR zaman yazılmaz: FIELD_TO_SMART'ta "sku" anahtarı yok, dolayısıyla süzgeçli PATCH
    // Sku'yu asla içermez. Kullanıcı "Güncellenecek Alanlar"dan ek alan (ad/açıklama/görsel…) işaretlerse
    // onlar da gider. Tam gövde (Name/Sku dahil) YALNIZCA mağazada ürün YOKKEN, yeni ürün oluştururken kullanılır.
    const gateFields = Array.isArray(s.updateFields) ? s.updateFields : ["price", "stock"];
    if (foundId) {
      // Gövde = kullanıcının "Güncellenecek Alanlar" seçimi (varsayılan yalnız fiyat+stok). Seçilmeyen alan
      // GİTMEZ → müşterinin SmartStore verisi (ad/URL, açıklama, TM kodu/Sku, yayın durumu…) olduğu gibi korunur.
      // Kullanıcı "Ürün Adı"nı BİLEREK işaretlerse ad da gider (kendi tercihi). ⚠️ SmartStore ürün adından
      // SeName'i (SEO URL slug) yeniden üretir → ad seçili DEĞİLSE gönderilmez ve mevcut ürünün URL'i sabit
      // kalır (SEO korunur). Sku hiçbir zaman gitmez (FIELD_TO_SMART'ta "sku" anahtarı yok). NOT: Kısmi
      // güncelleme PATCH iledir — OData'da PUT tüm entity'yi değiştirir (belirtilmeyen alanları sıfırlar) →
      // PUT DEĞİL, PATCH doğru olan.
      const patchBody: Record<string, unknown> = {};
      for (const [key, props] of Object.entries(FIELD_TO_SMART)) {
        if (gateFields.includes(key)) for (const p of props) if (p in fullBody) patchBody[p] = fullBody[p];
      }
      if (Object.keys(patchBody).length) {
        const r = await smartRequest(c, `/Products(${foundId})`, { method: "PATCH", body: JSON.stringify(patchBody) });
        if (!r.ok && r.status !== 204) return { ok: false, error: await smartErr(r) };
      }
      productId = foundId;
      // Görsel YALNIZCA "Görseller" işaretliyse: YIKICI DEĞİL — mevcut mağaza görsellerini silmeden, panelde
      // olup mağazada olmayanları EKLE (dosya adına göre dedup). Devralınan üründeki orijinal görsel korunur.
      if (gateFields.includes("images")) {
        const imgs = await resolveMscImages(tid, msc);
        if (imgs.length) {
          const existing = await smartExistingImageNames(c, productId);
          await smartUploadImages(c, productId, imgs, existing).catch(() => {});
        }
      }
    } else {
      const r = await smartRequest(c, "/Products", { method: "POST", body: JSON.stringify(fullBody) });
      if (!r.ok) return { ok: false, error: await smartErr(r) };
      const j = (await r.json()) as { Id?: number };
      productId = Number(j.Id);
      // Kategori & marka bağlama + görsel yükleme yalnız yeni üründe (best-effort).
      if (s.categoryId) await smartRequest(c, "/ProductCategories", { method: "POST", body: JSON.stringify({ ProductId: productId, CategoryId: s.categoryId }) }).catch(() => {});
      if (s.brandId) await smartRequest(c, "/ProductManufacturers", { method: "POST", body: JSON.stringify({ ProductId: productId, ManufacturerId: s.brandId }) }).catch(() => {});
      // SEO slug'ı SmartStore ürün adından otomatik üretir — biz göndermeyiz (", / gibi karakterleri Smart temizler).
      const imgs = await resolveMscImages(tid, msc);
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

/** Ürüne atanacak WooCommerce (global) niteliği: id = global nitelik id, options = seçili terim ADLARI. */
export interface PublishAttribute { id: number; name: string; options: string[]; visible: boolean }

export interface PublishSettings {
  taxClass: string; brandId: number | null; brandName: string | null;
  categoryId: number | null; categoryName: string | null; manualStock: number; featured: boolean;
  saleEnabled: boolean; salePercent: string; saleFrom: string; saleTo: string;
  // Basit ürün nitelikleri (global nitelik + seçili terimler). Boş/undefined = dokunma.
  attributes?: PublishAttribute[] | null;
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

  // Fiyat (kanal "KDV dahil" ise KDV'li) + stok toplamı — ortak çekirdek.
  // Ek Kargo Ücreti fiyata DAHİL edilir (dropshipping kargo maliyeti satışa yansır; SmartStore ile simetrik).
  const rules = toPrRules(await listActivePricingRules(tid));
  const regularExVat = channelExVatPrice(msc, rules, channelId) + (parseFloat(msc.extraShipping ?? "") || 0);
  const regularVat = parseFloat(msc.vatRate ?? "") || 0;
  const regular = c.pricesTaxInclusive ? regularExVat * (1 + regularVat / 100) : regularExVat;
  const totalStock = channelStock(msc, s.manualStock);

  const existingId = pub?.wooProductId ?? null;
  // Güncellemede yalnız seçili alanlar gönderilir (null = hepsi); oluşturmada tümü.
  const want = fieldGate(s.updateFields, !!existingId);

  const body: Record<string, unknown> = { type: "simple", status: "publish" };
  if (want("name")) body.name = msc.name;
  if (want("longDescription")) body.description = msc.longDescription ?? "";
  if (want("shortDescription")) body.short_description = msc.shortDescription ?? "";
  if (want("price")) {
    body.regular_price = regular.toFixed(2);
    // İndirim yüzdesi [0,100) DIŞINDA (yanlış giriş 100/150…) → sale_price 0/negatif olur: Woo ya bedavaya
    // satar ya PUT'u 400'ler (fiyat+stok da bloke). Geçersiz yüzde → indirim uygulama.
    const pctRaw = parseFloat(s.salePercent) || 0;
    const pct = pctRaw > 0 && pctRaw < 100 ? pctRaw : 0;
    if (s.saleEnabled && pct > 0) {
      body.sale_price = (regular * (1 - pct / 100)).toFixed(2);
      if (s.saleFrom) body.date_on_sale_from = new Date(s.saleFrom).toISOString();
      if (s.saleTo) body.date_on_sale_to = new Date(s.saleTo).toISOString();
    } else body.sale_price = "";
  }
  // stock_status'u AÇIKÇA gönder: WC, qty=0'da durumu her zaman "outofstock"a çevirmez (backorder/ayar/
  // önceki manage_stock=false'a bağlı). Tema stok SAYISINI gizlediği için site "Stokta/Stokta yok"u
  // stock_status'tan gösterir → 0 stok sitede görünmüyordu. Artık deterministik.
  if (want("stock")) { body.manage_stock = true; body.stock_quantity = totalStock; body.stock_status = totalStock > 0 ? "instock" : "outofstock"; }
  // Kategori: seçili id varsa onu; yoksa MSC'nin kategori ADINDAN Woo'da çöz/oluştur. Böylece toplu
  // yayında (categoryId göndermeyen bulkPublishManual) ürünler "Uncategorized" kalmaz → ürün detayı,
  // kategori sayfaları ve Kategoriler mega-menüsü gerçek kategorilerle dolar.
  if (want("category")) {
    // Öncelik: seçili kategori id > ağaç/override kategori ADI (s.categoryName) > MSC'nin kendi kategorisi.
    const catName = (s.categoryName ?? "").trim() || msc.category;
    const catId = s.categoryId ?? (catName ? await ensureWooCategory(c, catName) : null);
    if (catId) body.categories = [{ id: catId }];
  }
  if (want("brand") && s.brandId) body.brands = [{ id: s.brandId }];
  // Basit ürün nitelikleri (global nitelik id + seçili terim ADLARI). Yalnız seçim VARSA gönderilir —
  // boş `attributes: []` göndermek üründeki mevcut nitelikleri SİLER. Oluşturmada hep; toplu yayında
  // (updateFields=null → want true) mevcut ürünlere de uygulanır. Tekil modal nitelik toplamadığı için
  // "attributes" WOO_FIELDS'te yok → güncellemede istemeden gönderilmez (regresyon yok).
  if (s.attributes?.length && (want("attributes") || !existingId)) {
    const attrs = s.attributes.filter((a) => a.id > 0 && a.options.length);
    if (attrs.length) body.attributes = attrs.map((a, i) => ({ id: a.id, position: i, visible: a.visible !== false, variation: false, options: a.options }));
  }
  // Boyut: en=genişlik, boy=uzunluk, yükseklik=height. Değer yoksa boş → Woo o boyutu temizler.
  if (want("dimensions")) {
    const dstr = (v?: string | null) => { const n = parseFloat(v ?? "") || 0; return n > 0 ? String(n) : ""; };
    body.dimensions = { length: dstr(msc.boy), width: dstr(msc.en), height: dstr(msc.yukseklik) };
  }
  // Ağırlık: diğer alanlar gibi normal senkron edilir (kullanıcı kararı — Woo "Ağırlık" alanını
  // min. sepet miktarı olarak kullanıyor ve panelden yönetmek istiyor). Panelde ağırlık boş/0 ise
  // GÖNDERİLMEZ: sitede elle girilmiş değer silinmesin.
  if (want("weight")) {
    const w = parseFloat(msc.weight ?? "") || 0;
    if (w > 0) body.weight = String(w);
  }
  // Öne çıkan + vergi sınıfı: oluşturmada HEP; güncellemede alan-kısıtı yoksa (updateFields=null → want true).
  // Toplu yayında (updateFields=null) seçilen vergi/öne-çıkan MEVCUT ürünlere de uygulanır; tekil yayında,
  // "Güncellenecek Alanlar" listesi bunları içermediğinden güncellemede site ayarı korunur (regresyon yok).
  if (want("featured") || !existingId) body.featured = !!s.featured;
  if (want("taxClass") || !existingId) body.tax_class = s.taxClass ?? "";
  // SKU / slug yalnız oluşturmada (SEO/eşleşme bozulmasın).
  if (!existingId) {
    if (msc.sku) body.sku = msc.sku;
    if (msc.sefUrl) body.slug = msc.sefUrl;
  }

  // Görseller: oluşturmada hep; güncellemede yalnız "images" seçiliyse. Önce MSC görselleri; boşsa kaynak feed ürünü.
  const sendImages = want("images");
  let imagesSent = false; // body.images GERÇEKTEN gönderildi mi (orphan temizliği + kayıt buna bağlı)
  let usedMediaIds = false; // görseller WP medyaya bizce yüklendi mi (media id) — URL'e düşmediysek retry gereksiz
  if (sendImages) {
    let imgs = (msc.images ?? []).slice(0, 10);
    if (imgs.length === 0 && msc.sourceFeedProductId) {
      const src = await getFeedProduct(tid, msc.sourceFeedProductId);
      imgs = (src?.images ?? []).slice(0, 10);
    }
    // WooCommerce görseli URL'den çeker → sadece mutlak/erişilebilir URL'ler gönderilir.
    const abs = imgs.map(toAbsoluteImage).filter((u): u is string => !!u);
    // GÜVENLİK: yalnız çözülmüş görsel VARKEN galeriyi değiştir. Boş liste (`images: []`) göndermek
    // WooCommerce'de galeriyi TAMAMEN SİLER; MSC görselsizken ya da URL çözülemezken (relatif URL +
    // BASE_URL yok, data: URI vb.) her yayın/kaydetme sitedeki görselleri yok ediyordu. Galeriyi
    // kasıtlı boşaltmak sessiz bir yan etki değil, ayrı ve açık bir işlem olmalı.
    if (abs.length > 0) {
      // ÖNCE görselleri BİZ indirip WP medyaya yükle (tarayıcı başlıkları → tedarikçi hotlink 403'ünü aşar) →
      // Woo'ya media id ver; Woo görseli yeniden İNDİRMEZ, "ürün yayınlanmadı" hatası biter. WP medya yüklenemezse
      // (ck/cs kanalı / app-password yok) URL'e düş — Woo indirmeyi dener (o durumda aşağıdaki görselsiz-retry devreye girer).
      const mediaIds = await wooSideloadImages(c, abs);
      if (mediaIds.length > 0) { body.images = mediaIds.map((id) => ({ id })); imagesSent = true; usedMediaIds = true; }
      else { body.images = abs.map((srcUrl) => ({ src: srcUrl })); imagesSent = true; }
    }
  }

  // Woo meta_data: SEO eklentisi meta'sı + bu kanalı hedefleyen ACF özel alanları. Değer varsa her yayında gider.
  const metaData: { key: string; value: string }[] = [];
  const seoPlugin = channelSeoPlugin({ settings: (await getChannel(tid, channelId))?.settings ?? {} });
  // SEO meta yalnız kanalda eklenti seçiliyse + ilgili alan "Güncellenecek Alanlar"da işaretliyse gider
  // (oluşturmada want hepsini kapsar). Odak kelime meta başlık/açıklamadan biri seçiliyse eklenir.
  if (seoPlugin && (want("metaTitle") || want("metaDescription"))) {
    metaData.push(...wooSeoMeta(seoPlugin, {
      title: want("metaTitle") ? msc.metaTitle : null,
      description: want("metaDescription") ? msc.metaDescription : null,
      focusKeyword: msc.metaKeywords?.[0] ?? null,
    }));
  }
  const acfDefs = (await listCustomFields(tid)).filter((d) => d.channelIds.includes(channelId));
  metaData.push(...customFieldMeta(acfDefs, (msc.customValues ?? {}) as Record<string, string>));
  // Tahmini teslimat süresi (gün) = tedarikçi ortalama teslim + ürüne özel ek gün. Tema _vt_delivery_days meta'sını okur.
  const delSupplier = msc.supplierId ? await getSupplier(tid, msc.supplierId).catch(() => null) : null;
  const deliveryTotal = (delSupplier?.avgDeliveryDays ?? 0) + (msc.deliveryDays ?? 0);
  if (deliveryTotal > 0) metaData.push({ key: "_vt_delivery_days", value: String(deliveryTotal) });
  // Adet Artış Miktarı (orderIncrement) → eklenti _vst_min_qty: sepette min N + adet N'in katlarıyla artar.
  const orderInc = msc.orderIncrement ?? 1;
  if (orderInc > 1) metaData.push({ key: "_vst_min_qty", value: String(orderInc) });
  if (metaData.length) body.meta_data = metaData;

  try {
    const doReq = (b: Record<string, unknown>) => existingId
      ? wooRequest(c, `/products/${existingId}`, { method: "PUT", body: JSON.stringify(b) })
      : wooRequest(c, "/products", { method: "POST", body: JSON.stringify(b) });
    let res = await doReq(body);
    // Görseli Woo'nun indirmesine BIRAKTIYSAK (media id kullanmadık) ve istek düştüyse: neredeyse kesin
    // tedarikçi görseline 403 (hotlink) → ürün en azından OLUŞSUN diye görselsiz TEK sefer yeniden dene.
    if (!res.ok && imagesSent && !usedMediaIds) {
      const firstErr = await errMsg(res);
      const noImg = { ...body }; delete noImg.images;
      const res2 = await doReq(noImg);
      if (res2.ok) {
        res = res2; imagesSent = false;
        await insertSyncLogs(tid, [{ channelId, mscId: msc.id, sku: msc.sku ?? "", action: "error", source: "publish", note: `Görseller alınamadı (${firstErr}); ürün görselsiz yayınlandı — WP medya/app-password erişimini kontrol edin` }]).catch(() => {});
      } else {
        return { ok: false, error: firstErr };
      }
    } else if (!res.ok) {
      return { ok: false, error: await errMsg(res) };
    }
    const j = (await res.json()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    // YAZ-DOĞRULA (Kaydet/tam yayın yolu): fiyat gönderildiyse Woo'nun yanıtta GERÇEKTEN kaydettiği
    // regular_price ile kıyasla. Woo 200 deyip fiyatı işlemeyebiliyor (bkz. publishCore aynı koruma);
    // sapma sync geçmişine düşer ki "fiyat neden değişmedi" görünmez kalmasın.
    if (want("price") && body.regular_price != null) {
      const sent = parseFloat(String(body.regular_price));
      const applied = parseFloat(String(j.regular_price ?? ""));
      if (Number.isFinite(sent) && Number.isFinite(applied) && Math.abs(applied - sent) >= 0.01) {
        await insertSyncLogs(tid, [{ channelId, mscId: msc.id, sku: msc.sku ?? String(j.id ?? ""), action: "error", source: "publish", note: `Woo fiyatı uygulamadı: gönderilen ${sent}, sitede kalan ${applied}` }]).catch(() => {});
      }
    }
    const newMediaIds = ((j.images ?? []) as { id?: number }[]).map((i) => Number(i.id)).filter(Boolean);
    // Galeri güncellendiyse: artık üründe olmayan eski medyaları WP medya kütüphanesinden de sil (orphan temizliği).
    // GERÇEKTEN yeni galeri gönderdiysek (imagesSent). Aksi halde j.images mevcut galeriyi döndürür ve
    // kayıtlı id'lerle eşleşmezse hâlâ kullanımda olan medyayı yanlışlıkla silerdik.
    if (existingId && imagesSent && pub) {
      const orphans = (pub.mediaIds ?? []).filter((id) => !newMediaIds.includes(id));
      for (const mid of orphans) { try { await wpV2Request(c, `/media/${mid}?force=true`, { method: "DELETE" }); } catch { /* atla */ } }
    }
    // Galeri gönderildiyse yeni medya id'lerini sakla; gönderilmediyse eskiyi koru.
    const storedMediaIds = imagesSent ? newMediaIds : (pub?.mediaIds ?? []);
    if (pub) await setPublicationResult(tid, pub.id, { wooProductId: Number(j.id), mediaIds: storedMediaIds, status: "published", lastPublishedAt: new Date() });
    return { ok: true, wooProductId: Number(j.id) };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Woo'da kategoriyi ADIYLA bul; yoksa oluştur. Yayın anında ürün→kategori atamasını sağlar.
 *  Bulunamaz/oluşturulamazsa null (kategori atlanır, yayın yine sürer). */
async function ensureWooCategory(c: ChannelCredentials, name: string): Promise<number | null> {
  const q = name.trim();
  if (!q) return null;
  try {
    const r = await wooRequest(c, `/products/categories?search=${encodeURIComponent(q)}&per_page=100`);
    if (r.ok) {
      const arr = (await r.json()) as { id?: number; name?: string }[];
      const norm = (x: string) => x.toLocaleLowerCase("tr").trim();
      const hit = arr.find((t) => norm(t.name ?? "") === norm(q));
      if (hit?.id) return hit.id;
    }
    // Yoksa oluştur. Yarış/duplike durumunda Woo "term_exists" + mevcut id döndürür.
    const cr = await wooRequest(c, "/products/categories", { method: "POST", body: JSON.stringify({ name: q }) });
    const j = (await cr.json().catch(() => ({}))) as { id?: number; data?: { resource_id?: number } };
    if (cr.ok && j.id) return j.id;
    if (j.data?.resource_id) return j.data.resource_id; // term_exists → mevcut id
  } catch { /* kategori atanamadı; yayın bozulmasın */ }
  return null;
}

/** MSC kaydedilince (marj/fiyat değişmiş olabilir) yayındaki tüm sitelerde fiyat + stoğu günceller. */
export async function syncPublishedPrices(mscId: string): Promise<{ ok: boolean; updated: number; failed?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, updated: 0, error: "Oturum yok." };
  return syncPublishedPricesFor(tid, mscId);
}

/** Fiyat kuralı değişince: yayında olan TÜM ürünlerin site fiyatlarını yeniden hesaplayıp gönderir. */
export async function syncAllPublishedPrices(): Promise<{ ok: boolean; products: number; updated: number; failed: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, products: 0, updated: 0, failed: 0 };
  const ids = await listPublishedMscIds(tid);
  return { ok: true, ...(await syncManyPublished(tid, ids)) };
}

/** MSC kaydedilince / AI içerik üretince: yayındaki TÜM sitelerde seçili updateFields'lerin TAMAMINI (fiyat, stok,
 *  ad, açıklamalar, SEO, görsel, kategori, marka…) yeniden gönderir. Her yayın kendi kayıtlı ayarlarıyla. */
/** forceContent'te KOŞULSUZ gönderilen içerik alanları (fiyat/stok/kategori HARİÇ — yayın filtresinde). */
const FORCE_CONTENT_FIELDS = ["name", "shortDescription", "longDescription", "metaTitle", "metaDescription", "weight", "images"];

export async function resyncPublishedFull(mscId: string, forceContent = false): Promise<{ ok: boolean; updated: number; failed: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, updated: 0, failed: 0 };
  // Site yayınları wooProductId ile, pazaryeri yayınları externalSku (barkod) ile tutulur — ikisi de dahil.
  const pubs = (await listPublicationsForMsc(tid, mscId)).filter((p) => (p.wooProductId || p.externalSku) && p.status !== "removed");
  let updated = 0, failed = 0;
  // Pazaryeri fiyat/stok hesabı için (yalnız pazaryeri yayını varsa yüklenir).
  let mpMsc: Awaited<ReturnType<typeof getMasterStockCard>> = null;
  for (const pub of pubs) {
    const c = await getChannelCredentials(tid, pub.channelId);
    // PAZARYERİ (Trendyol vb.): tam re-publish değil (kategori/nitelik ayrı akıştan) — fiyat/stoğu adapter ile
    // push eder. Registry deseni sayesinde YENİ pazaryeri eklendiğinde bu kod DEĞİŞMEDEN otomatik çalışır.
    if (c && isMarketplace(c.type)) {
      if (pub.status !== "published" || !pub.externalSku) continue;
      if (!mpMsc) mpMsc = await getMasterStockCard(tid, mscId);
      if (!mpMsc) { failed++; continue; }
      const uf = pub.updateFields;
      const wantPrice = !Array.isArray(uf) || uf.includes("price");
      // Kullanıcı-tetikli güncelleme (kaydet / tedarikçiden güncelle): stok DAİMA gönderilir.
      // UI sözü: "Fiyat & Stok otomatik güncellenir." Feed/worker senkronu ayrı (updateFields'e saygılı) kalır.
      const wantStock = true;
      const sale = marketplaceSalePrice(mpMsc, pub.mpMarkupPct); // KDV dahil + pazaryeri kâr marjı
      const item: { barcode: string; quantity?: number; salePrice?: number; listPrice?: number } = { barcode: pub.externalSku };
      if (wantPrice) { item.salePrice = sale; item.listPrice = sale; }
      if (wantStock) item.quantity = marketplaceQuantity(mpMsc, pub.manualStock, pub.mpMaxStock);
      try {
        const r = await getMarketplaceAdapter(c.type).updatePriceStock(c, [item]);
        if (r.ok) { updated++; await insertSyncLogs(tid, [{ channelId: pub.channelId, mscId, sku: pub.externalSku, action: "price-stock", salePrice: item.salePrice ?? null, quantity: item.quantity ?? null, batchId: r.batchId ?? null, source: "manual" }]).catch(() => {}); }
        else failed++;
      } catch { failed++; }
      continue;
    }
    // SİTE (Woo/SmartStore): kayıtlı ayarlarla tam içerik push (updateFields'e göre).
    const s: PublishSettings = {
      taxClass: pub.taxClass ?? "", brandId: pub.brandId, brandName: pub.brandName,
      categoryId: pub.categoryId, categoryName: pub.categoryName, manualStock: pub.manualStock, featured: pub.featured,
      saleEnabled: pub.saleEnabled, salePercent: pub.salePercent ?? "",
      saleFrom: pub.saleFrom ? new Date(pub.saleFrom).toISOString() : "", saleTo: pub.saleTo ? new Date(pub.saleTo).toISOString() : "",
      externalSku: pub.externalSku, quantityUnitId: pub.quantityUnitId, taxCategoryId: pub.taxCategoryId,
      // forceContent: İÇERİK alanlarını (görsel/açıklama/ad/ağırlık/SEO) GARANTİ gönder, ama fiyat/stok/
      // kategori/marka gibi yayına-özel alanları yayının kendi filtresine BIRAK — kullanıcı bir sitede
      // fiyatı manuel yönetiyorsa "Tedarikçiden Güncelle" onu ezmesin (footgun). updateFields null ise
      // (hepsi) null kalır.
      // ⛔ SmartStore İSTİSNASI: force içerik gönderimi YOK — gövde HER ZAMAN yayının kendi "Güncellenecek
      // Alanlar" seçimidir (ad seçili değilse ad GİTMEZ). Çünkü SmartStore adı değişince ürünün SEO URL'ini
      // (SeName) yeniden üretir → "Tedarikçiden Güncelle" sessizce müşterinin URL'ini/SEO'sunu ezmesin.
      // Woo'da ad post_name slug'ını değiştirmez → force güvenli, oraya dokunulmaz.
      // Force-add YALNIZ BİLİNEN, smartstore-DIŞI tip için. c null (kanal silinmiş) ise tip bilinmez → force-add
      // YAPMA (aksi halde `c?.type !== "smartstore"` null'da true olup SmartStore pub'ına ad ekler; şimdilik
      // publishToChannel zaten "Site bulunamadı" ile durduruyor ama kaynağı da güvenli tutuyoruz).
      updateFields: (() => {
        const base = (forceContent && !!c?.type && c.type !== "smartstore")
          ? (pub.updateFields === null ? null : [...new Set([...pub.updateFields, ...FORCE_CONTENT_FIELDS])])
          : pub.updateFields;
        // Kullanıcı-tetikli senkronda stok DAİMA gönderilir (UI: "Fiyat & Stok otomatik güncellenir").
        // null = zaten tüm alanlar. Fiyat gate'i korunur (bir sitede fiyatı manuel yönetenler için).
        return base === null ? null : [...new Set([...base, "stock"])];
      })(),
    };
    const r = await publishToChannel(mscId, pub.channelId, s);
    if (r.ok) updated++; else failed++;
  }
  return { ok: true, updated, failed };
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
  // Pazaryeri: üründeki kaydı Trendyol'dan SİLMEYİZ (stok 0 + yerel taslak) — mağaza güvenliği.
  if (pub && isMarketplace(c.type)) {
    try {
      if (pub.externalSku) {
        await getMarketplaceAdapter(c.type).updatePriceStock(c, [{ barcode: pub.externalSku, quantity: 0 }]);
        await insertSyncLogs(tid, [{ channelId, mscId, sku: pub.externalSku, action: "unpublish", quantity: 0, source: "manual", note: "Yayından kaldırıldı (stok 0)" }]).catch(() => {});
      }
      await setPublicationResult(tid, pub.id, { status: "draft", lastPublishedAt: null });
      return { ok: true };
    } catch (e) { return { ok: false, error: (e as Error).message }; }
  }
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

// ————————————————————————————————— Pazaryeri (Trendyol vb.) Yayını —————————————————————————————————

export interface MpPublishPreview {
  barcode: string; title: string; stockCode: string; salePrice: number; vatRate: number;
  stock: number; desi: number; imageCount: number; hasDescription: boolean;
  brand: string | null; category: string | null; image: string | null; images: string[]; netCost: number; supplierName: string | null;
}

/** Pazaryeri yayın formu için MSC'den türetilen varsayılanlar + motor fiyatı (KDV dahil) + karar için ürün bilgisi. */
export async function getMpPublishPreview(mscId: string, channelId: string): Promise<{ ok: boolean; preview?: MpPublishPreview; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };
  const exVat = marketplaceExVatPrice(msc); // pazaryeri: ham kart fiyatı (fiyat kuralları/repricing hariç)
  const vat = parseFloat(msc.vatRate ?? "") || 0;
  const netCost = mscPricingOf(msc).netCostTRY; // tedarikçi net maliyeti (KDV hariç, TRY)
  const supplier = msc.supplierId ? await getSupplier(tid, msc.supplierId).catch(() => null) : null;
  return {
    ok: true,
    preview: {
      barcode: (msc.barcode ?? msc.sku ?? "").trim(),
      title: msc.name,
      stockCode: (msc.sku ?? msc.barcode ?? "").trim(),
      salePrice: Number((exVat * (1 + vat / 100)).toFixed(2)),
      vatRate: vat,
      stock: msc.stock ?? 0,
      desi: Math.max(1, Math.round(parseFloat(msc.weight ?? "") || 1)),
      imageCount: (msc.images ?? []).length,
      hasDescription: !!(msc.longDescription || msc.shortDescription),
      brand: msc.brand || null, category: msc.category || null,
      image: (msc.images ?? [])[0] ?? null, images: (msc.images ?? []).filter(Boolean), netCost,
      supplierName: supplier?.name ?? null,
    },
  };
}

export interface MpPublishSettings {
  barcode: string;
  categoryId: number; categoryName: string;
  /** n11'de marka bir kategori özelliğidir → brandId 0 ve brandName "" gelebilir. */
  brandId: number; brandName: string;
  cargoCompanyId: number;
  /** n11: satıcı panelindeki teslimat şablonu ADI (kargo firması yerine). */
  shipmentTemplate?: string | null;
  attributes: { attributeId: number; attributeValueId?: number; customAttributeValue?: string }[];
  manualStock: number;
  maxStock?: number | null;
  markupPct?: number | null;
  updateFields?: string[] | null;
}

/** MSC'yi pazaryerine açar: ayarları kaydeder + ürünü gönderir → batch id döner (onay asenkron). */
export async function publishToMarketplace(mscId: string, channelId: string, s: MpPublishSettings): Promise<{ ok: boolean; batchId?: string; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const c = await getChannelCredentials(tid, channelId);
  if (!c || !isMarketplace(c.type)) return { ok: false, error: "Pazaryeri bulunamadı." };
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };
  const barcode = s.barcode.trim();
  if (!barcode) return { ok: false, error: "Barkod zorunlu (pazaryerinde ürün kimliğidir)." };
  if (!s.categoryId) return { ok: false, error: "Kategori seçin." };
  // n11: marka kategori niteliği olarak girilir (brandId yok) + kargo yerine teslimat şablonu ADI zorunlu.
  const isN11 = c.type === "n11";
  if (!isN11 && !s.brandId) return { ok: false, error: "Marka seçin." };
  if (isN11 && !(s.shipmentTemplate ?? "").trim()) return { ok: false, error: "Teslimat şablonu adı zorunlu (n11 satıcı paneli > Hesabım > Teslimat Bilgilerim)." };
  if (!isN11 && !s.cargoCompanyId) return { ok: false, error: "Kargo firması seçin." };
  const images = (msc.images ?? []).filter(Boolean).slice(0, 8);
  if (images.length === 0) return { ok: false, error: "Pazaryeri için en az 1 ürün görseli gerekli (MSC formundan ekleyin)." };

  // Ayarları kaydet (barkod = externalSku; pazaryeri kimliği).
  await upsertPublication(tid, {
    mscId, channelId,
    externalSku: barcode,
    categoryId: s.categoryId, categoryName: s.categoryName,
    brandId: s.brandId, brandName: s.brandName,
    cargoCompanyId: s.cargoCompanyId || null,
    mpShipmentTemplate: s.shipmentTemplate?.trim() || null,
    mpAttributes: s.attributes,
    manualStock: s.manualStock,
    mpMaxStock: s.maxStock ?? null,
    mpMarkupPct: s.markupPct != null ? String(s.markupPct) : null,
    updateFields: s.updateFields ?? null,
  });
  const pub = await getPublication(tid, mscId, channelId);

  const vat = parseFloat(msc.vatRate ?? "") || 0;
  const sale = marketplaceSalePrice(msc, s.markupPct); // KDV dahil + pazaryeri kâr marjı
  if (!(sale > 0)) return { ok: false, error: "Satış fiyatı hesaplanamadı — MSC maliyet/marj alanlarını kontrol edin." };

  const adapter = getMarketplaceAdapter(c.type);
  const r = await adapter.publishProduct(c, {
    barcode,
    title: msc.name.slice(0, 100),
    productMainId: (msc.modelNo ?? msc.sku ?? barcode).slice(0, 40),
    brandId: s.brandId,
    categoryId: s.categoryId,
    quantity: marketplaceQuantity(msc, s.manualStock, s.maxStock),
    stockCode: (msc.sku ?? barcode).slice(0, 100),
    dimensionalWeight: Math.max(1, Math.round(parseFloat(msc.weight ?? "") || 1)),
    description: (msc.longDescription || msc.shortDescription || msc.name).slice(0, 30000),
    listPrice: sale,
    salePrice: sale,
    vatRate: Math.round(vat),
    cargoCompanyId: s.cargoCompanyId,
    shipmentTemplate: s.shipmentTemplate?.trim() || undefined,
    images,
    attributes: s.attributes,
  });
  if (!r.ok) return { ok: false, error: r.error };
  if (pub && r.batchId) await upsertPublication(tid, { mscId, channelId, mpBatchId: r.batchId });
  await insertSyncLogs(tid, [{ channelId, mscId, sku: barcode, action: "publish", salePrice: sale, quantity: marketplaceQuantity(msc, s.manualStock, s.maxStock), batchId: r.batchId ?? null, source: "publish" }]).catch(() => {});
  return { ok: true, batchId: r.batchId };
}

/** Son gönderimin batch durumunu sorgular; başarılıysa yayını "published" yapar. */
export async function checkMpBatchStatus(mscId: string, channelId: string): Promise<{ ok: boolean; result?: MpBatchResult; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const c = await getChannelCredentials(tid, channelId);
  if (!c || !isMarketplace(c.type)) return { ok: false, error: "Pazaryeri bulunamadı." };
  const pub = await getPublication(tid, mscId, channelId);
  if (!pub?.mpBatchId) return { ok: false, error: "Sorgulanacak gönderim yok — önce ürünü gönderin." };
  try {
    const result = await getMarketplaceAdapter(c.type).getBatchStatus(c, pub.mpBatchId);
    if (result.status === "done" && result.failed === 0) {
      await setPublicationResult(tid, pub.id, { status: "published", lastPublishedAt: new Date() });
    }
    return { ok: true, result };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** MSC'yi pazaryerindeki MEVCUT ürüne barkodla bağlar — API'ye ürün GÖNDERMEZ (katalog eşleme).
 *  Ürün zaten mağazada satıştaysa kullanılır; sonraki fiyat/stok senkronları bu barkodla akar. */
export async function linkMarketplaceProduct(mscId: string, channelId: string, barcode: string): Promise<{ ok: boolean; error?: string; title?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const c = await getChannelCredentials(tid, channelId);
  if (!c || !isMarketplace(c.type)) return { ok: false, error: "Pazaryeri bulunamadı." };
  const b = barcode.trim();
  if (!b) return { ok: false, error: "Barkod girin." };
  // Barkod gerçekten mağazada var mı? (yanlış bağlamayı önle)
  const found = await getMarketplaceAdapter(c.type).fetchProducts(c, 0, 1, b);
  const hit = found.items.find((x) => x.barcode === b);
  // "Mevcut Ürüne Bağla" YALNIZ kendi mağazanızdaki ürünleri sorgular (Trendyol başka satıcıların
  // kataloğunu API ile sorgulatmaz). Barkod başka satıcıda varsa "Trendyol'a Gönder" o içeriğe otomatik eşler.
  if (!hit) return { ok: false, error: "Bu barkod SİZİN mağazanızda satışta değil. Ürünü ilk kez açıyorsanız 'Trendyol'a Gönder'i kullanın — barkod Trendyol kataloğunda başka satıcıda varsa gönderim o içeriğe otomatik eşlenir." };
  await upsertPublication(tid, { mscId, channelId, externalSku: b, updateFields: null });
  const pub = await getPublication(tid, mscId, channelId);
  if (pub) await setPublicationResult(tid, pub.id, { status: "published", lastPublishedAt: new Date() });
  await insertSyncLogs(tid, [{ channelId, mscId, sku: b, action: "link", source: "manual", note: `Mevcut ürüne bağlandı: ${hit.title.slice(0, 80)}` }]).catch(() => {});
  return { ok: true, title: hit.title };
}

/** "Siteden Direkt Sil": seçili MSC'lerin site yayınlarını SİTEDE çöpe atar (WooCommerce trash / SmartStore
 *  Published=false / pazaryeri stok 0), yayın kaydını "removed" yapar ama wooProductId'yi KORUR ki geri alınca
 *  sitede yeniden yayınlanabilsin. Best-effort — erişilemeyen site atlanır, yerel silme yine yapılır. */
export async function siteTrashMscPublications(ids: string[]): Promise<{ removed: number }> {
  const tid = await currentTenantId();
  if (!tid) return { removed: 0 };
  let removed = 0;
  for (const mscId of ids) {
    const pubs = await listPublicationsForMsc(tid, mscId);
    for (const pub of pubs) {
      try {
        const c = await getChannelCredentials(tid, pub.channelId);
        if (!c) continue;
        if (isMarketplace(c.type)) {
          if (pub.externalSku) await getMarketplaceAdapter(c.type).updatePriceStock(c, [{ barcode: pub.externalSku, quantity: 0 }]);
        } else if (c.type === "smartstore") {
          if (pub.wooProductId) await smartRequest(c, `/Products(${pub.wooProductId})`, { method: "PATCH", body: JSON.stringify({ Published: false }) });
        } else if (pub.wooProductId) {
          await wooRequest(c, `/products/${pub.wooProductId}?force=false`, { method: "DELETE" }); // WooCommerce çöp kutusu (kalıcı değil)
        }
        await setPublicationResult(tid, pub.id, { status: "removed" });
        await insertSyncLogs(tid, [{ channelId: pub.channelId, mscId, sku: pub.externalSku ?? String(pub.wooProductId ?? ""), action: "unpublish", source: "manual", note: "Siteden Direkt Sil — sitede çöp kutusuna alındı" }]).catch(() => {});
        removed++;
      } catch { /* site erişilemezse atla */ }
    }
  }
  return { removed };
}

/** "Siteden Direkt Sil" geri alma: sitedeki çöpten ürünleri yeniden yayınlar (Woo status=publish / SmartStore
 *  Published=true; pazaryeri stoğu sonraki senkronda geri gider), yayın kaydını "published" yapar. Best-effort. */
export async function siteRestoreMscPublications(ids: string[]): Promise<{ restored: number }> {
  const tid = await currentTenantId();
  if (!tid) return { restored: 0 };
  let restored = 0;
  for (const mscId of ids) {
    const pubs = (await listPublicationsForMsc(tid, mscId)).filter((p) => p.status === "removed");
    for (const pub of pubs) {
      try {
        const c = await getChannelCredentials(tid, pub.channelId);
        if (!c) continue;
        if (c.type === "smartstore") {
          if (pub.wooProductId) await smartRequest(c, `/Products(${pub.wooProductId})`, { method: "PATCH", body: JSON.stringify({ Published: true }) });
        } else if (!isMarketplace(c.type) && pub.wooProductId) {
          await wooRequest(c, `/products/${pub.wooProductId}`, { method: "PUT", body: JSON.stringify({ status: "publish" }) }); // WooCommerce çöpten geri getir
        }
        await setPublicationResult(tid, pub.id, { status: "published", lastPublishedAt: new Date() });
        restored++;
      } catch { /* atla */ }
    }
  }
  return { restored };
}
