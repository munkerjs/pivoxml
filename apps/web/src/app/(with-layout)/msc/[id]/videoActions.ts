"use server";
// Ürün detayı > Fotoğraf & Video > "AI ile video oluştur": senaryo (senkron AI) → düzenleme → render (worker `video-runs`).
// Ücretli sağlayıcılar hesabın kendi anahtarlarıyla çalışır; ücretli adımlar işin bütçe tavanıyla sınırlı.
import {
  getMasterStockCard, getActiveAiConfigForTenant, getTenantAiSettings, getVideoProviderKeysForTenant,
  createProductVideoJob, getProductVideoJob, listProductVideoJobs, saveProductVideoScript, queueProductVideoJob,
  cancelProductVideoJob, deleteProductVideoJob, markPublicationsPendingFields, type MscVideo, type ProductVideoJobRow,
  type ProductVideoOptions, type ProductVideoScript,
} from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { generateText, extractJson, AiFreeExhaustedError } from "@/lib/ai/generate";
import { stripHtml } from "@/lib/siteFeeds/xml";
import { normalizeVideoOptions, normalizeVideoScript, ownVideosOf, scriptPrompt, type ScriptSource } from "@/lib/productVideo/plan";
import { probeDuration } from "@/lib/productVideo/ffmpeg";
import path from "node:path";
import { localVoiceEngines, listElevenVoices } from "@/lib/productVideo/tts";
import { enqueueProductVideo } from "@/lib/productVideo/queue";
import { VIDEO_MAX } from "@/lib/msc/videos";
import { updateMsc } from "../actions";

const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export interface VideoStudioInfo {
  imageCount: number;
  engines: { ema: boolean; piper: string[] };
  keys: { gemini: boolean; elevenlabs: boolean; fal: boolean; pexels: boolean; pixabay: boolean };
  aiReady: boolean;
  jobs: ProductVideoJobRow[];
  /** Kartın sahnede kullanılabilecek kendi video dosyaları (AI ile üretilenler hariç). */
  ownVideos: { url: string; title: string }[];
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
    ownVideos: ownVideosOf((msc.videos ?? []) as { kind: string; url?: string; title?: string; name?: string }[], aiOutputs(jobs)),
  };
}

const aiOutputs = (jobs: ProductVideoJobRow[]) => jobs.flatMap((j) => (j.output?.url ? [j.output.url] : []));
const cardText = (m: { shortDescription?: string | null; longDescription?: string | null }) =>
  [stripHtml(m.shortDescription), stripHtml(m.longDescription)].filter(Boolean).join("\n").replace(/\s+\n/g, "\n").trim();
const cardSpecs = (m: { customValues?: unknown }) => Object.fromEntries(Object.entries((m.customValues ?? {}) as Record<string, string>).filter(([, v]) => typeof v === "string" && v.trim()));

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
      ownClips: !!o.sources.ownClips,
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
  if (options.mode === "ai" && options.sources.aiClip === "off") return { ok: false, error: "AI hareketli video için Entegrasyonlar'da fal.ai anahtarı gerekli." };
  // Yardımcı ürünler: yalnız bu hesabın kartları (RLS); ad/görseller karttan tazelenir. Ana ürün yardımcı olamaz.
  const comps: NonNullable<ScriptSource["companions"]> = [];
  const companions: NonNullable<ProductVideoOptions["companions"]> = [];
  for (const c of options.companions ?? []) {
    if (c.id === mscId) continue;
    const m = await getMasterStockCard(tid, c.id);
    if (!m) continue;
    const images = (m.images ?? []).slice(0, 10);
    companions.push({ id: m.id, name: m.name.slice(0, 120), images });
    comps.push({ name: m.name, brand: m.brand, category: m.category, description: cardText(m), specs: cardSpecs(m), imageCount: images.length });
  }
  options.companions = companions;
  // Kartın kendi videoları (seçiliyse): listeyi işe dondur — own_clip sahneleri bu sırayı kullanır.
  const ownVideos = options.sources.ownClips ? ownVideosOf((msc.videos ?? []) as { kind: string; url?: string; title?: string; name?: string }[], aiOutputs(await listProductVideoJobs(tid, mscId))) : [];
  options.ownVideos = ownVideos;
  if (!ownVideos.length) options.sources = { ...options.sources, ownClips: false };
  const ownClips = await Promise.all(ownVideos.map(async (v) => ({
    title: v.title,
    seconds: await probeDuration(path.join(process.cwd(), "public", v.url)).then((d) => Math.round(d)).catch(() => null),
  })));
  const { system, user } = scriptPrompt({ name: msc.name, brand: msc.brand, category: msc.category, description: cardText(msc), specs: cardSpecs(msc), imageCount, companions: comps, ownClips }, options);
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
  // Yardımcı ürünler ve kendi video listesi senaryo yazılırken sunucuda belirlenir; istemciden gelen değiştirilmez
  // (başka kartın/kiracının dosyası işe yazılamasın). Değiştirmek = senaryoyu yeniden yazmak.
  options.companions = r.job.options.companions ?? [];
  options.companionNote = r.job.options.companionNote;
  options.ownVideos = r.job.options.ownVideos ?? [];
  if (!options.ownVideos.length) options.sources = { ...options.sources, ownClips: false };
  options.template = r.job.options.template;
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

/**
 * "Sitede yayınla" anahtarı: üretilen videoyu kartın video listesine HEMEN ekler/çıkarır ve yayındaki sitelere gönderim için
 * sıraya alır (drain ≤5 dk; dosya sitede arka planda iner). Formun kaydedilmesini beklemez — eskiden yalnız formu değiştiriyordu,
 * ürün kaydedilmeyince video siteye hiç gitmiyordu. Dönen liste formun durumuna yazılır (sonraki form kaydı aynı listeyi yazar).
 */
export async function setVideoJobPublishedAction(jobId: string, on: boolean): Promise<{ ok: boolean; videos?: MscVideo[]; sites?: number; error?: string }> {
  const r = await ownedJob(jobId);
  if ("error" in r) return { ok: false, error: r.error };
  const out = r.job.output;
  if (r.job.status !== "done" || !out) return { ok: false, error: "Video henüz hazır değil." };
  const msc = await getMasterStockCard(r.tid, r.job.mscId);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };
  const current = (msc.videos ?? []) as MscVideo[];
  const has = current.some((v) => v.kind === "file" && v.url === out.url);
  let next = current;
  if (on && !has) {
    if (current.length >= VIDEO_MAX) return { ok: false, error: `En fazla ${VIDEO_MAX} video eklenebilir.` };
    next = [...current, { kind: "file", url: out.url, name: `${(r.job.script.title || "AI video").slice(0, 80)}.mp4`, size: out.sizeBytes, mime: "video/mp4", ...(r.job.script.title ? { title: r.job.script.title } : {}) }];
  } else if (!on && has) next = current.filter((v) => !(v.kind === "file" && v.url === out.url));
  if (next !== current) {
    const saved = await updateMsc(r.job.mscId, { videos: next });
    if (!saved.ok) return { ok: false, error: saved.error };
  }
  const sites = await markPublicationsPendingFields(r.tid, [r.job.mscId], ["videos"]).catch(() => 0);
  const fresh = await getMasterStockCard(r.tid, r.job.mscId);
  return { ok: true, videos: (fresh?.videos ?? next) as MscVideo[], sites };
}
