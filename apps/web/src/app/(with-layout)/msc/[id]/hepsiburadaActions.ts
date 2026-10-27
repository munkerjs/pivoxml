"use server";
// Hepsiburada'ya ÖZEL yayın server action'ları (Katalog Ürün Entegrasyonu).
// Trendyol'dan ayrı: kategori attribute isim-anahtarlı, Marka string, merchantSku anahtar, import multipart .json.
import {
  getChannelCredentials, getMasterStockCard, upsertPublication, getPublication, setPublicationResult, insertSyncLogs, findCommissionRate,
  findPublicationByExternalSku, completePublicationSync, type PublicationRow,
} from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { getMarketplaceAdapter } from "@/lib/marketplace/registry";
import { hbCategoryAttributes, hbImportProduct, hbFastListing, type HbAttribute } from "@/lib/marketplace/hepsiburada/publish";
import { marketplaceExVatPrice, marketplaceSalePrice, marketplaceQuantity, mscPricingOf } from "@/lib/msc/publishCore";
import type { MpBatchResult } from "@/lib/marketplace/types";

async function creds(channelId: string) {
  const tid = await currentTenantId();
  if (!tid) return null;
  const c = await getChannelCredentials(tid, channelId);
  if (!c || c.type !== "hepsiburada") return null;
  return { tid, c };
}

/** Kategori niteliklerini (zorunlu/varyant/enum değerleriyle) getirir. */
export async function hbCategoryAttributesAction(channelId: string, categoryId: number): Promise<{ ok: boolean; attributes?: HbAttribute[]; error?: string }> {
  const m = await creds(channelId);
  if (!m) return { ok: false, error: "Hepsiburada kanalı bulunamadı." };
  try { return { ok: true, attributes: await hbCategoryAttributes(m.c, categoryId) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export interface HbPublishPreview {
  barcode: string; merchantSku: string; title: string; description: string;
  brand: string | null; category: string | null; images: string[];
  salePrice: number; netCost: number; vatRate: number; stock: number; desi: number;
  supplierName: string | null;
}

/** Yayın formu için ürün önizleme (HB alanlarına göre). */
export async function getHbPublishPreview(mscId: string, channelId: string): Promise<{ ok: boolean; preview?: HbPublishPreview; error?: string }> {
  const m = await creds(channelId);
  if (!m) return { ok: false, error: "Hepsiburada kanalı bulunamadı." };
  const msc = await getMasterStockCard(m.tid, mscId);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };
  const vat = parseFloat(msc.vatRate ?? "") || 0;
  const existing = await getPublication(m.tid, mscId, channelId);
  return {
    ok: true,
    preview: {
      barcode: (msc.barcode ?? msc.sku ?? "").trim(),
      merchantSku: (existing?.externalSku ?? msc.sku ?? msc.barcode ?? "").trim().toLocaleUpperCase("tr").replace(/\s+/g, ""),
      title: msc.name,
      description: (msc.longDescription || msc.shortDescription || msc.name || "").slice(0, 30000),
      brand: msc.brand || null,
      category: msc.category || null,
      images: (msc.images ?? []).filter(Boolean),
      salePrice: Number((marketplaceExVatPrice(msc) * (1 + vat / 100)).toFixed(2)),
      netCost: mscPricingOf(msc).netCostTRY,
      vatRate: vat,
      stock: msc.stock ?? 0,
      desi: Math.max(1, Math.round(parseFloat(msc.weight ?? "") || 1)),
      supplierName: null,
    },
  };
}

export interface HbPublishSettings {
  categoryId: number; categoryName: string;
  brand: string;
  merchantSku: string;
  barcode: string;
  warrantyMonths: number;
  variantGroupId: string;
  markupPct?: number | null;
  manualStock?: number;
  expectedManualStock?: number;
  maxStock?: number | null;
  attributes: { name: string; value: string }[];
}

/** MSC'yi Hepsiburada kataloğuna gönderir (import) → trackingId; yayın kaydını saklar (externalSku=merchantSku). */
export async function publishToHepsiburada(mscId: string, channelId: string, s: HbPublishSettings): Promise<{ ok: boolean; trackingId?: string; error?: string }> {
  const m = await creds(channelId);
  if (!m) return { ok: false, error: "Hepsiburada kanalı bulunamadı." };
  let msc = await getMasterStockCard(m.tid, mscId);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };
  const merchantSku = s.merchantSku.trim().toLocaleUpperCase("tr").replace(/\s+/g, "");
  if (!merchantSku) return { ok: false, error: "Stok kodu (merchantSku) zorunlu." };
  if (!s.barcode.trim()) return { ok: false, error: "Barkod zorunlu." };
  if (!s.categoryId) return { ok: false, error: "Kategori seçin." };
  if (!s.brand.trim()) return { ok: false, error: "Marka zorunlu." };
  const images = (msc.images ?? []).filter(Boolean).slice(0, 10);
  if (images.length === 0) return { ok: false, error: "En az 1 ürün görseli gerekli (MSC formundan ekleyin)." };

  // Stok düzenleme CAS'i uzak yazımdan önce tamamlanır; değişmeyen sayaç geri yazılmaz.
  try {
    await upsertPublication(m.tid, {
      mscId, channelId, externalSku: merchantSku, categoryId: s.categoryId, categoryName: s.categoryName,
      brandName: s.brand.trim(), manualStock: s.manualStock, expectedManualStock: s.expectedManualStock,
      auditUserId: s.manualStock !== undefined ? await currentUserId().catch(() => null) : null,
      mpMaxStock: s.maxStock ?? null, mpMarkupPct: s.markupPct != null ? String(s.markupPct) : null,
    });
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Yayın ayarları kaydedilemedi." };
  }
  // Önce yayın damgası, sonra kart: yeni damga ile eski kart stoğu eşleşmesin.
  const pub = await getPublication(m.tid, mscId, channelId);
  msc = await getMasterStockCard(m.tid, mscId);
  if (!msc || !pub) return { ok: false, error: "Ürün veya yayın kaydı bulunamadı." };
  const vat = parseFloat(msc.vatRate ?? "") || 0;
  const price = marketplaceSalePrice(msc, s.markupPct);
  if (!(price > 0)) return { ok: false, error: "Satış fiyatı hesaplanamadı — kart maliyet/fiyat alanlarını kontrol edin." };
  const stock = marketplaceQuantity(msc, pub.manualStock, s.maxStock);

  const r = await hbImportProduct(m.c, {
    categoryId: s.categoryId,
    merchantSku,
    barcode: s.barcode.trim(),
    productName: msc.name,
    description: (msc.longDescription || msc.shortDescription || msc.name || "").slice(0, 30000),
    brand: s.brand.trim(),
    vatRate: Math.round(vat),
    desi: Math.max(1, Math.round(parseFloat(msc.weight ?? "") || 1)),
    warrantyMonths: s.warrantyMonths || 0,
    price,
    stock,
    images,
    variantGroupId: s.variantGroupId || s.barcode.trim() || merchantSku,
    attributes: s.attributes.filter((a) => a.name && a.value),
  });
  if (!r.ok) return { ok: false, error: r.error };

  await upsertPublication(m.tid, { mscId, channelId, mpBatchId: r.trackingId ?? null });
  await completePublicationSync(m.tid, pub.id, pub.pendingAt ?? null, null, null, { keepPending: true });
  await insertSyncLogs(m.tid, [{ channelId, mscId, sku: merchantSku, action: "publish", salePrice: price, quantity: stock, batchId: r.trackingId ?? null, source: "publish" }]).catch(() => {});
  return { ok: true, trackingId: r.trackingId };
}

/** Gönderim (trackingId) durumunu sorgular; başarılıysa yayını published yapar. */
export async function checkHbStatus(mscId: string, channelId: string): Promise<{ ok: boolean; result?: MpBatchResult; error?: string }> {
  const m = await creds(channelId);
  if (!m) return { ok: false, error: "Hepsiburada kanalı bulunamadı." };
  const pub = await getPublication(m.tid, mscId, channelId);
  if (!pub?.mpBatchId) return { ok: false, error: "Sorgulanacak gönderim yok — önce ürünü gönderin." };
  try {
    const result = await getMarketplaceAdapter("hepsiburada").getBatchStatus(m.c, pub.mpBatchId);
    if (result.status === "done" && result.failed === 0) {
      await setPublicationResult(m.tid, pub.id, { status: "published", lastPublishedAt: new Date() });
    }
    return { ok: true, result };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Mevcut Ürüne Bağla — HB kataloğunda barkodu olan ürünü hızlı listeler (fastlisting). */
export async function linkHepsiburadaProduct(mscId: string, channelId: string, merchantSku: string): Promise<{ ok: boolean; trackingId?: string; error?: string }> {
  const m = await creds(channelId);
  if (!m) return { ok: false, error: "Hepsiburada kanalı bulunamadı." };
  let msc = await getMasterStockCard(m.tid, mscId);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };
  const sku = merchantSku.trim().toLocaleUpperCase("tr").replace(/\s+/g, "");
  if (!sku) return { ok: false, error: "Stok kodu (merchantSku) gerekli." };
  await upsertPublication(m.tid, { mscId, channelId, externalSku: sku });
  const pub = await getPublication(m.tid, mscId, channelId);
  msc = await getMasterStockCard(m.tid, mscId);
  if (!msc || !pub) return { ok: false, error: "Ürün veya yayın kaydı bulunamadı." };
  const barcode = (msc.barcode ?? "").trim();
  const price = marketplaceSalePrice(msc, pub.mpMarkupPct);
  const stock = marketplaceQuantity(msc, pub.manualStock, pub.mpMaxStock);
  const r = await hbFastListing(m.c, { merchantSku: sku, productName: msc.name, barcode: barcode || undefined, stock, price });
  if (!r.ok) return { ok: false, error: r.error };
  await upsertPublication(m.tid, { mscId, channelId, mpBatchId: r.trackingId ?? null });
  await completePublicationSync(m.tid, pub.id, pub.pendingAt ?? null, null, null, { keepPending: true });
  await insertSyncLogs(m.tid, [{ channelId, mscId, sku, action: "link", salePrice: price, quantity: stock, batchId: r.trackingId ?? null, source: "publish", note: "Hızlı listeleme (fastlisting)" }]).catch(() => {});
  return { ok: true, trackingId: r.trackingId };
}

/** Bir HB ürününü (merchantSku) yerel yayın kaydına bağlar — "Düzenle"de formu dolu açmak için. */
export async function getHbPublication(channelId: string, merchantSku: string): Promise<{ ok: boolean; mscId?: string; existing?: PublicationRow; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const sku = merchantSku.trim().toLocaleUpperCase("tr").replace(/\s+/g, "");
  const pub = await findPublicationByExternalSku(tid, channelId, sku);
  if (!pub) return { ok: false, error: "Bu ürün yerel bir karta bağlı değil — buradan düzenlenemiyor. (Velocity üzerinden gönderilmemiş.)" };
  return { ok: true, mscId: pub.mscId, existing: pub };
}

/** Kategori için kayıtlı Hepsiburada komisyon oranı. */
export async function getHbCommissionRate(category: string): Promise<{ ok: boolean; rate: number | null }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, rate: null };
  try { return { ok: true, rate: await findCommissionRate(tid, category, "hepsiburada") }; }
  catch { return { ok: false, rate: null }; }
}
