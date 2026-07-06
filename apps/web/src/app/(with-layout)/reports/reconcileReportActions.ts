"use server";
import { listReconcileItemsForTenant, type ReconcileItemRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import type { DataGridQuery } from "@/components/common/DataGrid";

/** Devralma taramasından türetilen raporlar: sitede-var-havuzda-yok / zararına-satılan (tüm siteler). */
export async function fetchReconcileReport(q: DataGridQuery, kind: "siteonly" | "loss"): Promise<{ rows: ReconcileItemRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listReconcileItemsForTenant(tid, { pageIndex: q.pageIndex, pageSize: q.pageSize, search: q.globalFilter || undefined, sort: q.sorting[0] }, kind === "siteonly" ? { onlySiteOnly: true } : { onlyLoss: true });
}
