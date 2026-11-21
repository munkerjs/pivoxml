// Soru listesi boşsa sitenin ürün kategorilerinden otomatik soru üretir (hedef açılışı + haftalık ölçüm).
// Worker'dan da çağrılır → RELATİF import.
import { addVisibilityPrompts, getActiveAiConfigForTenant, listVisibilityPrompts, topCategoriesForChannel, type VisibilityTargetRow } from "@velocity/db";
import { generateVisibilityPrompts } from "./prompts";

export async function ensureVisibilityPrompts(tenantId: string, target: VisibilityTargetRow): Promise<{ added: number; error?: string }> {
  const existing = await listVisibilityPrompts(tenantId, target.id);
  if (existing.length > 0) return { added: 0 };
  const cfg = await getActiveAiConfigForTenant(tenantId);
  if (!cfg) return { added: 0, error: "soru yok ve otomatik soru için AI modeli tanımlı değil" };
  const cats = await topCategoriesForChannel(tenantId, target.channelId, 3).catch(() => [] as string[]);
  const category = cats.length ? cats.join(", ") : "sitede satılan ürünler";
  try {
    const texts = await generateVisibilityPrompts(cfg, target.brandAliases[0] ?? target.domain, category, 10);
    if (!texts.length) return { added: 0, error: "soru yok ve AI soru üretemedi" };
    await addVisibilityPrompts(tenantId, target.id, texts);
    return { added: texts.length };
  } catch (e) {
    return { added: 0, error: `soru yok ve otomatik soru üretilemedi: ${(e as Error).message}`.slice(0, 300) };
  }
}
