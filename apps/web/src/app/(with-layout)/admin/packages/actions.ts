"use server";
import { listPackagesPage, deletePackages as dbDelete, type PackageRow } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import type { DataGridQuery } from "@/components/Common/DataGrid";

export async function fetchPackagesPage(q: DataGridQuery): Promise<{ rows: PackageRow[]; total: number }> {
  await requirePlatformAdmin();
  return listPackagesPage({ pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined });
}

export async function deletePackages(ids: string[]): Promise<void> {
  await requirePlatformAdmin();
  await dbDelete(ids);
}
