// AI ürün videosu: senaryo taslağı (senkron AI) + render kuyruğu — SUNUCU (eylemlerden çağrılır; worker'a girmez).
// Ürün detayı > Fotoğraf & Video (MSC) ve Affiliate > İçerikler (ürün videoları + yazıya bağlı video) aynı yolu kullanır.
// Sahip (0194): MSC kartı ya da affiliate ürün. Affiliate'te yardımcı ürün / kendi video kesiti yok, senaryo güvenli moddadır.
import path from "node:path";
import {
  getMasterStockCard, getActiveAiConfigForTenant, getTenantAiSettings, createProductVideoJob, listProductVideoJobsFor,
  queueProductVideoJob, cancelProductVideoJob, getProductVideoJob,
  type ProductVideoJobRow, type ProductVideoOptions, type ProductVideoOwner,
} from "@velocity/db";
import { generateText, extractJson, AiFreeExhaustedError } from "../ai/generate";
import { normalizeVideoOptions, normalizeVideoScript, ownVideosOf, scriptPrompt, templateById, type ScriptSource } from "./plan";
import { loadVideoOwner, cardSpecs } from "./source";
import { probeDuration } from "./ffmpeg";
import { localVoiceEngines } from "./tts";
import { enqueueProductVideo } from "./queue";
import { stripHtml } from "../siteFeeds/xml";

const aiOutputs = (jobs: ProductVideoJobRow[]) => jobs.flatMap((j) => (j.output?.url ? [j.output.url] : []));
const cardText = (m: { shortDescription?: string | null; longDescription?: string | null }) =>
  [stripHtml(m.shortDescription), stripHtml(m.longDescription)].filter(Boolean).join("\n").replace(/\s+\n/g, "\n").trim();

/** Seçilen kaynakları hesabın anahtarlarına göre kapatır (anahtar yoksa senaryoya o tür sahne yazılmaz). */
export async function effectiveVideoOptions(tid: string, raw: unknown): Promise<ProductVideoOptions> {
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

/** Ses seçiminin bu sunucuda/hesapta kullanılabilirliği (render öncesi); sorun varsa Türkçe hata metni. */
export async function voiceProblem(tid: string, v: ProductVideoOptions["voice"]): Promise<string | null> {
  const eng = localVoiceEngines();
  if (v.provider === "ema" && !eng.ema) return "Ücretsiz Türkçe ses motoru bu sunucuda kurulu değil; başka bir ses seçin.";
  if (v.provider === "piper" && !eng.piper.includes(v.voiceId)) return "Seçilen ücretsiz İngilizce ses bu sunucuda kurulu değil.";
  if (v.provider === "gemini" || v.provider === "elevenlabs") {
    const s = await getTenantAiSettings(tid);
    if (v.provider === "gemini" && !s.geminiKeySet) return "Gemini sesi için Entegrasyonlar'da Gemini anahtarı gerekli (bu dilde ücretsiz ses yok).";
    if (v.provider === "elevenlabs" && (!s.elevenlabsKeySet || !v.voiceId)) return "ElevenLabs için anahtar ve ses seçimi gerekli.";
  }
  return null;
}

/** Senaryoyu AI ile yazar ve "script" durumunda video işi açar. */
export async function draftVideoJob(tid: string, owner: ProductVideoOwner, rawOptions: unknown, userId?: string | null): Promise<{ ok: boolean; job?: ProductVideoJobRow; error?: string }> {
  const options = await effectiveVideoOptions(tid, rawOptions);
  const data = await loadVideoOwner(tid, owner, options.lang);
  if (!data) return { ok: false, error: "Ürün bulunamadı." };
  if (data.affiliate?.isOffer) return { ok: false, error: "Bu ürün başka bir ürünün teklifi; sitede ana ürünün sayfasında görünür. Videoyu ana ürün için üretin." };
  const imageCount = data.images.length;
  if (!imageCount) return { ok: false, error: "Video için üründe en az bir fotoğraf olmalı." };
  const cfg = await getActiveAiConfigForTenant(tid);
  if (!cfg) return { ok: false, error: "Senaryo için bir AI modeli tanımlı değil (Entegrasyonlar)." };
  if (options.mode === "ai" && options.sources.aiClip === "off") return { ok: false, error: "AI hareketli video için Entegrasyonlar'da fal.ai anahtarı gerekli." };
  const comps: NonNullable<ScriptSource["companions"]> = [];
  const companions: NonNullable<ProductVideoOptions["companions"]> = [];
  let ownVideos: { url: string; title: string }[] = [];
  if (owner.kind === "msc") {
    // Yardımcı ürünler: yalnız bu hesabın kartları (RLS); ad/görseller karttan tazelenir. Ana ürün yardımcı olamaz.
    for (const c of options.companions ?? []) {
      if (c.id === owner.id) continue;
      const m = await getMasterStockCard(tid, c.id);
      if (!m) continue;
      const images = (m.images ?? []).slice(0, 10);
      companions.push({ id: m.id, name: m.name.slice(0, 120), images });
      comps.push({ name: m.name, brand: m.brand, category: m.category, description: cardText(m), specs: cardSpecs(m), imageCount: images.length });
    }
    // Kartın kendi videoları (seçiliyse): listeyi işe dondur — own_clip sahneleri bu sırayı kullanır.
    if (options.sources.ownClips) ownVideos = ownVideosOf(data.videos, aiOutputs(await listProductVideoJobsFor(tid, owner)));
  } else {
    // Affiliate: yardımcı ürün (MSC kartı) ve kendi video kesiti yok; "Birlikte kullanım" şablonu kullanılamaz.
    delete options.companionNote;
    if (templateById(options.template).needsCompanion) options.template = "usage";
  }
  options.companions = companions;
  options.ownVideos = ownVideos;
  if (!ownVideos.length) options.sources = { ...options.sources, ownClips: false };
  const ownClips = await Promise.all(ownVideos.map(async (v) => ({
    title: v.title,
    seconds: await probeDuration(path.join(process.cwd(), "public", v.url)).then((d) => Math.round(d)).catch(() => null),
  })));
  const { system, user } = scriptPrompt({ ...data.source, imageCount, companions: comps, ownClips }, options);
  try {
    const text = await generateText({ ...cfg, userId: userId ?? undefined }, system, user, 4000, { json: true, feature: "product-video" });
    const script = normalizeVideoScript(extractJson<unknown>(text), options, imageCount);
    if (script.scenes.length < 2) return { ok: false, error: "AI geçerli bir senaryo üretemedi; tekrar deneyin." };
    if (!script.title) script.title = data.source.name.slice(0, 100);
    const job = await createProductVideoJob(tid, { owner, options, script, createdBy: userId ?? null });
    return { ok: true, job };
  } catch (e) {
    if (e instanceof AiFreeExhaustedError) return { ok: false, error: e.message };
    return { ok: false, error: `Senaryo yazılamadı: ${(e as Error).message}` };
  }
}

/** Senaryosu hazır işi render kuyruğuna alır (CAS: aynı iş iki kez kuyruğa girmez). */
export async function startVideoRender(tid: string, job: ProductVideoJobRow): Promise<{ ok: boolean; job?: ProductVideoJobRow; error?: string }> {
  if (!job.script.scenes?.length) return { ok: false, error: "Senaryoda sahne yok." };
  const bad = await voiceProblem(tid, job.options.voice);
  if (bad) return { ok: false, error: bad };
  if (!(await queueProductVideoJob(tid, job.id))) return { ok: false, error: "Bu video zaten üretiliyor." };
  try { await enqueueProductVideo({ tenantId: tid, jobId: job.id }); }
  catch (e) { await cancelProductVideoJob(tid, job.id); return { ok: false, error: `Kuyruğa alınamadı: ${(e as Error).message}` }; }
  return { ok: true, job: (await getProductVideoJob(tid, job.id)) ?? undefined };
}
