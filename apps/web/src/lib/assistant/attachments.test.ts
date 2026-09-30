import { expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { parseAssistantFiles } from "./attachments";
const file = (name: string, value: string | Uint8Array) =>
  new File([value as BlobPart], name);
it("reads UTF-8 text without interpreting instructions", async () => {
  const [a] = await parseAssistantFiles([file("ürün.csv", "sku;stok\nABC;20")]);
  expect(a.text).toContain("ABC;20");
  expect(a.sha256).toHaveLength(64);
});
it("rejects unsupported, excessive and binary disguised text uploads", async () => {
  await expect(parseAssistantFiles([file("x.exe", "xx")])).rejects.toThrow();
  await expect(
    parseAssistantFiles(Array.from({ length: 4 }, () => file("x.txt", "x")))
  ).rejects.toThrow();
  await expect(parseAssistantFiles([file("x.txt", "x\0y")])).rejects.toThrow();
});
it("reads DOCX paragraphs and rejects entity declarations", async () => {
  const zip = (xml: string) => zipSync({ "word/document.xml": strToU8(xml) });
  const [a] = await parseAssistantFiles([
    file(
      "x.docx",
      zip(
        "<w:document><w:body><w:p><w:r><w:t>Ürün bilgisi</w:t></w:r></w:p></w:body></w:document>"
      )
    ),
  ]);
  expect(a.text).toContain("Ürün bilgisi");
  await expect(
    parseAssistantFiles([file("x.docx", zip("<!DOCTYPE a><w:t>x</w:t>"))])
  ).rejects.toThrow();
});
it("reads spreadsheet shared strings and cell coordinates without evaluating formulas", async () => {
  const data = zipSync({
    "xl/sharedStrings.xml": strToU8("<sst><si><t>Stok</t></si></sst>"),
    "xl/worksheets/sheet1.xml": strToU8(
      '<worksheet><sheetData><row><c r="A1" t="s"><v>0</v></c><c r="B1"><v>20</v></c></row></sheetData></worksheet>'
    ),
  });
  const [a] = await parseAssistantFiles([file("x.xlsx", data)]);
  expect(a.text).toContain("A1: Stok");
  expect(a.text).toContain("B1: 20");
});
it("rejects oversized extracted content instead of silently truncating", async () => {
  await expect(
    parseAssistantFiles([file("x.txt", "x".repeat(40001))])
  ).rejects.toThrow();
});
it('extracts actual PDF text', async () => {
  const content='BT /F1 12 Tf 30 100 Td (Hello product) Tj ET';
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${content.length} >>\nstream\n${content}\nendstream`];
  let pdf='%PDF-1.4\n';const offsets=[0];
  objects.forEach((o,i)=>{offsets.push(pdf.length);pdf+=`${i+1} 0 obj\n${o}\nendobj\n`;});
  const xref=pdf.length;pdf+=`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const [a]=await parseAssistantFiles([file('sample.pdf',pdf)]);
  expect(a.text).toContain('Hello product');
});
it('rejects compressed archives exceeding the expanded size budget', async () => {
  const zip=zipSync({'word/document.xml':strToU8('a'.repeat(9*1024*1024))});
  await expect(parseAssistantFiles([file('large.docx',zip)])).rejects.toThrow();
});
