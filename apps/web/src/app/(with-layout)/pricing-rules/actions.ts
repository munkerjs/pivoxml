"use server";
import { listPricingRules, createPricingRule, updatePricingRule, deletePricingRules, searchMscBySku, type PricingRuleInput, type PricingRuleRow, type MscSkuHit } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { syncAllPublishedPrices } from "../msc/[id]/publishActions";

export async function searchProductsForRule(query: string): Promise<MscSkuHit[]> {
  const tid = await currentTenantId();
  if (!tid || !query.trim()) return [];
  return searchMscBySku(tid, query.trim(), 20);
}

export async function fetchPricingRules(): Promise<PricingRuleRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listPricingRules(tid);
}

export async function savePricingRule(id: string | null, input: PricingRuleInput): Promise<{ ok: boolean; error?: string; synced?: number; failed?: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!input.name.trim()) return { ok: false, error: "Kural adı gerekli." };
  if (input.conditions.length === 0) return { ok: false, error: "En az bir koşul ekleyin." };
  try {
    if (id) await updatePricingRule(tid, id, input);
    else await createPricingRule(tid, input);
    // Kural değişti → yayında olan tüm ürünlerin site fiyatları yeniden hesaplanır.
    const s = await syncAllPublishedPrices();
    return { ok: true, synced: s.updated, failed: s.failed };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function removePricingRule(id: string): Promise<{ ok: boolean; synced?: number; failed?: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await deletePricingRules(tid, [id]);
  const s = await syncAllPublishedPrices();
  return { ok: true, synced: s.updated, failed: s.failed };
}
