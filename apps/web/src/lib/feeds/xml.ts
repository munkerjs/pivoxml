import { XMLParser } from "fast-xml-parser";

/** TextDecoder etiketi cihazda destekleniyor mu (ICU'ya göre değişir). */
function decoderSupports(label: string): boolean {
  try { new TextDecoder(label); return true; } catch { return false; }
}

/** İlk baytlardan XML prolog'undaki `encoding="..."` bildirimini okur (ör. ISO-8859-9, windows-1254). */
function readPrologEncoding(bytes: Uint8Array): string | null {
  // Prolog daima ASCII'dir; ilk ~256 baytı Latin1 (tek-baytlı, kayıpsız) olarak oku.
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 256));
  const m = head.match(/<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/i);
  if (!m) return null;
  const label = m[1].trim().toLowerCase();
  if (label === "utf-8" || label === "utf8" || label === "") return null; // zaten varsayılan
  return decoderSupports(label) ? label : null; // desteklenmeyen/uydurma etiket → varsayılana düş
}

/**
 * Bayt dizisinin XML kodlamasını sezer (TextDecoder label'ı döner). SaaS'ta müşteri feed'inin
 * kodlamasını bilemeyiz; her ihtimale karşı katmanlı sezeriz:
 *   1) BOM (kesin bilgi — bildirilen encoding yanlış olabilir; ör. Aksel UTF-16'yı utf-8 diye bildirir),
 *   2) BOM'suz UTF-16 (null-bayt deseni: ASCII '<'=0x3C, UTF-16'da yanında 0x00),
 *   3) XML prolog'daki bildirilen kodlama (TR tek-baytlı: ISO-8859-9/windows-1254 vb.),
 *   4) varsayılan UTF-8.
 */
export function sniffXmlCharset(bytes: Uint8Array): string {
  const b0 = bytes[0], b1 = bytes[1], b2 = bytes[2];
  if (b0 === 0xff && b1 === 0xfe) return "utf-16le"; // BOM
  if (b0 === 0xfe && b1 === 0xff) return "utf-16be"; // BOM
  if (b0 === 0xef && b1 === 0xbb && b2 === 0xbf) return "utf-8"; // UTF-8 BOM
  if (b0 !== 0x00 && b0 !== undefined && b1 === 0x00) return "utf-16le"; // BOM'suz UTF-16
  if (b0 === 0x00 && b1 !== 0x00 && b1 !== undefined) return "utf-16be";
  return readPrologEncoding(bytes) ?? "utf-8"; // bildirilen tek-baytlı kodlama, yoksa UTF-8
}

// XML 1.0'da izinli karakterler: #x9(tab) #xA(LF) #xD(CR) ve #x20+. Bazı feed'ler ürün
// açıklamasına ham kontrol karakteri (0x00-0x1F arası, vertical/form-feed dahil) gömer;
// saxes/fast-xml-parser bunu "disallowed character" ile reddeder. Güvenle temizleriz.
// Kontrol karakterleri + U+FFFE/U+FFFF (XML'de yasak nonkarakterler). Literal yazmamak için üretilir.
const XML_INVALID_CHARS = new RegExp("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F" + String.fromCharCode(0xfffe, 0xffff) + "]", "g");

/** XML 1.0'da yasak kontrol karakterlerini atar (yapıyı bozmaz; toleranslı ayrıştırma için). */
export function sanitizeXmlText(s: string): string {
  return s.replace(XML_INVALID_CHARS, "");
}

/** Baytları sezilen kodlamayla stringe çevirir (BOM ayıklanır) + yasak karakterleri temizler. */
export function decodeXml(bytes: Uint8Array): string {
  return sanitizeXmlText(new TextDecoder(sniffXmlCharset(bytes)).decode(bytes));
}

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

// Aşırı derin (bozuk/CDATA'sız gömülü HTML) düğümlerde özyinelemenin yığını taşırmaması için üst sınır.
// Gerçek ürün yapıları nadiren >20 derinliktedir; 500 fazlasıyla güvenli, JS ~5000 sınırının çok altında.
const MAX_XML_DEPTH = 500;

/** En derin, birden fazla elemanlı dizi olan ilk düğümün yolunu bulur (ürün bloğu tahmini). */
export function detectRepeatingPath(node: unknown, prefix = "", depth = 0): string {
  if (depth > MAX_XML_DEPTH) return "";
  if (node && typeof node === "object" && !Array.isArray(node)) {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (k.startsWith("@_")) continue;
      if (Array.isArray(v) && v.length > 1) return prefix ? `${prefix}.${k}` : k;
      const deep = detectRepeatingPath(v, prefix ? `${prefix}.${k}` : k, depth + 1);
      if (deep) return deep;
    }
  }
  return "";
}

function getByPath(node: unknown, path: string): unknown {
  if (!path) return node;
  return path.split(".").reduce<unknown>((acc, key) => (acc && typeof acc === "object" ? (acc as Record<string, unknown>)[key] : undefined), node);
}

/**
 * Bir düğümü (path,value) alanlarına düzleştirir. YIĞIN-TABANLI (özyinelemesiz):
 * bazı feed'ler açıklama alanına CDATA'sız, aşırı derin/dengesiz HTML gömer; fast-xml-parser bunu
 * binlerce seviye iç içe düğüm olarak kurar. Özyinelemeli sürüm bu derinlikte "Maximum call stack
 * size exceeded" ile çöküyordu — bu sürüm derinlikten ve `push(...spread)` argüman sınırından etkilenmez.
 */
export function flatten(node: unknown, prefix = ""): ParsedField[] {
  const out: ParsedField[] = [];
  const stack: { node: unknown; prefix: string }[] = [{ node, prefix }];
  while (stack.length) {
    const cur = stack.pop()!;
    const n = cur.node;
    if (n === null || n === undefined) continue;
    if (typeof n !== "object") { out.push({ path: cur.prefix || "#text", value: String(n) }); continue; }
    // Belge sırasını korumak için çocukları ters yığına it (LIFO → ilk çocuk önce işlenir).
    if (Array.isArray(n)) {
      for (let i = n.length - 1; i >= 0; i--) stack.push({ node: n[i], prefix: `${cur.prefix}[${i}]` });
      continue;
    }
    const entries = Object.entries(n as Record<string, unknown>);
    for (let i = entries.length - 1; i >= 0; i--) {
      const [k, v] = entries[i];
      stack.push({ node: v, prefix: cur.prefix ? `${cur.prefix}.${k}` : k });
    }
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
  if (indent > MAX_XML_DEPTH) return `${pad}<${tag}>…(çok derin, kırpıldı)</${tag}>`;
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
