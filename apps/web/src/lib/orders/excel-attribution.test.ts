import { expect, test } from "vitest";
import { wooLineExcelAttribution, wooToOrder } from "./normalize";
const offer = "11111111-1111-4111-8111-111111111111", revision = "22222222-2222-4222-8222-222222222222";
test("order line offer attribution survives normalization independently of current offer", () => {
  const fields = wooLineExcelAttribution({ meta_data: [{ key: "_vst_excel_offer_id", value: offer }, { key: "_vst_excel_revision", value: revision }] });
  const order = wooToOrder({ id: 1, number: "1", status: "processing", total: "20", currency: "TRY", customer: "", email: "", date: "", items: [{ productId: 42, sku: "S", qty: 2, total: 20, ...fields }] });
  expect(order.items[0]).toMatchObject({ excelOfferId: offer, excelOfferRevision: revision, externalProductId: 42, quantity: 2 });
});
test("missing or malformed external metadata cannot reach UUID DB filters", () => {
  expect(wooLineExcelAttribution({ meta_data: [null, { key: "_vst_excel_offer_id", value: "invalid" }] })).toEqual({ excelOfferId: null, excelOfferRevision: null });
});
