import { createHash } from "node:crypto";
import { unzipSync, strFromU8 } from "fflate";
import { XMLParser } from "fast-xml-parser";
import { extractText, getDocumentProxy } from "unpdf";
import type { AssistantAttachment } from "@velocity/db";
export const FILE_ERROR =
  "Dosya okunamadı. TXT, MD, CSV, JSON, PDF, DOCX, XLSX, PNG, JPG veya WEBP kullanın. En fazla 3 dosya, toplam 6 MB; toplam metin 40.000 karakter, PDF 50 sayfa olabilir. Şifreli/taranmış belgeler yerine metin içeren belge yükleyin.";
const array = (v: any): any[] => (v == null ? [] : Array.isArray(v) ? v : [v]);
const parser = new XMLParser({
  ignoreAttributes: false,
  parseTagValue: false,
  trimValues: false,
  processEntities: true,
});
function xml(data: Uint8Array) {
  const text = strFromU8(data);
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error(FILE_ERROR);
  return parser.parse(text);
}
function texts(node: any, tag: string): string[] {
  if (!node || typeof node !== "object") return [];
  return Object.entries(node).flatMap(([k, v]): string[] =>
    k === tag
      ? array(v).map(x =>
          typeof x === "object" ? String(x["#text"] ?? "") : String(x)
        )
      : array(v).flatMap(x => texts(x, tag))
  );
}
function office(bytes: Uint8Array, ext: string) {
  let total = 0,
    count = 0;
  const entries = unzipSync(bytes, {
    filter: f => {
      total += f.originalSize;
      count++;
      if (
        total > 12 * 1024 * 1024 ||
        count > 2000 ||
        f.originalSize > 8 * 1024 * 1024
      )
        throw new Error(FILE_ERROR);
      return ext === "docx"
        ? f.name === "word/document.xml"
        : /^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(f.name);
    },
  });
  if (ext === "docx") {
    if (!entries["word/document.xml"]) throw new Error(FILE_ERROR);
    const data = entries["word/document.xml"];
    xml(data); // DTD/entity kontrolü.
    const ordered = new XMLParser({
      preserveOrder: true,
      ignoreAttributes: true,
      parseTagValue: false,
      trimValues: false,
    }).parse(strFromU8(data));
    const walk = (nodes: any[]): string =>
      nodes
        .map(node =>
          Object.entries(node)
            .map(([key, value]) =>
              key === "#text"
                ? String(value)
                : key === "w:tab"
                  ? "\t"
                  : key === "w:br"
                    ? "\n"
                    : Array.isArray(value)
                      ? walk(value) + (key === "w:p" ? "\n" : "")
                      : ""
            )
            .join("")
        )
        .join("");
    return walk(ordered);
  }
  const shared = entries["xl/sharedStrings.xml"]
    ? array(xml(entries["xl/sharedStrings.xml"]).sst?.si).map(v =>
        texts(v, "t").join("")
      )
    : [];
  return Object.entries(entries)
    .filter(([n]) => n.startsWith("xl/worksheets/"))
    .map(([name, data]) => {
      const rows = array(xml(data).worksheet?.sheetData?.row);
      return (
        name +
        "\n" +
        rows
          .map(row =>
            array(row.c)
              .map(cell => {
                const raw = cell.v ?? "";
                const value =
                  cell["@_t"] === "s"
                    ? (shared[Number(raw)] ?? "")
                    : cell["@_t"] === "inlineStr"
                      ? texts(cell.is, "t").join("")
                      : String(raw);
                return String(cell["@_r"] ?? "") + ": " + value;
              })
              .join("\t")
          )
          .join("\n")
      );
    })
    .join("\n\n");
}
export async function parseAssistantFiles(
  files: File[]
): Promise<AssistantAttachment[]> {
  if (
    files.length > 3 ||
    files.some(f => !f.size) ||
    files.reduce((s, f) => s + f.size, 0) > 6 * 1024 * 1024
  )
    throw new Error(FILE_ERROR);
  let chars = 0;
  const result: AssistantAttachment[] = [];
  for (const file of files) {
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      const bytes = new Uint8Array(await file.arrayBuffer());
      const a: AssistantAttachment = {
        name: file.name.replace(/[\u0000-\u001f/\\]/g, "_").slice(0, 180),
        size: bytes.length,
        mimeType: "text/plain",
        sha256: createHash("sha256").update(bytes).digest("hex"),
      };
      if (["png", "jpg", "jpeg", "webp"].includes(ext)) {
        const b = Buffer.from(bytes);
        const mime = b
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          ? "image/png"
          : b[0] === 255 && b[1] === 216 && b[2] === 255
            ? "image/jpeg"
            : b.toString("ascii", 0, 4) === "RIFF" &&
                b.toString("ascii", 8, 12) === "WEBP"
              ? "image/webp"
              : null;
        if (!mime || bytes.length > 2 * 1024 * 1024)
          throw new Error(FILE_ERROR);
        a.mimeType = mime;
        a.base64 = b.toString("base64");
      } else {
        let text: string;
        if (ext === "pdf") {
          if (Buffer.from(bytes.subarray(0, 5)).toString() !== "%PDF-")
            throw new Error(FILE_ERROR);
          const doc = await getDocumentProxy(bytes);
          try {
            if (doc.numPages > 50) throw new Error(FILE_ERROR);
            text = (await extractText(doc, { mergePages: true })).text;
          } finally {
            await doc.destroy();
          }
        } else if (["docx", "xlsx"].includes(ext)) text = office(bytes, ext);
        else if (["txt", "md", "csv", "json"].includes(ext))
          text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        else throw new Error(FILE_ERROR);
        if (!text.trim() || text.includes("\0")) throw new Error(FILE_ERROR);
        chars += text.length;
        if (chars > 40000) throw new Error(FILE_ERROR);
        a.text = text;
      }
      result.push(a);
    } catch {
      throw new Error(FILE_ERROR);
    }
  }
  return result;
}
