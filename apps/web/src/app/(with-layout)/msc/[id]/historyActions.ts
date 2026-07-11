"use server";
// Ürün detayı > Değişiklik Geçmişi tabı: yalnız bu ürünün (entityId) audit kayıtları.
import { listAuditPage, type AuditRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function fetchMscHistory(mscId: string, pageIndex: number, pageSize = 20): Promise<{ rows: AuditRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listAuditPage(tid, { pageIndex, pageSize, entityId: mscId });
}
