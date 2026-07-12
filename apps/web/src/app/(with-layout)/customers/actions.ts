"use server";
// Müşteriler — sipariş havuzundan türetilmiş birleşik müşteri görünümü (ayrı tablo yok).
import { listCustomers, getCustomerDetail, type CustomerRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import type { DataGridQuery } from "@/components/common/DataGrid";

export async function fetchCustomersPage(q: DataGridQuery): Promise<{ rows: CustomerRow[]; total: number }> {
  const t = await currentTenantId();
  if (!t) return { rows: [], total: 0 };
  return listCustomers(t, {
    pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined,
  });
}

export async function getCustomer(key: string) {
  const t = await currentTenantId();
  if (!t) return null;
  return getCustomerDetail(t, key);
}
