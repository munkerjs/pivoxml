// Görsel Stüdyosu çalıştırıcı (worker-safe: göreli import). Tek görsel işleme (panel + worker ortak) ve toplu iş.
import {
  listMscsByIdsOrSkus, updateMasterStockCard, markPublicationsPendingFields, insertStudioImage, categoryMaxDimension,
  getImageProviderKeysForTenant, type MscRow,
} from "@velocity/db";
import { standardizeImage, proportionalScale, StudioSkip, type StudioSettings, type StudioResult } from "./process";
import { loadImageBytes, saveStudioFile, falRemoveBackground, localEnhance, falEnhance } from "./io";
import { logAiUsage } from "@velocity/db";
import { ENHANCE_OPTIONS } from "./settings";
import { billedPrice } from "../ai/imagePricingServer";
import {
  writeImageStudioProgress, isImageStudioCanceled, clearImageStudioCancel, type ImageStudioJob, type ImageStudioProgress,
} from "./queue";

export interface ProcessedImage { url: string; result: StudioResult; historyId: string }

/** Tek kaynak görseli işler, kaydeder ve geçmişe yazar. Kaynak ürüne UYGULANMAZ (çağıran karar verir). */
export async function processOne(tid: string, msc: Pick<MscRow, "id" | "category" | "en" | "boy" | "yukseklik">, sourceUrl: string, settings: StudioSettings,
  ctx: { falKey?: string | null; enhanceKey?: string | null; groupMax?: number; applied?: boolean } = {}): Promise<ProcessedImage> {
  let input = await loadImageBytes(sourceUrl);
  const scale = settings.mode === "proportional" ? proportionalScale(msc, ctx.groupMax ?? 0) : 1;
  const falKey = ctx.falKey;
  // Netleştirme standartlaştırmadan ÖNCE (beyaz zemin tespiti/kırpma net görselde daha doğru).
  const enh = settings.enhance ?? "none";
  if (enh === "local") input = await localEnhance(input);
  else if (enh === "esrgan" || enh === "crisp") {
    const key = ctx.enhanceKey ?? falKey;
    if (!key) throw new Error("AI netleştirme için fal.ai anahtarı gerekli (Entegrasyonlar).");
    input = await falEnhance(key, input, enh);
    const price = ENHANCE_OPTIONS.find((o) => o.id === enh)?.priceUsd ?? 0;
    await logAiUsage({ tenantId: tid, feature: "product_image_enhance", provider: "fal", modelId: enh, inputTokens: 0, outputTokens: 1, inputUsdPer1m: 0, outputUsdPer1m: price * 1_000_000, billedUsd: await billedPrice(enh, price) }).catch(() => {});
  }
  const result = await standardizeImage(input, settings, { scale, removeBg: falKey ? (b) => falRemoveBackground(falKey, b) : undefined });
  const url = await saveStudioFile(tid, result.data, result.ext);
  const row = await insertStudioImage(tid, {
    mscId: msc.id, kind: "standard", sourceUrl, url, width: result.width, height: result.height, bytes: result.bytesOut,
    settings: { ...settings, scale, upscale: result.upscale, backgroundRemoved: result.backgroundRemoved, bytesIn: result.bytesIn },
    provider: result.backgroundRemoved || enh === "esrgan" || enh === "crisp" ? "fal" : null,
    model: [enh !== "none" ? `enhance:${enh}` : "", result.backgroundRemoved ? "birefnet-v2" : ""].filter(Boolean).join("+") || null, applied: ctx.applied,
  });
  return { url, result, historyId: row.id };
}

/** Toplu iş: ürün başına görselleri işler, karta yazar (Görseller kilitlenir), yayınları görsel senkronuna alır. */
export async function runImageStudio(job: ImageStudioJob): Promise<ImageStudioProgress> {
  const tid = job.tenantId;
  const p: ImageStudioProgress = { state: "running", total: job.mscIds.length, processed: 0, images: 0, skipped: 0, failed: 0, bytesIn: 0, bytesOut: 0, startedAt: Date.now(), finishedAt: null, issues: [] };
  await writeImageStudioProgress(tid, p);
  try {
    const keys = await getImageProviderKeysForTenant(tid).catch(() => null);
    const falKey = job.settings.removeBackground ? keys?.fal ?? null : null;
    const enhanceKey = keys?.fal ?? null;
    const groupMax = new Map<string, number>();
    let last = 0;
    for (let i = 0; i < job.mscIds.length; i += 50) {
      const cards = await listMscsByIdsOrSkus(tid, job.mscIds.slice(i, i + 50), []);
      for (const m of cards) {
        if (await isImageStudioCanceled(tid)) { p.state = "canceled"; break; }
        const imgs = (m.images ?? []).filter(Boolean);
        const targets = job.scope === "main" ? imgs.slice(0, 1) : imgs.slice(0, 10);
        if (!targets.length) { p.skipped++; p.issues.push({ id: m.id, name: m.name, reason: "Görseli yok." }); p.processed++; continue; }
        let gm = 0;
        if (job.settings.mode === "proportional" && m.category) {
          if (!groupMax.has(m.category)) groupMax.set(m.category, await categoryMaxDimension(tid, m.category).catch(() => 0));
          gm = groupMax.get(m.category) ?? 0;
        }
        const next = [...imgs];
        let changed = false;
        for (const src of targets) {
          try {
            const r = await processOne(tid, m, src, job.settings, { falKey, enhanceKey, groupMax: gm, applied: true });
            next[next.indexOf(src)] = r.url;
            changed = true; p.images++; p.bytesIn += r.result.bytesIn; p.bytesOut += r.result.bytesOut;
          } catch (e) {
            if (e instanceof StudioSkip) { p.skipped++; p.issues.push({ id: m.id, name: m.name, reason: e.message }); }
            else { p.failed++; p.issues.push({ id: m.id, name: m.name, reason: (e as Error).message.slice(0, 160) }); }
          }
        }
        if (changed) {
          const locked = [...new Set([...(m.lockedFields ?? []), "images"])];
          await updateMasterStockCard(tid, m.id, { images: next, lockedFields: locked });
          await markPublicationsPendingFields(tid, [m.id], ["images"]).catch(() => 0);
        }
        p.processed++;
        if (Date.now() - last > 750) { last = Date.now(); await writeImageStudioProgress(tid, p); }
      }
      if (p.state === "canceled") break;
    }
    if (p.state === "running") p.state = "done";
  } catch (e) {
    p.state = "error"; p.error = (e as Error).message.slice(0, 300);
  } finally {
    p.finishedAt = Date.now();
    await writeImageStudioProgress(tid, p);
    await clearImageStudioCancel(tid);
  }
  return p;
}
