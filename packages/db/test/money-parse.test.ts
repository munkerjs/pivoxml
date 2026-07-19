import { expect, test } from "vitest";
import { applyFinance, numStrOrNull, dataHash } from "../src/index";

test("applyFinance: TR binlik-ayraçlı fiyat 1000 kat küçük OKUNMAZ", () => {
  // "1.234,56" USD, kur 40 → 1234.56 * 40 = 49382.4 (eski bug: 1.234 * 40 = 49.36)
  const r = applyFinance({ price: "1.234,56", currency: "USD" }, "TRY", { USD: 40 });
  expect(Number(r.priceConverted)).toBeCloseTo(49382.4, 1);
});

test("applyFinance: EN formatı da doğru ('1,234.56')", () => {
  const r = applyFinance({ price: "1,234.56", currency: "USD" }, "TRY", { USD: 40 });
  expect(Number(r.priceConverted)).toBeCloseTo(49382.4, 1);
});

test("applyFinance: TRY üründe priceConverted = price (kur yok)", () => {
  const r = applyFinance({ price: "1.234,56", currency: "TRY" }, "TRY", {});
  expect(Number(r.priceConverted)).toBeCloseTo(1234.56, 2);
});

test("numStrOrNull: temsili TR/EN vakaları", () => {
  expect(numStrOrNull("1.234,56")).toBe("1234.56"); // TR
  expect(numStrOrNull("1,234.56")).toBe("1234.56"); // EN
  expect(numStrOrNull("₺ 89,90")).toBe("89.9");     // TR ondalık + sembol
  expect(numStrOrNull("")).toBeNull();
});

test("dataHash: yalnız KUR (priceConverted) değişince hash DEĞİŞİR → senkron tetiklenir", () => {
  // Aynı kaynak fiyat, farklı kur → farklı priceConverted → farklı hash.
  const a = applyFinance({ price: "100", currency: "USD" }, "TRY", { USD: 32 });
  const b = applyFinance({ price: "100", currency: "USD" }, "TRY", { USD: 40 });
  expect(a.priceConverted).not.toBe(b.priceConverted); // 3200 vs 4000
  // dataHash artık priceConverted'ı dahil ediyor → kur değişimi yakalanır (eskiden aynı hash'ti).
  expect(dataHash(a, [])).not.toBe(dataHash(b, []));
});
