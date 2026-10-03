"use server";
import { getMasterStockCard, getFeedProduct, getFeed, getSupplier, getSupplierProductByMsc, searchFeedProductsForLink, linkMscToFeedProduct, type FeedProductLinkHit, type FeedSourceConflict } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { mscPricingOf } from "@/lib/msc/publishCore";
import { resyncPublishedFull } from "./publishActions";

// Tedarikçi Kaynağı = ürünün geldiği tek kaynak: feed/tedarikçi VEYA dükkân paneli (portal) + net maliyet + stok.
export interface SourceInfo {
  sourceKind: "feed" | "shop"; supplierName: string; feedName: string; productName: string; gtin: string | null;
  currency: string; listPrice: string; netCostTRY: number; stock: number;
}

/** Ürünün kaynağı: feed'den (sourceFeedProductId) ya da dükkân panelinden (kataloğa alınmışsa). Yoksa null. */
export async function getProductSource(mscId: string): Promise<SourceInfo | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc) return null;
  const pricing = mscPricingOf(msc);
  const base = {
    productName: msc.name, gtin: msc.barcode ?? null,
    currency: msc.costCurrency ?? "TRY", listPrice: msc.listPrice ?? "0", netCostTRY: pricing.netCostTRY, stock: msc.stock ?? 0,
  };

  if (msc.sourceFeedProductId) {
    let supplierName = "Kaynak Feed", feedName = "—";
    const fp = await getFeedProduct(tid, msc.sourceFeedProductId);
    if (fp) {
      const feed = await getFeed(tid, fp.feedId);
      feedName = feed?.name ?? "—";
      if (feed?.supplierId) { const sup = await getSupplier(tid, feed.supplierId); supplierName = sup?.name ?? feedName; }
    }
    return { sourceKind: "feed", supplierName, feedName, ...base };
  }

  // Feed kaynağı yoksa: dükkân panelinden (portal) kataloğa alınmış olabilir.
  const shopProd = await getSupplierProductByMsc(tid, mscId);
  if (shopProd) return { sourceKind: "shop", supplierName: shopProd.shopName, feedName: "Dükkân Paneli", ...base };
  return null;
}

/** Elle kaynak bağlama: SKU/barkod/ad ile feed'lerde ara (boş sorgu = ürünün kendi SKU'su). */
export async function searchLinkableFeeds(mscId: string, query: string): Promise<{ ok: boolean; usedQuery?: string; hits?: FeedProductLinkHit[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  let q = (query ?? "").trim();
  if (!q) { const msc = await getMasterStockCard(tid, mscId); q = (msc?.sku || msc?.barcode || "").trim(); }
  if (!q) return { ok: true, usedQuery: "", hits: [] };
  const hits = await searchFeedProductsForLink(tid, q, 25);
  return { ok: true, usedQuery: q, hits };
}

/** Eski kartı yetim bırakmadan kaynak aktarımı için, başka MSC'ye bağlı olmayan alternatifleri ara. */
export async function searchReplacementFeeds(mscId: string, query: string): Promise<{ ok: boolean; hits?: FeedProductLinkHit[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const q = (query ?? "").trim();
  if (!q) return { ok: true, hits: [] };
  return { ok: true, hits: await searchFeedProductsForLink(tid, q, 25, true) };
}

/** Seçilen feed ürününü bu MSC'ye kaynak olarak bağla + fiyatı feed'den tazele + yayınlı sitelere anında gönder. */
export async function linkFeedSource(mscId: string, feedProductId: string, transferFromMscId?: string, replacementFeedProductId?: string, mergeDuplicate = false): Promise<{ ok: boolean; error?: string; listPrice?: string | null; synced?: number; failed?: number; conflict?: FeedSourceConflict; mergedMscId?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    const r = await linkMscToFeedProduct(tid, mscId, feedProductId, transferFromMscId, replacementFeedProductId, mergeDuplicate);
    if (!r.ok) return r; // Çakışma varsa iki ürünün etkisi onay penceresinde özetlenir.
    // Fiyat feed'den tazelendi → yayınlı site/pazaryerlerine anında gönder (bundan sonraki güncellemeleri feed senkronu yapar).
    const syncs = await Promise.all([mscId, ...(r.previousOwnerId ? [r.previousOwnerId] : [])].map((id) => resyncPublishedFull(id).catch(() => ({ ok: false, updated: 0, failed: 0 }))));
    return { ok: true, listPrice: r.listPrice, synced: syncs.reduce((sum, sync) => sum + sync.updated, 0), failed: syncs.reduce((sum, sync) => sum + sync.failed, 0), mergedMscId: r.mergedMscId };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "Bağlama başarısız." };
  }
}
