"use server";
// Ürün Analizleri — sistemde yapılmış tüm AI analizlerinin toplu görünümü (ürün adıyla birleşik).
import { listAnalysesPage, type AnalysisListRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import type { DataGridQuery } from "@/components/Common/DataGrid";

export async function fetchAnalysesPage(q: DataGridQuery): Promise<{ rows: AnalysisListRow[]; total: number }> {
  const t = await currentTenantId();
  if (!t) return { rows: [], total: 0 };
  return listAnalysesPage(t, {
    pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined,
  });
}
