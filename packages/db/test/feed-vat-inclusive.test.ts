import { expect, test } from "vitest";
import { evaluateProduct, diagnoseProduct, type NumberFormat } from "../src/feeds-pipeline";
import type { MappingRow } from "../src/feeds-mappings";

const mappings = ["matchValue", "price", "vat", "currency", "stock", "name"].map(targetField => ({
  targetField, sourcePath: targetField, multiValueStrategy: "direct", transforms: [], required: targetField === "vat",
} as unknown as MappingRow));
const opts = { feedId: "f", supplierId: null, fallbackCurrency: "TRY", rates: { USD: 40 }, pricesIncludeVat: true };
const fields = (price = "120", vat = "20", currency = "TRY") => Object.entries({ matchValue: "SKU1", price, vat, currency, stock: "5", name: "Ürün" }).map(([path,value]) => ({ path, value }));
function ready(price = "120", vat = "20", currency = "TRY", extra = {}) {
  const result = evaluateProduct(fields(price,vat,currency), mappings, [], { ...opts, ...extra });
  expect(result.kind).toBe("ready");
  if (result.kind !== "ready") throw new Error("ready bekleniyor");
  return result.input;
}

test("KDV dahil fiyatı bir kere ayrıştırır, ham fiyatı korur", () => {
  const p = ready();
  expect(p.price).toBe("100"); expect(p.priceConverted).toBe("100"); expect(p.priceRaw).toBe("120"); expect(p.vat).toBe("20");
  expect(ready()).toEqual(p);
});
test.each(["20", "0.2", "0,2", "%20"])("KDV %s normalize edilir", vat => expect(ready("120", vat).price).toBe("100"));
test("sıfır KDV geçerlidir", () => expect(ready("120", "0").price).toBe("120"));
test("KDV hariç varsayılanı ve açıkça kapalı ayar eski fiyatı korur", () => {
  expect(ready("120", "20", "TRY", { pricesIncludeVat: false }).price).toBe("120");
  expect(ready("120", "20", "TRY", { pricesIncludeVat: undefined }).price).toBe("120");
});
test.each(["", "yok", "20abc", "-20", "101"])("geçersiz KDV %s fiyatı yazmaz, ürünü görülmüş tutacak kısmi sonuç döner", vat => {
  const r = evaluateProduct(fields("120",vat), mappings, [], opts);
  expect(r).toMatchObject({ kind: "partial", matchValue: "SKU1", price: null, priceConverted: null, stock: 5 });
  expect(r).toHaveProperty("priceError");
});
test.each([ ["1.234,56", "comma"], ["1,234.56", "dot"] ] as [string,NumberFormat][])("%s formatından sonra KDV ayrıştırılır", (raw,nf) => {
  expect(Number(ready(raw,"20","USD",{numberFormat:nf}).price)).toBeCloseTo(1028.8,6);
  expect(Number(ready(raw,"20","USD",{numberFormat:nf}).priceConverted)).toBeCloseTo(41152,2);
});
test("üç ondalıklı net fiyat yeniden binlik ayracı sanılmaz", () => expect(Number(ready("120,1488", "20", "TRY", { numberFormat: "comma" }).price)).toBeCloseTo(100.124,6));
test("ayar değişince hash değişir, aynı XML yeniden işlenir", () => expect(ready().dataHash).not.toBe(ready("120","20","TRY",{ pricesIncludeVat:false }).dataHash));
test("teşhis aynı KDV hariç hesabı gösterir", () => {
  const r = diagnoseProduct(fields(), mappings, [], opts);
  expect(r.finalProduct.priceExVat).toBe("100"); expect(r.finalProduct.price).toBe("120");
});
test("eksik zorunlu diğer alanda da fiyat KDV hariç kalır", () => {
  const r = evaluateProduct(fields(), [...mappings, { targetField:"brand", sourcePath:"brand", required:true, transforms:[], multiValueStrategy:"direct" } as unknown as MappingRow], [], opts);
  expect(r).toMatchObject({kind:"partial",price:"100",priceConverted:"100"});
});

test("ürün/para birimi sayı biçimi öncelikleri dahil fiyatı bozmaz", () => {
  const r = ready("1,234.56", "20", "USD", { numberFormat: "comma", numberFormatByCurrency: { USD: "comma" }, productFormatOverrides: { SKU1: "dot" } });
  expect(Number(r.price)).toBeCloseTo(1028.8, 6);
  expect(diagnoseProduct(fields("1,234.56","20","USD"), mappings, [], { ...opts, numberFormat: "comma", productFormatOverrides: { SKU1: "dot" } }).finalProduct.priceExVat).toBe(r.price);
});
test("geçersiz KDV teşhiste açık hata olur", () => expect(diagnoseProduct(fields("120",""), mappings, [], opts).outcome).toBe("invalid_vat"));
test("iskonto yüzdeleri ve orijinal döviz korunur", () => {
  const r = evaluateProduct([...fields("120","20","USD"),{path:"discount1",value:"10"}], [...mappings,{targetField:"discount1",sourcePath:"discount1",multiValueStrategy:"direct",transforms:[]} as unknown as MappingRow], [], opts);
  expect(r).toMatchObject({kind:"ready",input:{price:"100",priceConverted:"4000",priceRaw:"120",currency:"USD",discount1:"10"}});
});

test("kayıtlı yüzde KDV tekrar oran gibi normalize edilmez", async () => {
  const { parseFeedPrice } = await import("../src/feeds-pipeline");
  expect(Number(ready("100.50", "0.005").price)).toBeCloseTo(100, 10);
  expect(Number(parseFeedPrice("100.50", "0.5", "auto", true, true).price)).toBeCloseTo(100, 10);
});


test("çok küçük net fiyat bilimsel gösterimle yanlış büyümez", () => {
  expect(ready("0.000001", "20", "TRY", {numberFormat:"dot"}).price).toBe("0");
});
