// Görsel Stüdyosu — AI'sız standartlaştırma motoru (worker-safe: yalnız göreli import + node/sharp).
// Ana görsel standardı: ürün kenarlarından kırpılır, saf beyaz zemine kesin piksel ölçüsünde, kategori genelinde
// aynı doluluk/hizada yerleştirilir ve sıkıştırılır. Zemin beyaz değilse (ör. renkli fon) arka plan silme gerekir
// (fal.ai) — o adım dışarıdan `removeBg` olarak verilir; yoksa görsel "zemin beyaz değil" diye atlanır.
import sharp from "sharp";

import { clamp, sanitizeStudio, type StudioSettings } from "./settings";
export { DEFAULT_STUDIO, sanitizeStudio, type StudioSettings, type StudioAlign, type StudioFormat, type StudioMode } from "./settings";

const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };
const DECODE = { limitInputPixels: 50_000_000, animated: false } as const;

/** Zemin beyaz mı? Kenar halkasının çoğu beyazsa YA DA en az iki kenar (ör. uzun ürünün sağı-solu) büyük ölçüde
 *  beyazsa evet. Renkli fonda dört kenar da renkli olur → hayır (arka plan silme gerekir). */
export async function backgroundIsWhite(buf: Buffer): Promise<boolean> {
  const { ring, sides } = await borderStats(buf);
  return ring >= 0.6 || sides.filter((x) => x >= 0.8).length >= 2;
}

/** Kenar halkasının ne kadarı (neredeyse) beyaz? 0–1. Saydam pikseller beyaz sayılır (beyaza düzleştirilir). */
export async function borderWhiteRatio(buf: Buffer): Promise<number> {
  return (await borderStats(buf)).ring;
}

async function borderStats(buf: Buffer): Promise<{ ring: number; sides: number[] }> {
  const img = sharp(buf, DECODE).rotate().flatten({ background: WHITE }).resize(200, 200, { fit: "fill" });
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  const ring = 3; // 200px içinde ~%1,5 dış kenar (sıkı kırpılmış tedarikçi görsellerinde ürün %2'den başlayabilir)
  let white = 0, total = 0;
  const sw = [0, 0, 0, 0], st = [0, 0, 0, 0]; // üst, sağ, alt, sol (köşeler iki kenara da sayılır)
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (x >= ring && x < info.width - ring && y >= ring && y < info.height - ring) continue;
      const i = (y * info.width + x) * info.channels;
      const w = data[i] >= 240 && data[i + 1] >= 240 && data[i + 2] >= 240 ? 1 : 0;
      total++; white += w;
      const hit = [y < ring, x >= info.width - ring, y >= info.height - ring, x < ring];
      hit.forEach((h, k) => { if (h) { st[k]++; sw[k] += w; } });
    }
  }
  return { ring: total ? white / total : 0, sides: st.map((n, k) => (n ? sw[k] / n : 0)) };
}

export interface StudioResult {
  data: Buffer; contentType: string; ext: "webp" | "jpg";
  width: number; height: number; bytesIn: number; bytesOut: number;
  /** Ürünün kaynakta kapladığı (kırpılmış) boyut — büyütme oranı yüksekse kalite uyarısı. */
  productPx: { width: number; height: number }; upscale: number;
  backgroundRemoved: boolean;
}

export class StudioSkip extends Error {
  constructor(public code: "not_white" | "empty" | "bad_image", message: string) { super(message); }
}

/**
 * Tek görseli standartlaştırır.
 * @param scale proportional modda ürünün kategoriye göre göreli büyüklüğü (0.2–1); fill modunda yok sayılır.
 * @param removeBg zemin beyaz değilse çağrılır; saydam/beyaz zeminli görsel döndürmeli.
 */
export async function standardizeImage(
  input: Buffer, settings: StudioSettings,
  opts: { scale?: number; removeBg?: (buf: Buffer) => Promise<Buffer> } = {},
): Promise<StudioResult> {
  const s = sanitizeStudio(settings);
  let meta: sharp.Metadata;
  try { meta = await sharp(input, DECODE).metadata(); } catch { throw new StudioSkip("bad_image", "Görsel okunamadı."); }
  if (!meta.width || !meta.height || !["jpeg", "png", "webp", "gif", "avif", "tiff"].includes(meta.format ?? "")) throw new StudioSkip("bad_image", "Desteklenmeyen görsel biçimi.");

  let src = input, backgroundRemoved = false;
  // Ürün kenara değebilir (sıkı kırpılmış/uzun ürün) — kenar bazlı karar.
  if (!(await backgroundIsWhite(src))) {
    if (!s.removeBackground || !opts.removeBg) throw new StudioSkip("not_white", "Zemin beyaz değil — arka plan silme gerekli (fal.ai anahtarı ve 'Arka planı sil' seçeneği).");
    src = await opts.removeBg(src);
    backgroundRemoved = true;
  }

  // Beyaza düzleştir → beyaz kenarları kırp (eşik: JPEG gürültüsü/hafif gölge toleransı).
  const flat = await sharp(src, DECODE).rotate().flatten({ background: WHITE }).toBuffer();
  // Tamamen (neredeyse) beyaz görsel: trim hata vermeden aynen döner → istatistikle yakala.
  const st = await sharp(flat).stats();
  if (st.channels.slice(0, 3).every((c) => c.min >= 235)) throw new StudioSkip("empty", "Görselde ürün bulunamadı (tamamen beyaz).");
  let trimmed: { data: Buffer; info: sharp.OutputInfo };
  try {
    trimmed = await sharp(flat).trim({ background: "#ffffff", threshold: 18 }).toBuffer({ resolveWithObject: true });
  } catch { throw new StudioSkip("empty", "Görselde ürün bulunamadı (tamamen beyaz)."); }
  const pw = trimmed.info.width, ph = trimmed.info.height;
  if (pw < 8 || ph < 8) throw new StudioSkip("empty", "Görselde ürün bulunamadı.");

  const scale = s.mode === "proportional" ? clamp(opts.scale ?? 1, 0.2, 1) : 1;
  const boxW = Math.max(1, Math.round(s.width * s.fill * scale));
  const boxH = Math.max(1, Math.round(s.height * s.fill * scale));
  const k = Math.min(boxW / pw, boxH / ph);
  const tw = Math.max(1, Math.round(pw * k)), th = Math.max(1, Math.round(ph * k));
  const product = await sharp(trimmed.data).resize(tw, th, { fit: "fill", kernel: "lanczos3" }).toBuffer();

  const left = Math.round((s.width - tw) / 2);
  // Alt hiza: ürün tabanı, doluluk boşluğunun alt yarısı kadar yukarıda (tüm ürünler aynı "zeminde" durur).
  const bottomGap = Math.round((s.height - s.height * s.fill) / 2);
  const top = s.align === "bottom" ? Math.max(0, s.height - bottomGap - th) : Math.round((s.height - th) / 2);

  const canvas = sharp({ create: { width: s.width, height: s.height, channels: 3, background: WHITE } })
    .composite([{ input: product, left, top }]);
  const out = s.format === "jpeg"
    ? await canvas.jpeg({ quality: s.quality, mozjpeg: true, chromaSubsampling: "4:4:4" }).toBuffer()
    : await canvas.webp({ quality: s.quality, effort: 5, smartSubsample: true }).toBuffer();

  return {
    data: out, contentType: s.format === "jpeg" ? "image/jpeg" : "image/webp", ext: s.format === "jpeg" ? "jpg" : "webp",
    width: s.width, height: s.height, bytesIn: input.length, bytesOut: out.length,
    productPx: { width: pw, height: ph }, upscale: Number(k.toFixed(2)), backgroundRemoved,
  };
}

/** Gerçek ölçü modu: ürünün en büyük kenarı / gruptaki en büyük kenar (ölçü yoksa 1). */
export function proportionalScale(dims: { en?: string | number | null; boy?: string | number | null; yukseklik?: string | number | null }, groupMax: number): number {
  const m = Math.max(Number(dims.en) || 0, Number(dims.boy) || 0, Number(dims.yukseklik) || 0);
  if (!(m > 0) || !(groupMax > 0)) return 1;
  return clamp(m / groupMax, 0.2, 1);
}

/** Sahne (alternatif) görseli: kesin piksel ölçüsüne kırparak doldurur (cover, odak ortada) + sıkıştırır. */
export async function fitExact(input: Buffer, settings: StudioSettings): Promise<StudioResult> {
  const s = sanitizeStudio(settings);
  const img = sharp(input, DECODE).rotate().flatten({ background: WHITE }).resize(s.width, s.height, { fit: "cover", position: "attention" });
  const out = s.format === "jpeg" ? await img.jpeg({ quality: s.quality, mozjpeg: true }).toBuffer() : await img.webp({ quality: s.quality, effort: 5 }).toBuffer();
  const m = await sharp(input).metadata();
  return {
    data: out, contentType: s.format === "jpeg" ? "image/jpeg" : "image/webp", ext: s.format === "jpeg" ? "jpg" : "webp",
    width: s.width, height: s.height, bytesIn: input.length, bytesOut: out.length,
    productPx: { width: m.width ?? 0, height: m.height ?? 0 }, upscale: Number((Math.max(s.width / (m.width || s.width), s.height / (m.height || s.height))).toFixed(2)), backgroundRemoved: false,
  };
}

/** Kategori karşılaştırma önizlemesi: ürünü beyaz kenarlarından kırpıp küçük bir WebP verir (tarayıcı, doluluk/hizayı
 *  motorla AYNI kuralla — uzun kenar = doluluk × tuval — anında yerleştirir). Zemin beyaz değilse kırpılmaz. */
export async function trimmedPreview(input: Buffer, max = 360): Promise<{ data: Buffer; width: number; height: number; white: boolean }> {
  const white = await backgroundIsWhite(input);
  const flat = await sharp(input, DECODE).rotate().flatten({ background: WHITE }).toBuffer();
  let base = flat;
  if (white) { try { base = await sharp(flat).trim({ background: "#ffffff", threshold: 18 }).toBuffer(); } catch { /* boş */ } }
  const { data, info } = await sharp(base).resize(max, max, { fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, white };
}

/** Kategori karşılaştırmasında komşu ürün: görsel OLDUĞU GİBİ (sitede göründüğü hâl) + ürünün kare kartta kapladığı
 *  mevcut doluluk (uzun kenar / görselin uzun kenarı; motorun "fill" ölçüsüyle aynı). Zemin beyaz değilse doluluk ölçülemez. */
export async function peerPreview(input: Buffer, max = 360): Promise<{ data: Buffer; width: number; height: number; white: boolean; fill: number | null }> {
  const white = await backgroundIsWhite(input);
  const flat = await sharp(input, DECODE).rotate().flatten({ background: WHITE }).toBuffer();
  const meta = await sharp(flat).metadata();
  let fill: number | null = null;
  if (white && meta.width && meta.height) {
    try {
      const t = await sharp(flat).trim({ background: "#ffffff", threshold: 18 }).toBuffer({ resolveWithObject: true });
      fill = Math.min(1, Math.max(t.info.width, t.info.height) / Math.max(meta.width, meta.height));
    } catch { /* boş */ }
  }
  const { data, info } = await sharp(flat).resize(max, max, { fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, white, fill };
}
