"use server";
import { getImagePriceMap } from "@/lib/ai/imagePricingServer";
import type { ImagePriceMap } from "@/lib/ai/imagePricing";
// Görsel Stüdyosu (AI'sız standartlaştırma) sunucu aksiyonları: tek görsel işleme + geçmiş galeri + varsayılanlar +
// arka plan toplu iş (worker image-studio-runs).
import { unlink } from "node:fs/promises";
import path from "node:path";
import {
  getMasterStockCard, listStudioImages, insertStudioImage, markStudioImagesApplied, deleteStudioImage, getStudioDefaults, setStudioDefaults,
  categoryMaxDimension, getTenantAiSettings, getImageProviderKeysForTenant, getCloudflareAiCreds, listCategoryPeers, type StudioImageRow,
} from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { generateAiProductImage, planImageSet } from "@/lib/imageStudio/ai";
import { dimensionImage, specImage, detectDimensions, detectSpecs, type Dimensions } from "@/lib/imageStudio/overlay";
import { saveStudioFile } from "@/lib/imageStudio/io";
import { adviseShotPlan, type DirectorPlan } from "@/lib/imageStudio/director";
export type DirectorPlanView = DirectorPlan;
import { detectPackaging, packagingDirection, type AiRole, type AiSetMode, type Packaging } from "@/lib/imageStudio/aiCatalog";
import { sanitizeStudio, StudioSkip, trimmedPreview, peerPreview, type StudioSettings } from "@/lib/imageStudio/process";
import { loadImageBytes } from "@/lib/imageStudio/io";
import { processOne } from "@/lib/imageStudio/run";
import { enqueueImageStudio, readImageStudioProgress, setImageStudioCancel, clearImageStudioCancel, writeImageStudioProgress, type ImageStudioProgress } from "@/lib/imageStudio/queue";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface StudioContext {
  ok: boolean; error?: string;
  defaults: StudioSettings; falKeySet: boolean; ideogramKeySet: boolean;
  /** Ücretsiz Modeller'de Cloudflare Workers AI bağlantısı var mı (ücretsiz FLUX görsel modeli). */
  cloudflareSet: boolean;
  history: StudioImageRow[];
  hasDimensions: boolean;
  /** Ürün adından/adet artışından algılanan paket (koli/paket/kutu) — set üretiminde son görsel teslim hâli. */
  packaging: Packaging | null;
  /** Ad/karttan algılanan ölçü ve özellikler (ölçü/özellik etiketi görsellerine ön dolgu). */
  dims: Dimensions | null; specs: string[];
  /** Müşteriye gösterilen model fiyatları (yönetim belirler; yoksa gerçek maliyet). */
  prices: ImagePriceMap;
}

export async function getStudioContext(mscId: string): Promise<StudioContext> {
  const tid = await currentTenantId();
  const empty = { defaults: sanitizeStudio(null), falKeySet: false, ideogramKeySet: false, cloudflareSet: false, history: [], hasDimensions: false, packaging: null, dims: null, specs: [], prices: {} };
  if (!tid || !UUID.test(mscId)) return { ok: false, error: "Oturum yok.", ...empty };
  const [card, defs, ai, history, prices, cf] = await Promise.all([getMasterStockCard(tid, mscId), getStudioDefaults(tid), getTenantAiSettings(tid), listStudioImages(tid, mscId), getImagePriceMap(), getCloudflareAiCreds(tid).catch(() => null)]);
  if (!card) return { ok: false, error: "Ürün bulunamadı.", ...empty };
  return {
    ok: true, defaults: sanitizeStudio(defs as Partial<StudioSettings>), falKeySet: ai.falKeySet, ideogramKeySet: ai.ideogramKeySet, cloudflareSet: !!cf, history,
    hasDimensions: [card.en, card.boy, card.yukseklik].some((v) => Number(v) > 0),
    packaging: detectPackaging(card.name ?? "", card.orderIncrement),
    dims: detectDimensions(card.name ?? "", card), specs: detectSpecs(card.name ?? "", card.weight), prices,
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
    const keys = await getImageProviderKeysForTenant(tid);
    const falKey = s.removeBackground ? keys.fal : null;
    const groupMax = s.mode === "proportional" && card.category ? await categoryMaxDimension(tid, card.category) : 0;
    const r = await processOne(tid, card, sourceUrl, s, { falKey, enhanceKey: keys.fal, groupMax });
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

/** self: kırpılmış ürün (doluluk/hiza istemcide canlı) · komşu: görsel olduğu gibi + ölçülen mevcut doluluk. */
export interface PeerPreview { id: string; name: string; self: boolean; dataUrl: string; width: number; height: number; white: boolean; fill: number | null }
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
      const bytes = await loadImageBytes(x.image);
      if (x.self) {
        const p = await trimmedPreview(bytes);
        return { id: x.id, name: x.name, self: true, dataUrl: `data:image/webp;base64,${p.data.toString("base64")}`, width: p.width, height: p.height, white: p.white, fill: null };
      }
      const p = await peerPreview(bytes);
      return { id: x.id, name: x.name, self: false, dataUrl: `data:image/webp;base64,${p.data.toString("base64")}`, width: p.width, height: p.height, white: p.white, fill: p.fill };
    } catch { return null; }
  }))).filter((x): x is PeerPreview => !!x);
  if (items.length < 2) return { ok: false, error: "Bu kategoride karşılaştırılacak görselli başka ürün bulunamadı.", category: card.category, items };
  return { ok: true, category: card.category, items };
}

export interface AiSetItem { ok: boolean; error?: string; direction: string; url?: string; historyId?: string; costUsd?: number; width?: number; height?: number; bytes?: number }
/** Birbiriyle ilişkili görsel seti (2–4): plan (özellik/senaryo AI'dan, açı/varyasyon sabit) → paralel üretim. */
export async function studioGenerateAiSet(mscId: string, input: {
  sourceUrl: string; templateId: string; modelId: string; userPrompt?: string; referenceUrl?: string | null; settings: Partial<StudioSettings>;
  count: number; setMode: AiSetMode;
  /** Son görsel paketli/kolili teslim hâli (ürün adında paket bilgisi varsa). */
  includePackaging?: boolean;
  /** Sıra planı: her görselin içeriği. auto = AI planı (set türü) · dims/spec = kodla çizilen ölçü/özellik görseli
   *  (ücretsiz, birebir doğru) · pack = paketli/kolili teslim hâli · custom = kullanıcı tarifi. */
  slots?: { kind: "auto" | "dims" | "spec" | "pack" | "custom"; text?: string; template?: string }[];
  dims?: Dimensions | null; specs?: string[];
}): Promise<{ ok: boolean; error?: string; items: AiSetItem[]; model?: string; requested?: number }> {
  const tid = await currentTenantId();
  if (!tid || !UUID.test(mscId)) return { ok: false, error: "Oturum yok.", items: [] };
  const okUrl = (u: unknown) => typeof u === "string" && (u.startsWith("/uploads/") || /^https?:\/\//i.test(u));
  if (!okUrl(input?.sourceUrl) || (input.referenceUrl && !okUrl(input.referenceUrl))) return { ok: false, error: "Görsel adresi geçersiz.", items: [] };
  const card = await getMasterStockCard(tid, mscId);
  if (!card) return { ok: false, error: "Ürün bulunamadı.", items: [] };
  // Üst sınır (en fazla 10); özellik/senaryo modunda AI gerektiği kadarını planlar.
  const n = Math.min(10, Math.max(2, Math.trunc(Number(input.count) || 2)));
  const mode: AiSetMode = (["features", "usage", "angles", "variations"] as const).includes(input.setMode) ? input.setMode : "features";
  const uid = await currentUserId().catch(() => null);
  const settings = sanitizeStudio(input.settings);
  type Task = { kind: "ai"; direction: string; template?: string } | { kind: "dims" | "spec"; label: string };
  const tasks: Task[] = [];
  if (Array.isArray(input.slots) && input.slots.length) {
    const slots = input.slots.slice(0, n);
    const autoN = slots.filter((x) => x.kind === "auto").length;
    const planned = autoN ? await planImageSet(tid, card, mode, autoN) : [];
    const detPack = detectPackaging(card.name ?? "", card.orderIncrement);
    let pi = 0;
    for (const sl of slots) {
      if (sl.kind === "auto") { if (pi < planned.length) tasks.push({ kind: "ai", direction: planned[pi++] }); } // AI daha az planladıysa fazla sıra düşer
      else if (sl.kind === "custom") { const t = String(sl.text ?? "").trim().slice(0, 300); if (t) tasks.push({ kind: "ai", direction: t, template: typeof sl.template === "string" ? sl.template : undefined }); }
      else if (sl.kind === "pack") tasks.push({ kind: "ai", direction: detPack ? packagingDirection(detPack) : "the delivery state: the product packed as it is sold and shipped to the customer, neatly packaged" });
      else if (sl.kind === "dims") tasks.push({ kind: "dims", label: "Ölçüler" });
      else if (sl.kind === "spec") tasks.push({ kind: "spec", label: "Özellik etiketi" });
    }
  } else {
    const pack = input.includePackaging ? detectPackaging(card.name ?? "", card.orderIncrement) : null;
    // Paket hâli setin SON görseli; üst sınırın içinde kalır (plan bir eksik yapılır).
    for (const d of [...(await planImageSet(tid, card, mode, pack ? n - 1 : n)), ...(pack ? [packagingDirection(pack)] : [])]) tasks.push({ kind: "ai", direction: d });
  }
  if (!tasks.length) return { ok: false, error: "Üretilecek görsel yok — sıra planını kontrol edin.", items: [] };
  // Ölçü/özellik görselleri kodla (ücretsiz) — kaynak bir kez okunur.
  const needsSrc = tasks.some((t) => t.kind !== "ai");
  const srcBytes = needsSrc ? await loadImageBytes(input.sourceUrl) : null;
  const overlay = async (t: Extract<Task, { kind: "dims" | "spec" }>) => {
    const r = t.kind === "dims"
      ? await dimensionImage(srcBytes!, settings, sanitizeDims(input.dims) ?? (() => { throw new Error("Ölçü girilmedi."); })())
      : await specImage(srcBytes!, settings, (input.specs ?? []).map((x) => String(x).slice(0, 60)));
    const url = await saveStudioFile(tid, r.data, r.ext);
    const row = await insertStudioImage(tid, { mscId: card.id, kind: "standard", sourceUrl: input.sourceUrl, url, width: r.width, height: r.height, bytes: r.bytesOut, settings: { ...settings, overlay: t.kind, dims: input.dims ?? null, specs: input.specs ?? [] } });
    return { url, historyId: row.id, result: r, costUsd: 0, model: "Görsel Stüdyosu", prompt: "" };
  };
  const directions = tasks.map((t) => (t.kind === "ai" ? t.direction : t.label));
  // En fazla 4 eşzamanlı üretim (sağlayıcı oran sınırı); sıra korunur.
  const results: PromiseSettledResult<Awaited<ReturnType<typeof generateAiProductImage>>>[] = new Array(directions.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, directions.length) }, async () => {
    while (next < directions.length) {
      const i = next++;
      try {
        const t = tasks[i];
        results[i] = { status: "fulfilled", value: t.kind !== "ai" ? await overlay(t) : await generateAiProductImage(tid, uid, card, {
          sourceUrl: input.sourceUrl, role: "alt", templateId: String(t.template ?? input.templateId), modelId: String(input.modelId),
          userPrompt: typeof input.userPrompt === "string" ? input.userPrompt.slice(0, 600) : "", referenceUrl: input.referenceUrl ?? null, settings,
          direction: t.direction, inSet: true,
        }) };
      } catch (e) { results[i] = { status: "rejected", reason: e }; }
    }
  }));
  const items: AiSetItem[] = results.map((r, i) => r.status === "fulfilled"
    ? { ok: true, direction: directions[i], url: r.value.url, historyId: r.value.historyId, costUsd: r.value.costUsd, width: r.value.result.width, height: r.value.result.height, bytes: r.value.result.bytesOut }
    : { ok: false, direction: directions[i], error: (r.reason as Error)?.message?.slice(0, 200) ?? "Üretilemedi" });
  const first = results.find((r) => r.status === "fulfilled") as PromiseFulfilledResult<Awaited<ReturnType<typeof generateAiProductImage>>> | undefined;
  return { ok: items.some((x) => x.ok), error: items.every((x) => !x.ok) ? items[0]?.error : undefined, items, model: first?.value.model, requested: n };
}

/** AI Art Director: ürüne özel çekim planı önerisi (kaç görsel, her biri ne/neden). Üretim ayrı adımda, kullanıcı onayıyla. */
export async function studioAdvise(mscId: string, sourceUrl: string): Promise<{ ok: boolean; error?: string; plan?: DirectorPlan }> {
  const tid = await currentTenantId();
  if (!tid || !UUID.test(mscId)) return { ok: false, error: "Oturum yok." };
  const card = await getMasterStockCard(tid, mscId);
  if (!card) return { ok: false, error: "Ürün bulunamadı." };
  const src = typeof sourceUrl === "string" && (sourceUrl.startsWith("/uploads/") || /^https?:\/\//i.test(sourceUrl)) ? sourceUrl : card.images?.[0];
  const img = src ? await loadImageBytes(src).catch(() => null) : null;
  try { return { ok: true, plan: await adviseShotPlan(tid, card, img) }; }
  catch (e) { return { ok: false, error: (e as Error).message.slice(0, 300) }; }
}

function sanitizeDims(d: Dimensions | null | undefined): Dimensions | null {
  if (!d) return null;
  const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) && x > 0 && x < 100000 ? x : null; };
  const out: Dimensions = { width: n(d.width), height: n(d.height), depth: n(d.depth), unit: d.unit === "mm" ? "mm" : "cm" };
  return out.width || out.height ? out : null;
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

export async function getStudioDefaultsAction(): Promise<{ defaults: StudioSettings; falKeySet: boolean; prices: ImagePriceMap }> {
  const tid = await currentTenantId();
  if (!tid) return { defaults: sanitizeStudio(null), falKeySet: false, prices: {} };
  const [d, ai, prices] = await Promise.all([getStudioDefaults(tid), getTenantAiSettings(tid), getImagePriceMap()]);
  return { defaults: sanitizeStudio(d as Partial<StudioSettings>), falKeySet: ai.falKeySet, prices };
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
