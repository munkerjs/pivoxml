"use server";
import { listMasterStockCardsPage } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

/** Hepsiburada'ya gönderilecek ürünü seçmek için basit MSC arama (ad/sku). */
export async function searchMscForHb(query: string): Promise<{ id: string; name: string; sku: string; barcode: string; image: string | null }[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const { rows } = await listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 20, search: query.trim() || undefined });
  return rows.map((m) => ({ id: m.id, name: m.name, sku: m.sku ?? "", barcode: m.barcode ?? "", image: (m.images ?? [])[0] ?? null }));
}
