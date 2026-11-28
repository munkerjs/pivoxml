import { describe, expect, it } from "vitest";
import { cargoExVat, mapCargoItem, mapSettlement, realProfit, summarizeCargo, summarizeSettlements, windows15 } from "./settlements";

const sale = mapSettlement({ id: 1, credit: 89, debt: 0, commissionAmount: 16.91, sellerRevenue: 72.09, orderNumber: "A", paymentOrderId: null, commissionRate: 19 }, "Sale");
const disc = mapSettlement({ id: 2, credit: 0, debt: 16.99, commissionAmount: 1.58, sellerRevenue: 15.41, orderNumber: "A", paymentOrderId: null }, "Discount");
const ret = mapSettlement({ id: 3, credit: 0, debt: 1095, commissionAmount: 147.83, sellerRevenue: 947.17, orderNumber: "B", paymentOrderId: 9 }, "Return");

describe("settlements", () => {
  it("işaretler", () => {
    expect(sale).toMatchObject({ kind: "sale", amount: 89, commission: 16.91, net: 72.09 });
    expect(disc).toMatchObject({ kind: "discount", amount: -16.99, net: -15.41 });
    expect(ret).toMatchObject({ kind: "return", net: -947.17, commission: -147.83, paid: true });
  });
  it("sipariş özeti + gerçek kâr", () => {
    const { orders, totals } = summarizeSettlements([sale, disc, ret]);
    const a = orders.find((o) => o.orderNumber === "A")!;
    expect(a).toMatchObject({ sales: 89, commission: 16.91, discounts: -15.41, net: 56.68, paid: false });
    expect(totals.net).toBe(round(56.68 - 947.17));
    expect(totals.paidNet).toBe(-947.17);
    // panel: kâr 20, tahmini komisyon 16.91 → gerçek kesinti 32.32 → 20 + 16.91 − 32.32
    expect(realProfit(a, { profit: 20, commission: 16.91 })).toBe(4.59);
  });
  it("15 günlük pencereler", () => {
    const w = windows15(new Date("2026-10-01T00:00:00Z"), new Date("2026-11-15T00:00:00Z"));
    expect(w.length).toBe(3);
    expect(w[0].end - w[0].start).toBe(15 * 86_400_000 - 1);
    expect(w[2].end).toBeGreaterThanOrEqual(new Date("2026-11-15T00:00:00Z").getTime() - 1);
  });
});
const round = (n: number) => Math.round(n * 100) / 100;

describe("kargo faturası", () => {
  it("siparişe göre toplar, iadeyi ayırır, desi en büyük", () => {
    const items = [
      { shipmentPackageType: "Gönderi Kargo Bedeli", orderNumber: 11, amount: 57.99, desi: 1 },
      { shipmentPackageType: "Gönderi Kargo Bedeli", orderNumber: "11", amount: 106.76, desi: 3 },
      { shipmentPackageType: "İade Kargo Bedeli", orderNumber: "11", amount: 57.99, desi: 1 },
      { shipmentPackageType: "Gönderi Kargo Bedeli", orderNumber: "22", amount: 40, desi: null },
      { shipmentPackageType: "Gönderi Kargo Bedeli", amount: 9 },
    ].map(mapCargoItem).filter((x) => x != null);
    const m = summarizeCargo(items);
    expect(m.size).toBe(2);
    expect(m.get("11")).toEqual({ orderNumber: "11", shipping: 164.75, returns: 57.99, total: 222.74, desi: 3, parcels: 2 });
    expect(m.get("22")?.desi).toBeNull();
  });
  it("KDV hariç", () => { expect(cargoExVat(120)).toBe(100); expect(cargoExVat(57.99)).toBe(48.33); });
});
