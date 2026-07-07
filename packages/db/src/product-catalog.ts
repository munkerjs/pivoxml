import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type ProductCatalogKind = "brand" | "category" | "unit" | "vat";
export interface CatalogItem { id: string; value: string }
export interface CatalogNode { id: string; value: string; parentId: string | null; sortOrder: number }
export interface CatalogOption { value: string; label: string }
export interface CatalogSets {
  brands: CatalogItem[]; categories: CatalogNode[]; units: CatalogItem[]; vats: CatalogItem[];
  categoryOptions: CatalogOption[]; // form için: değer=yaprak adı, etiket="Ana > Alt"
}

/** Düz (hiyerarşisiz) bir türün değerleri — brand/unit/vat. */
export async function listCatalog(tenantId: string, kind: ProductCatalogKind): Promise<CatalogItem[]> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.productCatalog;
    return tx.select({ id: c.id, value: c.value }).from(c)
      .where(eq(c.kind, kind)).orderBy(asc(c.sortOrder), asc(c.value));
  });
}

/** Kategori ağacının düz kayıtları (client ağacı kurar). */
export async function listCategoryTree(tenantId: string): Promise<CatalogNode[]> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.productCatalog;
    return tx.select({ id: c.id, value: c.value, parentId: c.parentId, sortOrder: c.sortOrder }).from(c)
      .where(eq(c.kind, "category")).orderBy(asc(c.sortOrder), asc(c.value));
  });
}

/** Kategori düğümlerinden "Ana > Alt > Yaprak" yolları — form açılır listesi için. */
function buildCategoryOptions(nodes: CatalogNode[]): CatalogOption[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const pathOf = (n: CatalogNode): string => {
    const parts: string[] = [];
    let cur: CatalogNode | undefined = n; const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) { seen.add(cur.id); parts.unshift(cur.value); cur = cur.parentId ? byId.get(cur.parentId) : undefined; }
    return parts.join(" › ");
  };
  return nodes.map((n) => ({ value: n.value, label: pathOf(n) }))
    .sort((a, b) => a.label.localeCompare(b.label, "tr"));
}

/** Dört türü de tek çağrıda (form + sekmeler). Kategoriler ağaç + yol seçenekleriyle. */
export async function listAllCatalog(tenantId: string): Promise<CatalogSets> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.productCatalog;
    const rows = await tx.select({ id: c.id, kind: c.kind, value: c.value, parentId: c.parentId, sortOrder: c.sortOrder })
      .from(c).orderBy(asc(c.sortOrder), asc(c.value));
    const brands: CatalogItem[] = [], units: CatalogItem[] = [], vats: CatalogItem[] = [], categories: CatalogNode[] = [];
    for (const r of rows) {
      if (r.kind === "category") categories.push({ id: r.id, value: r.value, parentId: r.parentId, sortOrder: r.sortOrder });
      else if (r.kind === "brand") brands.push({ id: r.id, value: r.value });
      else if (r.kind === "unit") units.push({ id: r.id, value: r.value });
      else if (r.kind === "vat") vats.push({ id: r.id, value: r.value });
    }
    return { brands, categories, units, vats, categoryOptions: buildCategoryOptions(categories) };
  });
}

/** Değer ekler (tekilleştirir; varsa mevcut id). Kategoriler için parentId ile alt kategori. */
export async function addCatalogItem(tenantId: string, kind: ProductCatalogKind, value: string, parentId?: string | null): Promise<{ id: string; value: string }> {
  const v = value.trim();
  if (!v) throw new Error("Değer boş olamaz.");
  const pid = kind === "category" ? (parentId ?? null) : null;
  return withTenant(tenantId, async (tx) => {
    const c = schema.productCatalog;
    // Aynı ebeveyn (veya kök) altında aynı değer var mı? BÜYÜK/küçük harf DUYARSIZ → çöplüğe dönmesin.
    // Varsa mevcut (kanonik) kaydı döndür.
    const [dup] = await tx.select({ id: c.id, value: c.value }).from(c)
      .where(and(eq(c.kind, kind), sql`lower(${c.value}) = ${v.toLowerCase()}`, pid ? eq(c.parentId, pid) : isNull(c.parentId))).limit(1);
    if (dup) return { id: dup.id, value: dup.value };
    // Aynı ebeveyn içindeki en yüksek sıradan sonraya ekle.
    const sibs = await tx.select({ so: c.sortOrder }).from(c)
      .where(and(eq(c.kind, kind), pid ? eq(c.parentId, pid) : isNull(c.parentId)));
    const nextOrder = sibs.length ? Math.max(...sibs.map((s) => s.so)) + 1 : 0;
    const [row] = await tx.insert(c).values({ tenantId, kind, value: v, parentId: pid, sortOrder: nextOrder }).returning({ id: c.id });
    return { id: row.id, value: v };
  });
}

/** Kategori ağacını topluca kaydeder (sürükle-bırak sonrası): her düğümün parentId + sortOrder. */
export async function saveCategoryOrder(tenantId: string, items: { id: string; parentId: string | null; sortOrder: number }[]): Promise<void> {
  if (items.length === 0) return;
  await withTenant(tenantId, async (tx) => {
    const c = schema.productCatalog;
    for (const it of items) {
      await tx.update(c).set({ parentId: it.parentId, sortOrder: it.sortOrder })
        .where(and(eq(c.id, it.id), eq(c.kind, "category")));
    }
  });
}

/** Katalog değerini siler. Kategori silinirse çocukları köke taşınır (FK on delete set null). */
export async function deleteCatalogItem(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.productCatalog).where(eq(schema.productCatalog.id, id)));
}

/** Kategori + tüm alt ağacını siler (kullanıcı isterse). */
export async function deleteCategorySubtree(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const c = schema.productCatalog;
    const all = await tx.select({ id: c.id, parentId: c.parentId }).from(c).where(eq(c.kind, "category"));
    const childrenOf = new Map<string, string[]>();
    for (const r of all) { const p = r.parentId ?? "__root"; (childrenOf.get(p) ?? childrenOf.set(p, []).get(p)!).push(r.id); }
    const toDelete: string[] = []; const stack = [id];
    while (stack.length) { const cur = stack.pop()!; toDelete.push(cur); for (const ch of childrenOf.get(cur) ?? []) stack.push(ch); }
    await tx.delete(c).where(inArray(c.id, toDelete));
  });
}
