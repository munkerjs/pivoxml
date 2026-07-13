"use server";
import { listMasterStockCardsPage, suspiciousMscCounts, type MscRow, type MscFilters, type SuspiciousMscCounts } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import type { DataGridQuery } from "@/components/Common/DataGrid";

export async function fetchSuspiciousCounts(): Promise<SuspiciousMscCounts> {
  const tid = await currentTenantId();
  if (!tid) return { noVat: 0, noImages: 0, noCategory: 0, noBarcode: 0 };
  return suspiciousMscCounts(tid);
}

export async function fetchSuspiciousPage(q: DataGridQuery, filter: MscFilters): Promise<{ rows: MscRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listMasterStockCardsPage(tid, {
    pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined, filters: filter,
  });
}
