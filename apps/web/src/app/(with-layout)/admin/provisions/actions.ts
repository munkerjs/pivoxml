"use server";
import { listOrdersPage, type OrderRow } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import type { DataGridQuery } from "@/components/Common/DataGrid";

export async function fetchProvisionsPage(q: DataGridQuery): Promise<{ rows: OrderRow[]; total: number }> {
  await requirePlatformAdmin();
  return listOrdersPage({ pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined });
}
