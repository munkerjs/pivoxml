import { describe, expect, it, vi } from "vitest";
import type { MscRow } from "@velocity/db";
vi.mock("../woo/client", () => ({ vstRequest: vi.fn() }));
import { applyExcelOffer, excelOfferMeta, requireExcelOfferSupport, type RuntimeExcelOffer } from "./runtime";
import { vstRequest } from "../woo/client";
const source = { id: "msc", feedId: "xml", stock: 999, listPrice: "500", repricePrice: "900", extraShipping: "0" } as MscRow;
const offer: RuntimeExcelOffer = { id: "o", revision: "r1", revisionAt: 1000, state: "active", remainingStock: 20, remainingQuota: 9, safetyStock: 2,
  expiresAt: new Date(10000), cost: "120", costIncludesVat: true, vatRate: 20, minOrderQuantity: 2,
  pricing: { fxRate: 1, discounts: [10], supplierMargin: 0, marginValue: 20, marginType: "percent", extraShipping: 4, extraProfit: 5 } };
describe("Excel yayın katmanı", () => {
 it("ödeme kontrolü varsayılan açık; ürün tercihi kapalıyken kotayı yine korur", () => {
  expect(excelOfferMeta(offer, 9)).toContainEqual({ key: "_vst_excel_checkout_guard", value: "yes" });
  const unchecked = { ...offer, pricing: { ...offer.pricing, checkoutGuard: false } };
  expect(excelOfferMeta(unchecked, 9)).toContainEqual({ key: "_vst_excel_checkout_guard", value: "no" });
  expect(applyExcelOffer(source, unchecked, 100, 2000).msc.stock).toBe(9);
 });
 it("XML kaynağını değiştirmeden kotayı, KDV hariç maliyeti ve profil fiyatını uygular", () => {
  const result = applyExcelOffer(source, offer, 100, 2000);
  expect(result.msc.stock).toBe(9); expect(result.manualStock).toBe(0);
  expect(result.msc.listPrice).toBe("100"); expect(result.msc.repricePrice).toBeNull();
  expect(result.msc.extraShipping).toBe("9"); expect(source.stock).toBe(999); expect(source.listPrice).toBe("500");
 });
 it.each([{ ...offer, remainingStock: 2 }, { ...offer, remainingQuota: 1 }, { ...offer, expiresAt: new Date(1) }, { ...offer, state: "confirmation" as const }])("eşik, minimum, süre ve teyitte sıfırlar", row => expect(applyExcelOffer(source, row, 100, 2000).msc.stock).toBe(0));
 it.each(["exhausted", "ended"] as const)("%s durumunda XML'e döner, ek manuel stoğu karıştırmaz", state => {
  const result = applyExcelOffer(source, { ...offer, state }, 100, 2000);
  expect(result.msc).toBe(source); expect(result.manualStock).toBe(0);
  expect(excelOfferMeta({ ...offer, state }, 999)).toContainEqual({ key: "_vst_excel_offer", value: "no" });
  expect(applyExcelOffer({ ...source, feedId: null }, { ...offer, state }, 100, 2000).msc.stock).toBe(0);
 });
 it("yönetilmeyen yayını olduğu gibi bırakır", () => expect(applyExcelOffer(source, null, 12)).toEqual({ msc: source, manualStock: 12, managed: false, offer: null }));
 it("eklenti desteği olmadan başarılı saymaz", async () => {
  vi.mocked(vstRequest).mockResolvedValue(new Response(JSON.stringify({ ask_price_when_out_of_stock: true })));
  await expect(requireExcelOfferSupport({} as never)).rejects.toThrow("Excel teklif korumasını");
  vi.mocked(vstRequest).mockResolvedValue(new Response(JSON.stringify({ excel_offers_v1: true })));
  await expect(requireExcelOfferSupport({} as never)).resolves.toBeUndefined();
 });
});
