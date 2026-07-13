"use server";
import { listTenantsPage, type TenantListRow } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import type { DataGridQuery } from "@/components/Common/DataGrid";

export async function fetchTenantsPage(q: DataGridQuery): Promise<{ rows: TenantListRow[]; total: number }> {
  await requirePlatformAdmin();
  return listTenantsPage({ pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined });
}
