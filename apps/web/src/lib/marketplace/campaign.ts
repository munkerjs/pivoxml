// Kampanya katılım hesabı (SAF; istemci de import eder). Trendyol kampanyaları API ile açılmıyor → satıcı koşulları (indirim %,
// kampanya komisyonu) girer, ürün ürün kampanyada kalan kâr hesaplanır; uygun barkodlar Trendyol paneline yüklenmek üzere dışa aktarılır.
export interface CampaignTerms {
  /** Satış fiyatından indirim %. */
  discountPct: number;
  /** Kampanya süresince komisyon % (boş = ürünün mevcut komisyonu). */
  commissionPct: number | null;
  /** Ürün başına kargo/hizmet gideri (₺). */
  shippingFee: number;
  /** Katılım için kampanyada kalması gereken en az kâr (maliyet üzerine %). */
  minMarginPct: number;
}
export interface CampaignInput { price: number; costExVat: number; vatRate: number; commissionPct: number }
export interface CampaignResult { newPrice: number; profitNow: number; profitCampaign: number; marginCampaign: number; ok: boolean }

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Kâr = fiyat − komisyon − kargo − maliyet (KDV dahil; satış KDV'si maliyetin KDV'siyle karşılaştırılarak sade tutulur). */
export function campaignResult(i: CampaignInput, t: CampaignTerms): CampaignResult | null {
  if (!(i.price > 0) || !(i.costExVat > 0)) return null;
  const cost = i.costExVat * (1 + i.vatRate / 100);
  const profit = (price: number, com: number) => price - price * (com / 100) - t.shippingFee - cost;
  const newPrice = r2(i.price * (1 - t.discountPct / 100));
  const pc = profit(newPrice, t.commissionPct ?? i.commissionPct);
  const margin = (pc / cost) * 100;
  return { newPrice, profitNow: r2(profit(i.price, i.commissionPct)), profitCampaign: r2(pc), marginCampaign: r2(margin), ok: margin >= t.minMarginPct };
}

/** Kampanyada en çok ne kadar indirim yapılabilir (min. kâr korunarak), %. Negatifse indirim yapılamaz. */
export function maxDiscountPct(i: CampaignInput, t: CampaignTerms): number | null {
  if (!(i.price > 0) || !(i.costExVat > 0)) return null;
  const cost = i.costExVat * (1 + i.vatRate / 100);
  const c = (t.commissionPct ?? i.commissionPct) / 100;
  if (c >= 1) return null;
  const minPrice = (cost * (1 + t.minMarginPct / 100) + t.shippingFee) / (1 - c);
  return Math.floor((1 - minPrice / i.price) * 1000) / 10;
}

/** Uygun ürünlerin barkod listesi (CSV, ; ayraçlı — Excel TR uyumlu). */
export function campaignCsv(rows: { barcode: string; title: string; price: number; newPrice: number; profitCampaign: number }[]): string {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  return ["Barkod;Ürün;Mevcut fiyat;Kampanya fiyatı;Kampanyada kâr", ...rows.map((r) => [esc(r.barcode), esc(r.title), r.price.toFixed(2).replace(".", ","), r.newPrice.toFixed(2).replace(".", ","), r.profitCampaign.toFixed(2).replace(".", ",")].join(";"))].join("\r\n");
}
