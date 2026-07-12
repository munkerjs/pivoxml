"use server";
import { listPricingRules, createPricingRule, updatePricingRule, deletePricingRules, searchMscBySku, type PricingRuleInput, type PricingRuleRow, type MscSkuHit } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { enqueueManualSync } from "@/lib/manualSync/queue";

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

export async function savePricingRule(id: string | null, input: PricingRuleInput): Promise<{ ok: boolean; error?: string; queued?: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!input.name.trim()) return { ok: false, error: "Kural adı gerekli." };
  if (input.conditions.length === 0) return { ok: false, error: "En az bir koşul ekleyin." };
  try {
    if (id) await updatePricingRule(tid, id, input);
    else await createPricingRule(tid, input);
    // Kural değişti → yayındaki tüm ürünlerin fiyatları ARKA PLANDA (worker) yeniden hesaplanıp
    // kanallara basılır. Senkron kanal çağrıları uzun sürdüğü için isteği bloklamayız (modal donmaz).
    const q = await enqueueManualSync({ tenantId: tid, trigger: "manual", scope: "all" });
    return { ok: true, queued: q.queued };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function removePricingRule(id: string): Promise<{ ok: boolean; queued?: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await deletePricingRules(tid, [id]);
  const q = await enqueueManualSync({ tenantId: tid, trigger: "manual", scope: "all" });
  return { ok: true, queued: q.queued };
}
