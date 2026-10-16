"use server";
// Üst çubuk araması (⌘K): ürünlerde canlı arama (ad, SKU, barkod, model, marka, kategori).
import { searchProducts, type ProductSearchHit } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function quickSearchAction(q: string): Promise<{ rows: ProductSearchHit[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid || q.trim().length < 2) return { rows: [], total: 0 };
  return searchProducts(tid, q, { limit: 6 });
}
