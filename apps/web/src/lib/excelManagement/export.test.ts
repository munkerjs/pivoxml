import { it, expect } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { exportExcelRows, exportExcelSheets } from "./export";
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
it("çok sayfalı dosya: her sayfa ayrı, adlar Excel kuralına uygun ve tekil", () => {
  const data = exportExcelSheets([
    { name: "Özet", rows: [{ Ad: "Ciro", Değer: 10 }] },
    { name: "En/Çok:Satanlar?", rows: [{ Ürün: "Kalem", Adet: 3 }] },
    { name: "Özet", rows: [] },
  ]);
  const files = unzipSync(data);
  const wb = strFromU8(files["xl/workbook.xml"]);
  expect(wb).toContain('name="Özet"');
  expect(wb).toContain('name="En Çok Satanlar"');
  expect(wb).toContain('name="Özet 2"');
  expect(strFromU8(files["xl/worksheets/sheet2.xml"])).toContain("Kalem");
  expect(files["xl/worksheets/sheet3.xml"]).toBeTruthy();
});
