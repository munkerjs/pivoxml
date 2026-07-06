import { and, asc, eq } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type ProductCatalogKind = "brand" | "category" | "unit" | "vat";
export interface CatalogItem { id: string; value: string }
export interface CatalogSets { brands: CatalogItem[]; categories: CatalogItem[]; units: CatalogItem[]; vats: CatalogItem[] }

/** Bir türün katalog değerlerini sıralı döndürür. */
export async function listCatalog(tenantId: string, kind: ProductCatalogKind): Promise<CatalogItem[]> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.productCatalog;
    const rows = await tx.select({ id: c.id, value: c.value }).from(c)
      .where(eq(c.kind, kind)).orderBy(asc(c.sortOrder), asc(c.value));
    return rows;
  });
}

/** Dört türü de tek çağrıda (form + sekmeler için). */
export async function listAllCatalog(tenantId: string): Promise<CatalogSets> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.productCatalog;
    const rows = await tx.select({ id: c.id, kind: c.kind, value: c.value }).from(c)
      .orderBy(asc(c.sortOrder), asc(c.value));
    const out: CatalogSets = { brands: [], categories: [], units: [], vats: [] };
    for (const r of rows) {
      const item = { id: r.id, value: r.value };
      if (r.kind === "brand") out.brands.push(item);
      else if (r.kind === "category") out.categories.push(item);
      else if (r.kind === "unit") out.units.push(item);
      else if (r.kind === "vat") out.vats.push(item);
    }
    return out;
  });
}

/** Değer ekler (tekilleştirir; varsa mevcut id'yi döndürür). */
export async function addCatalogItem(tenantId: string, kind: ProductCatalogKind, value: string): Promise<{ id: string }> {
  const v = value.trim();
  if (!v) throw new Error("Değer boş olamaz.");
  return withTenant(tenantId, async (tx) => {
    const c = schema.productCatalog;
    const [row] = await tx.insert(c).values({ tenantId, kind, value: v })
      .onConflictDoNothing({ target: [c.tenantId, c.kind, c.value] })
      .returning({ id: c.id });
    if (row) return { id: row.id };
    const [ex] = await tx.select({ id: c.id }).from(c)
      .where(and(eq(c.kind, kind), eq(c.value, v))).limit(1);
    return { id: ex.id };
  });
}

/** Katalog değerini siler (var olan manuel ürünlerin değerini değiştirmez — orada metin olarak kalır). */
export async function deleteCatalogItem(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.productCatalog).where(eq(schema.productCatalog.id, id)));
}
