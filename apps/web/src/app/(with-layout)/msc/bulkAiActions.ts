"use server";
// Toplu "AI ile doldur" ön kontrolü: seçili ürünlerden hangileri daha önce AI ile doldurulmuş + kullanılacak model sırası.
import { listMscsByIdsOrSkus, resolveAiRoute, getTenantAiSettings, getAiModel } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export interface BulkAiItem { id: string; name: string; sku: string | null; image: string | null; aiFilledAt: string | null; hasSource: boolean }
export interface RouteStep { label: string; free: boolean; inputUsd: number; outputUsd: number }
export interface BulkAiPreflight { items: BulkAiItem[]; content: RouteStep[]; analysis: RouteStep[]; paidFallback: { label: string; inputUsd: number; outputUsd: number } | null }

export async function bulkAiPreflight(ids: string[]): Promise<BulkAiPreflight> {
  const tid = await currentTenantId();
  if (!tid) return { items: [], content: [], analysis: [], paidFallback: null };
  const uniq = [...new Set(ids)].slice(0, 2000);
  const [cards, content, analysis, settings] = await Promise.all([
    listMscsByIdsOrSkus(tid, uniq, []), resolveAiRoute(tid, "content"), resolveAiRoute(tid, "analysis"), getTenantAiSettings(tid),
  ]);
  const step = (c: Awaited<ReturnType<typeof resolveAiRoute>>[number]): RouteStep => ({
    label: c.label ?? c.modelId, free: c.inputUsd === 0 && c.outputUsd === 0, inputUsd: c.inputUsd ?? 0, outputUsd: c.outputUsd ?? 0,
  });
  // Rota dışında kalan son yedek: Entegrasyonlar'daki aktif (genelde ücretli) model.
  let paidFallback: BulkAiPreflight["paidFallback"] = null;
  if (settings.activeAiModelId) {
    const m = await getAiModel(settings.activeAiModelId).catch(() => undefined);
    const keyed = m && ((m.provider === "gemini" && settings.geminiKeySet) || (m.provider === "openai" && settings.openaiKeySet) || (m.provider === "anthropic" && settings.anthropicKeySet));
    if (m && keyed) paidFallback = { label: m.label, inputUsd: Number(m.inputCostPer1m) || 0, outputUsd: Number(m.outputCostPer1m) || 0 };
  }
  const order = new Map(uniq.map((id, i) => [id, i]));
  return {
    items: cards.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)).map((c) => ({
      id: c.id, name: c.name, sku: c.sku ?? null, image: c.images?.[0] ?? null,
      aiFilledAt: c.aiFilledAt ? new Date(c.aiFilledAt).toISOString() : null, hasSource: !!c.sourceFeedProductId,
    })),
    content: content.map(step), analysis: analysis.map(step), paidFallback,
  };
}
