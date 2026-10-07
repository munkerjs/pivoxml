import { describe, expect, test } from "vitest";
import { carryFrozenItemCosts } from "../src/order-pool";

const prev = (o: Partial<{ productName: string; sku: string; quantity: number; unitPrice: string; unitCost: string | null; lineProfit: string | null; mscId: string }>) => ({
  productName: "Kalem", sku: "K1", barcode: null, quantity: 2, unitPrice: "100", mscId: "m1", unitCost: "60", lineProfit: "80", ...o,
});
const next = (o: Partial<{ productName: string; sku: string; quantity: number; unitPrice: number; unitCost: number | null; lineProfit: number | null; mscId: string | null }>) => ({
  productName: "Kalem", sku: "K1", barcode: null, quantity: 2, unitPrice: 100, mscId: "m1", unitCost: 75, lineProfit: 50, ...o,
});

describe("carryFrozenItemCosts — sipariş anındaki kalem maliyeti donar", () => {
  test("güncel kart maliyeti değişse de eski birim maliyet ve kâr korunur", () => {
    const [it] = carryFrozenItemCosts([prev({})], [next({})]);
    expect(it.unitCost).toBe(60);
    expect(it.lineProfit).toBe(80); // 50 + (75-60)×2
  });
  test("adet değişirse donmuş maliyetle kâr yeniden hesaplanır", () => {
    const [it] = carryFrozenItemCosts([prev({})], [next({ quantity: 3, lineProfit: 75 })]); // (100-75)×3
    expect(it.unitCost).toBe(60);
    expect(it.lineProfit).toBe(120); // (100-60)×3
  });
  test("eşleşme koptuysa (yeni maliyet yok) eski maliyet + kâr korunur", () => {
    const [it] = carryFrozenItemCosts([prev({})], [next({ unitCost: null, lineProfit: null, mscId: null })]);
    expect(it).toMatchObject({ unitCost: 60, lineProfit: 80, mscId: "m1" });
  });
  test("önceden maliyeti olmayan kalem ilk kez çözülünce yeni maliyeti alır", () => {
    const [it] = carryFrozenItemCosts([prev({ unitCost: null, lineProfit: null })], [next({})]);
    expect(it).toMatchObject({ unitCost: 75, lineProfit: 50 });
  });
  test("aynı SKU iki satırda: sırayla eşleşir, yeni eklenen satır güncel maliyeti alır", () => {
    const out = carryFrozenItemCosts([prev({ unitCost: "60" })], [next({}), next({})]);
    expect(out.map((i) => i.unitCost)).toEqual([60, 75]);
  });
});
