// Baskılı ürün fiyatı (saf — istemci de import eder). Kullanıcı maliyet (KDV hariç) + satış fiyatı (KDV dahil) girer;
// kart "sabit tutar" kâr marjıyla açılır → fiyat motoru (computeMscPricing) aynı satış fiyatını üretir.

export interface PrintedPricing { ok: boolean; error?: string; marginValue: number; saleExVat: number; profit: number; profitPct: number }

export function printedMargin(cost: number, saleIncVat: number, vatRate: number): PrintedPricing {
  const bad = (error: string): PrintedPricing => ({ ok: false, error, marginValue: 0, saleExVat: 0, profit: 0, profitPct: 0 });
  if (!(cost > 0)) return bad("Maliyet 0'dan büyük olmalı.");
  if (!(saleIncVat > 0)) return bad("Satış fiyatı 0'dan büyük olmalı.");
  if (!(vatRate >= 0 && vatRate <= 100)) return bad("KDV oranı geçersiz.");
  const saleExVat = Math.round((saleIncVat / (1 + vatRate / 100)) * 10000) / 10000;
  const marginValue = Math.round((saleExVat - cost) * 10000) / 10000;
  if (marginValue < 0) return { ok: false, error: "Satış fiyatı (KDV hariç) maliyetin altında — zararına satış olur.", marginValue, saleExVat, profit: marginValue, profitPct: (marginValue / cost) * 100 };
  return { ok: true, marginValue, saleExVat, profit: marginValue, profitPct: (marginValue / cost) * 100 };
}
