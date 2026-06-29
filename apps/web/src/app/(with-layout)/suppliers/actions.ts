"use server";
import { listSuppliersPage, deleteSuppliers as dbDelete, type SupplierRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import type { DataGridQuery } from "@/components/common/DataGrid";

export async function fetchSuppliersPage(q: DataGridQuery): Promise<{ rows: SupplierRow[]; total: number }> {
  const tenantId = await currentTenantId();
  if (!tenantId) return { rows: [], total: 0 };
  return listSuppliersPage(tenantId, {
    pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined,
  });
}

export async function deleteSuppliers(ids: string[]): Promise<void> {
  const tenantId = await currentTenantId();
  if (!tenantId) return;
  await dbDelete(tenantId, ids);
}
