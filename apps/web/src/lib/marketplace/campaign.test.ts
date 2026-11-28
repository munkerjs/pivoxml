import { describe, expect, it } from "vitest";
import { campaignCsv, campaignResult, maxDiscountPct } from "./campaign";

const t = { discountPct: 10, commissionPct: null, shippingFee: 20, minMarginPct: 10 };
const i = { price: 300, costExVat: 150, vatRate: 20, commissionPct: 20 }; // maliyet 180

describe("campaign", () => {
  it("kâr", () => {
    // şimdi: 300 − 60 − 20 − 180 = 40; kampanya 270: 270 − 54 − 20 − 180 = 16 → %8,89 < 10
    expect(campaignResult(i, t)).toMatchObject({ newPrice: 270, profitNow: 40, profitCampaign: 16, ok: false });
    expect(campaignResult(i, { ...t, commissionPct: 15 })).toMatchObject({ profitCampaign: 29.5, ok: true });
  });
  it("en çok indirim", () => {
    // min fiyat (180×1,1 + 20)/0,8 = 272,5 → %9,1
    expect(maxDiscountPct(i, t)).toBe(9.1);
  });
  it("csv", () => { expect(campaignCsv([{ barcode: "1", title: 'a"b', price: 10, newPrice: 9, profitCampaign: 1.5 }])).toContain('"1";"a""b";10,00;9,00;1,50'); });
});
