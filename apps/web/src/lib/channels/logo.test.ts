import { expect, it } from "vitest";
import sharp from "sharp";
import { normalizeChannelLogo } from "./logo";
it("büyük raster logoyu sabit PNG çerçeveye hazırlar", async () => {
  const source = await sharp({ create: { width: 900, height: 300, channels: 4, background: '#ff0000' } }).png().toBuffer();
  const result = await normalizeChannelLogo(source);
  expect(await sharp(result).metadata()).toMatchObject({ format: "png", width: 480, height: 120 });
});
it("SVG, bozuk dosya ve boyut sınırı dışındaki yüklemeyi reddeder", async () => {
  await expect(normalizeChannelLogo(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'))).rejects.toThrow();
  await expect(normalizeChannelLogo(Buffer.from('not image'))).rejects.toThrow();
  await expect(normalizeChannelLogo(new Uint8Array(2 * 1024 * 1024 + 1))).rejects.toThrow('2 MB');
});
