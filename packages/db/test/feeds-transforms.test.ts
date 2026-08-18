import { expect, test } from "vitest";
import { applyTransform, applyTransforms, applyMultiValue, combineValues, normalizeVatRate } from "../src/feeds-transforms";

test("Turkish case transforms", () => {
  expect(applyTransform("istanbul", "uppercase_tr")).toBe("İSTANBUL");
  expect(applyTransform("IRMAK", "lowercase_tr")).toBe("ırmak");
  expect(applyTransform("ahmet yılmaz", "capitalize_words_tr")).toBe("Ahmet Yılmaz");
});

test("html + numeric transforms", () => {
  expect(applyTransform("<b>Merhaba</b> dünya", "strip_html")).toBe("Merhaba dünya");
  expect(applyTransform("12,3456", "round2")).toBe("12.35");
  expect(applyTransform("₺ 1.234", "strip_currency_symbols")).toBe("1.234");
  expect(applyTransform("", "default_zero")).toBe("0");
  expect(applyTransforms(" 12,5 ", ["trim", "comma_to_dot", "to_int"])).toBe("12");
});

test("slugify", () => {
  expect(applyTransform("Çelik Şişe Ürünü", "slugify")).toBe("celik-sise-urunu");
});

// REGRESYON (#6): num() binlik-ayraç bilir → "12.500,00" artık 12.5'e çökmez (eskiden 1000× fiyat hatası).
// money PARAMETRESİ: para/adet alanlarında (money=true) tek-ayraç+3hane binliktir; iki-ayraçlı biçim money'den bağımsız.
test("numeric transforms — iki-ayraçlı biçim (money'den bağımsız)", () => {
  // İki farklı ayraç → son ondalık, diğeri binlik: kesin, money gerekmez
  expect(applyTransform("1.234,56", "to_int")).toBe("1234");
  expect(applyTransform("12.500,00", "to_int")).toBe("12500");
  expect(applyTransform("1.234,56", "to_float")).toBe("1234.56");
  expect(applyTransform("1,234.56", "to_float")).toBe("1234.56"); // ABD biçimi
  // Kuruşlu tek-virgül değer to_int ile kesilir (beklenen), 1000×'e çökmez
  expect(applyTransform("199,90", "to_int")).toBe("199");
  expect(applyTransform("199,90", "round2")).toBe("199.9");
  expect(combineValues(["1.250,00", "2.750,50"], "sum")).toBe("4000.5");
});

// PARA/ADET alanı (money=true): tek-ayraç + 3 haneli grup BİNLİK'tir ("12.500,00"→12500, "25.000"→25000).
test("numeric transforms — money=true tek-ayraç binlik (price/stock)", () => {
  expect(applyTransform("25.000", "to_int", true)).toBe("25000");
  expect(applyTransform("1.500", "to_int", true)).toBe("1500");
  expect(applyMultiValue(["1.500", "2.000"], "sum", true)).toBe("3500");
  expect(combineValues(["1.250", "2.750"], "sum", "", true)).toBe("4000"); // money 4. argüman (3. = separator)
});

// sep="comma" (feed "Virgül ondalık"): virgül DAİMA ondalık + çıktı VİRGÜL biçiminde geri yazılır ki
// sonraki numStrOrNull(comma) round-trip etsin. 3-ondalıklı "974,985" 974985'e çökmez. (kirtasiyem FIYAT_HAM vakası)
test("numeric transforms — sep=comma 3-ondalıklı fiyat + virgül round-trip", () => {
  expect(applyTransform("974,985", "to_float", true, "comma")).toBe("974,985");
  expect(applyTransform("974,99", "to_float", true, "comma")).toBe("974,99");
  expect(applyTransform("1.234,56", "to_float", true, "comma")).toBe("1234,56"); // nokta=binlik
  expect(applyTransform("25.555", "to_float", true, "comma")).toBe("25555");     // virgülsüz → nokta binlik
  expect(applyTransform("199,90", "round2", true, "comma")).toBe("199,9");
  // sep=dot: nokta ondalık, çıktı nokta.
  expect(applyTransform("974.985", "to_float", true, "dot")).toBe("974.985");
  expect(applyTransform("1,234.56", "to_float", true, "dot")).toBe("1234.56");
  // auto (VARSAYILAN) DEĞİŞMEDİ: comma+3hane hâlâ binlik → geriye dönük uyum.
  expect(applyTransform("974,985", "to_float", true)).toBe("974985");
  expect(applyTransform("12.500,00", "to_int", true)).toBe("12500");
});

// PARA-DIŞI alan (money=false, VARSAYILAN): ağırlık/en/boy "1.500" = 1.5 (ondalık) KORUNUR — 1000× bozulma yok.
test("numeric transforms — money=false tek-ayraç ondalık korunur (ağırlık/ölçü)", () => {
  expect(applyTransform("1.500", "to_float")).toBe("1.5");   // 1.5 kg, 1500 DEĞİL
  expect(applyTransform("2.750", "to_float")).toBe("2.75");
  expect(applyTransform("0.500", "to_float")).toBe("0.5");
  expect(applyTransform("2,750", "to_float")).toBe("2.75");  // virgül de ondalık kalır
  expect(applyMultiValue(["1.500", "2.000"], "sum")).toBe("3.5"); // 1.5+2.0
});

test("multi-value strategies", () => {
  expect(applyMultiValue(["a", "b", "c"], "first")).toBe("a");
  expect(applyMultiValue(["a", "b", "c"], "last")).toBe("c");
  expect(applyMultiValue(["a", "b"], "concat")).toBe("a, b");
  expect(applyMultiValue(["1", "2", "3"], "sum")).toBe("6");
  expect(applyMultiValue(["2", "4"], "average")).toBe("3");
  expect(applyMultiValue(["5", "1", "9"], "max")).toBe("9");
  expect(applyMultiValue(["5", "1", "9"], "count")).toBe("3");
});

test("combineValues — çok yolu birleştirme", () => {
  expect(combineValues(["3", "5", "2"], "sum")).toBe("10");
  expect(combineValues(["3", "5", "2"], "average")).toBe("3.3333333333333335");
  expect(combineValues(["3", "5", "2"], "max")).toBe("5");
  expect(combineValues(["3", "5", "2"], "min")).toBe("2");
  expect(combineValues(["a", "b", "c"], "join", " - ")).toBe("a - b - c");
  expect(combineValues(["a", "", "c"], "join", ",")).toBe("a,c"); // boşlar atlanır
});

test("normalizeVatRate — farklı formatlar otomatik", () => {
  expect(normalizeVatRate("%20")).toBe("20");
  expect(normalizeVatRate("20")).toBe("20");
  expect(normalizeVatRate("1")).toBe("1");       // %1 KDV geçerli, bozulmaz
  expect(normalizeVatRate("%1")).toBe("1");
  expect(normalizeVatRate("20,0")).toBe("20");
  expect(normalizeVatRate("0.20")).toBe("20");   // 0–1 arası oran → yüzde
  expect(normalizeVatRate("0,18")).toBe("18");
  expect(normalizeVatRate(" % 8 ")).toBe("8");
  expect(normalizeVatRate("")).toBeNull();
  expect(normalizeVatRate(null)).toBeNull();
  expect(normalizeVatRate("abc")).toBeNull();
});

test("parseCombinedDiscounts: zincirleme iskontoyu ayırır", async () => {
  const { parseCombinedDiscounts } = await import("../src/feeds-transforms");
  expect(parseCombinedDiscounts("%5+%9")).toEqual(["5", "9"]);
  expect(parseCombinedDiscounts("5+9")).toEqual(["5", "9"]);
  expect(parseCombinedDiscounts("%20 + %5 + %3")).toEqual(["20", "5", "3"]);
  expect(parseCombinedDiscounts("%5/%9")).toEqual(["5", "9"]);
  // Virgül AYRAÇ DEĞİL → ondalık: %5,5 tek kademedir
  expect(parseCombinedDiscounts("%5,5+%9")).toEqual(["5.5", "9"]);
  // 0/negatif/çöp atılır, en fazla 5 kademe
  expect(parseCombinedDiscounts("%0+%9")).toEqual(["9"]);
  expect(parseCombinedDiscounts("1+2+3+4+5+6")).toEqual(["1", "2", "3", "4", "5"]);
  expect(parseCombinedDiscounts("")).toEqual([]);
  expect(parseCombinedDiscounts(null)).toEqual([]);
});

test("discountTargetConflict: birleşik ile tek tek iskonto birlikte eşlenemez", async () => {
  const { discountTargetConflict } = await import("../src/feeds-transforms");
  // Birleşik eşliyse → İskonto 1..5 engellenir
  expect(discountTargetConflict("discount1", ["discountsCombined"])).toBe(true);
  expect(discountTargetConflict("discount5", ["discountsCombined"])).toBe(true);
  // Tek tek iskonto varsa → Birleşik engellenir
  expect(discountTargetConflict("discountsCombined", ["discount3"])).toBe(true);
  // Çakışma yoksa serbest
  expect(discountTargetConflict("discount1", ["name", "price"])).toBe(false);
  expect(discountTargetConflict("discountsCombined", ["name", "price"])).toBe(false);
  // İskonto dışı alanlar hiç etkilenmez
  expect(discountTargetConflict("price", ["discountsCombined"])).toBe(false);
});
