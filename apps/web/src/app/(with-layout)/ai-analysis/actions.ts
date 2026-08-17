"use server";
import { getOpportunityWeights, getOpportunityCategories } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

/** Havuzdaki (işlenmemiş) ürünlerin kategori adları — grid kategori filtresi için. */
export async function fetchPoolCategories(): Promise<string[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const weights = await getOpportunityWeights(tid);
  const r = await getOpportunityCategories(tid, { targetMarginType: "percent", targetMarginValue: 40, weights, pageIndex: 0, pageSize: 300, sort: { id: "productCount", desc: true } });
  return r.rows.map((c) => c.category).filter((c): c is string => !!c && c.trim() !== "");
}
