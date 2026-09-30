import { expect, it } from "vitest";
import { computeExcelSendPrice } from "./pricing";
const card = { name: "Ürün", sku: "SKU" };
it("matches Woo tax-exclusive and tax-inclusive discounted send prices", () => {
  const p = {
    fxRate: 1,
    marginValue: 20,
    marginType: "percent",
    extraProfit: 5,
    extraShipping: 10,
  };
  expect(
    computeExcelSendPrice(100, 20, p, card, [], "site", {
      pricesTaxInclusive: false,
    })
  ).toBe(135);
  expect(
    computeExcelSendPrice(100, 20, p, card, [], "site", {
      pricesTaxInclusive: true,
      saleEnabled: true,
      salePercent: "10",
    })
  ).toBe(145.8);
});
it("uses VAT-exclusive manual cost override once and fixed extra profit in TRY", () => {
  expect(
    computeExcelSendPrice(
      100,
      20,
      {
        costOverride: 10,
        fxRate: 40,
        marginType: "fixed",
        marginValue: 5,
        extraProfit: 10,
      },
      card,
      [],
      "site",
      { pricesTaxInclusive: true }
    )
  ).toBe(498);
});
it("preserves zero VAT without zeroing price and ignores invalid sale percent", () => {
  expect(
    computeExcelSendPrice(100, 0, { fxRate: 1 }, card, [], "site", {
      pricesTaxInclusive: true,
      saleEnabled: true,
      salePercent: "100",
    })
  ).toBe(100);
});
