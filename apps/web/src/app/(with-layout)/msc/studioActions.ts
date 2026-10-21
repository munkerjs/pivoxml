"use server";
// Görsel Stüdyosu (AI'sız standartlaştırma) sunucu aksiyonları: tek görsel işleme + geçmiş galeri + varsayılanlar +
// arka plan toplu iş (worker image-studio-runs).
import { unlink } from "node:fs/promises";
import path from "node:path";
import {
  getMasterStockCard, listStudioImages, markStudioImagesApplied, deleteStudioImage, getStudioDefaults, setStudioDefaults,
  categoryMaxDimension, getTenantAiSettings, getImageProviderKeysForTenant, listCategoryPeers, type StudioImageRow,
} from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { generateAiProductImage } from "@/lib/imageStudio/ai";
import type { AiRole } from "@/lib/imageStudio/aiCatalog";
import { sanitizeStudio, StudioSkip, trimmedPreview, type StudioSettings } from "@/lib/imageStudio/process";
import { loadImageBytes } from "@/lib/imageStudio/io";
import { processOne } from "@/lib/imageStudio/run";
import { enqueueImageStudio, readImageStudioProgress, setImageStudioCancel, clearImageStudioCancel, writeImageStudioProgress, type ImageStudioProgress } from "@/lib/imageStudio/queue";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface StudioContext {
  ok: boolean; error?: string;
  defaults: StudioSettings; falKeySet: boolean; ideogramKeySet: boolean;
  history: StudioImageRow[];
  hasDimensions: boolean;
}

export async function getStudioContext(mscId: string): Promise<StudioContext> {
  const tid = await currentTenantId();
  const empty = { defaults: sanitizeStudio(null), falKeySet: false, ideogramKeySet: false, history: [], hasDimensions: false };
  if (!tid || !UUID.test(mscId)) return { ok: false, error: "Oturum yok.", ...empty };
  const [card, defs, ai, history] = await Promise.all([getMasterStockCard(tid, mscId), getStudioDefaults(tid), getTenantAiSettings(tid), listStudioImages(tid, mscId)]);
  if (!card) return { ok: false, error: "Ürün bulunamadı.", ...empty };
  return {
    ok: true, defaults: sanitizeStudio(defs as Partial<StudioSettings>), falKeySet: ai.falKeySet, ideogramKeySet: ai.ideogramKeySet, history,
    hasDimensions: [card.en, card.boy, card.yukseklik].some((v) => Number(v) > 0),
  };
}

export interface StudioProcessResult {
  ok: boolean; error?: string; skipped?: boolean;
  url?: string; historyId?: string;
  stats?: { bytesIn: number; bytesOut: number; width: number; height: number; upscale: number; backgroundRemoved: boolean };
}

/** Tek görseli işler (önizleme = kaydedilmiş sonuç; geçmişe düşer). Ürüne uygulama formda yapılır. */
export async function studioProcessImage(mscId: string, sourceUrl: string, settings: Partial<StudioSettings>): Promise<StudioProcessResult> {
  const tid = await currentTenantId();
  if (!tid || !UUID.test(mscId)) return { ok: false, error: "Oturum yok." };
  if (typeof sourceUrl !== "string" || !(sourceUrl.startsWith("/uploads/") || /^https?:\/\//i.test(sourceUrl))) return { ok: false, error: "Görsel adresi geçersiz." };
  const card = await getMasterStockCard(tid, mscId);
  if (!card) return { ok: false, error: "Ürün bulunamadı." };
  const s = sanitizeStudio(settings);
  try {
    const falKey = s.removeBackground ? (await getImageProviderKeysForTenant(tid)).fal : null;
    const groupMax = s.mode === "proportional" && card.category ? await categoryMaxDimension(tid, card.category) : 0;
    const r = await processOne(tid, card, sourceUrl, s, { falKey, groupMax });
    return { ok: true, url: r.url, historyId: r.historyId, stats: { bytesIn: r.result.bytesIn, bytesOut: r.result.bytesOut, width: r.result.width, height: r.result.height, upscale: r.result.upscale, backgroundRemoved: r.result.backgroundRemoved } };
  } catch (e) {
    if (e instanceof StudioSkip) return { ok: false, skipped: true, error: e.message };
    return { ok: false, error: (e as Error).message.slice(0, 300) };
  }
}

/** AI ile ürün görseli üret (fal.ai / Ideogram). Sonuç geçmişe "AI" olarak düşer; ürüne uygulama formda. */
export async function studioGenerateAi(mscId: string, input: {
  sourceUrl: string; role: AiRole; templateId: string; modelId: string; userPrompt?: string; referenceUrl?: string | null; settings: Partial<StudioSettings>;
}): Promise<StudioProcessResult & { costUsd?: number; model?: string }> {
  const tid = await currentTenantId();
  if (!tid || !UUID.test(mscId)) return { ok: false, error: "Oturum yok." };
  const okUrl = (u: unknown) => typeof u === "string" && (u.startsWith("/uploads/") || /^https?:\/\//i.test(u));
  if (!okUrl(input?.sourceUrl) || (input.referenceUrl && !okUrl(input.referenceUrl))) return { ok: false, error: "Görsel adresi geçersiz." };
  const card = await getMasterStockCard(tid, mscId);
  if (!card) return { ok: false, error: "Ürün bulunamadı." };
  try {
    const r = await generateAiProductImage(tid, await currentUserId().catch(() => null), card, {
      sourceUrl: input.sourceUrl, role: input.role === "main" ? "main" : "alt", templateId: String(input.templateId), modelId: String(input.modelId),
      userPrompt: typeof input.userPrompt === "string" ? input.userPrompt.slice(0, 600) : "", referenceUrl: input.referenceUrl ?? null, settings: sanitizeStudio(input.settings),
    });
    return { ok: true, url: r.url, historyId: r.historyId, costUsd: r.costUsd, model: r.model,
      stats: { bytesIn: r.result.bytesIn, bytesOut: r.result.bytesOut, width: r.result.width, height: r.result.height, upscale: r.result.upscale, backgroundRemoved: r.result.backgroundRemoved } };
  } catch (e) { return { ok: false, error: (e as Error).message.slice(0, 300) }; }
}

export interface PeerPreview { id: string; name: string; self: boolean; dataUrl: string; width: number; height: number; white: boolean }
/** Kategori karşılaştırması: bu ürün + aynı kategoriden birkaç ürünün kırpılmış önizlemesi (doluluk/hiza istemcide anlık). */
export async function studioCategoryPeers(mscId: string, sourceUrl: string, count = 4): Promise<{ ok: boolean; error?: string; category?: string; items: PeerPreview[] }> {
  const tid = await currentTenantId();
  if (!tid || !UUID.test(mscId)) return { ok: false, error: "Oturum yok.", items: [] };
  const card = await getMasterStockCard(tid, mscId);
  if (!card) return { ok: false, error: "Ürün bulunamadı.", items: [] };
  if (!card.category) return { ok: false, error: "Ürünün kategorisi yok — karşılaştırma için kategori gerekli.", items: [] };
  const peers = await listCategoryPeers(tid, card.category, card.id, Math.min(6, Math.max(2, count)));
  const list = [{ id: card.id, name: card.name ?? "", image: sourceUrl || card.images?.[0] || "", self: true }, ...peers.map((p) => ({ ...p, self: false }))].filter((x) => x.image);
  const items = (await Promise.all(list.map(async (x) => {
    try {
      const p = await trimmedPreview(await loadImageBytes(x.image));
      return { id: x.id, name: x.name, self: x.self, dataUrl: `data:image/webp;base64,${p.data.toString("base64")}`, width: p.width, height: p.height, white: p.white };
    } catch { return null; }
  }))).filter((x): x is PeerPreview => !!x);
  if (items.length < 2) return { ok: false, error: "Bu kategoride karşılaştırılacak görselli başka ürün bulunamadı.", category: card.category, items };
  return { ok: true, category: card.category, items };
}

export async function studioMarkApplied(ids: string[]): Promise<void> {
  const tid = await currentTenantId();
  if (!tid) return;
  await markStudioImagesApplied(tid, (ids ?? []).filter((x) => UUID.test(x)).slice(0, 50));
}

/** Geçmişten sil: üründe kullanılıyorsa engelle; dosya yalnız kendi stüdyo klasörümüzdeyse silinir. */
export async function studioDeleteImage(mscId: string, id: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid || !UUID.test(id) || !UUID.test(mscId)) return { ok: false, error: "Geçersiz istek." };
  const card = await getMasterStockCard(tid, mscId);
  const row = (await listStudioImages(tid, mscId, 200)).find((r) => r.id === id);
  if (!row) return { ok: false, error: "Görsel bulunamadı." };
  if (card?.images?.includes(row.url)) return { ok: false, error: "Bu görsel üründe kullanılıyor — önce Görseller'den kaldırıp kaydedin." };
  await deleteStudioImage(tid, id);
  const m = new RegExp(`^/uploads/studio/${tid}/([0-9a-f]{24}\\.(webp|jpg|png))$`).exec(row.url);
  if (m) { try { await unlink(path.join(process.cwd(), "public", "uploads", "studio", tid, m[1])); } catch { /* yok say */ } }
  return { ok: true };
}

export async function saveStudioDefaultsAction(settings: Partial<StudioSettings>): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await setStudioDefaults(tid, { ...sanitizeStudio(settings) });
  return { ok: true };
}

export async function getStudioDefaultsAction(): Promise<{ defaults: StudioSettings; falKeySet: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { defaults: sanitizeStudio(null), falKeySet: false };
  const [d, ai] = await Promise.all([getStudioDefaults(tid), getTenantAiSettings(tid)]);
  return { defaults: sanitizeStudio(d as Partial<StudioSettings>), falKeySet: ai.falKeySet };
}

// ── Toplu (worker) ─────────────────────────────────────────────────────────────
export async function startImageStudioBulk(mscIds: string[], settings: Partial<StudioSettings>, scope: "main" | "all"): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ids = [...new Set((mscIds ?? []).filter((x) => UUID.test(x)))].slice(0, 20_000);
  if (!ids.length) return { ok: false, error: "Ürün seçilmedi." };
  const s = sanitizeStudio(settings);
  await clearImageStudioCancel(tid);
  const r = await enqueueImageStudio({ tenantId: tid, mscIds: ids, settings: s, scope: scope === "all" ? "all" : "main" });
  if (!r.queued) return { ok: false, error: "Zaten çalışan bir görsel standartlaştırma işi var — bitmesini bekleyin ya da iptal edin." };
  await writeImageStudioProgress(tid, { state: "queued", total: ids.length, processed: 0, images: 0, skipped: 0, failed: 0, bytesIn: 0, bytesOut: 0, startedAt: Date.now(), finishedAt: null, issues: [] });
  return { ok: true };
}
export async function getImageStudioProgress(): Promise<ImageStudioProgress | null> {
  const tid = await currentTenantId();
  return tid ? readImageStudioProgress(tid) : null;
}
export async function cancelImageStudio(): Promise<void> {
  const tid = await currentTenantId();
  if (tid) await setImageStudioCancel(tid);
}
