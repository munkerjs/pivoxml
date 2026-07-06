"use server";
import { listCatalog, addCatalogItem, deleteCatalogItem, type ProductCatalogKind, type CatalogItem } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function fetchCatalog(kind: ProductCatalogKind): Promise<CatalogItem[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listCatalog(tid, kind);
}

export async function addCatalog(kind: ProductCatalogKind, value: string): Promise<{ ok: boolean; item?: CatalogItem; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const v = (value ?? "").trim();
  if (!v) return { ok: false, error: "Değer boş olamaz." };
  if (kind === "vat") { const n = parseFloat(v.replace(",", ".")); if (!isFinite(n) || n < 0) return { ok: false, error: "Geçerli bir KDV oranı girin." }; }
  try {
    const { id } = await addCatalogItem(tid, kind, kind === "vat" ? String(parseFloat(v.replace(",", "."))) : v);
    return { ok: true, item: { id, value: kind === "vat" ? String(parseFloat(v.replace(",", "."))) : v } };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function removeCatalog(id: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { await deleteCatalogItem(tid, id); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}
