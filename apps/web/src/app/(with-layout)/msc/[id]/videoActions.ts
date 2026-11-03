"use server";
// Ürün detayı > Fotoğraf & Video > "AI ile video oluştur": senaryo (senkron AI) → düzenleme → render (worker `video-runs`).
// Ücretli sağlayıcılar hesabın kendi anahtarlarıyla çalışır; ücretli adımlar işin bütçe tavanıyla sınırlı.
import {
  getMasterStockCard, getActiveAiConfigForTenant, getTenantAiSettings, getVideoProviderKeysForTenant,
  createProductVideoJob, getProductVideoJob, listProductVideoJobs, saveProductVideoScript, queueProductVideoJob,
  cancelProductVideoJob, deleteProductVideoJob, type ProductVideoJobRow, type ProductVideoOptions, type ProductVideoScript,
} from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { generateText, extractJson, AiFreeExhaustedError } from "@/lib/ai/generate";
import { stripHtml } from "@/lib/siteFeeds/xml";
import { normalizeVideoOptions, normalizeVideoScript, scriptPrompt } from "@/lib/productVideo/plan";
import { localVoiceEngines, listElevenVoices } from "@/lib/productVideo/tts";
import { enqueueProductVideo } from "@/lib/productVideo/queue";

const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export interface VideoStudioInfo {
  imageCount: number;
  engines: { ema: boolean; piper: string[] };
  keys: { gemini: boolean; elevenlabs: boolean; fal: boolean; pexels: boolean; pixabay: boolean };
  aiReady: boolean;
  jobs: ProductVideoJobRow[];
}

export async function getVideoStudioInfo(mscId: string): Promise<VideoStudioInfo | { error: string }> {
  const tid = await currentTenantId();
  if (!tid || !isUuid(mscId)) return { error: "Oturum bulunamadı." };
  const [msc, s, ai, jobs] = await Promise.all([
    getMasterStockCard(tid, mscId), getTenantAiSettings(tid), getActiveAiConfigForTenant(tid), listProductVideoJobs(tid, mscId),
  ]);
  if (!msc) return { error: "Ürün bulunamadı." };
  return {
    imageCount: Math.min(10, (msc.images ?? []).length),
    engines: localVoiceEngines(),
    keys: { gemini: s.geminiKeySet, elevenlabs: s.elevenlabsKeySet, fal: s.falKeySet, pexels: s.pexelsKeySet, pixabay: s.pixabayKeySet },
    aiReady: !!ai,
    jobs,
  };
}

export async function getElevenVoicesAction(): Promise<{ ok: boolean; voices?: { id: string; name: string; labels: string }[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  const keys = await getVideoProviderKeysForTenant(tid);
  if (!keys.elevenlabs) return { ok: false, error: "ElevenLabs anahtarı tanımlı değil (Entegrasyonlar)." };
  try { return { ok: true, voices: await listElevenVoices(keys.elevenlabs) }; } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Seçilen kaynakları hesabın anahtarlarına göre kapatır (anahtar yoksa senaryoya o tür sahne yazılmaz). */
async function effectiveOptions(tid: string, raw: unknown): Promise<ProductVideoOptions> {
  const o = normalizeVideoOptions(raw);
  const s = await getTenantAiSettings(tid);
  return {
    ...o,
    sources: {
      stock: o.sources.stock && (s.pexelsKeySet || s.pixabayKeySet),
      aiImage: o.sources.aiImage && s.geminiKeySet,
      aiClip: s.falKeySet ? o.sources.aiClip : "off",
    },
  };
}

export async function draftVideoScriptAction(mscId: string, rawOptions: unknown): Promise<{ ok: boolean; job?: ProductVideoJobRow; error?: string }> {
  const tid = await currentTenantId();
  if (!tid || !isUuid(mscId)) return { ok: false, error: "Oturum bulunamadı." };
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };
  const imageCount = Math.min(10, (msc.images ?? []).length);
  if (!imageCount) return { ok: false, error: "Video için üründe en az bir fotoğraf olmalı." };
  const cfg = await getActiveAiConfigForTenant(tid);
  if (!cfg) return { ok: false, error: "Senaryo için bir AI modeli tanımlı değil (Entegrasyonlar)." };
  const options = await effectiveOptions(tid, rawOptions);
  const description = [stripHtml(msc.shortDescription), stripHtml(msc.longDescription)].filter(Boolean).join("\n").replace(/\s+\n/g, "\n").trim();
  const specs = Object.fromEntries(Object.entries((msc.customValues ?? {}) as Record<string, string>).filter(([, v]) => typeof v === "string" && v.trim()));
  const { system, user } = scriptPrompt({ name: msc.name, brand: msc.brand, category: msc.category, description, specs, imageCount }, options);
  try {
    const text = await generateText({ ...cfg, userId: (await currentUserId()) ?? undefined }, system, user, 4000, { json: true, feature: "product-video" });
    const script = normalizeVideoScript(extractJson<unknown>(text), options, imageCount);
    if (script.scenes.length < 2) return { ok: false, error: "AI geçerli bir senaryo üretemedi; tekrar deneyin." };
    if (!script.title) script.title = msc.name.slice(0, 100);
    const job = await createProductVideoJob(tid, { mscId, options, script, createdBy: await currentUserId() });
    return { ok: true, job };
  } catch (e) {
    if (e instanceof AiFreeExhaustedError) return { ok: false, error: e.message };
    return { ok: false, error: `Senaryo yazılamadı: ${(e as Error).message}` };
  }
}

async function ownedJob(jobId: string): Promise<{ tid: string; job: ProductVideoJobRow } | { error: string }> {
  const tid = await currentTenantId();
  if (!tid || !isUuid(jobId)) return { error: "Oturum bulunamadı." };
  const job = await getProductVideoJob(tid, jobId);
  return job ? { tid, job } : { error: "Video işi bulunamadı." };
}

export async function saveVideoScriptAction(jobId: string, rawScript: unknown, rawOptions: unknown): Promise<{ ok: boolean; job?: ProductVideoJobRow; error?: string }> {
  const r = await ownedJob(jobId);
  if ("error" in r) return { ok: false, error: r.error };
  const msc = await getMasterStockCard(r.tid, r.job.mscId);
  const options = await effectiveOptions(r.tid, rawOptions);
  const script: ProductVideoScript = normalizeVideoScript(rawScript, options, Math.min(10, (msc?.images ?? []).length));
  if (!script.scenes.length) return { ok: false, error: "En az bir sahne olmalı." };
  if (!(await saveProductVideoScript(r.tid, jobId, { script, options }))) return { ok: false, error: "Video üretilirken senaryo değiştirilemez." };
  return { ok: true, job: (await getProductVideoJob(r.tid, jobId)) ?? undefined };
}

export async function renderVideoAction(jobId: string): Promise<{ ok: boolean; job?: ProductVideoJobRow; error?: string }> {
  const r = await ownedJob(jobId);
  if ("error" in r) return { ok: false, error: r.error };
  if (!r.job.script.scenes?.length) return { ok: false, error: "Senaryoda sahne yok." };
  const v = r.job.options.voice;
  const eng = localVoiceEngines();
  if (v.provider === "ema" && !eng.ema) return { ok: false, error: "Ücretsiz Türkçe ses motoru bu sunucuda kurulu değil; başka bir ses seçin." };
  if (v.provider === "piper" && !eng.piper.includes(v.voiceId)) return { ok: false, error: "Seçilen ücretsiz İngilizce ses bu sunucuda kurulu değil." };
  if (!(await queueProductVideoJob(r.tid, jobId))) return { ok: false, error: "Bu video zaten üretiliyor." };
  try { await enqueueProductVideo({ tenantId: r.tid, jobId }); }
  catch (e) { await cancelProductVideoJob(r.tid, jobId); return { ok: false, error: `Kuyruğa alınamadı: ${(e as Error).message}` }; }
  return { ok: true, job: (await getProductVideoJob(r.tid, jobId)) ?? undefined };
}

export async function getVideoJobAction(jobId: string): Promise<ProductVideoJobRow | null> {
  const r = await ownedJob(jobId);
  return "error" in r ? null : r.job;
}

export async function cancelVideoAction(jobId: string): Promise<{ ok: boolean }> {
  const r = await ownedJob(jobId);
  if ("error" in r) return { ok: false };
  return { ok: await cancelProductVideoJob(r.tid, jobId) };
}

export async function deleteVideoJobAction(jobId: string): Promise<{ ok: boolean; error?: string }> {
  const r = await ownedJob(jobId);
  if ("error" in r) return { ok: false, error: r.error };
  // Üretilen MP4 dosyası silinmez: karta eklenmiş ve sitelere gitmiş olabilir.
  return (await deleteProductVideoJob(r.tid, jobId)) ? { ok: true } : { ok: false, error: "Üretim sürerken silinemez; önce iptal edin." };
}
