"use server";
import { createMasterStockCard, getMscBySourceProduct, getSupplier, bulkCreateMscFromProducts, countMscCards, type MscInput } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { limitBlock } from "@/lib/planLimits";

export async function bulkConvertToMsc(ids: string[], margin?: { type: "percent" | "fixed" | "multiplier"; value: number }): Promise<{ created: number; skipped: number; skippedNoRate: number; skippedManualTwin?: number; mscIds: string[]; error?: string; notice?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { created: 0, skipped: 0, skippedNoRate: 0, mscIds: [], error: "Oturum bulunamadı." };
  const lim = await limitBlock(tid, "maxMscCards", () => countMscCards(tid), "satış kartı", ids.length);
  if (lim) return { created: 0, skipped: 0, skippedNoRate: 0, mscIds: [], error: lim };
  const r = await bulkCreateMscFromProducts(tid, ids, margin, { skipManualTwins: true });
  // Dövizli ama kuru boş ürünler kart açılmadan atlandıysa kullanıcıya net sebep göster (zararına satışı önler).
  if (r.skippedNoRate > 0 && r.created === 0) {
    return { ...r, error: `${r.skippedNoRate} ürün, döviz kuru/dönüşümü henüz gelmediği için kart açılmadan atlandı (kur "1" ile açılsaydı maliyetin ~1/kur'una yayınlanırdı). Feed'i yeniden çalıştırıp kur dolunca tekrar deneyin.` };
  }
  // Aynı SKU/barkodlu manuel kart zaten varsa ikinci kart açılmadı → kullanıcı nedenini bilsin.
  const notice = r.skippedManualTwin > 0 ? `${r.skippedManualTwin} ürün için aynı stok kodlu/barkodlu manuel kart zaten var; ikinci kart açılmadı. O kartın detayında "Tedarikçi kaynağı bağla" ile bu XML ürününe bağlayın.` : undefined;
  if (r.skippedManualTwin > 0 && r.created === 0) return { ...r, error: notice };
  return { ...r, notice };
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
