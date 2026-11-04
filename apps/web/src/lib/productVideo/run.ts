// Ürün videosu render işi — WORKER (relative import). Sahip MSC kartı ya da affiliate ürün (source.ts, 0194).
// Sıra: ses → sahne görüntüleri (ücretli adımda bütçe denetimi, önbellek) → sahne parçaları → anlatım izi → altyazı → son kodlama → /uploads/videos/v-<rastgele>.mp4 + kapak.
// Her sahne arasında iptal denetlenir. Ücretli varlıklar /uploads/videos/assets altında saklanır (işin `cache` alanı);
// yeniden render aynı istem/görsel için tekrar ödeme yapmaz.
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import sharp from "sharp";
import os from "node:os";
import path from "node:path";
import {
  getMasterStockCard, getVideoProviderKeysForTenant, getProductVideoJob, startProductVideoJob, setProductVideoProgress,
  finishProductVideoJob, failProductVideoJob, logAiUsage, productVideoJobOwner, type ProductVideoJobRow,
} from "@velocity/db";
import { loadVideoOwner } from "./source";
import { onProductVideoDone } from "../affiliate/articleVideo";
import { publishAffiliateArticle } from "../affiliate/articlePublish";
import { loadImageBytes } from "../imageStudio/io";
import { assetKey, buildAss, normalizeLook, videoSize, OWN_VIDEO_RE, PRICES, AI_CLIP_MODELS, AI_FRAME_MODEL, type SceneTiming } from "./plan";
import { synthesize } from "./tts";
import { findStockClip, geminiSceneImage, falImageToVideo, falSceneFrame, geminiImageModel } from "./visuals";
import { composeStill, stillSegment, clipSegment, narrationTrack, finalize, posterFrame, probeDuration, retimeAudio } from "./ffmpeg";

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
  const startedAt = Date.now();
  const progress = async (stage: string, done: number, total: number, message?: string) => {
    await setProductVideoProgress(tenantId, jobId, { stage, done, total, message, startedAt }, { costUsd: cost, notes, cache }).catch(() => {});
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
    // Blog yazısına bağlı affiliate videosu: yazı sitede yayında/taslaksa video en alta eklenerek yeniden gönderilir (tekrar-güvenli:
    // aynı WordPress yazısı güncellenir). Hata videoyu bozmaz.
    if (job.affiliateProductId) {
      const r = await onProductVideoDone(tenantId, jobId, publishAffiliateArticle).catch((err) => ({ updated: 0, failed: [(err as Error).message] }));
      if (r.updated || r.failed.length) console.log(`[video] ${jobId} yazı güncellendi: ${r.updated}${r.failed.length ? `, hata: ${r.failed.join(" · ").slice(0, 300)}` : ""}`);
    }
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
  const look = normalizeLook(o.look);
  const [w, h] = videoSize(o.aspect, look.quality);
  const scenes = job.script.scenes;
  if (!scenes.length) throw new Error("Senaryoda sahne yok.");
  // Sahip: MSC kartı ya da affiliate ürün (0194) — ürün fotoğrafları sahibin kaydından, her render'da tazelenir.
  const owner = await loadVideoOwner(tid, productVideoJobOwner(job));
  if (!owner) throw new Error("Ürün bulunamadı.");
  const images = owner.images;
  if (!images.length) throw new Error("Üründe fotoğraf yok; video için en az bir ürün fotoğrafı gerekli.");
  const keys = await getVideoProviderKeysForTenant(tid);

  // 1) Ses
  await ctx.progress("voice", 0, scenes.length, "Seslendirme hazırlanıyor");
  const clips = await synthesize(scenes.map((s) => s.narration), o.voice, o.lang, keys, path.join(work, "ses"), (usd, model) => ctx.paid(usd, o.voice.provider, model));
  if (look.speechRate !== 1) {
    // Anlatım hızı: perde korunarak hızlandırılır/yavaşlatılır; kelime zamanları aynı oranda kısalır.
    for (const c of clips) {
      const out = c.file.replace(/\.\w+$/, ".hiz.wav");
      await retimeAudio(c.file, out, look.speechRate);
      c.file = out;
      c.duration = await probeDuration(out);
      if (c.words) c.words = c.words.map((x) => ({ ...x, start: x.start / look.speechRate, end: x.end / look.speechRate }));
    }
  }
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

  // 2a) Sahne görüntüleri (sırayla: ağ/ücretli adımlar, bütçe denetimi). Her sahne için kaynak belirlenir; kodlama 2b'de.
  type Source = { kind: "still"; png: string } | { kind: "clip"; file: string; mode: "loop" | "hold"; image: number; start?: number };
  // Yardımcı ürün fotoğrafları: kart (bu hesabın) her render'da tazelenir; işteki görsel listesi yalnız arayüz içindir.
  const compImages = new Map<number, string[]>();
  const companionImages = async (k: number): Promise<string[]> => {
    if (!compImages.has(k)) {
      const c = (o.companions ?? [])[k];
      const m = c ? await getMasterStockCard(tid, c.id).catch(() => null) : null;
      compImages.set(k, (m?.images ?? []).slice(0, 10));
    }
    return compImages.get(k)!;
  };
  const used = new Set<string>();
  const sources: Source[] = [];
  let aiClips = 0;
  const photoPng = async (i: number, img: number) => {
    const png = path.join(work, `kare-${i}.png`);
    await writeFile(png, await loadPhoto(img));
    return { kind: "still" as const, png };
  };
  for (let i = 0; i < scenes.length; i++) {
    await ctx.checkCancel();
    await ctx.progress("visuals", i, scenes.length, `Sahne ${i + 1}/${scenes.length}: ${scenes[i].heading || "görüntü"}`);
    const v = scenes[i].visual;
    try {
      if (v.kind === "product") { sources.push(await photoPng(i, v.image)); continue; }
      if (v.kind === "companion") {
        const imgs = await companionImages(v.product);
        const src = imgs[Math.min(v.image, imgs.length - 1)];
        if (!src) { ctx.notes.push(`Sahne ${i + 1}: yardımcı ürünün fotoğrafı bulunamadı, ana ürün fotoğrafı kullanıldı.`); sources.push(await photoPng(i, 0)); continue; }
        const png = path.join(work, `kare-${i}.png`);
        await writeFile(png, await composeStill(await loadImageBytes(src), w, h));
        sources.push({ kind: "still", png });
        continue;
      }
      if (v.kind === "own_clip") {
        const own = (o.ownVideos ?? [])[v.video];
        const file = own && OWN_VIDEO_RE.test(own.url) ? path.join(UPLOADS, own.url.slice("/uploads/".length)) : "";
        if (!file || !existsSync(file)) { ctx.notes.push(`Sahne ${i + 1}: ürünün videosu bulunamadı, ürün fotoğrafı kullanıldı.`); sources.push(await photoPng(i, i)); continue; }
        // Başlangıç videonun sonuna taşmasın (kısa videoda baştan, gerekirse döngü).
        const dur = await probeDuration(file).catch(() => 0);
        const start = dur > 0 ? Math.max(0, Math.min(v.start, dur - Math.min(dur, timings[i].duration))) : 0;
        sources.push({ kind: "clip", file, mode: "loop", image: i, start });
        ctx.notes.push(`Sahne ${i + 1}: ürünün kendi videosu (${own.title}, ${Math.round(start)}. sn).`);
        continue;
      }
      if (v.kind === "stock") {
        const clip = await findStockClip(v.query, o.aspect, keys, used, path.join(work, `stok-${i}.mp4`));
        if (clip) { sources.push({ kind: "clip", file: clip.file, mode: "loop", image: i }); ctx.notes.push(`Sahne ${i + 1}: stok video — ${clip.source}`); }
        else { ctx.notes.push(`Sahne ${i + 1}: "${v.query}" için stok video bulunamadı, ürün fotoğrafı kullanıldı.`); sources.push(await photoPng(i, i)); }
        continue;
      }
      if (v.kind === "ai_image") {
        const key = assetKey(["img", geminiImageModel, v.prompt, images[0], o.aspect]);
        let file = cachedAsset(ctx.cache[key]);
        if (!file) {
          if (!keys.gemini) { ctx.notes.push(`Sahne ${i + 1}: Gemini anahtarı yok, ürün fotoğrafı kullanıldı.`); sources.push(await photoPng(i, 0)); continue; }
          if (ctx.spent() + PRICES.aiImage > o.budgetUsd) { ctx.notes.push(`Sahne ${i + 1}: bütçe tavanı (${o.budgetUsd} $) aşılacaktı, AI görsel yerine ürün fotoğrafı.`); sources.push(await photoPng(i, 0)); continue; }
          const img = await geminiSceneImage(keys.gemini, v.prompt, await loadImageBytes(images[0]), o.aspect);
          await ctx.paid(PRICES.aiImage, "gemini", geminiImageModel);
          file = path.join(ASSETS, `a-${rand()}.png`);
          await writeFile(file, img);
          ctx.cache[key] = `/uploads/videos/assets/${path.basename(file)}`;
        }
        const png = path.join(work, `kare-${i}.png`);
        await writeFile(png, await composeStill(await loadImageBytes(ctx.cache[key]), w, h));
        sources.push({ kind: "still", png });
        ctx.notes.push(`Sahne ${i + 1}: AI görsel (Gemini).`);
        continue;
      }
      const mode = o.sources.aiClip === "quality" ? "quality" : "economy";
      const mainSrc = images[Math.min(v.image, images.length - 1)];
      // İlk kare istenmişse: ana ürün + seçili yardımcı ürünlerin (ilk) fotoğrafları referans.
      const compSrcs = v.frame ? (await Promise.all((v.companions ?? []).map(async (k) => (await companionImages(k))[0]))).filter((u): u is string => !!u) : [];
      const key = assetKey(["clip", AI_CLIP_MODELS[mode].endpoint, v.prompt, v.frame ?? "", mainSrc, ...compSrcs, o.aspect]);
      let file = cachedAsset(ctx.cache[key]);
      const fkey = v.frame ? assetKey(["frame", AI_FRAME_MODEL, v.frame, mainSrc, ...compSrcs, o.aspect]) : "";
      const framePath = fkey ? cachedAsset(ctx.cache[fkey]) : null;
      const price = PRICES.aiClipSec * PRICES.aiClipPerSec[mode] + (v.frame && !framePath ? PRICES.aiFrame : 0);
      if (!file) {
        if (!keys.fal) { ctx.notes.push(`Sahne ${i + 1}: fal.ai anahtarı yok, ürün fotoğrafı kullanıldı.`); sources.push(await photoPng(i, v.image)); continue; }
        if (ctx.spent() + price > o.budgetUsd) { ctx.notes.push(`Sahne ${i + 1}: bütçe tavanı (${o.budgetUsd} $) aşılacaktı, AI klip yerine ürün fotoğrafı.`); sources.push(await photoPng(i, v.image)); continue; }
        let still: Buffer;
        if (v.frame) {
          let fp = framePath;
          if (!fp) {
            await ctx.progress("visuals", i, scenes.length, `Sahne ${i + 1}/${scenes.length}: AI ilk kare hazırlanıyor`);
            const refs = [await loadImageBytes(mainSrc), ...(await Promise.all(compSrcs.map((u) => loadImageBytes(u))))];
            const raw = await falSceneFrame(keys.fal, v.frame, refs, o.aspect);
            await ctx.paid(PRICES.aiFrame, "fal", AI_FRAME_MODEL);
            fp = path.join(ASSETS, `a-${rand()}.png`);
            await writeFile(fp, await sharp(raw).resize(w, h, { fit: "cover" }).png().toBuffer());
            ctx.cache[fkey] = `/uploads/videos/assets/${path.basename(fp)}`;
          }
          still = await readFile(fp);
        } else still = await loadPhoto(v.image);
        await ctx.checkCancel();
        await ctx.progress("visuals", i, scenes.length, `Sahne ${i + 1}/${scenes.length}: AI klip üretiliyor (1-5 dk)`);
        // Kuyruğa gönderilen iş ücretlenir; hata olsa da tutar düşülür (fal başarısız işi genelde ücretlendirmez, tahmin üstten).
        const target = path.join(ASSETS, `c-${rand()}.mp4`);
        try { await falImageToVideo(keys.fal, mode, v.prompt, still, target); }
        finally { if (existsSync(target)) await ctx.paid(PRICES.aiClipSec * PRICES.aiClipPerSec[mode], "fal", AI_CLIP_MODELS[mode].endpoint); }
        file = target;
        ctx.cache[key] = `/uploads/videos/assets/${path.basename(target)}`;
      }
      sources.push({ kind: "clip", file, mode: "hold", image: v.image });
      aiClips++;
      ctx.notes.push(`Sahne ${i + 1}: AI klip (${AI_CLIP_MODELS[mode].label}). Yayından önce ürünün doğru göründüğünü kontrol edin.`);
    } catch (e) {
      if (e instanceof Cancelled) throw e;
      // Ücretli/dış kaynak hatası tüm videoyu düşürmesin: sahne ürün fotoğrafıyla devam eder.
      if (v.kind === "product") throw e;
      ctx.notes.push(`Sahne ${i + 1}: ${(e as Error).message} — ürün fotoğrafı kullanıldı.`);
      sources.push(await photoPng(i, v.kind === "ai_clip" ? v.image : 0));
    }
  }

  // 2b) Sahne parçaları: ikişer paralel (zoompan tek çekirdek kullanır; 4 çekirdekli sunucuda süreyi ~yarıya indirir).
  await ctx.checkCancel();
  const segments = scenes.map((_, i) => path.join(work, `sahne-${i}.mp4`));
  let rendered = 0;
  let stop = false;
  const renderScene = async (i: number) => {
    const src = sources[i], d = timings[i].duration, seg = segments[i];
    if (src.kind === "still") await stillSegment(src.png, seg, w, h, d, i, look);
    else {
      try { await clipSegment(src.file, seg, w, h, d, src.mode, look.transition, src.start ?? 0); }
      catch (e) {
        // Bozuk/okunamayan klip (indirilen stok, AI çıktısı) → ürün fotoğrafı.
        ctx.notes.push(`Sahne ${i + 1}: klip işlenemedi (${(e as Error).message.slice(0, 120)}) — ürün fotoğrafı kullanıldı.`);
        if (src.mode === "hold") aiClips--;
        const still = await photoPng(i, src.image);
        await stillSegment(still.png, seg, w, h, d, i, look);
      }
    }
    rendered++;
    await ctx.progress("render", rendered, scenes.length, `Sahneler kodlanıyor (${rendered}/${scenes.length})`);
  };
  await ctx.progress("render", 0, scenes.length, `Sahneler kodlanıyor (0/${scenes.length})`);
  let next = 0;
  const lane = async () => {
    while (next < scenes.length && !stop) {
      const i = next++;
      try {
        await renderScene(i);
        await ctx.checkCancel(); // iptal her parça sonrası; diğer şerit elindeki parçayı bitirip durur
      } catch (e) { stop = true; throw e; }
    }
  };
  // allSettled: hata/iptalde iki şerit de bitmeden çalışma klasörü silinmesin.
  const lanes = await Promise.allSettled([lane(), lane()]);
  const failed = lanes.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed) throw failed.reason;

  // 3) Ses izi + altyazı + son kodlama
  await ctx.checkCancel();
  await ctx.progress("compose", scenes.length, scenes.length, "Kurgu ve altyazı");
  const narration = path.join(work, "anlatim.wav");
  await narrationTrack(clips.map((c) => c.file), timings.map((x) => ({ lead: x.voiceStart, duration: x.duration })), narration);
  const assFile = path.join(work, "altyazi.ass");
  await writeFile(assFile, buildAss(job.script.title, timings, { width: w, height: h, captions: o.captions, look }), "utf8");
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
