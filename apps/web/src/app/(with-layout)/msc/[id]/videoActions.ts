"use server";
// Ürün detayı > Fotoğraf & Video > "AI ile video oluştur": senaryo (senkron AI) → düzenleme → render (worker `video-runs`).
// Ücretli sağlayıcılar hesabın kendi anahtarlarıyla çalışır; ücretli adımlar işin bütçe tavanıyla sınırlı.
// Sahip (0194): MSC kartı ya da affiliate ürün (Affiliate > İçerikler > ürün içerikleri > Video / yazı > Video). Kaynak verisi
// `lib/productVideo/source`; affiliate'te yardımcı ürün ve kendi video kesiti yok, senaryo güvenli moddadır (fiyat/puan/yorum alıntısı yok,
// nötr kapanış). Senaryo taslağı + render kuyruğu `lib/productVideo/draft.ts` (yazıya bağlı video da aynı yolu kullanır).
import {
  getMasterStockCard, getActiveAiConfigForTenant, getTenantAiSettings, getVideoProviderKeysForTenant,
  getProductVideoJob, listProductVideoJobsFor, saveProductVideoScript,
  cancelProductVideoJob, deleteProductVideoJob, markPublicationsPendingFields, productVideoJobOwner, getAffiliateOwnVideos,
  setAffiliateOwnVideos, listAffiliatePublications,
  type MscVideo, type ProductVideoJobRow, type ProductVideoScript, type ProductVideoOwner, type AffiliateOwnVideo,
} from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { normalizeVideoScript, ownVideosOf } from "@/lib/productVideo/plan";
import { loadVideoOwner } from "@/lib/productVideo/source";
import { localVoiceEngines, listElevenVoices } from "@/lib/productVideo/tts";
import { draftVideoJob, startVideoRender, effectiveVideoOptions } from "@/lib/productVideo/draft";
import { VIDEO_MAX } from "@/lib/msc/videos";
import { publishAffiliateProduct } from "@/lib/affiliate/publish";
import { updateMsc } from "../actions";

const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** İstemciden gelen sahip: düz kimlik = MSC (eski çağrılar), ya da { kind, id }. Geçersizse null. */
export type VideoOwnerRef = ProductVideoOwner | string;
function toOwner(ref: VideoOwnerRef): ProductVideoOwner | null {
  const o = typeof ref === "string" ? { kind: "msc" as const, id: ref } : ref;
  if (!o || typeof o !== "object" || typeof o.id !== "string" || !isUuid(o.id)) return null;
  return o.kind === "msc" || o.kind === "affiliate" ? { kind: o.kind, id: o.id } : null;
}

export interface VideoStudioInfo {
  imageCount: number;
  engines: { ema: boolean; piper: string[] };
  keys: { gemini: boolean; elevenlabs: boolean; fal: boolean; pexels: boolean; pixabay: boolean };
  aiReady: boolean;
  jobs: ProductVideoJobRow[];
  /** Kartın sahnede kullanılabilecek kendi video dosyaları (AI ile üretilenler hariç). Affiliate'te boş. */
  ownVideos: { url: string; title: string }[];
  /** Varsayılan video dili (MSC: tr; affiliate: ürünün içerik dili). */
  defaultLang: string;
  /** Affiliate ürün: platform (görsel kullanım uyarısı), teklif mi (video ana ürüne eklenir). */
  affiliate?: { kind: "amazon" | "etsy" | "ebay"; platform: string; isOffer: boolean };
}

export async function getVideoStudioInfo(ref: VideoOwnerRef): Promise<VideoStudioInfo | { error: string }> {
  const tid = await currentTenantId();
  const owner = toOwner(ref);
  if (!tid || !owner) return { error: "Oturum bulunamadı." };
  const [data, s, ai, jobs] = await Promise.all([
    loadVideoOwner(tid, owner), getTenantAiSettings(tid), getActiveAiConfigForTenant(tid), listProductVideoJobsFor(tid, owner),
  ]);
  if (!data) return { error: "Ürün bulunamadı." };
  return {
    imageCount: data.images.length,
    engines: localVoiceEngines(),
    keys: { gemini: s.geminiKeySet, elevenlabs: s.elevenlabsKeySet, fal: s.falKeySet, pexels: s.pexelsKeySet, pixabay: s.pixabayKeySet },
    aiReady: !!ai,
    jobs,
    ownVideos: owner.kind === "msc" ? ownVideosOf(data.videos, aiOutputs(jobs)) : [],
    defaultLang: data.defaultLang,
    ...(data.affiliate ? { affiliate: { kind: data.affiliate.kind, platform: data.affiliate.platform, isOffer: data.affiliate.isOffer } } : {}),
  };
}

const aiOutputs = (jobs: ProductVideoJobRow[]) => jobs.flatMap((j) => (j.output?.url ? [j.output.url] : []));

export async function getElevenVoicesAction(): Promise<{ ok: boolean; voices?: { id: string; name: string; labels: string }[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  const keys = await getVideoProviderKeysForTenant(tid);
  if (!keys.elevenlabs) return { ok: false, error: "ElevenLabs anahtarı tanımlı değil (Entegrasyonlar)." };
  try { return { ok: true, voices: await listElevenVoices(keys.elevenlabs) }; } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function draftVideoScriptAction(ref: VideoOwnerRef, rawOptions: unknown): Promise<{ ok: boolean; job?: ProductVideoJobRow; error?: string }> {
  const tid = await currentTenantId();
  const owner = toOwner(ref);
  if (!tid || !owner) return { ok: false, error: "Oturum bulunamadı." };
  return draftVideoJob(tid, owner, rawOptions, await currentUserId());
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
  const data = await loadVideoOwner(r.tid, productVideoJobOwner(r.job));
  const options = await effectiveVideoOptions(r.tid, rawOptions);
  // Yardımcı ürünler ve kendi video listesi senaryo yazılırken sunucuda belirlenir; istemciden gelen değiştirilmez
  // (başka kartın/kiracının dosyası işe yazılamasın). Değiştirmek = senaryoyu yeniden yazmak.
  options.companions = r.job.options.companions ?? [];
  options.companionNote = r.job.options.companionNote;
  options.ownVideos = r.job.options.ownVideos ?? [];
  if (!options.ownVideos.length) options.sources = { ...options.sources, ownClips: false };
  options.template = r.job.options.template;
  const script: ProductVideoScript = normalizeVideoScript(rawScript, options, data?.images.length ?? 0);
  if (!script.scenes.length) return { ok: false, error: "En az bir sahne olmalı." };
  if (!(await saveProductVideoScript(r.tid, jobId, { script, options }))) return { ok: false, error: "Video üretilirken senaryo değiştirilemez." };
  return { ok: true, job: (await getProductVideoJob(r.tid, jobId)) ?? undefined };
}

export async function renderVideoAction(jobId: string): Promise<{ ok: boolean; job?: ProductVideoJobRow; error?: string }> {
  const r = await ownedJob(jobId);
  if ("error" in r) return { ok: false, error: r.error };
  return startVideoRender(r.tid, r.job);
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
 * Affiliate ürün: video `own_videos`'a eklenir/çıkarılır ve ürünün yayında olduğu affiliate sitelerde HEMEN yeniden yayınlanır
 * (`_pa_videos`; dosya eklentinin /videos/sideload ucuyla sitenin medyasına iner, hazır olana kadar PivoXML adresinden oynar).
 */
export async function setVideoJobPublishedAction(jobId: string, on: boolean): Promise<{ ok: boolean; videos?: MscVideo[]; sites?: number; error?: string }> {
  const r = await ownedJob(jobId);
  if ("error" in r) return { ok: false, error: r.error };
  const out = r.job.output;
  if (r.job.status !== "done" || !out) return { ok: false, error: "Video henüz hazır değil." };
  const owner = productVideoJobOwner(r.job);
  if (owner.kind === "affiliate") return setAffiliateVideoPublished(r.tid, owner.id, r.job, out, on);
  const mscId = owner.id;
  const msc = await getMasterStockCard(r.tid, mscId);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };
  const current = (msc.videos ?? []) as MscVideo[];
  const has = current.some((v) => v.kind === "file" && v.url === out.url);
  let next = current;
  if (on && !has) {
    if (current.length >= VIDEO_MAX) return { ok: false, error: `En fazla ${VIDEO_MAX} video eklenebilir.` };
    next = [...current, { kind: "file", url: out.url, name: `${(r.job.script.title || "AI video").slice(0, 80)}.mp4`, size: out.sizeBytes, mime: "video/mp4", ...(r.job.script.title ? { title: r.job.script.title } : {}) }];
  } else if (!on && has) next = current.filter((v) => !(v.kind === "file" && v.url === out.url));
  if (next !== current) {
    const saved = await updateMsc(mscId, { videos: next });
    if (!saved.ok) return { ok: false, error: saved.error };
  }
  const sites = await markPublicationsPendingFields(r.tid, [mscId], ["videos"]).catch(() => 0);
  const fresh = await getMasterStockCard(r.tid, mscId);
  return { ok: true, videos: (fresh?.videos ?? next) as MscVideo[], sites };
}

/** Affiliate: `own_videos` listesini değiştirir ve ürünün yayında olduğu sitelerde hemen yeniden yayınlar. */
async function setAffiliateVideoPublished(tid: string, productId: string, job: ProductVideoJobRow, out: NonNullable<ProductVideoJobRow["output"]>, on: boolean): Promise<{ ok: boolean; videos?: MscVideo[]; sites?: number; error?: string }> {
  const current = await getAffiliateOwnVideos(tid, productId);
  if (!current) return { ok: false, error: "Ürün bulunamadı." };
  const has = current.some((v) => v.kind === "file" && v.url === out.url);
  let next: AffiliateOwnVideo[] = current;
  if (on && !has) {
    if (current.length >= VIDEO_MAX) return { ok: false, error: `En fazla ${VIDEO_MAX} video eklenebilir.` };
    const title = job.script.title?.trim();
    next = [...current, {
      kind: "file", url: out.url, name: `${(title || "AI video").slice(0, 80)}.mp4`, size: out.sizeBytes, mime: "video/mp4",
      poster: out.poster ?? null, jobId: job.id, ...(title ? { title } : {}),
    }];
  } else if (!on && has) next = current.filter((v) => !(v.kind === "file" && v.url === out.url));
  if (next !== current && !(await setAffiliateOwnVideos(tid, productId, next))) return { ok: false, error: "Ürün bulunamadı." };
  // Yayındaki sitelerde hemen güncelle (sırayla; her site bağımsız — biri hata verse diğerleri sürer).
  const pubs = (await listAffiliatePublications(tid, productId)).filter((p) => p.status === "published" && p.wooProductId);
  let sites = 0;
  const errors: string[] = [];
  for (const p of pubs) {
    const res = await publishAffiliateProduct(tid, productId, p.channelId).catch((e) => ({ ok: false, error: (e as Error).message }));
    if (res.ok) sites++; else errors.push(`${p.channelName}: ${res.error ?? "hata"}`);
  }
  if (errors.length && !sites) return { ok: false, videos: next as MscVideo[], sites: 0, error: `Video ürüne kaydedildi ama sitede güncellenemedi — ${errors.join(" · ").slice(0, 400)}` };
  return { ok: true, videos: next as MscVideo[], sites };
}
