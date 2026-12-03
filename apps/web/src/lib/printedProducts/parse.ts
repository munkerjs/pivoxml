// 3D baskı model sayfası ayrıştırıcı (saf; ağ yok). MakerWorld / Printables / Thingiverse / Cults3D ve genel siteler:
// başlık, açıklama, etiketler, ölçü/malzeme ipuçları, tasarımcı, model lisansı ve REFERANS görseller.
// Görseller karta/siteye GİTMEZ — yalnız AI görsel üretimine referans/tarif olarak kullanılır.
// Kaynak öncelik: sitenin gömülü verisi (__NEXT_DATA__) → JSON-LD → og/meta → sayfa metni.
import * as cheerio from "cheerio";
import { classifyLicense, type PrintLicense } from "./license";
import type { PrintSite } from "./sites";
export { PRINT_SITE_LABEL, type PrintSite } from "./sites";

export interface PrintSource { site: PrintSite; url: string; id: string | null }

/** Linkten kaynak sitesi + model kimliği. Geçersiz/https olmayan adres → null. */
export function detectPrintSource(input: string): PrintSource | null {
  let u: URL;
  try { u = new URL(String(input ?? "").trim()); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  const p = u.pathname;
  const clean = `${u.protocol}//${u.hostname}${u.pathname}`;
  if (/(^|\.)makerworld\.com(\.cn)?$/.test(host)) return { site: "makerworld", url: clean, id: /\/models\/(\d+)/.exec(p)?.[1] ?? null };
  if (/(^|\.)printables\.com$/.test(host)) return { site: "printables", url: clean, id: /\/model\/(\d+)/.exec(p)?.[1] ?? null };
  if (/(^|\.)thingiverse\.com$/.test(host)) return { site: "thingiverse", url: clean, id: /\/thing:(\d+)/.exec(p)?.[1] ?? null };
  if (/(^|\.)cults3d\.com$/.test(host)) return { site: "cults3d", url: clean, id: /\/3d-model\/[^/]+\/([^/?#]+)/.exec(p)?.[1] ?? null };
  if (/(^|\.)myminifactory\.com$/.test(host)) return { site: "myminifactory", url: clean, id: /-(\d+)(?:[/?#]|$)/.exec(p)?.[1] ?? null };
  return { site: "other", url: clean, id: null };
}

export interface PrintDimensions { en: number; boy: number; yukseklik: number; unit: "cm" }

export interface PrintPageData {
  title: string;
  /** Düz metin açıklama (HTML temizlenmiş, ≤4000). */
  description: string;
  tags: string[];
  /** Sayfadaki model görselleri (AI biçim referansı; kullanıcı SEÇERSE karta da eklenir). */
  images: string[];
  /** Sayfadaki videolar (YouTube gömmeleri / doğrudan mp4-webm); kullanıcı seçerse karta eklenir. */
  videos: PrintVideo[];
  designer: string;
  license: PrintLicense;
  /** Sayfada geçen malzemeler (PLA, PETG…). */
  materials: string[];
  /** Metinden okunan ölçü (cm) — yoksa null. */
  dimensions: PrintDimensions | null;
  /** Kaynak sitenin kategori adı (varsa). */
  sourceCategory: string;
}

/** Robot doğrulaması / bot koruması sayfası mı? (Cloudflare, captcha, DataDome…) — AŞILMAZ, kullanıcıdan HTML istenir. */
export function isBotWall(html: string): boolean {
  const h = html.slice(0, 60_000).toLowerCase();
  return /<title>\s*(just a moment|attention required|access denied|verify you are human|robot check)/.test(h)
    || /cf-chl-|challenges\.cloudflare\.com|cf_chl_opt|captcha-delivery\.com|geo\.captcha|g-recaptcha|hcaptcha\.com\/1\/api|px-captcha/.test(h);
}

export type PrintVideo = { kind: "youtube"; id: string } | { kind: "file"; url: string };

/** Ham HTML'deki videolar: YouTube gömme/izleme bağlantıları + doğrudan https .mp4/.webm (JSON'daki kaçışlı "\/" de). En çok 6. */
export function detectVideos(html: string, base: string): PrintVideo[] {
  const h = html.replace(/\\u002F/gi, "/").replace(/\\\//g, "/").replace(/&amp;/g, "&");
  const out: PrintVideo[] = [];
  const seen = new Set<string>();
  const push = (v: PrintVideo) => { const k = v.kind === "youtube" ? `yt:${v.id}` : `f:${v.url}`; if (!seen.has(k) && out.length < 6) { seen.add(k); out.push(v); } };
  const yt = /(?:youtube(?:-nocookie)?\.com\/(?:embed\/|shorts\/|watch\?(?:[^"'\s<>]*?&)?v=)|youtu\.be\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/g;
  for (let m; (m = yt.exec(h)); ) push({ kind: "youtube", id: m[1] });
  const file = /(?:https:)?\/\/[^\s"'<>()\\]+?\.(?:mp4|webm)(?:\?[^\s"'<>()\\]*)?(?=["'\s<>()\\]|$)/gi;
  let files = 0;
  for (let m; (m = file.exec(h)) && files < 3; ) {
    const u = absUrl(m[0], base);
    if (/^https:\/\//.test(u)) { push({ kind: "file", url: u }); files++; }
  }
  return out;
}

const MATERIALS = ["PLA+", "PLA", "PETG", "ABS", "ASA", "TPU", "Nylon", "PA-CF", "PLA-CF", "PETG-CF", "PC", "HIPS", "PVA", "Resin", "Silk PLA", "Wood PLA"];

export const stripTags = (s: string) => String(s ?? "")
  .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
  .replace(/<br\s*\/?>|<\/(p|li|h[1-6]|div)>/gi, "\n")
  .replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;|&apos;/g, "'")
  .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();

/** Malzemeler: kelime sınırında geçen bilinen filament/reçine adları (tekil). Çıplak "PLA"/"PETG", aynı ailenin
 *  daha özel adı (PLA+, Silk PLA, PETG-CF) da geçiyorsa ayrıca listelenmez. "PC" yalnız büyük harfle (adet "pc" değil). */
export function detectMaterials(text: string): string[] {
  const found = MATERIALS.filter((m) => {
    const esc = m.replace(/[+]/g, "\\+");
    return new RegExp(`(?<![A-Za-z0-9-])${esc}(?![A-Za-z0-9+-])`, m === "PC" ? "" : "i").test(text);
  });
  return found.filter((m) => !((m === "PLA" || m === "PETG") && found.some((o) => o !== m && o.includes(m))));
}

/** "120 x 80 x 45 mm", "12×8×4,5 cm", "Size: 100mm x 50mm x 20mm" → cm. Makul değilse null. */
export function detectDimensions(text: string): PrintDimensions | null {
  const num = "(\\d{1,4}(?:[.,]\\d{1,2})?)";
  const re = new RegExp(`${num}\\s*(mm|cm)?\\s*[x×*]\\s*${num}\\s*(mm|cm)?\\s*[x×*]\\s*${num}\\s*(mm|cm)\\b`, "i");
  const m = re.exec(text);
  if (!m) return null;
  const unit = (m[6] || m[4] || m[2] || "mm").toLowerCase();
  const f = (v: string) => Number(v.replace(",", ".")) / (unit === "mm" ? 10 : 1);
  const [a, b, c] = [f(m[1]), f(m[3]), f(m[5])].map((v) => Math.round(v * 100) / 100);
  if (![a, b, c].every((v) => v > 0 && v <= 300)) return null;
  return { en: a, boy: b, yukseklik: c, unit: "cm" };
}

const uniq = (arr: string[]) => { const seen = new Set<string>(); return arr.filter((x) => { const k = x.toLowerCase(); if (!x || seen.has(k)) return false; seen.add(k); return true; }); };
const absUrl = (u: string, base: string) => { try { return new URL(u, base).toString(); } catch { return ""; } };

/** Derin nesnede ilk eşleşen anahtarın değeri (MakerWorld __NEXT_DATA__ yapısı sık değişir → yola bağlanma). */
function findKey(obj: unknown, keys: string[], depth = 0): unknown {
  if (!obj || typeof obj !== "object" || depth > 7) return undefined;
  const o = obj as Record<string, unknown>;
  for (const k of keys) if (o[k] != null && o[k] !== "") return o[k];
  for (const v of Object.values(o)) { const r = findKey(v, keys, depth + 1); if (r !== undefined) return r; }
  return undefined;
}

/** MakerWorld: props.pageProps.design (title, summary HTML, tags, license, coverUrl, designExtension.design_pictures, designCreator). */
function fromNextData(json: unknown): Partial<PrintPageData> & { licenseRaw?: string } {
  const design = findKey(json, ["design", "model", "print"]) as Record<string, unknown> | undefined;
  if (!design || typeof design !== "object") return {};
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const tags = Array.isArray(design.tags) ? (design.tags as unknown[]).map((t) => (typeof t === "string" ? t : str((t as { name?: unknown })?.name))).filter(Boolean) : [];
  const pics: string[] = [];
  const cover = str(design.coverUrl) || str(design.cover);
  if (cover) pics.push(cover);
  const ext = design.designExtension as { design_pictures?: { url?: string }[] } | undefined;
  for (const p of ext?.design_pictures ?? []) if (p?.url) pics.push(p.url);
  const creator = (design.designCreator ?? design.user ?? design.creator) as { name?: string; handle?: string } | undefined;
  const cats = Array.isArray(design.categories) ? (design.categories as { name?: string }[]).map((c) => c?.name ?? "").filter(Boolean) : [];
  return {
    title: str(design.title) || str(design.name),
    description: stripTags(str(design.summary) || str(design.description)),
    tags, images: pics,
    designer: str(creator?.name) || str(creator?.handle),
    licenseRaw: str(design.license),
    sourceCategory: cats.join(" > "),
  };
}

/** JSON-LD (Product / CreativeWork / 3DModel): ad, açıklama, görsel, lisans, yazar, keywords. */
function fromJsonLd($: cheerio.CheerioAPI): Partial<PrintPageData> & { licenseRaw?: string } {
  const out: Partial<PrintPageData> & { licenseRaw?: string } = {};
  $('script[type="application/ld+json"]').each((_, el) => {
    let data: unknown;
    try { data = JSON.parse($(el).text()); } catch { return; }
    const items = (Array.isArray(data) ? data : [data]).flatMap((d) => (d && typeof d === "object" && Array.isArray((d as { "@graph"?: unknown[] })["@graph"]) ? (d as { "@graph": unknown[] })["@graph"] : [d]));
    for (const it of items) {
      if (!it || typeof it !== "object") continue;
      const o = it as Record<string, unknown>;
      const type = String(o["@type"] ?? "");
      if (!/product|creativework|3dmodel|thing|article/i.test(type)) continue;
      if (!out.title && typeof o.name === "string") out.title = o.name;
      if (!out.description && typeof o.description === "string") out.description = stripTags(o.description);
      if (!out.licenseRaw && typeof o.license === "string") out.licenseRaw = o.license;
      const img = o.image;
      const imgs = (Array.isArray(img) ? img : [img]).map((x) => (typeof x === "string" ? x : (x as { url?: string })?.url ?? "")).filter(Boolean);
      if (imgs.length) out.images = [...(out.images ?? []), ...imgs];
      const author = (Array.isArray(o.author) ? o.author[0] : o.author) as { name?: string } | string | undefined;
      if (!out.designer && author) out.designer = typeof author === "string" ? author : author.name ?? "";
      if (!out.tags && typeof o.keywords === "string") out.tags = o.keywords.split(",").map((s) => s.trim()).filter(Boolean);
      if (!out.tags && Array.isArray(o.keywords)) out.tags = (o.keywords as unknown[]).map(String);
    }
  });
  return out;
}

/** Sayfa metninde lisans ifadesi (Printables/Cults/Thingiverse lisans kutusu, CC bağlantısı). */
function licenseFromPage($: cheerio.CheerioAPI, text: string): string {
  const ccLink = $('a[href*="creativecommons.org/licenses"], a[href*="creativecommons.org/publicdomain"], a[rel="license"]').first();
  if (ccLink.length) {
    const href = ccLink.attr("href") ?? "";
    const m = /licenses\/([a-z-]+)\/(\d\.\d)/i.exec(href);
    if (m) return `CC ${m[1].toUpperCase()} ${m[2]}`;
    if (/publicdomain/.test(href)) return "CC0";
    const t = ccLink.text().trim();
    if (t) return t;
  }
  const patterns = [
    /standard digital file license/i,
    /creative commons\s*[-–—:]\s*(?:attribution|public domain)[a-z\s\-–—]*/i,
    /\bCC[\s-]?BY(?:[\s-](?:NC|SA|ND)){0,3}(?:\s+\d\.\d)?/,
    /\bCC0\b|public domain/i,
    /cults\s*[-–—]\s*(?:private|commercial)[a-z\s]*/i,
    /commercial use (?:license|allowed|permitted)/i,
    /GNU (?:Lesser )?General Public License|\bGPL\b/,
  ];
  for (const re of patterns) { const m = re.exec(text); if (m) return m[0].trim().slice(0, 120); }
  return "";
}

/** Model sayfası HTML'i → veri. Başlık bulunamazsa title boş döner (çağıran "okunamadı" der). */
export function parsePrintPage(html: string, url: string): PrintPageData {
  const $ = cheerio.load(html);
  const videos = detectVideos(html, url);
  const meta = (sel: string) => ($(sel).attr("content") ?? "").trim();

  let nd: ReturnType<typeof fromNextData> = {};
  const nextRaw = $("script#__NEXT_DATA__").text();
  if (nextRaw) {
    try {
      const json = JSON.parse(nextRaw);
      // Yer imi canlı DOM'u gönderir: kullanıcı sitede sayfa yenilemeden başka modele geçtiyse __NEXT_DATA__ İLK modelde kalır
      // → model numarası adresle uyuşmuyorsa gömülü veri yok sayılır (DOM/meta kullanılır).
      const want = detectPrintSource(url)?.id ?? null;
      const d = findKey(json, ["design", "model", "print"]) as { id?: unknown } | undefined;
      const have = d && typeof d === "object" && d.id != null ? String(d.id) : null;
      if (!(want && have && want !== have)) nd = fromNextData(json);
    } catch { /* bozuk JSON → diğer kaynaklar */ }
  }
  const ld = fromJsonLd($);

  const ogTitle = meta('meta[property="og:title"]') || $("title").first().text().trim();
  const title = (nd.title || ld.title || ogTitle)
    .replace(/\s*[|–—-]\s*(MakerWorld|Printables(\.com)?|Thingiverse|Cults|MyMiniFactory)[^|]*$/i, "")
    .replace(/^(Free\s+)?(3D|STL)\s+(file|model)\s+/i, "")
    .replace(/\s+/g, " ").trim().slice(0, 200);

  // Sayfa metni: Printables/Cults açıklaması gövdede; ölçü/malzeme/lisans araması için.
  $("script, style, noscript, svg, nav, footer, header").remove();
  const bodyText = stripTags($("main").html() ?? $("body").html() ?? "").slice(0, 40_000);

  const description = (nd.description || ld.description || meta('meta[property="og:description"]') || meta('meta[name="description"]')).slice(0, 4000);
  const metaKw = meta('meta[name="keywords"]').split(",").map((s) => s.trim()).filter(Boolean);
  const tags = uniq([...(nd.tags ?? []), ...(ld.tags ?? []), ...metaKw].map((t) => String(t).replace(/^#/, "").trim()).filter((t) => t.length > 1 && t.length <= 40)).slice(0, 25);
  const images = uniq([...(nd.images ?? []), ...(ld.images ?? []), meta('meta[property="og:image"]'), meta('meta[name="twitter:image"]')]
    .filter(Boolean).map((u) => absUrl(u, url)).filter((u) => /^https:\/\//.test(u))).slice(0, 16);
  const designer = (nd.designer || ld.designer || meta('meta[name="author"]')).trim().slice(0, 80);
  const licenseRaw = nd.licenseRaw || ld.licenseRaw || licenseFromPage($, bodyText);
  const facts = `${description}\n${bodyText}`;

  return {
    title, description, tags, images, videos, designer,
    license: classifyLicense(licenseRaw),
    materials: detectMaterials(facts),
    dimensions: detectDimensions(facts),
    sourceCategory: nd.sourceCategory ?? "",
  };
}
