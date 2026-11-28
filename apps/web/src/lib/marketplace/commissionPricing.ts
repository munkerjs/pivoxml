// Trendyol'a özel komisyona göre fiyat (SAF; istemci de import eder). Hedef: komisyon + kargo kesildikten sonra maliyet üzerine
// istenen kâr kalsın. Sonuç kartın pazaryeri fiyatına göre "pazaryeri kâr marjı %" olarak yayına yazılır → normal senkron yolu.
export interface CommissionPricing {
  enabled: boolean;
  /** Maliyet (KDV dahil) üzerine hedef kâr %. */
  marginPct: number;
  /** Ürün başına kargo/hizmet gideri (₺, KDV dahil). */
  shippingFee: number;
  /** Ürünün komisyonu bilinmiyorsa (mağaza aynası + komisyon tablosu boş). */
  defaultCommissionPct: number;
  /** "90" → fiyat yukarı ,90'a yuvarlanır (ör. 152,30 → 152,90; 152,95 → 153,90). */
  rounding: "none" | "90";
}
export const DEFAULT_COMMISSION_PRICING: CommissionPricing = { enabled: false, marginPct: 15, shippingFee: 0, defaultCommissionPct: 20, rounding: "none" };

const clamp = (n: unknown, lo: number, hi: number, d: number) => { const v = Number(n); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
export function normalizeCommissionPricing(raw: unknown): CommissionPricing {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<CommissionPricing>;
  const d = DEFAULT_COMMISSION_PRICING;
  return {
    enabled: !!r.enabled, marginPct: clamp(r.marginPct, -50, 500, d.marginPct), shippingFee: clamp(r.shippingFee, 0, 100_000, d.shippingFee),
    defaultCommissionPct: clamp(r.defaultCommissionPct, 0, 60, d.defaultCommissionPct), rounding: r.rounding === "90" ? "90" : "none",
  };
}

const ceil2 = (n: number) => Math.ceil(n * 100 - 1e-6) / 100;

/** KDV dahil satış fiyatı = (maliyet × (1+KDV) × (1+kâr) + kargo) / (1 − komisyon). Hesaplanamazsa null. */
export function commissionPrice(i: { costExVat: number; vatRate: number; commissionPct: number }, s: CommissionPricing): number | null {
  if (!(i.costExVat > 0)) return null;
  const c = i.commissionPct / 100;
  if (!(c >= 0 && c < 0.9)) return null;
  let p = ceil2((i.costExVat * (1 + i.vatRate / 100) * (1 + s.marginPct / 100) + s.shippingFee) / (1 - c));
  if (s.rounding === "90") { const whole = Math.floor(p); p = p - whole <= 0.9 + 1e-9 ? whole + 0.9 : whole + 1.9; p = Math.round(p * 100) / 100; }
  return p;
}

/** Kart fiyatına (marjsız pazaryeri fiyatı) göre yazılacak marj % (−50 … 500, 2 hane). */
export function markupFor(target: number, cardPrice: number): number | null {
  if (!(target > 0) || !(cardPrice > 0)) return null;
  return Math.round(Math.min(500, Math.max(-50, (target / cardPrice - 1) * 100)) * 100) / 100;
}
