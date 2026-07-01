import { and, count, desc, eq, ilike, inArray } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type MscMarginType = "percent" | "fixed" | "multiplier";

export interface MscInput {
  feedId?: string | null; supplierId?: string | null; sourceFeedProductId?: string | null;
  name: string; sku?: string | null; barcode?: string | null; modelNo?: string | null; brand?: string | null; category?: string | null;
  shortDescription?: string | null; longDescription?: string | null; published?: boolean;
  listPrice?: string | null; costCurrency?: string; fxRate?: string;
  discount1?: string | null; discount2?: string | null; discount3?: string | null; discount4?: string | null; discount5?: string | null;
  supplierMargin?: string | null; marginValue?: string | null; marginType?: MscMarginType; vatRate?: string | null; saleCurrency?: string;
  stock?: number; minStock?: number | null; maxStock?: number | null; orderIncrement?: number; unit?: string | null;
  weight?: string | null; en?: string | null; boy?: string | null; yukseklik?: string | null; extraShipping?: string | null;
  metaTitle?: string | null; metaDescription?: string | null; metaKeywords?: string[]; sefUrl?: string | null;
  lockedFields?: string[];
}

export interface MscRow extends Required<Omit<MscInput, "metaKeywords" | "lockedFields">> {
  id: string; tenantId: string; metaKeywords: string[]; lockedFields: string[]; createdAt: Date; updatedAt: Date;
}

const ASSIGNABLE = [
  "feedId", "supplierId", "sourceFeedProductId", "name", "sku", "barcode", "modelNo", "brand", "category",
  "shortDescription", "longDescription", "published",
  "listPrice", "costCurrency", "fxRate", "discount1", "discount2", "discount3", "discount4", "discount5",
  "supplierMargin", "marginValue", "marginType", "vatRate", "saleCurrency",
  "stock", "minStock", "maxStock", "orderIncrement", "unit",
  "weight", "en", "boy", "yukseklik", "extraShipping",
  "metaTitle", "metaDescription", "metaKeywords", "sefUrl", "lockedFields",
] as const;

export async function createMasterStockCard(tenantId: string, input: MscInput): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { tenantId };
    for (const k of ASSIGNABLE) if (input[k] !== undefined) set[k] = input[k];
    const [row] = await tx.insert(schema.masterStockCards).values(set as typeof schema.masterStockCards.$inferInsert)
      .returning({ id: schema.masterStockCards.id });
    return { id: row.id };
  });
}

export async function updateMasterStockCard(tenantId: string, id: string, patch: Partial<MscInput>): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    for (const k of ASSIGNABLE) if (patch[k] !== undefined) set[k] = patch[k];
    await tx.update(schema.masterStockCards).set(set).where(eq(schema.masterStockCards.id, id));
  });
}

/** Bu kaynak feed ürününden zaten MSC üretilmiş mi? (1:1 kontrol) */
export async function getMscBySourceProduct(tenantId: string, feedProductId: string): Promise<{ id: string } | null> {
  return withTenant(tenantId, async (tx) => {
    const row = await tx.query.masterStockCards.findFirst({ where: eq(schema.masterStockCards.sourceFeedProductId, feedProductId) });
    return row ? { id: row.id } : null;
  });
}

export async function getMasterStockCard(tenantId: string, id: string): Promise<MscRow | null> {
  return withTenant(tenantId, async (tx) => {
    const row = await tx.query.masterStockCards.findFirst({ where: eq(schema.masterStockCards.id, id) });
    return (row as MscRow) ?? null;
  });
}

export async function listMasterStockCards(tenantId: string): Promise<MscRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.masterStockCards).orderBy(desc(schema.masterStockCards.createdAt));
    return rows as MscRow[];
  });
}

export interface MscPageQuery { pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean }; search?: string }
export async function listMasterStockCardsPage(tenantId: string, q: MscPageQuery): Promise<{ rows: MscRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.masterStockCards;
    const where = q.search ? ilike(c.name, `%${q.search}%`) : undefined;
    const [{ value: total }] = await tx.select({ value: count() }).from(c).where(where);
    const SORT = { name: c.name, sku: c.sku, brand: c.brand, listPrice: c.listPrice, stock: c.stock, createdAt: c.createdAt } as const;
    const col = (q.sort && q.sort.id in SORT) ? SORT[q.sort.id as keyof typeof SORT] : c.createdAt;
    const order = q.sort?.desc ?? true ? desc(col) : col;
    const rows = await tx.select().from(c).where(where).orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as MscRow[], total };
  });
}

/**
 * Seçili havuz ürünlerini toplu MSC'ye çevirir (soru sormadan, mirasla).
 * Zaten MSC'si olanlar atlanır. Fiyat/stok kural bazlı canlı güncellenecek; taslak olarak published=true.
 */
export async function bulkCreateMscFromProducts(tenantId: string, productIds: string[]): Promise<{ created: number; skipped: number }> {
  if (productIds.length === 0) return { created: 0, skipped: 0 };
  return withTenant(tenantId, async (tx) => {
    const fp = schema.feedProducts, sf = schema.supplierFeeds, sup = schema.suppliers, msc = schema.masterStockCards;
    const products = await tx.select().from(fp).where(inArray(fp.id, productIds));
    if (products.length === 0) return { created: 0, skipped: 0 };
    const existing = await tx.select({ src: msc.sourceFeedProductId }).from(msc).where(inArray(msc.sourceFeedProductId, productIds));
    const done = new Set(existing.map((e) => e.src));
    // Feed → supplier eşlemesi + tedarikçi varsayılan marjı
    const feedIds = [...new Set(products.map((p) => p.feedId))];
    const feeds = await tx.select({ id: sf.id, supplierId: sf.supplierId }).from(sf).where(inArray(sf.id, feedIds));
    const supIds = [...new Set(feeds.map((f) => f.supplierId).filter(Boolean) as string[])];
    const sups = supIds.length ? await tx.select({ id: sup.id, margin: sup.defaultProfitMargin }).from(sup).where(inArray(sup.id, supIds)) : [];
    const feedSupplier = new Map(feeds.map((f) => [f.id, f.supplierId]));
    const supMargin = new Map(sups.map((s) => [s.id, s.margin]));

    const values = products.filter((p) => !done.has(p.id)).map((p) => {
      const supplierId = feedSupplier.get(p.feedId) ?? p.supplierId ?? null;
      const price = parseFloat(p.price ?? ""), conv = parseFloat(p.priceConverted ?? "");
      const foreign = !!p.currency && p.currency !== "TRY";
      const fxRate = foreign && price > 0 && conv > 0 ? (conv / price).toFixed(6) : "1";
      return {
        tenantId, feedId: p.feedId, supplierId, sourceFeedProductId: p.id,
        name: p.name || p.matchValue, sku: p.sku, barcode: p.gtin, modelNo: p.mpn, brand: p.brand, category: p.category,
        shortDescription: p.shortDescription, longDescription: p.description, published: true,
        listPrice: p.price, costCurrency: p.currency || "TRY", fxRate,
        discount1: p.discount1, discount2: p.discount2, discount3: p.discount3, discount4: p.discount4, discount5: p.discount5,
        supplierMargin: supplierId ? (supMargin.get(supplierId) ?? null) : null,
        marginType: "percent" as const, vatRate: p.vat, saleCurrency: "TRY",
        stock: p.stock ?? 0, minStock: 1, maxStock: 1, orderIncrement: 1, unit: p.stockUnit,
        weight: p.weight, en: p.en, boy: p.boy, yukseklik: p.yukseklik, extraShipping: p.extraShipping,
        metaTitle: p.metaTitle, metaDescription: p.metaDescription, metaKeywords: [] as string[], sefUrl: p.sefUrl,
        lockedFields: [] as string[],
      };
    });
    if (values.length) await tx.insert(msc).values(values as (typeof schema.masterStockCards.$inferInsert)[]);
    return { created: values.length, skipped: products.length - values.length };
  });
}
