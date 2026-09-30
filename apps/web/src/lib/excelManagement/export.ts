import { strToU8, zipSync } from "fflate";
const escapeXml = (v: string) =>
  v
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
/** Metin hücreleri formül olarak değerlendirilmez; barkod ve SKU baştaki sıfırları korur. */
export function exportExcelRows(rows: Record<string, unknown>[]): Uint8Array {
  const headers = [...new Set(rows.flatMap(Object.keys))];
  const letters = (index: number) => {
    let n = index + 1,
      s = "";
    while (n) {
      s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  };
  const records = [headers, ...rows.map(row => headers.map(k => row[k]))];
  const sheet = records
    .map(
      (cells, i) =>
        `<row r="${i + 1}">${cells
          .map((value, j) => {
            const ref = `${letters(j)}${i + 1}`;
            if (typeof value === "number" && Number.isFinite(value))
              return `<c r="${ref}"><v>${value}</v></c>`;
            const text =
              value == null
                ? ""
                : value instanceof Date
                  ? value.toISOString()
                  : typeof value === "object"
                    ? JSON.stringify(value)
                    : String(value);
            return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
          })
          .join("")}</row>`
    )
    .join("");
  const xml: Record<string, string> = {
    "[Content_Types].xml":
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    "_rels/.rels":
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    "xl/workbook.xml":
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Ürünler" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels":
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    "xl/worksheets/sheet1.xml": `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${headers.map((h, j) => `<col min="${j + 1}" max="${j + 1}" width="${h.toLowerCase().includes("name") ? 40 : 22}" customWidth="1"/>`).join("")}</cols><sheetData>${sheet}</sheetData>${headers.length ? `<autoFilter ref="A1:${letters(headers.length - 1)}${records.length}"/>` : ""}</worksheet>`,
  };
  return zipSync(
    Object.fromEntries(
      Object.entries(xml).map(([k, v]) => [
        k,
        strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + v),
      ])
    )
  );
}
