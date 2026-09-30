import { computeMscPricing } from "../msc/pricing";
import { applyPricingRules, type PrRule } from "../msc/pricingRules";
export function computeExcelSendPrice(
  cost: number,
  vat: number,
  p: Record<string, unknown>,
  card: {
    name: string;
    sku: string | null;
    brand?: string | null;
    category?: string | null;
  },
  rules: PrRule[],
  channelId: string,
  target?: {
    pricesTaxInclusive: boolean;
    saleEnabled?: boolean;
    salePercent?: string | null;
  }
) {
  const base = computeMscPricing({
    listPrice: p.costOverride == null ? cost : Number(p.costOverride),
    fxRate: Number(p.fxRate ?? 1),
    discounts: [1, 2, 3, 4, 5].map(n => Number(p["discount" + n] ?? 0)),
    supplierMargin: 0,
    marginType: p.marginType === "fixed" ? "fixed" : "percent",
    marginValue: Number(p.marginValue ?? 0),
    vatRate: vat,
    extraShipping: 0,
  });
  const value =
    applyPricingRules(
      base.saleExVatTRY,
      {
        name: card.name,
        sku: card.sku ?? "",
        brand: card.brand ?? "",
        category: card.category ?? "",
      },
      rules,
      channelId
    ).finalExVat +
    Number(p.extraProfit ?? 0) +
    Number(p.extraShipping ?? 0);
  const regular = value * (target?.pricesTaxInclusive ? 1 + vat / 100 : 1);
  const pct = Number(target?.salePercent ?? 0);
  const discounted =
    target?.saleEnabled && pct > 0 && pct < 100
      ? regular * (1 - pct / 100)
      : regular;
  return Number(discounted.toFixed(2));
}
