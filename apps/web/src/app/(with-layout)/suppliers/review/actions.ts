"use server";
// Tenant: dükkânların girdiği ürün havuzu. Ürünler burada tutulur; satmak istenince "Kataloğa Al".
import { currentTenantId } from "@/lib/tenant";
import { listAllShopProducts, takeIntoCatalog, rejectSupplierProduct, listShops, setDiscoverable, type ShopProductPoolRow } from "@velocity/db";

export type PoolRow = ShopProductPoolRow;

export async function shopProductsPool(
  page: number, pageSize: number, filter?: { status?: string; supplierId?: string; search?: string },
): Promise<{ rows: PoolRow[]; total: number }> {
  const t = await currentTenantId();
  if (!t) return { rows: [], total: 0 };
  return listAllShopProducts(t, page, pageSize, filter);
}

export async function poolShopsAction(): Promise<{ supplierId: string; name: string }[]> {
  const t = await currentTenantId();
  if (!t) return [];
  return (await listShops(t)).map((s) => ({ supplierId: s.supplierId, name: s.name }));
}

export async function takeIntoCatalogAction(id: string): Promise<{ ok: boolean; linkedExisting?: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum bulunamadı." };
  try { const r = await takeIntoCatalog(t, id); return { ok: true, linkedExisting: r.linkedExisting }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Ürünü Keşfet'e aç/kapat + ürün başına komisyon %'si. */
export async function setDiscoverableAction(id: string, discoverable: boolean, markupPct: number | null): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum bulunamadı." };
  try { await setDiscoverable(t, id, discoverable, markupPct); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function rejectAction(id: string): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum bulunamadı." };
  try { await rejectSupplierProduct(t, id); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}
