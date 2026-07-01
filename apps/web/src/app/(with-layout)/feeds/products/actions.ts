"use server";
import { listAllFeedProductsPage, type PoolProductRow, type PoolProductFilters, type ProductView } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import type { DataGridQuery } from "@/components/common/DataGrid";

export async function fetchPoolProductsPage(
  q: DataGridQuery, filters?: PoolProductFilters, view?: ProductView,
): Promise<{ rows: PoolProductRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listAllFeedProductsPage(tid, {
    pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined,
    filters, view: view ?? "all",
  });
}
