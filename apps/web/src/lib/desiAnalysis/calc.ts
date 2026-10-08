// Desi Analizi hesap motoru — SAF (DB/ağ yok). Hem worker hem testler kullanır → göreli import.
import { computeDesi } from "../shipping/desi";

export type DesiSource = "card" | "manual" | "ai" | "weight" | "unknown";
export type RowStatus = "loss" | "low" | "profit" | "unknown";
export interface Dims { en: number | null; boy: number | null; yukseklik: number | null; weight: number | null }
export interface TariffTier { minDesi: number; maxDesi: number; price: number }
export interface TariffExtra { kind: string; amount: number }
export interface Tariff { tiers: TariffTier[]; extras: TariffExtra[] }
export interface DesiSettings {
  /** Bu tutarın (KDV dahil sepet) altındaki siparişlerde müşteri kargo öder. */
  threshold: number;
  /** Müşterinin ödediği kargo ücreti (KDV dahil). */
  customerFee: number;
  /** Bu tutarın altındaki net kâr "Düşük" sayılır (KDV hariç). */
  lowProfit: number;
}
/** Müşteriden alınan kargo ücretinin KDV oranı (TR kargo hizmeti %20). */
const SHIPPING_VAT = 20;
const pos = (n: number | null | undefined) => (n != null && Number.isFinite(n) && n > 0 ? n : null);
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Ölçü önceliği: karttaki gerçek ölçü → elle girilen → AI tahmini → yalnız kart ağırlığı → bilinmiyor.
 *  Kart ağırlığı varsa tahminlerde de esas alınır (gerçek veri tahminden önce gelir). */
export function resolveDims(card: Dims, estimate: (Dims & { source: "ai" | "manual" }) | null): { dims: Dims; source: DesiSource } {
  const cardW = pos(card.weight);
  if (pos(card.en) && pos(card.boy) && pos(card.yukseklik)) return { dims: { ...card, weight: cardW ?? pos(estimate?.weight) }, source: "card" };
  if (estimate && pos(estimate.en) && pos(estimate.boy) && pos(estimate.yukseklik))
    return { dims: { en: estimate.en, boy: estimate.boy, yukseklik: estimate.yukseklik, weight: cardW ?? pos(estimate.weight) }, source: estimate.source };
  if (cardW) return { dims: { en: null, boy: null, yukseklik: null, weight: cardW }, source: "weight" };
  return { dims: { en: null, boy: null, yukseklik: null, weight: null }, source: "unknown" };
}

/** Ücretlendirilebilir desi (hacimsel ile ağırlıktan büyüğü); ölçü/ağırlık yoksa null. */
export function chargeableDesi(d: Dims): number | null {
  const { chargeable } = computeDesi(pos(d.en) ?? 0, pos(d.boy) ?? 0, pos(d.yukseklik) ?? 0, pos(d.weight) ?? 0);
  return chargeable > 0 ? r2(chargeable) : null;
}

/** Firma ücreti (KDV hariç, ekstralar dahil). Desi kademeye YUKARI yuvarlanarak oturtulur; tarifedeki boşlukta
 *  (ör. 1–2 desi) üst kademe kullanılır. Tarifenin en üst kademesini aşan desi → null (tarife dışı). */
export function carrierCost(desi: number, tariff: Tariff): number | null {
  if (!tariff.tiers.length) return null;
  const d = Math.ceil(desi - 1e-9);
  const tiers = [...tariff.tiers].sort((a, b) => a.maxDesi - b.maxDesi || a.minDesi - b.minDesi);
  const tier = tiers.find((t) => d >= t.minDesi && d <= t.maxDesi) ?? tiers.find((t) => t.maxDesi >= d);
  if (!tier) return null;
  let total = tier.price;
  for (const x of tariff.extras) total += x.kind === "percent" ? (tier.price * x.amount) / 100 : x.amount;
  return r2(total);
}

export interface RowInput {
  card: Dims;
  estimate: (Dims & { source: "ai" | "manual" }) | null;
  /** Siteye son gönderilen satış fiyatı (kanal KDV dahil ise KDV'li). */
  lastSyncedPrice: number | null;
  pricesTaxInclusive: boolean;
  vatRate: number;
  /** Tedarikçi net maliyeti (KDV hariç, TL). */
  netCost: number;
}
export interface RowResult {
  dims: Dims; desi: number | null; desiSource: DesiSource;
  shippingCost: number | null; shippingToUs: number | null;
  salePrice: number | null; saleExVat: number | null; netCost: number; netProfit: number | null; status: RowStatus;
}

/** Müşterinin bu satış fiyatında ödediği kargo payı (KDV hariç). */
export function customerShare(saleIncl: number, s: DesiSettings): number {
  return saleIncl < s.threshold ? s.customerFee / (1 + SHIPPING_VAT / 100) : 0;
}

export function analyzeRow(input: RowInput, tariff: Tariff, s: DesiSettings): RowResult {
  const { dims, source } = resolveDims(input.card, input.estimate);
  const desi = chargeableDesi(dims);
  const vat = input.vatRate > 0 ? input.vatRate : 0;
  const p = pos(input.lastSyncedPrice);
  const saleIncl = p == null ? null : input.pricesTaxInclusive ? p : p * (1 + vat / 100);
  const saleEx = p == null ? null : input.pricesTaxInclusive ? p / (1 + vat / 100) : p;
  const shippingCost = desi == null ? null : carrierCost(desi, tariff);
  const shippingToUs = shippingCost == null || saleIncl == null ? null : r2(shippingCost - customerShare(saleIncl, s));
  const netProfit = saleEx == null || shippingToUs == null ? null : r2(saleEx - input.netCost - shippingToUs);
  const status: RowStatus = netProfit == null ? "unknown" : netProfit < 0 ? "loss" : netProfit < s.lowProfit ? "low" : "profit";
  return {
    dims, desi, desiSource: desi == null ? "unknown" : source, shippingCost, shippingToUs,
    salePrice: saleIncl == null ? null : r2(saleIncl), saleExVat: saleEx == null ? null : r2(saleEx),
    netCost: r2(input.netCost), netProfit, status,
  };
}

/** Net kârı hedefe (lowProfit) çıkarmak için fiyata eklenecek "Ek Kargo Ücreti" (KDV hariç).
 *  Fiyat artışı ücretsiz kargo eşiğini aşarsa müşterinin kargo payı kaybolur → o da eklenir. 0 = gerek yok. */
export function extraShippingNeeded(row: Pick<RowResult, "netProfit" | "salePrice" | "saleExVat">, vatRate: number, s: DesiSettings): number {
  if (row.netProfit == null || row.salePrice == null || row.saleExVat == null) return 0;
  let need = s.lowProfit - row.netProfit;
  if (need <= 0) return 0;
  const vat = vatRate > 0 ? vatRate : 0;
  const before = customerShare(row.salePrice, s);
  const after = customerShare(row.salePrice + need * (1 + vat / 100), s);
  if (after < before) need += before - after; // eşik aşıldı: müşteri artık kargo ödemiyor
  return Math.ceil(need * 100) / 100;
}
