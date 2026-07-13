"use server";
import { listFeedProductsPage, getFeedProduct, type FeedProductRow, type FeedProductFilters, type ProductView } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import type { DataGridQuery } from "@/components/Common/DataGrid";

export async function fetchProductsPage(
  feedId: string, q: DataGridQuery, filters?: FeedProductFilters, view?: ProductView, newProductDays?: number,
): Promise<{ rows: FeedProductRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listFeedProductsPage(tid, feedId, {
    pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined, filters,
    view: view ?? "all", newProductDays,
  });
}

export async function fetchProductQuick(productId: string): Promise<FeedProductRow | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return getFeedProduct(tid, productId);
}
