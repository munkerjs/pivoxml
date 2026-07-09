import { extractText, getDocumentProxy } from "unpdf";

/** PDF (ArrayBuffer/Uint8Array) → düz metin. Serverless-uyumlu (unpdf, harici binary yok). */
export async function pdfToText(data: ArrayBuffer | Uint8Array): Promise<string> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: true });
  return Array.isArray(text) ? text.join("\n") : String(text ?? "");
}
