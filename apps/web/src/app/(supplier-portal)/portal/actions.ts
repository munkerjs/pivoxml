"use server";
// Dükkân paneli server action'ları — supplierId DAİMA session'dan (currentSupplier), gövdeden asla.
import { currentSupplier } from "@/lib/tenant";
import {
  listSupplierProducts, upsertSupplierProduct, updateSupplierProduct, getSupplierProduct,
  getShop, LIMIT_ERROR, type SupplierProductRow, type SupplierProductInput,
} from "@velocity/db";
import type { DataGridQuery } from "@/components/common/DataGrid";

export async function myProducts(q: DataGridQuery, status?: string): Promise<{ rows: SupplierProductRow[]; total: number }> {
  const s = await currentSupplier();
  if (!s) return { rows: [], total: 0 };
  return listSupplierProducts(s.tenantId, s.supplierId, q.pageIndex, q.pageSize, {
    search: q.globalFilter || undefined, status: status || undefined,
  });
}

export async function myLimits(): Promise<{ count: number; limit: number }> {
  const s = await currentSupplier();
  if (!s) return { count: 0, limit: 0 };
  const shop = await getShop(s.tenantId, s.supplierId);
  return { count: shop?.productCount ?? 0, limit: shop?.productLimit ?? 0 };
}

export async function saveMyProduct(input: SupplierProductInput): Promise<{ ok: boolean; status?: string; matched?: boolean; error?: string }> {
  const s = await currentSupplier();
  if (!s) return { ok: false, error: "Oturum bulunamadı." };
  if (!input.name?.trim()) return { ok: false, error: "Ürün adı gerekli." };
  try {
    const r = await upsertSupplierProduct(s.tenantId, s.supplierId, input);
    return { ok: true, status: r.status, matched: r.matched };
  } catch (e) {
    const msg = (e as Error).message === LIMIT_ERROR ? "Ürün limitiniz dolu — yeni ürün ekleyemezsiniz." : (e as Error).message;
    return { ok: false, error: msg };
  }
}

export async function updateMyProduct(id: string, patch: Partial<SupplierProductInput>): Promise<{ ok: boolean; error?: string }> {
  const s = await currentSupplier();
  if (!s) return { ok: false, error: "Oturum bulunamadı." };
  try {
    await updateSupplierProduct(s.tenantId, s.supplierId, id, patch);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function getMyProduct(id: string): Promise<SupplierProductRow | null> {
  const s = await currentSupplier();
  if (!s) return null;
  return getSupplierProduct(s.tenantId, s.supplierId, id);
}
