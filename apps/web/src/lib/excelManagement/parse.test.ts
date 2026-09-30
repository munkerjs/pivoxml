import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { parseExcelFile, mapExcelRows } from "./parse";
import { evaluateExcelRules } from "./rules";
const csv = (s: string) =>
  parseExcelFile(new TextEncoder().encode(s), "test.csv");
function xlsx(sheet: string) {
  return zipSync({
    "xl/worksheets/sheet1.xml": strToU8(
      `<worksheet><sheetData>${sheet}</sheetData></worksheet>`
    ),
  });
}
describe("Excel parser", () => {
  it("reads quoted multiline CSV, localized amounts and text barcodes without a price column", async () => {
    const p = await csv(
      'Kod;Ad;Barkod;Stok;KDV\r\nA;"Kalem;\nMavi";001234.00;1.234;0,2'
    );
    const [r] = mapExcelRows(p, {
      code: "Kod",
      name: "Ad",
      barcode: "Barkod",
      stock: "Stok",
      vat: "KDV",
    });
    expect(r).toMatchObject({
      code: "A",
      name: "Kalem;\nMavi",
      barcode: "001234",
      stock: 1234,
      cost: null,
      vat: 20,
      errors: [],
    });
  });
  it("preserves literal inch marks in supplier product names", async () => {
    expect((await csv('Ad;Stok\nMonitor 15.6";3')).rows[0]).toEqual([
      'Monitor 15.6"',
      "3",
    ]);
  });
  it("decodes Windows Turkish CSV", async () => {
    const p = await parseExcelFile(
      Uint8Array.from([
        65, 100, 59, 83, 116, 111, 107, 10, 221, 254, 253, 107, 59, 50,
      ]),
      "x.csv"
    );
    expect(p.rows[0][0]).toBe("Işık".replace("I", "İ"));
  });
  it.each([",", "\t"])("recognizes separator %s", async sep =>
    expect((await csv(`Ad${sep}Stok\nKalem${sep}2`)).rows).toEqual([
      ["Kalem", "2"],
    ])
  );
  it("rejects duplicate headers and malformed CSV", async () => {
    await expect(csv("Ad;Ad\na;b")).rejects.toThrow();
    await expect(csv('Ad;Stok\n"abc;2')).rejects.toThrow();
  });
  it("rejects formulas and oversized sheets", async () => {
    await expect(csv("Ad;Stok\n=x;2")).rejects.toThrow(/formül/i);
    await expect(
      csv("Ad\n" + Array(10001).fill("x").join("\n"))
    ).rejects.toThrow();
    await expect(
      csv(Array.from({ length: 51 }, (_, i) => `x${i}`).join(";") + "\n")
    ).rejects.toThrow();
    await expect(
      parseExcelFile(
        xlsx(
          '<row r="1"><c r="A1" t="inlineStr"><is><t>Ad</t></is></c></row><row r="2"><c r="A2"><f>1+1</f><v>2</v></c></row>'
        ),
        "x.xlsx"
      )
    ).rejects.toThrow(/formül/i);
  });
  it("reads sparse XLSX inline and shared strings", async () => {
    const bytes = zipSync({
      "xl/sharedStrings.xml": strToU8("<sst><si><t>00123</t></si></sst>"),
      "xl/worksheets/sheet1.xml": strToU8(
        '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Barkod</t></is></c><c r="B1" t="inlineStr"><is><t>Stok</t></is></c></row><row r="2"><c r="A2" t="s"><v>0</v></c><c r="B2"><v>3</v></c></row></sheetData></worksheet>'
      ),
    });
    expect((await parseExcelFile(bytes, "x.xlsx")).rows).toEqual([
      ["00123", "3"],
    ]);
  });
  it("rejects XML entities and expansion bombs", async () => {
    await expect(
      parseExcelFile(
        zipSync({
          "xl/worksheets/sheet1.xml": strToU8(
            '<!DOCTYPE x [<!ENTITY x "x">]><worksheet/>'
          ),
        }),
        "x.xlsx"
      )
    ).rejects.toThrow();
    await expect(
      parseExcelFile(
        zipSync({
          "xl/worksheets/sheet1.xml": new Uint8Array(33 * 1024 * 1024),
        }),
        "x.xlsx"
      )
    ).rejects.toThrow();
  });
  it("flags invalid numerical values and absent identifiers", async () => {
    const [r] = mapExcelRows(await csv("Ad;Stok;Maliyet\nKalem;-1;?"), {
      name: "Ad",
      stock: "Stok",
      cost: "Maliyet",
    });
    expect(r.errors.length).toBeGreaterThanOrEqual(3);
  });
});
describe("Excel rules", () => {
  const row = {
    rowNumber: 2,
    code: "K1",
    name: "Mavi Kalem",
    barcode: "001",
    stock: 10,
    cost: 2,
    vat: 20,
    unit: "Adet",
    minimum: null,
    errors: [],
  };
  it("gives exclusion priority over matching inclusion", () =>
    expect(
      evaluateExcelRules(
        row,
        [
          {
            field: "name",
            operator: "contains",
            value: "kalem",
            effect: "include",
          },
          { field: "stock", operator: "lt", value: "20", effect: "exclude" },
        ],
        "any",
        0
      ).included
    ).toBe(false));
  it("supports all/any and available stock safety deduction", () => {
    const rules = [
      {
        field: "name",
        operator: "contains",
        value: "kalem",
        effect: "include",
      },
      {
        field: "availableStock",
        operator: "gt",
        value: "8",
        effect: "include",
      },
    ] as const;
    expect(evaluateExcelRules(row, [...rules], "all", 3).included).toBe(false);
    expect(evaluateExcelRules(row, [...rules], "any", 3).included).toBe(true);
    expect(evaluateExcelRules(row, [], "all", 0).included).toBe(true);
  });
});
