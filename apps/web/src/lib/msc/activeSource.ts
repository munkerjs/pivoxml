// Çoklu tedarikçi kaynağından fiyat/stok stratejisine göre "aktif kaynak" seçer. SAF (DB import etmez).
import { applyDiscounts } from "./pricing";

export type PriceStrategy = "cheapest" | "primary" | "manual";
export type StockStrategy = "sum" | "price_source" | "max";

export interface Source {
  feedProductId: string;
  listPrice: number;      // kaynak para biriminde ham liste fiyatı
  costCurrency: string;
  fxRate: number;         // 1 birim kaynak para = ? TRY
  discounts: number[];    // kademeli iskontolar
  stock: number;
  isPrimary: boolean;
  priority: number;
}

/** Kaynağın TRY net maliyeti (iskonto sonrası × kur). Fiyat karşılaştırması bunun üzerinden. */
export function netCostTRY(s: Source): number {
  return applyDiscounts(s.listPrice || 0, s.discounts) * (s.fxRate || 1);
}

const inStock = (s: Source) => (s.stock ?? 0) > 0;

/** Stratejiye göre fiyatın alınacağı kaynağı seçer. Stokta kaynak yoksa null. */
export function resolvePriceSource(sources: Source[], strategy: PriceStrategy): Source | null {
  const available = sources.filter(inStock);
  if (available.length === 0) return null;
  if (strategy === "cheapest") {
    return available.reduce((best, s) => (netCostTRY(s) < netCostTRY(best) ? s : best));
  }
  if (strategy === "primary") {
    const primary = available.find((s) => s.isPrimary);
    if (primary) return primary;
    return [...available].sort((a, b) => a.priority - b.priority)[0];
  }
  // manual
  return [...available].sort((a, b) => a.priority - b.priority)[0];
}

/** Stratejiye göre siteye gidecek toplam stok. */
export function resolveStock(sources: Source[], strategy: StockStrategy, priceSource: Source | null): number {
  if (strategy === "sum") return sources.reduce((t, s) => t + (s.stock ?? 0), 0);
  if (strategy === "max") return sources.reduce((m, s) => Math.max(m, s.stock ?? 0), 0);
  return priceSource ? (priceSource.stock ?? 0) : 0; // price_source
}
