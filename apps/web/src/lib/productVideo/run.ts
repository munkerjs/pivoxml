// Ürün videosu render işi — WORKER (relative import). Sıra: ses → sahne görüntüleri (ücretli adımda bütçe denetimi,
// önbellek) → sahne parçaları → anlatım izi → altyazı → son kodlama → /uploads/videos/v-<rastgele>.mp4 + kapak.
// Her sahne arasında iptal denetlenir. Ücretli varlıklar /uploads/videos/assets altında saklanır (işin `cache` alanı);
// yeniden render aynı istem/görsel için tekrar ödeme yapmaz.
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  getMasterStockCard, getVideoProviderKeysForTenant, getProductVideoJob, startProductVideoJob, setProductVideoProgress,
  finishProductVideoJob, failProductVideoJob, logAiUsage, type ProductVideoJobRow,
} from "@velocity/db";
import { loadImageBytes } from "../imageStudio/io";
import { assetKey, buildAss, PRICES, AI_CLIP_MODELS, type SceneTiming } from "./plan";
import { synthesize } from "./tts";
import { findStockClip, geminiSceneImage, falImageToVideo, geminiImageModel } from "./visuals";
import { composeStill, stillSegment, clipSegment, narrationTrack, finalize, posterFrame, probeDuration } from "./ffmpeg";

const UPLOADS = path.join(process.cwd(), "public", "uploads");
const VIDEOS = path.join(UPLOADS, "videos");
const ASSETS = path.join(VIDEOS, "assets");
const rand = () => randomBytes(16).toString("hex");

class Cancelled extends Error {}

export async function runProductVideo(tenantId: string, jobId: string): Promise<void> {
  const job = await startProductVideoJob(tenantId, jobId);
  if (!job) return; // iptal edilmiş / silinmiş
  const work = path.join(os.tmpdir(), "pivoxml-video", jobId);
  const notes: string[] = [];
  let cost = 0;
  const cache: Record<string, string> = { ...job.cache };
  const progress = async (stage: string, done: number, total: number, message?: string) => {
    await setProductVideoProgress(tenantId, jobId, { stage, done, total, message, startedAt: Date.now() }, { costUsd: cost, notes, cache }).catch(() => {});
  };
  const checkCancel = async () => {
    const j = await getProductVideoJob(tenantId, jobId);
    if (!j || j.status !== "rendering") throw new Cancelled("İptal edildi.");
  };
  const paid = async (usd: number, provider: string, modelId: string) => {
    cost += usd;
    await logAiUsage({ tenantId, feature: "product-video", provider, modelId, inputTokens: 0, outputTokens: 1, inputUsdPer1m: 0, outputUsdPer1m: usd * 1_000_000 }).catch(() => {});
  };
  try {
    await rm(work, { recursive: true, force: true });
    await mkdir(work, { recursive: true });
    await mkdir(ASSETS, { recursive: true });
    const out = await render(tenantId, job, work, { notes, cache, paid, progress, checkCancel, spent: () => cost });
    await finishProductVideoJob(tenantId, jobId, { output: out, costUsd: cost, notes });
  } catch (e) {
    const cancelled = e instanceof Cancelled;
    console.error(`[video] ${jobId} ${cancelled ? "iptal" : "hata"}:`, (e as Error).message);
    await failProductVideoJob(tenantId, jobId, cancelled ? "İptal edildi." : (e as Error).message || "Video üretilemedi.", { costUsd: cost, notes, cancelled });
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => {});
  }
}

interface Ctx {
  notes: string[]; cache: Record<string, string>;
  paid: (usd: number, provider: string, modelId: string) => Promise<void>;
  progress: (stage: string, done: number, total: number, message?: string) => Promise<void>;
  checkCancel: () => Promise<void>;
  spent: () => number;
}

async function render(tid: string, job: ProductVideoJobRow, work: string, ctx: Ctx) {
  const o = job.options;
  const [w, h] = o.aspect === "9:16" ? [1080, 1920] : [1920, 1080];
  const scenes = job.script.scenes;
  if (!scenes.length) throw new Error("Senaryoda sahne yok.");
  const msc = await getMasterStockCard(tid, job.mscId);
  if (!msc) throw new Error("Ürün bulunamadı.");
  const images = (msc.images ?? []).slice(0, 10);
  if (!images.length) throw new Error("Üründe fotoğraf yok; video için en az bir ürün fotoğrafı gerekli.");
  const keys = await getVideoProviderKeysForTenant(tid);

  // 1) Ses
  await ctx.progress("voice", 0, scenes.length, "Seslendirme hazırlanıyor");
  const clips = await synthesize(scenes.map((s) => s.narration), o.voice, o.lang, keys, path.join(work, "ses"), (usd, model) => ctx.paid(usd, o.voice.provider, model));
  await ctx.checkCancel();

  // Sahne süreleri: baş boşluğu + ses + kuyruk (ilk sahnede başlık için biraz daha uzun).
  const timings: SceneTiming[] = [];
  let t = 0;
  scenes.forEach((s, i) => {
    const lead = i === 0 ? 0.7 : 0.25;
    const duration = Math.max(3, lead + clips[i].duration + 0.45);
    timings.push({ start: t, duration, heading: s.heading, narration: s.narration, words: clips[i].words, voiceStart: lead, voiceDuration: clips[i].duration });
    t += duration;
  });
  const total = t;

  // Ürün fotoğrafları (bir kez indirilir) → sahne kareleri.
  const photo = new Map<number, Buffer>();
  const loadPhoto = async (i: number) => {
    const k = Math.min(Math.max(0, i), images.length - 1);
    if (!photo.has(k)) photo.set(k, await composeStill(await loadImageBytes(images[k]), w, h));
    return photo.get(k)!;
  };

  // 2) Görüntüler + sahne parçaları
  const used = new Set<string>();
  const segments: string[] = [];
  let aiClips = 0;
  for (let i = 0; i < scenes.length; i++) {
    await ctx.checkCancel();
    await ctx.progress("visuals", i, scenes.length, `Sahne ${i + 1}/${scenes.length}: ${scenes[i].heading || "görüntü"}`);
    const v = scenes[i].visual;
    const d = timings[i].duration;
    const seg = path.join(work, `sahne-${i}.mp4`);
    const stillFromPhoto = async (img: number) => {
      const png = path.join(work, `kare-${i}.png`);
      await writeFile(png, await loadPhoto(img));
      await stillSegment(png, seg, w, h, d, i);
    };
    try {
      if (v.kind === "product") await stillFromPhoto(v.image);
      else if (v.kind === "stock") {
        const clip = await findStockClip(v.query, o.aspect, keys, used, path.join(work, `stok-${i}.mp4`));
        if (clip) { await clipSegment(clip.file, seg, w, h, d, "loop"); ctx.notes.push(`Sahne ${i + 1}: stok video — ${clip.source}`); }
        else { ctx.notes.push(`Sahne ${i + 1}: "${v.query}" için stok video bulunamadı, ürün fotoğrafı kullanıldı.`); await stillFromPhoto(i); }
      } else if (v.kind === "ai_image") {
        const key = assetKey(["img", geminiImageModel, v.prompt, images[0], o.aspect]);
        let file = cachedAsset(ctx.cache[key]);
        if (!file) {
          if (!keys.gemini) { ctx.notes.push(`Sahne ${i + 1}: Gemini anahtarı yok, ürün fotoğrafı kullanıldı.`); await stillFromPhoto(0); segments.push(seg); continue; }
          if (ctx.spent() + PRICES.aiImage > o.budgetUsd) { ctx.notes.push(`Sahne ${i + 1}: bütçe tavanı (${o.budgetUsd} $) aşılacaktı, AI görsel yerine ürün fotoğrafı.`); await stillFromPhoto(0); segments.push(seg); continue; }
          const img = await geminiSceneImage(keys.gemini, v.prompt, await loadImageBytes(images[0]), o.aspect);
          await ctx.paid(PRICES.aiImage, "gemini", geminiImageModel);
          file = path.join(ASSETS, `a-${rand()}.png`);
          await writeFile(file, img);
          ctx.cache[key] = `/uploads/videos/assets/${path.basename(file)}`;
        }
        const png = path.join(work, `kare-${i}.png`);
        await writeFile(png, await composeStill(await loadImageBytes(ctx.cache[key]), w, h));
        await stillSegment(png, seg, w, h, d, i);
        ctx.notes.push(`Sahne ${i + 1}: AI görsel (Gemini).`);
      } else {
        const mode = o.sources.aiClip === "quality" ? "quality" : "economy";
        const still = await loadPhoto(v.image);
        const key = assetKey(["clip", AI_CLIP_MODELS[mode].endpoint, v.prompt, images[Math.min(v.image, images.length - 1)], o.aspect]);
        let file = cachedAsset(ctx.cache[key]);
        const price = PRICES.aiClipSec * PRICES.aiClipPerSec[mode];
        if (!file) {
          if (!keys.fal) { ctx.notes.push(`Sahne ${i + 1}: fal.ai anahtarı yok, ürün fotoğrafı kullanıldı.`); await stillFromPhoto(v.image); segments.push(seg); continue; }
          if (ctx.spent() + price > o.budgetUsd) { ctx.notes.push(`Sahne ${i + 1}: bütçe tavanı (${o.budgetUsd} $) aşılacaktı, AI klip yerine ürün fotoğrafı.`); await stillFromPhoto(v.image); segments.push(seg); continue; }
          await ctx.progress("visuals", i, scenes.length, `Sahne ${i + 1}/${scenes.length}: AI klip üretiliyor (1-5 dk)`);
          // Kuyruğa gönderilen iş ücretlenir; hata olsa da tutar düşülür (fal başarısız işi genelde ücretlendirmez, tahmin üstten).
          const target = path.join(ASSETS, `c-${rand()}.mp4`);
          try { await falImageToVideo(keys.fal, mode, v.prompt, still, target); }
          finally { if (existsSync(target)) await ctx.paid(price, "fal", AI_CLIP_MODELS[mode].endpoint); }
          file = target;
          ctx.cache[key] = `/uploads/videos/assets/${path.basename(target)}`;
        }
        await clipSegment(file, seg, w, h, d, "hold");
        aiClips++;
        ctx.notes.push(`Sahne ${i + 1}: AI klip (${AI_CLIP_MODELS[mode].label}). Yayından önce ürünün doğru göründüğünü kontrol edin.`);
      }
    } catch (e) {
      if (e instanceof Cancelled) throw e;
      // Ücretli/dış kaynak hatası tüm videoyu düşürmesin: sahne ürün fotoğrafıyla devam eder.
      if (v.kind === "product") throw e;
      ctx.notes.push(`Sahne ${i + 1}: ${(e as Error).message} — ürün fotoğrafı kullanıldı.`);
      await stillFromPhoto(v.kind === "ai_clip" ? v.image : 0);
    }
    segments.push(seg);
  }

  // 3) Ses izi + altyazı + son kodlama
  await ctx.checkCancel();
  await ctx.progress("compose", scenes.length, scenes.length, "Kurgu ve altyazı");
  const narration = path.join(work, "anlatim.wav");
  await narrationTrack(clips.map((c) => c.file), timings.map((x) => ({ lead: x.voiceStart, duration: x.duration })), narration);
  const assFile = path.join(work, "altyazi.ass");
  await writeFile(assFile, buildAss(job.script.title, timings, { width: w, height: h, captions: o.captions }), "utf8");
  const name = `v-${rand()}`;
  const tmpOut = path.join(work, `${name}.mp4`);
  await finalize(work, segments, narration, assFile, total, tmpOut);
  await mkdir(VIDEOS, { recursive: true });
  const final = path.join(VIDEOS, `${name}.mp4`);
  await copyFile(tmpOut, final);
  const posterName = `p-${rand()}.jpg`;
  await posterFrame(final, Math.min(1.2, total / 2), path.join(VIDEOS, posterName)).catch(() => {});
  const size = (await stat(final)).size;
  return {
    url: `/uploads/videos/${name}.mp4`, poster: existsSync(path.join(VIDEOS, posterName)) ? `/uploads/videos/${posterName}` : null,
    durationSec: Math.round((await probeDuration(final)) * 10) / 10, sizeBytes: size, mime: "video/mp4", aiClips,
  };
}

/** Önbellekteki varlık dosyası hâlâ diskte mi? */
function cachedAsset(url: string | undefined): string | null {
  if (!url || !/^\/uploads\/videos\/assets\/[ac]-[a-f0-9]{32}\.(png|mp4)$/.test(url)) return null;
  const f = path.join(UPLOADS, url.slice("/uploads/".length));
  return existsSync(f) ? f : null;
}
