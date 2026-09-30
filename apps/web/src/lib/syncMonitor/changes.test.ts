import { describeSyncValues } from "./changes";
import { describe, expect, it } from "vitest";

describe("sync change snapshot", () => {
  it("preserves previous zero values and reports only submitted fields", () => {
    expect(describeSyncValues({ lastSyncedPrice: "0.00", lastSyncedStock: 0 }, 12.5, null, { regular_price: "12.50", name: "Yeni ürün" })).toEqual({ previousPrice: 0, previousStock: 0, sentFields: ["price", "name"] });
  });
  it("does not invent historical values", () => {
    expect(describeSyncValues({ lastSyncedPrice: null, lastSyncedStock: null }, null, 0, { stock_quantity: 0 })).toEqual({ previousPrice: null, previousStock: null, sentFields: ["stock"] });
  });
  it("records actual content and metadata keys, including cleared content", () => {
    const result = describeSyncValues({ lastSyncedPrice: "15.25", lastSyncedStock: 4 }, null, null, { description: "", meta_data: [{ key: "_vst_ask_price_when_out_of_stock", value: "no" }, { key: "_yoast_wpseo_title", value: "Başlık" }] });
    expect(result.sentFields).toEqual(["longDescription", "askPriceWhenOutOfStock", "seoMeta"]);
  });
  it("supports SmartStore extra shipping and rejects non-finite history", () => {
    expect(describeSyncValues({ lastSyncedPrice: "NaN", lastSyncedStock: 3 }, null, null, { AdditionalShippingCharge: 0 })).toEqual({ previousPrice: null, previousStock: 3, sentFields: ["additionalShipping"] });
  });
});
