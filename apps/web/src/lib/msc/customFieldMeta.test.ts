import { expect, test } from "vitest";
import { customFieldMeta } from "./customFieldMeta";

const defs = [
  { id: "d1", acfKey: "uyumlu_modeller", fieldKey: "field_abc" },
  { id: "d2", acfKey: "oem_no", fieldKey: null },
];

test("değeri olan alanlar meta üretir; fieldKey varsa _key referansı da eklenir", () => {
  expect(customFieldMeta(defs, { d1: "BMW 3", d2: "12345" })).toEqual([
    { key: "uyumlu_modeller", value: "BMW 3" },
    { key: "_uyumlu_modeller", value: "field_abc" },
    { key: "oem_no", value: "12345" },
  ]);
});

test("boş/whitespace/eksik değerler atlanır", () => {
  expect(customFieldMeta(defs, { d1: "  ", d2: "" })).toEqual([]);
});

test("değeri olmayan tanım atlanır", () => {
  expect(customFieldMeta(defs, { d1: "X" })).toEqual([
    { key: "uyumlu_modeller", value: "X" },
    { key: "_uyumlu_modeller", value: "field_abc" },
  ]);
});
