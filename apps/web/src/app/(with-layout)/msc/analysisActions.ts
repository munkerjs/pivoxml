"use server";
import { getMasterStockCard, getFeedProduct, getActiveAiConfigForTenant, saveAnalysis, getAnalysisForMsc, getAnalysisForFeedProduct, type AnalysisRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { runProductAnalysis } from "@/lib/ai/productAnalysis";

export interface AnalysisTarget { mscId?: string; feedProductId?: string }

/** Kayıtlı analizi getirir (MSC kaynak feed ürünüyle paylaşımlı; yoksa null). */
export async function getProductAnalysis(t: AnalysisTarget): Promise<AnalysisRow | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  if (t.mscId) {
    const msc = await getMasterStockCard(tid, t.mscId);
    if (!msc) return null;
    return getAnalysisForMsc(tid, t.mscId, msc.sourceFeedProductId ?? null);
  }
  if (t.feedProductId) return getAnalysisForFeedProduct(tid, t.feedProductId);
  return null;
}

/** Ürünü AI ile analiz eder ve sonucu kaydeder (bir kez üretilir, sonra okunur). */
export async function runProductAnalysisAction(t: AnalysisTarget): Promise<{ ok: boolean; analysis?: AnalysisRow; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const cfg = await getActiveAiConfigForTenant(tid);
  if (!cfg) return { ok: false, error: "Aktif AI modeli/anahtarı tanımlı değil. Araçlar → Entegrasyonlar." };

  let input: { name: string; brand?: string | null; category?: string | null; description?: string | null; sku?: string | null };
  let mscId: string | undefined;
  let feedProductId: string | undefined;

  if (t.mscId) {
    const msc = await getMasterStockCard(tid, t.mscId);
    if (!msc) return { ok: false, error: "Ürün bulunamadı." };
    mscId = msc.id;
    feedProductId = msc.sourceFeedProductId ?? undefined;
    input = { name: msc.name, brand: msc.brand, category: msc.category, description: msc.longDescription ?? msc.shortDescription, sku: msc.sku };
  } else if (t.feedProductId) {
    const fp = await getFeedProduct(tid, t.feedProductId);
    if (!fp) return { ok: false, error: "Ürün bulunamadı." };
    feedProductId = fp.id;
    input = { name: fp.name ?? "", brand: fp.brand, category: fp.category, description: fp.description ?? fp.shortDescription, sku: fp.sku };
  } else {
    return { ok: false, error: "Hedef ürün belirtilmedi." };
  }

  try {
    const result = await runProductAnalysis(cfg, input);
    await saveAnalysis(tid, { mscId: mscId ?? null, feedProductId: feedProductId ?? null, result, model: cfg.modelId });
    const analysis = await getProductAnalysis(t);
    return { ok: true, analysis: analysis ?? undefined };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
