import { expect, test } from "vitest";
import { getValues, mapProduct, applyRules, applyFinance, dataHash, evaluateProduct } from "../src/feeds-pipeline";
import type { MappingRow } from "../src/feeds-mappings";
import type { RuleWithConditions } from "../src/feeds-rules";

const fields = [
  { path: "Product.Name", value: "  kupa  " },
  { path: "Product.Sku", value: "SKU1" },
  { path: "Product.Price", value: "100,50" },
  { path: "Product.Stock", value: "0" },
  { path: "Product.Image[0]", value: "a.jpg" },
  { path: "Product.Image[1]", value: "b.jpg" },
  { path: "Product.Price.@_unit", value: "USD" },
];

function map(over: Partial<MappingRow>): MappingRow {
  return { id: "m", tenantId: "t", feedId: "f", targetField: "x", sourcePath: "", isAttribute: false, multiValueStrategy: "direct", defaultValue: null, transforms: [], required: false, sortOrder: 0, createdAt: new Date(), updatedAt: new Date(), ...over } as MappingRow;
}

test("getValues exact + array", () => {
  expect(getValues(fields, "Product.Sku")).toEqual(["SKU1"]);
  expect(getValues(fields, "Product.Image")).toEqual(["a.jpg", "b.jpg"]);
});

test("mapProduct with transforms, default, images, required-skip", () => {
  const mappings = [
    map({ targetField: "name", sourcePath: "Product.Name", transforms: ["trim", "capitalize_words_tr"] }),
    map({ targetField: "matchValue", sourcePath: "Product.Sku", required: true }),
    map({ targetField: "price", sourcePath: "Product.Price", transforms: ["comma_to_dot", "to_float"] }),
    map({ targetField: "brand", sourcePath: "Product.Brand", defaultValue: "Markasız" }),
    map({ targetField: "images", sourcePath: "Product.Image" }),
    map({ targetField: "currency", sourcePath: "Product.Price.@_unit", isAttribute: true }),
  ];
  const r = mapProduct(fields, mappings)!;
  expect(r.product.name).toBe("Kupa");
  expect(r.product.matchValue).toBe("SKU1");
  expect(r.product.price).toBe("100.5");
  expect(r.product.brand).toBe("Markasız");
  expect(r.product.currency).toBe("USD");
  expect(r.images).toEqual(["a.jpg", "b.jpg"]);

  const req = mapProduct(fields, [map({ targetField: "matchValue", sourcePath: "Product.Missing", required: true })]);
  expect(req).toEqual({ missingField: "matchValue" });
});

test("mapProduct birden çok kaynak yolunu birleştirir (depo stokları)", () => {
  const stockFields = [
    { path: "P.stok1", value: "3" },
    { path: "P.stok2", value: "5" },
    { path: "P.stok3", value: "2" },
  ];
  // Topla → 10
  const sum = mapProduct(stockFields, [map({ targetField: "stock", sourcePaths: ["P.stok1", "P.stok2", "P.stok3"], combineMode: "sum" })])!;
  expect(sum.product.stock).toBe("10");

  // Ayraçla birleştir → "3 - 5 - 2"
  const join = mapProduct(stockFields, [map({ targetField: "stock", sourcePaths: ["P.stok1", "P.stok2", "P.stok3"], combineMode: "join", combineSeparator: " - " })])!;
  expect(join.product.stock).toBe("3 - 5 - 2");

  // Tek yol (sourcePaths boş) → eski davranış
  const single = mapProduct(stockFields, [map({ targetField: "stock", sourcePath: "P.stok1" })])!;
  expect(single.product.stock).toBe("3");
});

function rule(over: Partial<RuleWithConditions>): RuleWithConditions {
  return { id: "r", tenantId: "t", feedId: "f", name: "r", isActive: true, priority: 0, conditionLogic: "and", actionType: "skip", actionConfig: {}, createdAt: new Date(), updatedAt: new Date(), conditions: [], ...over } as RuleWithConditions;
}

test("applyRules skip + discount", () => {
  const skipR = rule({ actionType: "skip", conditions: [{ sourcePath: "Product.Stock", operator: "eq", compareValue: "0" } as never] });
  expect(applyRules(fields, { price: "100" }, [skipR]).skipped).toBe(true);

  const discR = rule({ actionType: "apply_discount", actionConfig: { field: "price", value: "20" }, conditions: [] });
  expect(applyRules(fields, { price: "100" }, [discR]).product.price).toBe("80");
});

test("applyFinance + dataHash stability", () => {
  expect(applyFinance({ price: "10", currency: "USD" }, "TRY", { USD: 32 }).priceConverted).toBe("320");
  expect(applyFinance({ price: "10", currency: "" }, "TRY", { USD: 32 }).currency).toBe("TRY");
  const a = dataHash({ name: "x", price: "1" }, ["i"]);
  const b = dataHash({ price: "1", name: "x" }, ["i"]);
  expect(a).toBe(b);
});

test("evaluateProduct ready/skip sonuçları", () => {
  const f = [
    { path: "P.Sku", value: "SKU9" },
    { path: "P.Name", value: "Kupa" },
    { path: "P.Price", value: "100" },
  ];
  const ms = [
    map({ targetField: "matchValue", sourcePath: "P.Sku" }),
    map({ targetField: "name", sourcePath: "P.Name" }),
    map({ targetField: "price", sourcePath: "P.Price" }),
  ];
  const opts = { feedId: "f", supplierId: "s", fallbackCurrency: "TRY", rates: {} };
  const ok = evaluateProduct(f, ms, [], opts);
  expect(ok.kind).toBe("ready");
  if (ok.kind === "ready") { expect(ok.input.matchValue).toBe("SKU9"); expect(ok.input.name).toBe("Kupa"); }

  const noMv = evaluateProduct(f, [map({ targetField: "name", sourcePath: "P.Name" })], [], opts);
  expect(noMv.kind).toBe("skip");
  if (noMv.kind === "skip") expect(noMv.reason).toBe("skipped_no_value");
});

test("evaluateProduct custom:<defId> hedefi — şablon uygulanır, boş atlanır", () => {
  const f = [
    { path: "P.Sku", value: "SKU-G" },
    { path: "P.Garanti", value: "24 ay" },
  ];
  const ms = [
    map({ targetField: "matchValue", sourcePath: "P.Sku" }),
    map({ targetField: "custom:def1", sourcePath: "P.Garanti" }),
  ];
  const base = { feedId: "f", supplierId: "s", fallbackCurrency: "TRY", rates: {} };

  // Şablonlu → değer şablona gömülür
  const withTpl = evaluateProduct(f, ms, [], { ...base, customTemplates: { def1: "Garanti {deger} olarak sunulur." } });
  expect(withTpl.kind).toBe("ready");
  if (withTpl.kind === "ready") expect(withTpl.input.customValues).toEqual({ def1: "Garanti 24 ay olarak sunulur." });

  // Şablonsuz → ham değer
  const noTpl = evaluateProduct(f, ms, [], base);
  if (noTpl.kind === "ready") expect(noTpl.input.customValues).toEqual({ def1: "24 ay" });

  // Boş değer → customValues'a girmez
  const emptyF = [{ path: "P.Sku", value: "SKU-G" }, { path: "P.Garanti", value: "" }];
  const empty = evaluateProduct(emptyF, ms, [], base);
  if (empty.kind === "ready") expect(empty.input.customValues).toBeUndefined();
});

test("applyFinance: birleşik iskonto kademelere dağılır, elle eşlenen korunur", async () => {
  const { applyFinance } = await import("../src/feeds-pipeline");
  // Sadece birleşik → 1 ve 2. kademeye sırayla
  const a = applyFinance({ price: "100", currency: "TRY", discountsCombined: "%5+%9" }, "TRY", {});
  expect(a.discount1).toBe("5");
  expect(a.discount2).toBe("9");
  expect(a.discount3).toBeUndefined();
  // Elle eşlenmiş İskonto1 varsa o korunur; birleşik boş slotlara akar
  const b = applyFinance({ price: "100", currency: "TRY", discount1: "3", discountsCombined: "%5+%9" }, "TRY", {});
  expect(b.discount1).toBe("3");
  expect(b.discount2).toBe("5");
  expect(b.discount3).toBe("9");
  // Birleşik yoksa hiçbir şey değişmez
  const c = applyFinance({ price: "100", currency: "TRY" }, "TRY", {});
  expect(c.discount1).toBeUndefined();
});
