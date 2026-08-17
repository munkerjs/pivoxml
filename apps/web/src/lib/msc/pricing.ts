// MSC fiyat/kâr motoru — saf, client-safe (DB import etmez).
export type MarginType = "percent" | "fixed" | "multiplier";

export interface MscPricingInput {
  listPrice: number;      // ham liste fiyatı (kaynak para biriminde)
  fxRate: number;         // 1 birim kaynak para = ? TRY (TRY ise 1)
  discounts: number[];    // kademeli iskonto yüzdeleri (sırayla, kademeli uygulanır)
  supplierMargin: number; // tedarikçi varsayılan kâr marjı (%), ÖNCE uygulanır
  marginValue: number;    // ekstra kâr (bizim), tedarikçi marjının ÜZERİNE
  marginType: MarginType;
  vatRate: number;        // %
  extraShipping: number;  // TRY
}

export interface MscPricing {
  listPrice: number;
  discountedCostForeign: number;    // iskonto sonrası net maliyet (kaynak para)
  netCostTRY: number;               // TRY maliyet
  afterSupplierForeign: number;     // tedarikçi marjı uygulanmış (kaynak para)
  afterSupplierTRY: number;
  saleExVatForeign: number;         // ekstra marj da uygulanmış (kaynak para)
  marginAmountTRY: number;          // toplam eklenen kâr (TRY)
  saleExVatTRY: number;             // satış KDV hariç (TRY)
  vatAmountTRY: number;
  saleIncVatTRY: number;            // satış KDV dahil
  extraShipping: number;
  netProfitTRY: number;             // net kâr
  netProfitPct: number;             // net kâr / net maliyet (%)
}

export function applyMargin(base: number, value: number, type: MarginType): number {
  if (!Number.isFinite(value) || value === 0) return base;
  if (type === "percent") return base * (1 + value / 100);
  if (type === "fixed") return base + value;
  return base * value; // multiplier
}

/** Kademeli iskontoları liste fiyatına sırayla uygular (ör. %20 sonra %5 = ×0.8×0.95). */
export function applyDiscounts(listPrice: number, discounts: number[]): number {
  return discounts.reduce((acc, d) => acc * (1 - (Number(d) || 0) / 100), listPrice);
}

export function computeMscPricing(i: MscPricingInput): MscPricing {
  const list = i.listPrice || 0;
  const fx = i.fxRate || 1;
  const discountedForeign = applyDiscounts(list, i.discounts);
  const netCostTRY = discountedForeign * fx;
  // 1) Tedarikçi varsayılan kâr marjı (%) — net maliyetin üzerine.
  const afterSupplierForeign = applyMargin(discountedForeign, i.supplierMargin || 0, "percent");
  const afterSupplierTRY = afterSupplierForeign * fx;
  // 2) Bizim ekstra kârımız — tedarikçi marjının üzerine.
  // 'fixed' (Sabit Tutar) HER ZAMAN TL'dir (satış para birimi TRY). Dövizli üründe foreign-uzayda eklenip
  // sonra ×fx yapılırsa sabit TL kâr KUR KATINA şişerdi (+100₺ → +100×47.8 ≈ +4.780₺) ve kur her oynadıkça
  // "sabit" kâr yeniden ölçeklenirdi. Bu yüzden 'fixed'i TL-uzayında ekliyoruz; 'percent'/'multiplier'
  // (birimsiz) foreign-uzayda kalıp ×fx ile TL'ye çevriliyor. mscFinanceSummary SQL'i de simetrik.
  let saleExVatForeign: number;
  let saleExVatTRY: number;
  if (i.marginType === "fixed") {
    saleExVatTRY = afterSupplierForeign * fx + (i.marginValue || 0);
    saleExVatForeign = fx > 0 ? saleExVatTRY / fx : afterSupplierForeign; // gösterim tutarlılığı için
  } else {
    saleExVatForeign = applyMargin(afterSupplierForeign, i.marginValue || 0, i.marginType);
    saleExVatTRY = saleExVatForeign * fx;
  }
  const vatAmountTRY = (saleExVatTRY * (i.vatRate || 0)) / 100;
  const saleIncVatTRY = saleExVatTRY + vatAmountTRY;
  const marginAmountTRY = saleExVatTRY - netCostTRY;
  const extra = i.extraShipping || 0;
  // Kargo kâra KARIŞTIRILMAZ: Türkiye'de kargo ücretleri çok değişken (aynı desi bugün 50₺, yarın 100₺)
  // → tahmini kargo kârı gerçekçi kılmıyor. Net kâr = satış (KDV hariç) − maliyet (KDV hariç).
  const netProfitTRY = saleExVatTRY - netCostTRY;
  const netProfitPct = netCostTRY > 0 ? (netProfitTRY / netCostTRY) * 100 : 0;
  return {
    listPrice: list, discountedCostForeign: discountedForeign, netCostTRY,
    afterSupplierForeign, afterSupplierTRY, saleExVatForeign, marginAmountTRY,
    saleExVatTRY, vatAmountTRY, saleIncVatTRY, extraShipping: extra, netProfitTRY, netProfitPct,
  };
}

export const fmtTRY = (n: number) => `₺${(Number.isFinite(n) ? n : 0).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
