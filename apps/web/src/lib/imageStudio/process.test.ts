import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { standardizeImage, borderWhiteRatio, backgroundIsWhite, sanitizeStudio, proportionalScale, StudioSkip, DEFAULT_STUDIO } from "./process";

/** w×h beyaz zeminde (ox,oy) konumunda pw×ph kırmızı "ürün". */
async function fixture(w: number, h: number, pw: number, ph: number, ox: number, oy: number, bg = { r: 255, g: 255, b: 255 }) {
  const product = await sharp({ create: { width: pw, height: ph, channels: 3, background: { r: 200, g: 20, b: 20 } } }).png().toBuffer();
  return sharp({ create: { width: w, height: h, channels: 3, background: bg } }).composite([{ input: product, left: ox, top: oy }]).jpeg({ quality: 92 }).toBuffer();
}
/** Çıktıdaki kırmızı ürünün sınır kutusu. */
async function bbox(buf: Buffer) {
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    const i = (y * info.width + x) * info.channels;
    if (data[i] > 150 && data[i + 1] < 90) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1, W: info.width, H: info.height };
}

describe("Görsel Stüdyosu motoru", () => {
  it("kesin piksel + eşit doluluk: farklı boyuttaki ürünler aynı uzun-kenar doluluğuna oturur, ortalanır", async () => {
    const a = await standardizeImage(await fixture(1200, 900, 300, 600, 100, 50), DEFAULT_STUDIO);
    const b = await standardizeImage(await fixture(800, 800, 500, 200, 250, 500), DEFAULT_STUDIO);
    expect(await sharp(a.data).metadata()).toMatchObject({ width: 1000, height: 1000, format: "webp" });
    const ba = await bbox(a.data), bb = await bbox(b.data);
    expect(Math.abs(ba.h - 850)).toBeLessThanOrEqual(4);  // dikey ürün: yükseklik %85
    expect(Math.abs(bb.w - 850)).toBeLessThanOrEqual(4);  // yatay ürün: genişlik %85
    expect(Math.abs((ba.x0 + ba.x1) / 2 - 500)).toBeLessThanOrEqual(3);
    expect(Math.abs((bb.y0 + bb.y1) / 2 - 500)).toBeLessThanOrEqual(3);
    expect(a.backgroundRemoved).toBe(false);
  });
  it("alt hiza: tüm ürünlerin tabanı aynı çizgide; jpeg ve özel ölçü", async () => {
    const s = sanitizeStudio({ width: 800, height: 600, align: "bottom", format: "jpeg", fill: 0.8 });
    const r1 = await bbox((await standardizeImage(await fixture(500, 500, 100, 300, 10, 10), s)).data);
    const r2 = await bbox((await standardizeImage(await fixture(500, 500, 400, 100, 50, 300), s)).data);
    expect(r1.W).toBe(800); expect(r1.H).toBe(600);
    expect(Math.abs(r1.y1 - r2.y1)).toBeLessThanOrEqual(3);
    expect(Math.abs(r1.y1 - (600 - 60 - 1))).toBeLessThanOrEqual(3);
  });
  it("beyaz olmayan zemin: arka plan silme yoksa atlanır, varsa çağrılır", async () => {
    const grey = await fixture(600, 600, 200, 200, 200, 200, { r: 90, g: 120, b: 200 });
    expect(await borderWhiteRatio(grey)).toBeLessThan(0.1);
    await expect(standardizeImage(grey, DEFAULT_STUDIO)).rejects.toBeInstanceOf(StudioSkip);
    let called = 0;
    const r = await standardizeImage(grey, DEFAULT_STUDIO, { removeBg: async () => { called++; return fixture(600, 600, 200, 200, 200, 200); } });
    expect(called).toBe(1); expect(r.backgroundRemoved).toBe(true);
  });
  it("uzun ürün üst-alt kenara değse de (sağ-sol beyaz) beyaz zemin sayılır", async () => {
    const tall = await fixture(500, 700, 440, 700, 30, 0); // dikey ürün: üst+alt tamamen ürün, yanlarda ince beyaz pay
    expect(await borderWhiteRatio(tall)).toBeLessThan(0.6);
    expect(await backgroundIsWhite(tall)).toBe(true);
    const r = await bbox((await standardizeImage(tall, DEFAULT_STUDIO)).data);
    expect(Math.abs(r.h - 850)).toBeLessThanOrEqual(4);
  });
  it("orantılı mod: küçük ürün gruptaki en büyüğe oranla küçük kalır", async () => {
    const s = sanitizeStudio({ mode: "proportional" });
    const half = await bbox((await standardizeImage(await fixture(600, 600, 300, 300, 100, 100), s, { scale: proportionalScale({ en: 21, boy: 30 }, 60) })).data);
    expect(Math.abs(half.w - 425)).toBeLessThanOrEqual(6); // 0.85 × 0.5
    expect(proportionalScale({ en: null }, 60)).toBe(1);
  });
  it("ayar temizleme ve boş görsel", async () => {
    expect(sanitizeStudio({ width: 99999, fill: 5, quality: 1, align: "x" as never })).toMatchObject({ width: 4000, fill: 0.98, quality: 40, align: "center" });
    const blank = await sharp({ create: { width: 300, height: 300, channels: 3, background: { r: 255, g: 255, b: 255 } } }).png().toBuffer();
    await expect(standardizeImage(blank, DEFAULT_STUDIO)).rejects.toBeInstanceOf(StudioSkip);
  });
});

describe("netleştirme", () => {
  it("hızlı iyileştir ölçüyü korur, beyaz zemini bozmaz; ayar temizlenir", async () => {
    const { localEnhance } = await import("./io");
    const src = await fixture(600, 600, 300, 300, 150, 150);
    const out = await localEnhance(src);
    const m = await sharp(out).metadata();
    expect([m.width, m.height]).toEqual([600, 600]);
    const corner = await sharp(out).extract({ left: 0, top: 0, width: 10, height: 10 }).raw().toBuffer();
    expect(Math.min(...corner)).toBeGreaterThanOrEqual(250);
    expect(sanitizeStudio({ enhance: "x" as never }).enhance).toBe("none");
    expect(sanitizeStudio({ enhance: "esrgan" }).enhance).toBe("esrgan");
  });
});
