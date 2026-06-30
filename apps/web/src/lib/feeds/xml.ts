import { XMLParser } from "fast-xml-parser";

export interface ParsedField { path: string; value: string }
export interface ParsedProduct { fields: ParsedField[] }

/** XML metnini, verilen ürün düğüm yoluna (yoksa en sık tekrar eden düğüme) göre ilk N ürüne ayrıştırır. */
export function parseProducts(xml: string, productNodePath: string | undefined, limit = 20): { products: ParsedProduct[]; detectedPath: string } {
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", trimValues: true });
  const root = parser.parse(xml);
  const path = productNodePath || detectRepeatingPath(root);
  const items = getByPath(root, path);
  const arr = Array.isArray(items) ? items : items ? [items] : [];
  const products = arr.slice(0, limit).map((it) => ({ fields: flatten(it) }));
  return { products, detectedPath: path };
}

/** En derin, birden fazla elemanlı dizi olan ilk düğümün yolunu bulur (ürün bloğu tahmini). */
export function detectRepeatingPath(node: unknown, prefix = ""): string {
  if (node && typeof node === "object" && !Array.isArray(node)) {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (k.startsWith("@_")) continue;
      if (Array.isArray(v) && v.length > 1) return prefix ? `${prefix}.${k}` : k;
      const deep = detectRepeatingPath(v, prefix ? `${prefix}.${k}` : k);
      if (deep) return deep;
    }
  }
  return "";
}

function getByPath(node: unknown, path: string): unknown {
  if (!path) return node;
  return path.split(".").reduce<unknown>((acc, key) => (acc && typeof acc === "object" ? (acc as Record<string, unknown>)[key] : undefined), node);
}

export function flatten(node: unknown, prefix = ""): ParsedField[] {
  const out: ParsedField[] = [];
  if (node === null || node === undefined) return out;
  if (typeof node !== "object") { out.push({ path: prefix || "#text", value: String(node) }); return out; }
  if (Array.isArray(node)) { node.forEach((v, i) => out.push(...flatten(v, `${prefix}[${i}]`))); return out; }
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    out.push(...flatten(v, prefix ? `${prefix}.${k}` : k));
  }
  return out;
}
