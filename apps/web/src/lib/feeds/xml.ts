import { XMLParser } from "fast-xml-parser";

export interface ParsedField { path: string; value: string }
export interface ParsedProduct { fields: ParsedField[] }

/** XML metnini, verilen ürün düğüm yoluna (yoksa en sık tekrar eden düğüme) göre ilk N ürüne ayrıştırır. */
export function parseProducts(xml: string, productNodePath: string | undefined, limit = 20): { products: ParsedProduct[]; detectedPath: string } {
  // maxNestedTags varsayılanı 100'dür; ürün açıklamalarındaki CDATA'sız gömülü HTML (iç içe div/table)
  // bunu kolayca aşıp "Maximum nested tags exceeded" hatası verir → güvenli ama yüksek bir sınır veriyoruz.
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", trimValues: true, maxNestedTags: 100000 });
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

const escapeXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Ayrıştırılmış bir düğümü girintili XML metnine geri serileştirir (fast-xml-parser paritesi:
 * "@_" attribute'lar, "#text" gövde metni, diziler tekrarlanan eleman). Teşhis amaçlı okunur çıktı.
 */
export function serializeNode(tag: string, node: unknown, indent = 0): string {
  const pad = "  ".repeat(indent);
  if (node === null || node === undefined) return `${pad}<${tag}/>`;
  if (typeof node !== "object") { const t = escapeXml(String(node)); return t === "" ? `${pad}<${tag}/>` : `${pad}<${tag}>${t}</${tag}>`; }
  if (Array.isArray(node)) return node.map((v) => serializeNode(tag, v, indent)).join("\n");

  const entries = Object.entries(node as Record<string, unknown>);
  const attrs = entries.filter(([k]) => k.startsWith("@_")).map(([k, v]) => ` ${k.slice(2)}="${escapeXml(String(v))}"`).join("");
  const children = entries.filter(([k]) => !k.startsWith("@_") && k !== "#text");
  const text = "#text" in (node as Record<string, unknown>) ? escapeXml(String((node as Record<string, unknown>)["#text"])) : "";

  if (children.length === 0) {
    if (text === "") return `${pad}<${tag}${attrs}/>`;
    return `${pad}<${tag}${attrs}>${text}</${tag}>`;
  }
  const inner = children.map(([k, v]) => serializeNode(k, v, indent + 1)).join("\n");
  const textLine = text !== "" ? `\n${"  ".repeat(indent + 1)}${text}` : "";
  return `${pad}<${tag}${attrs}>${textLine}\n${inner}\n${pad}</${tag}>`;
}
