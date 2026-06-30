"use server";
import { parseProducts, type ParsedProduct } from "@/lib/feeds/xml";

export interface FetchSampleInput {
  xmlUrl: string;
  productNodePath?: string;
  username?: string;
  password?: string;
  headers?: Record<string, string>;
  userAgent?: string;
}

export async function fetchFeedSample(input: FetchSampleInput): Promise<{ ok: boolean; products?: ParsedProduct[]; detectedPath?: string; error?: string }> {
  if (!input.xmlUrl) return { ok: false, error: "XML URL gerekli." };
  try {
    const headers: Record<string, string> = { ...(input.headers ?? {}) };
    if (input.userAgent) headers["User-Agent"] = input.userAgent;
    if (input.username) headers["Authorization"] = "Basic " + Buffer.from(`${input.username}:${input.password ?? ""}`).toString("base64");
    const res = await fetch(input.xmlUrl, { headers });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const xml = await res.text();
    const { products, detectedPath } = parseProducts(xml, input.productNodePath || undefined, 20);
    if (products.length === 0) return { ok: false, error: "Ürün bloğu bulunamadı (Ürün Bloğu yolunu girin)." };
    return { ok: true, products, detectedPath };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
