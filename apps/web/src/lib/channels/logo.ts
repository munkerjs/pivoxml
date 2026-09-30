import sharp from "sharp";
/** Raster-only decode + re-encode: istemci uzantısı/MIME tek başına güvenilir değil. */
export async function normalizeChannelLogo(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > 2 * 1024 * 1024) throw new Error("Logo en fazla 2 MB olmalı.");
  const image = sharp(bytes, { limitInputPixels: 16_000_000, animated: false });
  const meta = await image.metadata();
  if (!["png", "jpeg", "webp"].includes(meta.format ?? "")) throw new Error("PNG, JPG veya WebP logo yükleyin.");
  return image.rotate().trim().resize(480, 120, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 0 }, withoutEnlargement: true }).png().toBuffer();
}
