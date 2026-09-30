import { unzipSync } from "fflate";
import { DOMParser } from "@xmldom/xmldom";
import { numStrOrNull } from "../../../../../packages/db/src/feeds-pipeline";
import { normalizeVatRate } from "../../../../../packages/db/src/feeds-transforms";
import type {
  ExcelColumnMapping,
  ExcelParsedFile,
  ExcelSourceRow,
} from "./types";

const MAX_ROWS = 10000;
const MAX_COLS = 50;
const MAX_UPLOAD = 10 * 1024 * 1024;
const MAX_EXPANDED = 32 * 1024 * 1024;
function checkFormula(value: string) {
  if (
    /^[=+@]/.test(value.trimStart()) ||
    /^-\s*[^\d.,\s]/.test(value.trimStart())
  )
    throw new Error(
      "Formül içeren dosyalar kabul edilmez. Değer olarak kaydedin."
    );
}
function finish(matrix: string[][]): ExcelParsedFile {
  if (!matrix.length) throw new Error("Dosya boş.");
  if (matrix.length > MAX_ROWS + 1 || matrix.some(r => r.length > MAX_COLS))
    throw new Error("En fazla 10.000 satır ve 50 kolon yüklenebilir.");
  const headers = matrix[0].map(h => h.trim());
  if (
    !headers.length ||
    headers.some(h => !h) ||
    new Set(headers).size !== headers.length
  )
    throw new Error("Kolon adları boş veya tekrarlı olamaz.");
  for (const row of matrix) {
    if (row.length > headers.length)
      throw new Error("Satırdaki kolon sayısı başlıklarla uyuşmuyor.");
    row.forEach(checkFormula);
  }
  return {
    headers,
    rows: matrix
      .slice(1)
      .filter(r => r.some(v => v.trim()))
      .map(r => headers.map((_, i) => r[i] ?? "")),
  };
}
function readCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  // İlk mantıksal satırda, tırnak dışındaki ayraçları say.
  const counts = new Map([
    [";", 0],
    [",", 0],
    ["\t", 0],
  ]);
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '"') {
      if (quoted && source[i + 1] === '"') {
        i++;
        continue;
      }
      quoted = !quoted;
    }
    if (!quoted && (ch === "\n" || ch === "\r")) break;
    if (!quoted && counts.has(ch)) counts.set(ch, counts.get(ch)! + 1);
  }
  const delimiter = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let inQuotes = false;
  let closed = false;
  function field() {
    row.push(value);
    value = "";
    closed = false;
    if (row.length > MAX_COLS)
      throw new Error("En fazla 50 kolon yüklenebilir.");
  }
  function line() {
    field();
    rows.push(row);
    row = [];
    if (rows.length > MAX_ROWS + 1)
      throw new Error("En fazla 10.000 satır yüklenebilir.");
  }
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (inQuotes) {
      if (c === '"') {
        if (source[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          inQuotes = false;
          closed = true;
        }
      } else value += c;
      continue;
    }
    if (c === delimiter) field();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && source[i + 1] === "\n") i++;
      line();
    } else if (c === '"' && value === "" && !closed) inQuotes = true;
    else {
      if (closed) throw new Error("CSV tırnak biçimi geçersiz.");
      value += c;
    }
  }
  if (inQuotes) throw new Error("CSV tırnakları kapanmamış.");
  if (value || row.length || closed) line();
  return rows;
}
function readXml(bytes: Uint8Array) {
  const source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(source))
    throw new Error("XML varlık tanımları kabul edilmez.");
  return new DOMParser({
    onError: () => {
      throw new Error("XLSX XML verisi geçersiz.");
    },
  }).parseFromString(source, "application/xml");
}
function readXlsx(bytes: Uint8Array): string[][] {
  let expanded = 0;
  let entries = 0;
  const files = unzipSync(bytes, {
    filter(file) {
      expanded += file.originalSize;
      entries++;
      if (
        entries > 1000 ||
        expanded > MAX_EXPANDED ||
        file.originalSize > MAX_EXPANDED ||
        (file.originalSize > 1024 * 1024 && file.originalSize > file.size * 200)
      )
        throw new Error("XLSX sıkıştırılmış veri sınırını aşıyor.");
      return /^xl\/(worksheets\/[^/]+\.xml|sharedStrings\.xml|workbook\.xml|_rels\/workbook\.xml\.rels)$/.test(
        file.name
      );
    },
  });
  let path = Object.keys(files)
    .filter(p => p.startsWith("xl/worksheets/"))
    .sort()[0];
  if (files["xl/workbook.xml"] && files["xl/_rels/workbook.xml.rels"]) {
    const sheet = readXml(files["xl/workbook.xml"]).getElementsByTagName(
      "sheet"
    )[0];
    const id = sheet?.getAttribute("r:id");
    const rels = readXml(
      files["xl/_rels/workbook.xml.rels"]
    ).getElementsByTagName("Relationship");
    for (let i = 0; i < rels.length; i++)
      if (rels[i].getAttribute("Id") === id) {
        const target = rels[i].getAttribute("Target") || "";
        path = target.startsWith("/")
          ? target.slice(1)
          : "xl/" + target.replace(/^\.\//, "");
      }
  }
  if (!path || !files[path])
    throw new Error("XLSX çalışma sayfası bulunamadı.");
  const strings: string[] = [];
  if (files["xl/sharedStrings.xml"]) {
    const sis = readXml(files["xl/sharedStrings.xml"]).getElementsByTagName(
      "si"
    );
    for (let i = 0; i < sis.length; i++) strings.push(sis[i].textContent || "");
  }
  const sheet = readXml(files[path]);
  if (sheet.getElementsByTagName("f").length)
    throw new Error("Formül içeren dosyalar kabul edilmez.");
  const xmlRows = sheet.getElementsByTagName("row");
  const matrix: string[][] = [];
  if (xmlRows.length > MAX_ROWS + 1)
    throw new Error("En fazla 10.000 satır yüklenebilir.");
  for (let i = 0; i < xmlRows.length; i++) {
    if (Number(xmlRows[i].getAttribute("r")) > MAX_ROWS + 1)
      throw new Error("Satır sınırı aşıldı.");
    const cells = xmlRows[i].getElementsByTagName("c");
    const row: string[] = [];
    for (let j = 0; j < cells.length; j++) {
      const cell = cells[j];
      const ref = cell.getAttribute("r");
      let col = j;
      if (ref) {
        const match = /^([A-Z]+)[1-9]\d*$/.exec(ref);
        if (!match) throw new Error("Geçersiz hücre adresi.");
        col = 0;
        for (const ch of match[1]) col = col * 26 + ch.charCodeAt(0) - 64;
        col--;
      }
      if (col >= MAX_COLS) throw new Error("En fazla 50 kolon yüklenebilir.");
      const type = cell.getAttribute("t");
      let value = cell.getElementsByTagName("v")[0]?.textContent || "";
      if (type === "s") {
        const n = Number(value);
        if (
          !/^\d+$/.test(value) ||
          !Number.isSafeInteger(n) ||
          strings[n] === undefined
        )
          throw new Error("Geçersiz XLSX metin referansı.");
        value = strings[n];
      }
      if (type === "inlineStr")
        value = cell.getElementsByTagName("is")[0]?.textContent || "";
      if (type === "e") throw new Error("XLSX hata hücresi içeriyor.");
      while (row.length < col) row.push("");
      row[col] = value;
    }
    matrix.push(row);
  }
  return matrix;
}
export async function parseExcelFile(
  bytes: Uint8Array,
  filename: string
): Promise<ExcelParsedFile> {
  if (!bytes.length || bytes.length > MAX_UPLOAD)
    throw new Error("Dosya boş veya 10 MB sınırını aşıyor.");
  if (/\.xlsx$/i.test(filename)) return finish(readXlsx(bytes));
  if (!/\.(csv|tsv)$/i.test(filename))
    throw new Error("Yalnız CSV ve XLSX dosyaları desteklenir.");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1254").decode(bytes);
  }
  return finish(readCsv(text));
}
export function mapExcelRows(
  parsed: ExcelParsedFile,
  mapping: ExcelColumnMapping
): ExcelSourceRow[] {
  for (const header of Object.values(mapping))
    if (header && !parsed.headers.includes(header))
      throw new Error(`Kolon bulunamadı: ${header}`);
  return parsed.rows.map((values, index) => {
    const get = (key: keyof ExcelColumnMapping) =>
      mapping[key]
        ? (values[parsed.headers.indexOf(mapping[key]!)] || "").trim()
        : "";
    const errors: string[] = [];
    const numeric = (key: "stock" | "cost" | "vat" | "minimum") => {
      const raw = get(key);
      if (!raw) return null;
      const normalized =
        key === "vat"
          ? normalizeVatRate(raw)
          : numStrOrNull(raw, { money: true });
      const n = normalized === null ? null : Number(normalized);
      if (
        n === null ||
        !Number.isFinite(n) ||
        n < 0 ||
        (key === "vat" && n > 100)
      ) {
        errors.push(`${key}: Geçersiz sayı.`);
        return null;
      }
      return n;
    };
    const code = get("code"),
      barcode = get("barcode").replace(/\.00$/, "");
    if (!code && !barcode) errors.push("Ürün kodu veya barkod gereklidir.");
    return {
      rowNumber: index + 2,
      code,
      name: get("name"),
      barcode,
      stock: numeric("stock"),
      cost: numeric("cost"),
      vat: numeric("vat"),
      unit: get("unit"),
      minimum: numeric("minimum"),
      errors,
    };
  });
}
