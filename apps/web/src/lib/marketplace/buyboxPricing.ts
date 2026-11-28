// Trendyol buybox'a göre otomatik fiyat — SAF karar motoru (istemci + worker import eder; ağ/DB yok).
// Kural: rakip buybox'taysa kazanan fiyatın "adım" kadar altına iner, ama KÂR TABANININ altına ASLA inmez (inemiyorsa normal
// fiyatta kalır). Buybox bizdeyse ve ikinci satıcı daha pahalıysa, fiyatı ikincinin adım altına doğru geri yükseltir (kâr toplar);
// tavan = normal fiyat × (1 + yukarı payı %). Tek satıcıysak dokunmaz (normal fiyat). Fiyatlar KDV DAHİL.

export interface BuyboxSettings {
  enabled: boolean;
  /** Kâr tabanı: maliyetin (KDV dahil) üzerine en az bu kadar % kâr kalmalı (komisyon + kargo düşüldükten sonra). */
  minMarginPct: number;
  /** Rakibin ne kadar altına inilir: ₺ ya da %. */
  stepType: "amount" | "percent"; step: number;
  /** Buybox bizdeyken normal fiyatın en çok yüzde kaç üstüne çıkılabilir (0 = normal fiyatı aşma). */
  maxUpPct: number;
  /** Ürün başına komisyon bilinmiyorsa kullanılan oran (%). */
  defaultCommissionPct: number;
  /** Sipariş başına kargo / hizmet bedeli (₺, KDV dahil) — kâr tabanına eklenir. */
  shippingFee: number;
}

export const DEFAULT_BUYBOX: BuyboxSettings = { enabled: false, minMarginPct: 10, stepType: "amount", step: 1, maxUpPct: 0, defaultCommissionPct: 20, shippingFee: 0 };

export function normalizeBuybox(v: unknown): BuyboxSettings {
  const o = (v && typeof v === "object" ? v : {}) as Partial<Record<keyof BuyboxSettings, unknown>>;
  const n = (x: unknown, d: number, lo: number, hi: number) => { const f = Number(x); return Number.isFinite(f) ? Math.min(hi, Math.max(lo, f)) : d; };
  return {
    enabled: o.enabled === true,
    minMarginPct: n(o.minMarginPct, DEFAULT_BUYBOX.minMarginPct, 0, 500),
    stepType: o.stepType === "percent" ? "percent" : "amount",
    step: n(o.step, DEFAULT_BUYBOX.step, 0.01, o.stepType === "percent" ? 20 : 10_000),
    maxUpPct: n(o.maxUpPct, DEFAULT_BUYBOX.maxUpPct, 0, 100),
    defaultCommissionPct: n(o.defaultCommissionPct, DEFAULT_BUYBOX.defaultCommissionPct, 0, 60),
    shippingFee: n(o.shippingFee, DEFAULT_BUYBOX.shippingFee, 0, 10_000),
  };
}

export interface BuyboxInput {
  /** Panelin normal Trendyol fiyatı (KDV dahil, pazaryeri kâr marjı dahil). */
  normal: number;
  /** Birim maliyet (KDV hariç, TRY) ve KDV oranı (%). */
  costExVat: number; vatRate: number;
  commissionPct: number | null;
  order: number | null; buyboxPrice: number | null; second: number | null; multi: boolean | null;
}

export interface BuyboxDecision { price: number | null; floor: number; reason: string }

const r2 = (v: number) => Math.round(v * 100) / 100;
const ceil2 = (v: number) => Math.ceil(v * 100 - 1e-6) / 100;

/** Kâr tabanı: P·(1−komisyon) − kargo ≥ maliyet·(1+KDV)·(1+kâr%). */
export function buyboxFloor(i: Pick<BuyboxInput, "costExVat" | "vatRate" | "commissionPct">, s: BuyboxSettings): number {
  const c = Math.min(0.95, Math.max(0, (i.commissionPct ?? s.defaultCommissionPct) / 100));
  return ceil2((i.costExVat * (1 + i.vatRate / 100) * (1 + s.minMarginPct / 100) + s.shippingFee) / (1 - c));
}

const below = (p: number, s: BuyboxSettings) => r2(s.stepType === "percent" ? p * (1 - s.step / 100) : p - s.step);

export function decideBuyboxPrice(i: BuyboxInput, s: BuyboxSettings): BuyboxDecision {
  const floor = buyboxFloor(i, s);
  if (!s.enabled) return { price: null, floor, reason: "kapalı" };
  if (!(i.costExVat > 0)) return { price: null, floor, reason: "maliyet bilinmiyor" };
  if (i.order == null) return { price: null, floor, reason: "buybox bilgisi yok" };
  const cap = r2(i.normal * (1 + s.maxUpPct / 100));
  if (i.order > 1) {
    if (!(i.buyboxPrice && i.buyboxPrice > 0)) return { price: null, floor, reason: "kazanan fiyat bilinmiyor" };
    const target = Math.min(below(i.buyboxPrice, s), cap);
    if (target < floor) return { price: null, floor, reason: "kâr tabanı rakibin altına inmeye izin vermiyor" };
    return { price: r2(target), floor, reason: "rakibin altına inildi" };
  }
  // Buybox bizde.
  if (!i.multi) return { price: null, floor, reason: "tek satıcı" };
  if (!(i.second && i.second > 0)) return { price: null, floor, reason: "ikinci satıcı fiyatı bilinmiyor" };
  // Kazanırken fiyatı DÜŞÜRME: hedef, şu anki (buybox = bizim) fiyatın altına inmez.
  const target = Math.max(floor, i.buyboxPrice ?? 0, Math.min(below(i.second, s), cap));
  if (target >= i.normal - 0.005 && cap <= i.normal + 0.005) return { price: null, floor, reason: "normal fiyat zaten kazanıyor" };
  return { price: r2(target), floor, reason: target > i.normal ? "buybox bizde, fiyat yükseltildi" : "buybox bizde, ikincinin altında kalındı" };
}
