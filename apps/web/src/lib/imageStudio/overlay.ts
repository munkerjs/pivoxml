// Görsel Stüdyosu — AI'sız bilgi görselleri (worker-safe). Ölçü ve özellik (gramaj/ağırlık/kalınlık) görselleri
// KODLA çizilir: üretken modeller sayı/çizgiyi bozar; burada değerler birebir doğru, maliyet sıfır.
// Font: repo'daki HK Grotesk Bold (OFL) — prod container'da sistem fontu yok, sharp'a dosya yolu verilir.
import path from "node:path";
import sharp from "sharp";
import { sanitizeStudio, type StudioSettings } from "./settings";
import type { StudioResult } from "./process";

const FONT = path.join(process.cwd(), "public", "fonts", "hkgrotesk-bold.ttf");
const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };
const DECODE = { limitInputPixels: 50_000_000, animated: false } as const;
const INK = "#1f2328";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** "m2"/"m²" → üst simge (fontta ² glifi yok). */
const markup = (s: string) => esc(s).replace(/m(?:2|²)(?![0-9])/g, "m<sup>2</sup>");

async function textImage(text: string, px: number, color = INK): Promise<{ data: Buffer; width: number; height: number }> {
  const { data, info } = await sharp({ text: { text: `<span foreground="${color}">${markup(text)}</span>`, font: `HK Grotesk Bold ${Math.max(8, Math.round(px))}`, fontfile: FONT, rgba: true, dpi: 72 } })
    .png().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** Beyaz zeminli ürünü kenarlarından kırpar (beyaz değilse olduğu gibi). */
async function cropProduct(input: Buffer): Promise<Buffer> {
  const flat = await sharp(input, DECODE).rotate().flatten({ background: WHITE }).toBuffer();
  try { return await sharp(flat).trim({ background: "#ffffff", threshold: 18 }).toBuffer(); } catch { return flat; }
}

async function encode(img: sharp.Sharp, s: StudioSettings, bytesIn: number, pw: number, ph: number): Promise<StudioResult> {
  const out = s.format === "jpeg" ? await img.jpeg({ quality: s.quality, mozjpeg: true }).toBuffer() : await img.webp({ quality: s.quality, effort: 5 }).toBuffer();
  return { data: out, contentType: s.format === "jpeg" ? "image/jpeg" : "image/webp", ext: s.format === "jpeg" ? "jpg" : "webp", width: s.width, height: s.height, bytesIn, bytesOut: out.length, productPx: { width: pw, height: ph }, upscale: 1, backgroundRemoved: false };
}

export interface Dimensions { width?: number | null; height?: number | null; depth?: number | null; unit: "cm" | "mm" }
const fmt = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 1 });

/** Ölçü görseli: ürün + solda yükseklik, altta genişlik oku/etiketi (+ derinlik sağ altta). */
export async function dimensionImage(input: Buffer, settings: StudioSettings, d: Dimensions): Promise<StudioResult> {
  const s = sanitizeStudio(settings);
  const W = s.width, H = s.height, u = Math.min(W, H);
  const hasH = !!(d.height && d.height > 0), hasW = !!(d.width && d.width > 0);
  const left = hasH ? Math.round(u * 0.17) : Math.round(u * 0.07), bottom = hasW ? Math.round(u * 0.17) : Math.round(u * 0.07);
  const top = Math.round(u * 0.07), right = Math.round(u * 0.07);
  const prod = await cropProduct(input);
  const pm = await sharp(prod).metadata();
  const boxW = W - left - right, boxH = H - top - bottom;
  const k = Math.min(boxW / (pm.width || 1), boxH / (pm.height || 1));
  const tw = Math.max(1, Math.round((pm.width || 1) * k)), th = Math.max(1, Math.round((pm.height || 1) * k));
  const px = left + Math.round((boxW - tw) / 2), py = top + Math.round((boxH - th) / 2);
  const productImg = await sharp(prod).resize(tw, th, { fit: "fill" }).toBuffer();

  const sw = Math.max(2, Math.round(u / 320)), tick = Math.round(u * 0.022), gap = Math.round(u * 0.035);
  const lines: string[] = [];
  const comps: sharp.OverlayOptions[] = [{ input: productImg, left: px, top: py }];
  const fontPx = Math.round(u * 0.052);
  if (hasH) {
    const x = px - gap;
    lines.push(`<line x1="${x}" y1="${py}" x2="${x}" y2="${py + th}"/>`, `<line x1="${x - tick}" y1="${py}" x2="${x + tick}" y2="${py}"/>`, `<line x1="${x - tick}" y1="${py + th}" x2="${x + tick}" y2="${py + th}"/>`);
    const t = await textImage(`${fmt(d.height!)} ${d.unit}`, fontPx);
    const rot = await sharp(t.data).rotate(270, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).toBuffer({ resolveWithObject: true });
    comps.push({ input: rot.data, left: Math.max(0, x - tick - Math.round(u * 0.015) - rot.info.width), top: Math.round(py + th / 2 - rot.info.height / 2) });
  }
  if (hasW) {
    const y = py + th + gap;
    lines.push(`<line x1="${px}" y1="${y}" x2="${px + tw}" y2="${y}"/>`, `<line x1="${px}" y1="${y - tick}" x2="${px}" y2="${y + tick}"/>`, `<line x1="${px + tw}" y1="${y - tick}" x2="${px + tw}" y2="${y + tick}"/>`);
    const t = await textImage(`${fmt(d.width!)} ${d.unit}`, fontPx);
    comps.push({ input: t.data, left: Math.round(px + tw / 2 - t.width / 2), top: Math.min(H - t.height, y + tick + Math.round(u * 0.012)) });
  }
  if (d.depth && d.depth > 0) {
    const t = await textImage(`Derinlik ${fmt(d.depth)} ${d.unit}`, Math.round(fontPx * 0.62), "#57606a");
    comps.push({ input: t.data, left: Math.max(0, W - right - t.width), top: Math.max(0, H - Math.round(u * 0.05) - t.height) });
  }
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><g stroke="${INK}" stroke-width="${sw}" stroke-linecap="round">${lines.join("")}</g></svg>`);
  const img = sharp({ create: { width: W, height: H, channels: 3, background: WHITE } }).composite([{ input: svg, left: 0, top: 0 }, ...comps]);
  return encode(img, s, input.length, pm.width ?? 0, pm.height ?? 0);
}

/** Özellik etiketi: ürün (biraz küçük) + köşede bilgi kartı ("80 g/m²", "125 mikron", "Ağırlık 1,2 kg"…). */
export async function specImage(input: Buffer, settings: StudioSettings, specs: string[]): Promise<StudioResult> {
  const s = sanitizeStudio(settings);
  const W = s.width, H = s.height, u = Math.min(W, H);
  const lines = specs.map((x) => x.trim()).filter(Boolean).slice(0, 4);
  if (!lines.length) throw new Error("Özellik etiketi için en az bir bilgi girin (ör. 80 g/m²).");
  const prod = await cropProduct(input);
  const pm = await sharp(prod).metadata();
  const fill = 0.64;
  const k = Math.min((W * fill) / (pm.width || 1), (H * fill) / (pm.height || 1));
  const tw = Math.max(1, Math.round((pm.width || 1) * k)), th = Math.max(1, Math.round((pm.height || 1) * k));
  const productImg = await sharp(prod).resize(tw, th, { fit: "fill" }).toBuffer();
  // Kart: sağ üstte, büyük ilk satır + küçük diğerleri.
  const pad = Math.round(u * 0.03), gapL = Math.round(u * 0.012);
  const texts = await Promise.all(lines.map((t, i) => textImage(t, i === 0 ? u * 0.062 : u * 0.04, i === 0 ? "#ffffff" : "#e6edf3")));
  const cw = Math.max(...texts.map((t) => t.width)) + pad * 2;
  const ch = texts.reduce((a, t) => a + t.height, 0) + gapL * (texts.length - 1) + pad * 2;
  const cx = W - cw - Math.round(u * 0.05), cy = Math.round(u * 0.05);
  const card = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}"><rect width="${cw}" height="${ch}" rx="${Math.round(u * 0.025)}" fill="${INK}"/></svg>`);
  const comps: sharp.OverlayOptions[] = [
    { input: productImg, left: Math.max(0, Math.round((W - tw) / 2) - Math.round(u * 0.07)), top: Math.min(H - th, Math.round((H - th) / 2) + Math.round(u * 0.07)) },
    { input: card, left: cx, top: cy },
  ];
  let y = cy + pad;
  for (const t of texts) { comps.push({ input: t.data, left: cx + pad, top: y }); y += t.height + gapL; }
  const img = sharp({ create: { width: W, height: H, channels: 3, background: WHITE } }).composite(comps);
  return encode(img, s, input.length, pm.width ?? 0, pm.height ?? 0);
}

/** Ürün adı + karttan ölçü: "17x25 cm", "65x95 MM", "A4 (21x29,7)"; yoksa en/boy/yükseklik (cm). */
export function detectDimensions(name: string, card: { en?: string | number | null; boy?: string | number | null; yukseklik?: string | number | null }): Dimensions | null {
  const m = /(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)(?:\s*[x×*]\s*(\d+(?:[.,]\d+)?))?\s*(cm|mm)?/i.exec(name ?? "");
  const num = (v: unknown) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) && n > 0 ? n : null; };
  if (m) return { width: num(m[1]), height: num(m[2]), depth: num(m[3]), unit: (m[4] ?? "").toLowerCase() === "cm" ? "cm" : "mm" };
  const en = num(card.en), boy = num(card.boy), y = num(card.yukseklik);
  if (en || boy) return { width: en, height: boy, depth: y, unit: "cm" };
  return null;
}

/** Ürün adı + karttan özellik etiketleri: gramaj (g/m²), kalınlık (mikron), ağırlık, hacim. */
export function detectSpecs(name: string, weightKg?: string | number | null): string[] {
  const s = name ?? "";
  const out: string[] = [];
  const gsm = /(\d{2,3})\s*(?:gr|g)\s*(?:\/\s*)?m\s*(?:2|²)/i.exec(s) ?? /(\d{2,3})\s*(?:gr|g)(?![a-zçğıöşü])/i.exec(s);
  if (gsm) out.push(/m\s*(?:2|²)/i.test(gsm[0]) ? `${gsm[1]} g/m²` : `${gsm[1]} gr`);
  const mic = /(\d{2,3})\s*(?:mic(?:ron)?|mikron|µm)\.?/i.exec(s);
  if (mic) out.push(`${mic[1]} mikron`);
  const vol = /(\d+(?:[.,]\d+)?)\s*(ml|lt|litre|l)(?![a-zçğıöşü])/i.exec(s);
  if (vol) out.push(`${vol[1]} ${vol[2].toLowerCase() === "l" ? "lt" : vol[2].toLowerCase()}`);
  const w = Number(String(weightKg ?? "").replace(",", "."));
  if (!gsm && Number.isFinite(w) && w > 0) out.push(w < 1 ? `Ağırlık ${Math.round(w * 1000)} g` : `Ağırlık ${w.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} kg`);
  return out;
}
