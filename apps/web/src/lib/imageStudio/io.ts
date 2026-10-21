// Görsel Stüdyosu G/Ç (worker-safe: göreli import). Kaynak görseli okur (kendi /uploads'umuz diskten, dış URL
// SSRF-güvenli indirme), sonucu /uploads/studio/<tenant>/ altına İÇERİK-HASH adıyla yazar (aynı ad yeniden yazılmaz;
// /uploads rotası dosyaları immutable önbellekler) ve fal.ai ile arka plan siler.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { safeFetch } from "../safeFetch";

const UPLOAD_ROOT = path.join(process.cwd(), "public", "uploads");
const MAX_IN = 15 * 1024 * 1024;

/** Kaynak görsel baytları. `/uploads/...` diskten (kendi sunucumuza HTTP yok), http(s) güvenli indirme. */
export async function loadImageBytes(url: string): Promise<Buffer> {
  if (url.startsWith("/uploads/")) {
    const rel = decodeURIComponent(url.slice("/uploads/".length));
    const full = path.normalize(path.join(UPLOAD_ROOT, rel));
    if (!full.startsWith(UPLOAD_ROOT + path.sep)) throw new Error("Geçersiz görsel yolu.");
    const b = await readFile(full);
    if (b.length > MAX_IN) throw new Error("Görsel 15 MB'den büyük.");
    return b;
  }
  if (!/^https?:\/\//i.test(url)) throw new Error("Görsel adresi geçersiz.");
  const res = await safeFetch(url, { signal: AbortSignal.timeout(25_000), headers: { "User-Agent": "Mozilla/5.0 (PivoXML Image Studio)", Accept: "image/*" } });
  if (!res.ok) throw new Error(`Görsel indirilemedi (HTTP ${res.status}).`);
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > MAX_IN) throw new Error("Görsel 15 MB'den büyük.");
  const b = Buffer.from(await res.arrayBuffer());
  if (b.length > MAX_IN) throw new Error("Görsel 15 MB'den büyük.");
  return b;
}

/** Sonucu kaydeder → göreli public yol (/uploads/studio/<tenant>/<hash>.<ext>). */
export async function saveStudioFile(tenantId: string, data: Buffer, ext: "webp" | "jpg" | "png"): Promise<string> {
  if (!/^[0-9a-f-]{36}$/i.test(tenantId)) throw new Error("Geçersiz hesap.");
  const dir = path.join(UPLOAD_ROOT, "studio", tenantId);
  await mkdir(dir, { recursive: true });
  const name = `${createHash("sha1").update(data).digest("hex").slice(0, 24)}.${ext}`;
  await writeFile(path.join(dir, name), data);
  return `/uploads/studio/${tenantId}/${name}`;
}

/** fal.ai BiRefNet v2 ile arka plan silme → saydam PNG baytları. */
export async function falRemoveBackground(falKey: string, input: Buffer): Promise<Buffer> {
  const mime = input[0] === 0x89 ? "image/png" : input.subarray(8, 12).toString() === "WEBP" ? "image/webp" : "image/jpeg";
  const res = await fetch("https://fal.run/fal-ai/birefnet/v2", {
    method: "POST",
    headers: { Authorization: `Key ${falKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ image_url: `data:${mime};base64,${input.toString("base64")}`, model: "General Use (Light 2K)", operating_resolution: "2048x2048", output_format: "png", refine_foreground: true, sync_mode: true }),
    signal: AbortSignal.timeout(90_000),
  });
  if (res.status === 401 || res.status === 403) throw new Error("fal.ai anahtarı geçersiz ya da yetkisiz.");
  if (res.status === 402) throw new Error("fal.ai bakiyesi yetersiz.");
  if (!res.ok) throw new Error(`fal.ai arka plan silme başarısız (HTTP ${res.status}).`);
  const j = (await res.json()) as { image?: { url?: string } };
  const u = j.image?.url ?? "";
  if (u.startsWith("data:")) return Buffer.from(u.slice(u.indexOf(",") + 1), "base64");
  if (/^https:\/\//.test(u)) {
    const r = await safeFetch(u, { signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error("fal.ai sonucu indirilemedi.");
    return Buffer.from(await r.arrayBuffer());
  }
  throw new Error("fal.ai sonuç döndürmedi.");
}

/** Hızlı iyileştir (ücretsiz): hafif keskinlik + kontrast/doygunluk — kaynak düzgün ama yumuşak/donuk görseller için. */
export async function localEnhance(input: Buffer): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  return sharp(input, { limitInputPixels: 50_000_000 }).rotate()
    .modulate({ brightness: 1.02, saturation: 1.07 }).linear(1.04, -4)
    .sharpen({ sigma: 0.9, m1: 0.6, m2: 2.2 }).png().toBuffer();
}

/** AI Netleştir (fal.ai): Real-ESRGAN ×2 ya da Recraft Crisp. Görsele sadık (yazı/logo uydurmaz). Büyük kaynak önce
 *  makul boyuta indirilir (maliyet/süre); sonuç standartlaştırma motorunda kesin ölçüye getirilir. */
export async function falEnhance(falKey: string, input: Buffer, model: "esrgan" | "crisp"): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  const meta = await sharp(input).metadata();
  const longSide = Math.max(meta.width ?? 0, meta.height ?? 0);
  const png = await sharp(input, { limitInputPixels: 50_000_000 }).rotate().resize(1400, 1400, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
  const uri = `data:image/png;base64,${png.toString("base64")}`;
  const endpoint = model === "crisp" ? "fal-ai/recraft/upscale/crisp" : "fal-ai/esrgan";
  const body = model === "crisp" ? { image_url: uri, sync_mode: true } : { image_url: uri, scale: longSide >= 1400 ? 1.5 : 2, model: "RealESRGAN_x4plus", output_format: "png" };
  const res = await fetch(`https://fal.run/${endpoint}`, { method: "POST", headers: { Authorization: `Key ${falKey}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(120_000) });
  if (res.status === 401 || res.status === 403) throw new Error("fal.ai anahtarı geçersiz ya da yetkisiz.");
  if (res.status === 402) throw new Error("fal.ai bakiyesi yetersiz.");
  if (!res.ok) throw new Error(`AI netleştirme başarısız (HTTP ${res.status}).`);
  const j = (await res.json()) as { image?: { url?: string } };
  const u = j.image?.url ?? "";
  if (u.startsWith("data:")) return Buffer.from(u.slice(u.indexOf(",") + 1), "base64");
  if (/^https:\/\//.test(u)) { const r = await safeFetch(u, { signal: AbortSignal.timeout(60_000) }); if (!r.ok) throw new Error("Netleştirilmiş görsel indirilemedi."); return Buffer.from(await r.arrayBuffer()); }
  throw new Error("AI netleştirme sonuç döndürmedi.");
}
