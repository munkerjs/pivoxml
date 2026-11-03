// Ürün videosu görüntü kaynakları — WORKER-GÜVENLİ. Ücretsiz: Pexels + Pixabay stok video (lisansları ticari kullanıma
// izin verir, atıf gerekmez). Ücretli: Gemini sahne görseli, fal görsel→video (MiniMax H3 Turbo / Kling v3).
// fal kuyruk API'si ve model girdileri AI-Video-Factory fal-models.ts'ten (31 Eki 2026).
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { AI_CLIP_MODELS, AI_FRAME_MODEL } from "./plan";

const GEMINI_IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-image";
export const geminiImageModel = GEMINI_IMAGE_MODEL;
const MAX_CLIP_BYTES = 150 * 1024 * 1024;

/** Dosyayı akışla indirir (boyut sınırlı). */
async function download(url: string, out: string, timeoutMs = 120_000): Promise<void> {
  if (!/^https:\/\//.test(url)) throw new Error("Geçersiz indirme adresi.");
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok || !res.body) throw new Error(`İndirilemedi (HTTP ${res.status}).`);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_CLIP_BYTES) throw new Error("Dosya çok büyük.");
  let n = 0;
  const body = Readable.fromWeb(res.body as import("node:stream/web").ReadableStream);
  body.on("data", (c: Buffer) => { n += c.length; if (n > MAX_CLIP_BYTES) body.destroy(new Error("Dosya çok büyük.")); });
  await pipeline(body, createWriteStream(out));
}

export interface StockClip { file: string; source: string; id: string }

/** Pexels → Pixabay sırasıyla arar; daha önce kullanılan klip (used) atlanır. Bulunamazsa null. */
export async function findStockClip(query: string, aspect: "16:9" | "9:16", keys: { pexels: string | null; pixabay: string | null }, used: Set<string>, out: string): Promise<StockClip | null> {
  const landscape = aspect === "16:9";
  if (keys.pexels) {
    try {
      const res = await fetch(`https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&per_page=15&orientation=${landscape ? "landscape" : "portrait"}`, {
        headers: { Authorization: keys.pexels }, signal: AbortSignal.timeout(20_000),
      });
      if (res.ok) {
        const j = (await res.json()) as { videos?: { id: number; duration: number; url: string; video_files: { link: string; width: number; height: number; file_type: string }[] }[] };
        for (const v of j.videos ?? []) {
          const id = `pexels:${v.id}`;
          if (used.has(id) || v.duration < 3) continue;
          const files = v.video_files.filter((f) => f.file_type === "video/mp4" && (landscape ? f.width : f.height) >= 1280)
            .sort((a, b) => Math.abs((landscape ? a.width : a.height) - 1920) - Math.abs((landscape ? b.width : b.height) - 1920));
          if (!files[0]) continue;
          await download(files[0].link, out);
          used.add(id);
          return { file: out, source: `Pexels (${v.url})`, id };
        }
      }
    } catch { /* Pixabay'e geç */ }
  }
  if (keys.pixabay) {
    try {
      const res = await fetch(`https://pixabay.com/api/videos/?key=${encodeURIComponent(keys.pixabay)}&q=${encodeURIComponent(query.slice(0, 100))}&per_page=15&safesearch=true`, { signal: AbortSignal.timeout(20_000) });
      if (res.ok) {
        const j = (await res.json()) as { hits?: { id: number; duration: number; pageURL: string; videos: Record<string, { url: string; width: number; height: number }> }[] };
        for (const h of j.hits ?? []) {
          const id = `pixabay:${h.id}`;
          if (used.has(id) || h.duration < 3) continue;
          const v = [h.videos.large, h.videos.medium].find((x) => x?.url && (landscape ? x.width >= x.height : x.height > x.width) && Math.max(x.width, x.height) >= 1280);
          if (!v) continue;
          await download(v.url, out);
          used.add(id);
          return { file: out, source: `Pixabay (${h.pageURL})`, id };
        }
      }
    } catch { /* bulunamadı */ }
  }
  return null;
}

const SAFE_SUFFIX = "Keep the product exactly as in the reference: same shape, color, buttons, ports and logo; do not add parts or text. Photorealistic, natural light, no captions, no watermark.";

/** Gemini ile sahne görseli (ürün fotoğrafı referans). PNG/JPEG döner. */
export async function geminiSceneImage(key: string, prompt: string, product: Buffer, aspect: "16:9" | "9:16"): Promise<Buffer> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_IMAGE_MODEL}:generateContent`, {
    method: "POST", headers: { "x-goog-api-key": key, "Content-Type": "application/json" }, signal: AbortSignal.timeout(150_000),
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: `${prompt}\n${SAFE_SUFFIX}` }, { inlineData: { mimeType: "image/png", data: product.toString("base64") } }] }],
      generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: aspect } },
    }),
  });
  if (res.status === 404) throw new Error(`Gemini görsel modeli bulunamadı (${GEMINI_IMAGE_MODEL}).`);
  if (res.status === 429) throw new Error("Gemini görsel kotası doldu.");
  if (res.status === 402 || res.status === 403) throw new Error(`Gemini anahtarında görsel üretimi için ödeme/kota tanımlı değil (HTTP ${res.status}). Google AI Studio'da faturalandırmayı açın ya da AI hareketli video modunu (fal.ai) kullanın.`);
  if (!res.ok) throw new Error(`Gemini görsel üretemedi (HTTP ${res.status}).`);
  const j = (await res.json()) as { candidates?: { content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] } }[] };
  const part = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
  if (!part?.data) throw new Error("Gemini görsel döndürmedi (güvenlik filtresi olabilir).");
  return Buffer.from(part.data, "base64");
}

/** fal 401/403/402 gövdesinden anlaşılır hata: bakiye bitince fal 403 "User is locked. Reason: Exhausted balance" döner. */
async function falAuthError(res: Response): Promise<Error> {
  const body = await res.text().catch(() => "");
  if (res.status === 402 || /exhausted balance|locked|top up/i.test(body)) return new Error("fal.ai bakiyeniz bitti (hesap kilitli). fal.ai/dashboard/billing'den bakiye yükleyin.");
  return new Error(`fal.ai anahtarı geçersiz ya da yetkisiz (HTTP ${res.status}).`);
}

/**
 * AI klibin ilk karesi: ürün (+ yardımcı ürün) fotoğrafları referans, sahne tarifiyle fotoğraf gerçekliğinde kare (fal Nano Banana
 * edit, eşzamanlı). Gemini anahtarı gerekmez. Ürünler değiştirilmez, yazı/logo eklenmez.
 */
export async function falSceneFrame(key: string, prompt: string, refs: Buffer[], aspect: "16:9" | "9:16"): Promise<Buffer> {
  const uri = (b: Buffer) => `data:${b[0] === 0xff ? "image/jpeg" : "image/png"};base64,${b.toString("base64")}`;
  const res = await fetch(`https://fal.run/${AI_FRAME_MODEL}`, {
    method: "POST", headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(180_000),
    body: JSON.stringify({
      prompt: `${prompt}. The reference photos show the exact products to place in the scene. ${SAFE_SUFFIX}`,
      image_urls: refs.slice(0, 4).map(uri), num_images: 1, aspect_ratio: aspect, output_format: "png", sync_mode: true,
    }),
  });
  if (res.status === 401 || res.status === 402 || res.status === 403) throw await falAuthError(res);
  if (!res.ok) throw new Error(`fal.ai ilk kare üretemedi (HTTP ${res.status}): ${(await res.text().catch(() => "")).slice(0, 160)}`);
  const j = (await res.json()) as { images?: { url?: string }[] };
  const u = j.images?.[0]?.url;
  if (!u) throw new Error("fal.ai ilk kare döndürmedi (güvenlik filtresi olabilir).");
  if (u.startsWith("data:")) return Buffer.from(u.slice(u.indexOf(",") + 1), "base64");
  const r = await fetch(u, { signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error("Üretilen ilk kare indirilemedi.");
  return Buffer.from(await r.arrayBuffer());
}

/** fal kuyruğunda görsel→video (5 sn). Kuyruğa gönderildikten sonra ücretlenir; zaman aşımında iptal istenir. */
export async function falImageToVideo(key: string, mode: "economy" | "quality", prompt: string, still: Buffer, out: string, signal?: AbortSignal): Promise<void> {
  const endpoint = AI_CLIP_MODELS[mode].endpoint;
  const image = `data:image/png;base64,${still.toString("base64")}`;
  const motion = `${prompt}. ${SAFE_SUFFIX} Slow, steady camera.`;
  const input = mode === "economy"
    ? { prompt: motion, image_url: image, duration: 5, resolution: "768P", prompt_expansion_mode: "balanced" }
    : { prompt: motion, start_image_url: image, duration: "5", negative_prompt: "text, watermark, extra objects, deformed product, blurry", generate_audio: false };
  const headers = { Authorization: `Key ${key}`, "Content-Type": "application/json" };
  const sub = await fetch(`https://queue.fal.run/${endpoint}`, { method: "POST", headers, body: JSON.stringify(input), signal: AbortSignal.timeout(60_000) });
  if (sub.status === 401 || sub.status === 402 || sub.status === 403) throw await falAuthError(sub);
  if (!sub.ok) throw new Error(`fal.ai klip isteği reddedildi (HTTP ${sub.status}): ${(await sub.text().catch(() => "")).slice(0, 200)}`);
  const s = (await sub.json()) as { status_url: string; response_url: string; cancel_url?: string };
  const deadline = Date.now() + 10 * 60_000;
  try {
    for (;;) {
      if (signal?.aborted) throw new Error("İptal edildi.");
      if (Date.now() > deadline) throw new Error("fal.ai klibi 10 dakikada tamamlanmadı.");
      await new Promise((r) => setTimeout(r, 4000));
      const st = await fetch(s.status_url, { headers, signal: AbortSignal.timeout(20_000) }).then((r) => r.json()).catch(() => null) as { status?: string; error?: string } | null;
      if (st?.error) throw new Error(`fal.ai klibi üretilemedi: ${String(st.error).slice(0, 200)}`);
      if (st?.status === "COMPLETED") break;
    }
  } catch (e) {
    if (s.cancel_url) await fetch(s.cancel_url, { method: "PUT", headers, signal: AbortSignal.timeout(10_000) }).catch(() => {});
    throw e;
  }
  const r = await fetch(s.response_url, { headers, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`fal.ai sonucu alınamadı (HTTP ${r.status}).`);
  const j = (await r.json()) as { video?: { url?: string } };
  if (!j.video?.url) throw new Error("fal.ai video döndürmedi (içerik filtresi olabilir).");
  await download(j.video.url, out, 180_000);
}
