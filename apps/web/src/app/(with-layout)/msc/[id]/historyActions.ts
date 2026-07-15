"use server";
// Ürün detayı > Değişiklik Geçmişi tabı: yalnız bu ürünün (entityId) audit kayıtları.
import { listAuditPage, getMasterStockCard, getProductHistory, type AuditRow, type ProductHistoryRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function fetchMscHistory(mscId: string, pageIndex: number, pageSize = 20): Promise<{ rows: AuditRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listAuditPage(tid, { pageIndex, pageSize, entityId: mscId });
}

/** Ürün detayı > Değişiklik Geçmişi: kaynak feed ürününün fiyat & stok değişim zaman çizelgesi. */
export async function fetchMscPriceStockHistory(mscId: string): Promise<ProductHistoryRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const msc = await getMasterStockCard(tid, mscId);
  // Manuel MSC'lerde kaynak feed ürünü olmayabilir → geçmiş yok.
  if (!msc?.sourceFeedProductId) return [];
  return getProductHistory(tid, msc.sourceFeedProductId, 200);
}
