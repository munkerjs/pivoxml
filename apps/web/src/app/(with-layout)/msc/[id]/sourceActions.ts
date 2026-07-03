"use server";
import {
  listMscSources, removeMscSource, setPrimarySource, setMscStrategies,
  acceptMergeSuggestion, getMasterStockCard, getFeedProduct, getFeed, getSupplier,
  type MscSourceRow,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { toSource, mscPricingOf } from "@/lib/msc/publishCore";
import { netCostTRY, resolvePriceSource, resolveStock, type Source, type PriceStrategy, type StockStrategy } from "@/lib/msc/activeSource";

export async function getMscSources(mscId: string): Promise<MscSourceRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listMscSources(tid, mscId);
}
export async function removeSource(mscId: string, sourceId: string): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await removeMscSource(tid, mscId, sourceId);
  return { ok: true };
}
export async function makePrimarySource(mscId: string, sourceId: string): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await setPrimarySource(tid, mscId, sourceId);
  return { ok: true };
}
export async function saveStrategies(mscId: string, priceStrategy: "cheapest" | "primary" | "manual", stockStrategy: "sum" | "price_source" | "max"): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await setMscStrategies(tid, mscId, priceStrategy, stockStrategy);
  return { ok: true };
}
/** Aday tedarikçi kaynağını (bekleyen öneri) ürüne ekler = birleştir. */
export async function addCandidateSource(suggestionId: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  return acceptMergeSuggestion(tid, suggestionId);
}

// ————————————————————————————————— Karşılaştırma —————————————————————————————————
export interface CompareRow {
  key: string;
  feedProductId: string;
  mscSourceId: string | null;   // bağlı kaynak id (null = aday)
  suggestionId: string | null;  // aday öneri id (null = bağlı)
  supplierName: string; feedName: string; productName: string; gtin: string | null;
  currency: string; listPrice: string; netCostTRY: number; stock: number;
  isPrimary: boolean; isActive: boolean; isCheapest: boolean;
  method?: "barcode" | "trigram"; score?: string;
}
export interface SourceComparison {
  priceStrategy: string; stockStrategy: string;
  linkedCount: number;
  activeSupplier: string | null; activeNetCost: number | null; siteStock: number;
  rows: CompareRow[];
}

/** Bu ürünün BAĞLI (gerçekten eklenmiş) tedarikçi kaynaklarının karşılaştırması, net maliyet ₺ ile.
 *  Adaylar burada GÖSTERİLMEZ — onlar yalnız "Birleştirme Önerileri" sayfasından eklenir. */
export async function getSourceComparison(mscId: string): Promise<SourceComparison | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc) return null;

  const linkedRows = await listMscSources(tid, mscId);

  // Hiç bağlı kaynak yoksa (ürün birleştirilmemiş) → ürünün KENDİ kaynak feed'ini sentezle ki tab boş kalmasın.
  if (linkedRows.length === 0 && msc.sourceFeedProductId) {
    let supplierName = "Kaynak Feed", feedName = "—";
    const fp = await getFeedProduct(tid, msc.sourceFeedProductId);
    if (fp) {
      const feed = await getFeed(tid, fp.feedId);
      feedName = feed?.name ?? "—";
      if (feed?.supplierId) { const sup = await getSupplier(tid, feed.supplierId); supplierName = sup?.name ?? feedName; }
    }
    const pricing = mscPricingOf(msc);
    const origin: CompareRow = {
      key: "origin", feedProductId: msc.sourceFeedProductId, mscSourceId: null, suggestionId: null,
      supplierName, feedName, productName: msc.name, gtin: msc.barcode ?? null,
      currency: msc.costCurrency ?? "TRY", listPrice: msc.listPrice ?? "0", netCostTRY: pricing.netCostTRY, stock: msc.stock ?? 0,
      isPrimary: true, isActive: true, isCheapest: true,
    };
    return { priceStrategy: msc.priceStrategy, stockStrategy: msc.stockStrategy, linkedCount: 0, activeSupplier: supplierName, activeNetCost: pricing.netCostTRY, siteStock: msc.stock ?? 0, rows: [origin] };
  }

  const linkedSources: Source[] = linkedRows.map(toSource);
  const activeSrc = resolvePriceSource(linkedSources, (msc.priceStrategy as PriceStrategy) ?? "primary");
  const siteStock = linkedSources.length ? resolveStock(linkedSources, (msc.stockStrategy as StockStrategy) ?? "price_source", activeSrc) : 0;
  const activeFpId = activeSrc?.feedProductId ?? null;

  const rows: CompareRow[] = linkedRows.map((r): CompareRow => ({
    key: `s-${r.id}`, feedProductId: r.feedProductId, mscSourceId: r.id, suggestionId: null,
    supplierName: r.supplierName ?? r.feedName ?? "Tedarikçi", feedName: r.feedName ?? "—",
    productName: r.productName ?? "—", gtin: r.gtin,
    currency: r.currency ?? "TRY", listPrice: r.listPrice ?? "0", netCostTRY: netCostTRY(toSource(r)), stock: r.stock ?? 0,
    isPrimary: r.isPrimary, isActive: r.feedProductId === activeFpId, isCheapest: false,
  }));

  // En ucuz: stokta olan satırlar arasında en düşük net maliyet (hiçbiri stokta değilse tümü arasında).
  const pool = rows.some((r) => r.stock > 0) ? rows.filter((r) => r.stock > 0) : rows;
  if (pool.length) {
    const min = Math.min(...pool.map((r) => r.netCostTRY));
    for (const r of rows) r.isCheapest = pool.includes(r) && r.netCostTRY === min;
  }
  rows.sort((a, b) => a.netCostTRY - b.netCostTRY);

  return {
    priceStrategy: msc.priceStrategy, stockStrategy: msc.stockStrategy,
    linkedCount: linkedRows.length,
    activeSupplier: activeSrc ? (linkedRows.find((r) => r.feedProductId === activeFpId)?.supplierName ?? linkedRows.find((r) => r.feedProductId === activeFpId)?.feedName ?? "Tedarikçi") : null,
    activeNetCost: activeSrc ? netCostTRY(activeSrc) : null,
    siteStock,
    rows,
  };
}
