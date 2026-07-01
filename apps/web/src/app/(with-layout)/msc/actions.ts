"use server";
import { listMasterStockCardsPage, updateMasterStockCard, type MscRow, type MscInput } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import type { DataGridQuery } from "@/components/common/DataGrid";

export async function fetchMscPage(q: DataGridQuery): Promise<{ rows: MscRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listMasterStockCardsPage(tid, {
    pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined,
  });
}

export async function updateMsc(id: string, patch: Partial<MscInput>): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  await updateMasterStockCard(tid, id, patch);
  return { ok: true };
}
