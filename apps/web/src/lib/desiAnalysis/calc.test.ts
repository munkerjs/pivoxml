import { describe, expect, it } from "vitest";
import { analyzeRow, carrierCost, chargeableDesi, extraShippingNeeded, resolveDims, type Tariff } from "./calc";

// Kullanıcının HepsiJet tarifesi (KDV hariç) — 1–2 ve 4–5 desi arası boşluklu.
const hj: Tariff = {
  tiers: [
    { minDesi: 0, maxDesi: 1, price: 97.79 }, { minDesi: 2, maxDesi: 4, price: 97.79 }, { minDesi: 5, maxDesi: 10, price: 128.16 },
    { minDesi: 11, maxDesi: 20, price: 185.46 }, { minDesi: 21, maxDesi: 30, price: 268.07 }, { minDesi: 31, maxDesi: 40, price: 337.11 },
  ],
  extras: [],
};
const s = { threshold: 2000, customerFee: 115, lowProfit: 50 };
const none = { en: null, boy: null, yukseklik: null, weight: null };

describe("carrierCost", () => {
  it("desi yukarı yuvarlanır, boşlukta üst kademe kullanılır", () => {
    expect(carrierCost(0.4, hj)).toBe(97.79);
    expect(carrierCost(1.3, hj)).toBe(97.79); // 2 → 2–4
    expect(carrierCost(4.2, hj)).toBe(128.16); // 5 → 5–10
    expect(carrierCost(10.5, hj)).toBe(185.46);
    expect(carrierCost(45, hj)).toBeNull(); // tarife dışı
  });
  it("ekstralar (sabit + yüzde) eklenir", () => {
    expect(carrierCost(3, { ...hj, extras: [{ kind: "fixed", amount: 5 }, { kind: "percent", amount: 10 }] })).toBe(112.57);
  });
});

describe("resolveDims / chargeableDesi", () => {
  it("öncelik: kart ölçüsü > elle > AI > ağırlık", () => {
    const est = { en: 40, boy: 30, yukseklik: 20, weight: 3, source: "ai" as const };
    expect(resolveDims({ en: 10, boy: 10, yukseklik: 10, weight: 1 }, est).source).toBe("card");
    expect(resolveDims({ ...none, weight: 2 }, est)).toMatchObject({ source: "ai", dims: { en: 40, weight: 2 } }); // kart ağırlığı korunur
    expect(resolveDims({ ...none, weight: 2 }, null).source).toBe("weight");
    expect(resolveDims(none, null).source).toBe("unknown");
  });
  it("hacimsel ile ağırlıktan büyüğü", () => {
    expect(chargeableDesi({ en: 60, boy: 50, yukseklik: 40, weight: 8 })).toBe(40);
    expect(chargeableDesi({ ...none, weight: 6.5 })).toBe(6.5);
    expect(chargeableDesi(none)).toBeNull();
  });
});

describe("analyzeRow", () => {
  const base = { card: none, estimate: null, pricesTaxInclusive: true, vatRate: 20 };
  it("2000 altı: müşterinin 115 TL'si düşülür", () => {
    // ATX kasa: 60×50×40 → 40 desi → 337.11; müşteri 95.83 öder → bize 241.28
    const r = analyzeRow({ ...base, card: { en: 60, boy: 50, yukseklik: 40, weight: 8 }, lastSyncedPrice: 1200, netCost: 850 }, hj, s);
    expect(r.saleExVat).toBe(1000);
    expect(r.shippingToUs).toBe(241.28);
    expect(r.netProfit).toBe(-91.28);
    expect(r.status).toBe("loss");
  });
  it("2000 ve üstü: kargonun tamamı bizde", () => {
    const r = analyzeRow({ ...base, card: { ...none, weight: 0.5 }, lastSyncedPrice: 2400, netCost: 1700 }, hj, s);
    expect(r.shippingToUs).toBe(97.79);
    expect(r.netProfit).toBe(202.21);
    expect(r.status).toBe("profit");
  });
  it("kanal KDV hariç fiyat tutuyorsa KDV eklenerek eşik karşılaştırılır", () => {
    const r = analyzeRow({ ...base, pricesTaxInclusive: false, card: { ...none, weight: 1 }, lastSyncedPrice: 1700, netCost: 1600 }, hj, s);
    expect(r.salePrice).toBe(2040); // ≥ 2000 → müşteri kargo ödemez
    expect(r.shippingToUs).toBe(97.79);
    expect(r.status).toBe("low");
  });
  it("ölçü/ağırlık ya da fiyat yoksa bilinmiyor", () => {
    expect(analyzeRow({ ...base, lastSyncedPrice: 500, netCost: 300 }, hj, s).status).toBe("unknown");
    expect(analyzeRow({ ...base, card: { ...none, weight: 1 }, lastSyncedPrice: null, netCost: 300 }, hj, s).status).toBe("unknown");
  });
});

describe("extraShippingNeeded", () => {
  it("hedef kâra tamamlar", () => {
    expect(extraShippingNeeded({ netProfit: -91.28, salePrice: 1200, saleExVat: 1000 }, 20, s)).toBe(141.28);
    expect(extraShippingNeeded({ netProfit: 80, salePrice: 1200, saleExVat: 1000 }, 20, s)).toBe(0);
  });
  it("artış eşiği aşarsa müşterinin kargo payı da eklenir", () => {
    // 1950 + 60×1.2 = 2022 → eşik aşıldı → +95.83
    expect(extraShippingNeeded({ netProfit: -10, salePrice: 1950, saleExVat: 1625 }, 20, s)).toBe(155.84);
  });
});
