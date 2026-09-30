import { it, expect } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { exportExcelRows } from "./export";
import { parseExcelFile } from "./parse";
it("exports XLSX identifiers and numeric cells without losing leading zeros", async () => {
  const data = exportExcelRows([
    { SKU: "00123", Ad: "Ürün", Stok: 0, Maliyet: 1234.56 },
  ]);
  const result = await parseExcelFile(data, "export.xlsx");
  expect(result.headers).toEqual(["SKU", "Ad", "Stok", "Maliyet"]);
  expect(result.rows[0]).toEqual(["00123", "Ürün", "0", "1234.56"]);
});
it("formula-like names remain literal string cells, never formula elements", () => {
  const data = exportExcelRows([{ Ad: "=SUM(1,2)" }]);
  const xml = strFromU8(unzipSync(data)["xl/worksheets/sheet1.xml"]);
  expect(xml).toContain('t="inlineStr"');
  expect(xml).toContain("=SUM(1,2)");
  expect(xml).not.toContain("<f>");
});
