import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { dimensionImage, specImage, detectDimensions, detectSpecs } from "./overlay";
import { DEFAULT_STUDIO } from "./settings";

const product = async () => sharp({ create: { width: 600, height: 800, channels: 3, background: { r: 255, g: 255, b: 255 } } })
  .composite([{ input: await sharp({ create: { width: 340, height: 500, channels: 3, background: { r: 230, g: 190, b: 20 } } }).png().toBuffer(), left: 130, top: 150 }]).png().toBuffer();
/** Koyu (mürekkep) piksel sayısı — çizgi/yazı gerçekten çizildi mi. */
async function inkPixels(buf: Buffer) {
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  let n = 0; for (let i = 0; i < data.length; i += info.channels) if (data[i] < 80 && data[i + 1] < 80 && data[i + 2] < 80) n++;
  return n;
}

describe("ölçü ve özellik görselleri", () => {
  it("ölçü görseli: kesin px, çizgiler + etiketler çizilir", async () => {
    const r = await dimensionImage(await product(), { ...DEFAULT_STUDIO, width: 1000, height: 1000 }, { width: 17, height: 25, unit: "cm" });
    expect(await sharp(r.data).metadata()).toMatchObject({ width: 1000, height: 1000 });
    expect(await inkPixels(r.data)).toBeGreaterThan(2000);
  });
  it("özellik etiketi: koyu kart + yazı; boş bilgi reddedilir", async () => {
    const r = await specImage(await product(), DEFAULT_STUDIO, ["80 g/m²", "A4"]);
    expect(await sharp(r.data).metadata()).toMatchObject({ width: 1000, height: 1000 });
    expect(await inkPixels(r.data)).toBeGreaterThan(5000);
    await expect(specImage(await product(), DEFAULT_STUDIO, ["  "])).rejects.toThrow();
  });
  it("addan/karttan ölçü ve özellik algılama", () => {
    expect(detectDimensions("Kraf Laminasyon Filmi 65x95 MM 125 Mic.", {})).toMatchObject({ width: 65, height: 95, unit: "mm" });
    expect(detectDimensions("Torba Zarf 17 x 25 cm", {})).toMatchObject({ width: 17, height: 25, unit: "cm" });
    expect(detectDimensions("Zarf", { en: "17", boy: "25", yukseklik: null })).toMatchObject({ width: 17, height: 25, unit: "cm" });
    expect(detectDimensions("Panther Para Kontrol Cihazı", {})).toBeNull();
    expect(detectSpecs("Copier Bond A4 Fotokopi Kağıdı 80 gr/m2 500 lü")).toEqual(["80 g/m²"]);
    expect(detectSpecs("Laminasyon Filmi 125 Mic. 100 LÜ")).toEqual(["125 mikron"]);
    expect(detectSpecs("Sıvı Sabun 500 ml", "0.55")).toEqual(["500 ml", "Ağırlık 550 g"]);
  });
});
