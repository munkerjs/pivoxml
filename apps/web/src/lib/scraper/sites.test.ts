import { describe, expect, it } from "vitest";
import { applySiteReprice, buildRepriceMap, linkAppliesToSite, repriceForChannel, sameRepriceMap } from "./sites";
import { decideReprice } from "./reprice";

describe("linkAppliesToSite", () => {
  it("boş liste tüm siteler demektir", () => {
    expect(linkAppliesToSite([], "a")).toBe(true);
    expect(linkAppliesToSite(null, "a")).toBe(true);
  });
  it("dolu liste yalnız seçilen siteler", () => {
    expect(linkAppliesToSite(["a"], "a")).toBe(true);
    expect(linkAppliesToSite(["a"], "b")).toBe(false);
  });
});

describe("repriceForChannel / applySiteReprice", () => {
  it("harita yoksa eski tek fiyat tüm sitelerde (geçiş)", () => {
    const msc = { repricePrice: "90", repriceMode: "exact", repriceByChannel: null };
    expect(repriceForChannel(msc, "a")).toEqual({ price: 90, mode: "exact" });
    expect(applySiteReprice(msc, "b", 100)).toBe(90);
  });
  it("harita varsa YALNIZ adı geçen site; özet reprice_price diğer sitelere uygulanmaz", () => {
    const msc = { repricePrice: "90", repriceMode: "exact", repriceByChannel: { a: { price: 90, mode: "exact" as const } } };
    expect(applySiteReprice(msc, "a", 100)).toBe(90);
    expect(applySiteReprice(msc, "b", 120)).toBe(120);
    expect(applySiteReprice(msc, null, 120)).toBe(120);
  });
  it("tavan (ceiling) fiyatı yükseltmez", () => {
    const msc = { repricePrice: "95", repriceMode: "ceiling", repriceByChannel: { a: { price: 95, mode: "ceiling" as const } } };
    expect(applySiteReprice(msc, "a", 80)).toBe(80);
    expect(applySiteReprice(msc, "a", 100)).toBe(95);
  });
  it("otomatik fiyat yoksa kural fiyatı", () => {
    expect(applySiteReprice({ repricePrice: null, repriceByChannel: null }, "a", 77)).toBe(77);
  });
});

describe("buildRepriceMap / sameRepriceMap", () => {
  it("fiyatı olan siteler haritaya, özet en yüksek", () => {
    const r = buildRepriceMap([
      { channelId: "a", price: 90, mode: "ceiling" }, { channelId: "b", price: null, mode: null }, { channelId: "c", price: 110.123456, mode: "ceiling" },
    ]);
    expect(r.map).toEqual({ a: { price: 90, mode: "ceiling" }, c: { price: 110.1235, mode: "ceiling" } });
    expect(r.summary).toBe(110.1235);
  });
  it("hiç fiyat yoksa null (normal fiyata dönüş)", () => {
    expect(buildRepriceMap([{ channelId: "a", price: null, mode: null }])).toEqual({ map: null, summary: null, mode: null });
    expect(buildRepriceMap([])).toEqual({ map: null, summary: null, mode: null });
  });
  it("karşılaştırma toleranslı", () => {
    expect(sameRepriceMap({ a: { price: 10, mode: "exact" } }, { a: { price: 10.001, mode: "exact" } })).toBe(true);
    expect(sameRepriceMap({ a: { price: 10, mode: "exact" } }, { a: { price: 10, mode: "ceiling" } })).toBe(false);
    expect(sameRepriceMap({ a: { price: 10, mode: "exact" } }, { b: { price: 10, mode: "exact" } })).toBe(false);
    expect(sameRepriceMap(null, null)).toBe(true);
    expect(sameRepriceMap({ a: { price: 10, mode: "exact" } }, null)).toBe(false);
  });
});

// Senaryo: aynı ürün X sitede 100, Z sitede 80 (KDV hariç, farklı fiyat kuralı). Rakip 90 ve yalnız X'e bağlı.
describe("site bazlı otomatik fiyat senaryosu", () => {
  const rule = { effectType: "percent_below" as const, effectValue: 1, minMarginPct: 10 };
  const base = { ourPack: 1, extraShipping: 0, netCostTRY: 50, rule };
  it("X'te rakibin altına iner, Z'ye rakip bağlı değil → Z'de karar yok", () => {
    const x = decideReprice({ ...base, offers: [{ exVat: 90, pack: 1 }], sitePrices: [100] });
    expect(x.price).toBeCloseTo(89.1, 4);
    const map = buildRepriceMap([{ channelId: "X", price: x.price, mode: x.mode }, { channelId: "Z", price: null, mode: null }]);
    expect(applySiteReprice({ repriceByChannel: map.map }, "X", 100)).toBeCloseTo(89.1, 4);
    expect(applySiteReprice({ repriceByChannel: map.map }, "Z", 80)).toBe(80);
  });
  it("rakip iki siteye bağlıysa zaten ucuz olan Z'de fiyat değişmez", () => {
    const z = decideReprice({ ...base, offers: [{ exVat: 90, pack: 1 }], sitePrices: [80] });
    expect(z.price).toBeNull();
  });
});
