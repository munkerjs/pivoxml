import { describe, expect, it } from "vitest";
import { buyboxFloor, decideBuyboxPrice, normalizeBuybox } from "./buyboxPricing";

const s = normalizeBuybox({ enabled: true, minMarginPct: 10, step: 1, defaultCommissionPct: 20 });
const base = { normal: 150, costExVat: 50, vatRate: 20, commissionPct: 20 };

describe("buyboxFloor", () => {
  it("komisyon + kâr payı", () => {
    // 50·1,2·1,1 = 66 → /0,8 = 82,5
    expect(buyboxFloor(base, s)).toBe(82.5);
  });
});

describe("decideBuyboxPrice", () => {
  it("rakip önde → kazanan fiyatın 1 ₺ altı", () => {
    expect(decideBuyboxPrice({ ...base, order: 2, buyboxPrice: 120, second: null, multi: true }, s).price).toBe(119);
  });
  it("kâr tabanının altına inmez", () => {
    const d = decideBuyboxPrice({ ...base, order: 2, buyboxPrice: 80, second: null, multi: true }, s);
    expect(d.price).toBeNull();
    expect(d.reason).toMatch(/kâr tabanı/);
  });
  it("buybox bizde, ikinci pahalı → ikincinin altına kadar (normali aşmadan)", () => {
    expect(decideBuyboxPrice({ ...base, normal: 150, order: 1, buyboxPrice: 119, second: 130, multi: true }, s).price).toBe(129);
    expect(decideBuyboxPrice({ ...base, normal: 120, order: 1, buyboxPrice: 119, second: 200, multi: true }, s).price).toBeNull();
  });
  it("kazanırken fiyat düşürülmez", () => {
    expect(decideBuyboxPrice({ ...base, normal: 150, order: 1, buyboxPrice: 119, second: 119.5, multi: true }, s).price).toBe(119);
  });
  it("yukarı payı varsa normalin üstüne çıkabilir", () => {
    const up = normalizeBuybox({ ...s, maxUpPct: 10 });
    expect(decideBuyboxPrice({ ...base, normal: 100, order: 1, buyboxPrice: 100, second: 200, multi: true }, up).price).toBe(110);
  });
  it("tek satıcı / kapalı / maliyetsiz → dokunmaz", () => {
    expect(decideBuyboxPrice({ ...base, order: 1, buyboxPrice: 150, second: null, multi: false }, s).price).toBeNull();
    expect(decideBuyboxPrice({ ...base, order: 2, buyboxPrice: 120, second: null, multi: true }, { ...s, enabled: false }).price).toBeNull();
    expect(decideBuyboxPrice({ ...base, costExVat: 0, order: 2, buyboxPrice: 120, second: null, multi: true }, s).price).toBeNull();
  });
  it("yüzde adım", () => {
    const p = normalizeBuybox({ ...s, stepType: "percent", step: 2 });
    expect(decideBuyboxPrice({ ...base, order: 3, buyboxPrice: 100, second: null, multi: true }, p).price).toBe(98);
  });
});
