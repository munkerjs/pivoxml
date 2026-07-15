"use server";
import { createMasterStockCard, getMscBySourceProduct, getSupplier, bulkCreateMscFromProducts, type MscInput } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function bulkConvertToMsc(ids: string[], margin?: { type: "percent" | "fixed" | "multiplier"; value: number }): Promise<{ created: number; skipped: number; mscIds: string[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { created: 0, skipped: 0, mscIds: [], error: "Oturum bulunamadı." };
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
  const { id } = await createMasterStockCard(tid, input);
  return { ok: true, id };
}
