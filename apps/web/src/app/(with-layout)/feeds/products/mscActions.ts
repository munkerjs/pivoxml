"use server";
import { createMasterStockCard, getMscBySourceProduct, getSupplier, bulkCreateMscFromProducts, countMscCards, type MscInput } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { limitBlock } from "@/lib/planLimits";

export async function bulkConvertToMsc(ids: string[], margin?: { type: "percent" | "fixed" | "multiplier"; value: number }): Promise<{ created: number; skipped: number; mscIds: string[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { created: 0, skipped: 0, mscIds: [], error: "Oturum bulunamadı." };
  const lim = await limitBlock(tid, "maxMscCards", () => countMscCards(tid), "satış kartı", ids.length);
  if (lim) return { created: 0, skipped: 0, mscIds: [], error: lim };
  return bulkCreateMscFromProducts(tid, ids, margin);
}

export async function getSupplierMargin(supplierId: string | null): Promise<{ margin: string | null }> {
  const tid = await currentTenantId();
  if (!tid || !supplierId) return { margin: null };
  const s = await getSupplier(tid, supplierId);
  return { margin: s?.defaultProfitMargin ?? null };
}

export async function createMsc(input: MscInput): Promise<{ ok: boolean; id?: string; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  if (input.sourceFeedProductId) {
    const existing = await getMscBySourceProduct(tid, input.sourceFeedProductId);
    if (existing) return { ok: false, error: "Bu ürün zaten işleme alınmış." };
  }
  const lim = await limitBlock(tid, "maxMscCards", () => countMscCards(tid), "satış kartı");
  if (lim) return { ok: false, error: lim };
  const { id } = await createMasterStockCard(tid, input);
  return { ok: true, id };
}
