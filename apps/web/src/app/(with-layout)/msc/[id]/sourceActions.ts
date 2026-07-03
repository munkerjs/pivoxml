"use server";
import { getMasterStockCard, getFeedProduct, getFeed, getSupplier } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { mscPricingOf } from "@/lib/msc/publishCore";

// Tedarikçi Kaynakları = ürünün geldiği tek kaynak (feed/tedarikçi) + net maliyet + stok. (Çoklu-kaynak/birleştirme kaldırıldı.)
export interface SourceInfo {
  supplierName: string; feedName: string; productName: string; gtin: string | null;
  currency: string; listPrice: string; netCostTRY: number; stock: number;
}

/** Ürünün kaynak feed'i (sourceFeedProductId) → tedarikçi/feed adı + net maliyet + stok. Kaynak yoksa null. */
export async function getProductSource(mscId: string): Promise<SourceInfo | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc || !msc.sourceFeedProductId) return null;
  let supplierName = "Kaynak Feed", feedName = "—";
  const fp = await getFeedProduct(tid, msc.sourceFeedProductId);
  if (fp) {
    const feed = await getFeed(tid, fp.feedId);
    feedName = feed?.name ?? "—";
    if (feed?.supplierId) { const sup = await getSupplier(tid, feed.supplierId); supplierName = sup?.name ?? feedName; }
  }
  const pricing = mscPricingOf(msc);
  return {
    supplierName, feedName, productName: msc.name, gtin: msc.barcode ?? null,
    currency: msc.costCurrency ?? "TRY", listPrice: msc.listPrice ?? "0", netCostTRY: pricing.netCostTRY, stock: msc.stock ?? 0,
  };
}
