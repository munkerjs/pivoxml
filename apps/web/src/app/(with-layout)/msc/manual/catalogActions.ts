"use server";
import {
  listCatalog, listCategoryTree, listAllCatalog, addCatalogItem, saveCategoryOrder, deleteCatalogItem, deleteCategorySubtree,
  type ProductCatalogKind, type CatalogItem, type CatalogNode, type CatalogSets,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function fetchCatalog(kind: ProductCatalogKind): Promise<CatalogItem[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listCatalog(tid, kind);
}

/** Formun modal açılışında taze çektiği tüm katalog (bug fix: eski server anlık görüntüsü değil). */
export async function fetchAllCatalog(): Promise<CatalogSets> {
  const tid = await currentTenantId();
  if (!tid) return { brands: [], categories: [], units: [], vats: [], categoryOptions: [] };
  return listAllCatalog(tid);
}

export async function fetchCategoryTree(): Promise<CatalogNode[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listCategoryTree(tid);
}

export async function addCatalog(kind: ProductCatalogKind, value: string, parentId?: string | null): Promise<{ ok: boolean; item?: CatalogItem; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const v = (value ?? "").trim();
  if (!v) return { ok: false, error: "Değer boş olamaz." };
  let stored = v;
  if (kind === "vat") { const n = parseFloat(v.replace(",", ".")); if (!isFinite(n) || n < 0) return { ok: false, error: "Geçerli bir KDV oranı girin." }; stored = String(n); }
  try {
    const { id, value: canonical } = await addCatalogItem(tid, kind, stored, parentId ?? null);
    return { ok: true, item: { id, value: canonical } };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function saveCategoryTree(items: { id: string; parentId: string | null; sortOrder: number }[]): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { await saveCategoryOrder(tid, items); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function removeCatalog(id: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { await deleteCatalogItem(tid, id); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function removeCategorySubtree(id: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { await deleteCategorySubtree(tid, id); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}
