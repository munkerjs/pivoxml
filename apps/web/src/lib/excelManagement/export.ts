import { strToU8, zipSync } from "fflate";
const escapeXml = (v: string) =>
  v
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const letters = (index: number) => {
  let n = index + 1,
    s = "";
  while (n) {
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

function sheetXml(rows: Record<string, unknown>[]): string {
  const headers = [...new Set(rows.flatMap(Object.keys))];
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
  return `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${headers.map((h, j) => `<col min="${j + 1}" max="${j + 1}" width="${/name|ürün|ad$/i.test(h) ? 40 : 22}" customWidth="1"/>`).join("")}</cols><sheetData>${sheet}</sheetData>${headers.length ? `<autoFilter ref="A1:${letters(headers.length - 1)}${records.length}"/>` : ""}</worksheet>`;
}

/** Sayfa adı: Excel kuralı (≤31 karakter, : \\ / ? * [ ] yok), tekil. */
function sheetName(name: string, used: Set<string>): string {
  const base = (name.replace(/[:\\/?*[\]]/g, " ").trim() || "Sayfa").slice(0, 31);
  let n = base, i = 2;
  while (used.has(n.toLowerCase())) n = `${base.slice(0, 28)} ${i++}`;
  used.add(n.toLowerCase());
  return n;
}

/** Metin hücreleri formül olarak değerlendirilmez; barkod ve SKU baştaki sıfırları korur. */
export function exportExcelRows(rows: Record<string, unknown>[]): Uint8Array {
  return exportExcelSheets([{ name: "Ürünler", rows }]);
}

/** Çok sayfalı .xlsx (her sayfa başlık satırı + süzgeç + dondurulmuş başlık). */
export function exportExcelSheets(sheets: { name: string; rows: Record<string, unknown>[] }[]): Uint8Array {
  const used = new Set<string>();
  const list = sheets.length ? sheets : [{ name: "Sayfa", rows: [] }];
  const names = list.map((s) => sheetName(s.name, used));
  const xml: Record<string, string> = {
    "[Content_Types].xml":
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("") + "</Types>",
    "_rels/.rels":
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    "xl/workbook.xml":
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      names.map((n, i) => `<sheet name="${escapeXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") + "</sheets></workbook>",
    "xl/_rels/workbook.xml.rels":
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") + "</Relationships>",
  };
  list.forEach((s, i) => { xml[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(s.rows); });
  return zipSync(
    Object.fromEntries(
      Object.entries(xml).map(([k, v]) => [
        k,
        strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + v),
      ])
    )
  );
}
