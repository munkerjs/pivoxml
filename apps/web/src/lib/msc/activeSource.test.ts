import { describe, it, expect } from "vitest";
import { netCostTRY, resolvePriceSource, resolveStock, type Source } from "./activeSource";

const src = (o: Partial<Source>): Source => ({
  feedProductId: "x", listPrice: 100, costCurrency: "TRY", fxRate: 1, discounts: [], stock: 10, isPrimary: false, priority: 0, ...o,
});

describe("netCostTRY", () => {
  it("iskontoları sırayla uygular ve kurla çarpar", () => {
    expect(netCostTRY(src({ listPrice: 100, discounts: [20, 5], fxRate: 1 }))).toBeCloseTo(76, 5); // 100*0.8*0.95
    expect(netCostTRY(src({ listPrice: 10, discounts: [], fxRate: 30 }))).toBeCloseTo(300, 5);
  });
});

describe("resolvePriceSource", () => {
  const a = src({ feedProductId: "a", listPrice: 100, stock: 5, isPrimary: true, priority: 0 });   // netCost 100
  const b = src({ feedProductId: "b", listPrice: 80, stock: 3, priority: 1 });                      // netCost 80 (en ucuz)
  const c = src({ feedProductId: "c", listPrice: 90, stock: 0, priority: 2 });                      // stok yok

  it("cheapest: stokta olan en düşük maliyetli kaynağı seçer", () => {
    expect(resolvePriceSource([a, b, c], "cheapest")?.feedProductId).toBe("b");
  });
  it("cheapest: en ucuz stokta yoksa sonraki en ucuza düşer", () => {
    expect(resolvePriceSource([a, src({ ...b, stock: 0 })], "cheapest")?.feedProductId).toBe("a");
  });
  it("primary: is_primary stokta ise onu seçer", () => {
    expect(resolvePriceSource([a, b], "primary")?.feedProductId).toBe("a");
  });
  it("primary: primary stok yoksa priority sırasında sonrakine düşer", () => {
    expect(resolvePriceSource([src({ ...a, stock: 0 }), b], "primary")?.feedProductId).toBe("b");
  });
  it("manual: priority sırasında stokta olan en üstteki", () => {
    expect(resolvePriceSource([c, b, a], "manual")?.feedProductId).toBe("a"); // a priority 0, stok var
  });
  it("hiç stok yoksa null döner", () => {
    expect(resolvePriceSource([src({ stock: 0 })], "cheapest")).toBeNull();
  });
  it("tek kaynakta o kaynağı döner (mevcut davranış korunur)", () => {
    expect(resolvePriceSource([a], "primary")?.feedProductId).toBe("a");
  });
});

describe("resolveStock", () => {
  const a = src({ feedProductId: "a", stock: 5 });
  const b = src({ feedProductId: "b", stock: 3 });
  it("sum: tüm stokları toplar", () => { expect(resolveStock([a, b], "sum", a)).toBe(8); });
  it("price_source: yalnız fiyat kaynağının stoğu", () => { expect(resolveStock([a, b], "price_source", b)).toBe(3); });
  it("max: en yüksek tekil stok", () => { expect(resolveStock([a, b], "max", a)).toBe(5); });
  it("fiyat kaynağı yoksa price_source 0 döner", () => { expect(resolveStock([a, b], "price_source", null)).toBe(0); });
});
