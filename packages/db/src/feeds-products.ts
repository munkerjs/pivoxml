import { and, asc, count, desc, eq, ilike, sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface FeedProductInput {
  feedId: string;
  supplierId?: string | null;
  matchValue: string;
  gtin?: string | null;
  name?: string | null; sku?: string | null; mpn?: string | null; brand?: string | null;
  description?: string | null; shortDescription?: string | null;
  price?: string | null; priceConverted?: string | null; currency?: string | null; vat?: string | null;
  stock?: number | null; minOrder?: number | null; maxOrder?: number | null; stockUnit?: string | null;
  en?: string | null; boy?: string | null; yukseklik?: string | null; genislik?: string | null;
  weight?: string | null; extraShipping?: string | null;
  images?: string[]; status?: boolean; dataHash?: string | null;
}

export interface FeedProductRow extends Required<Omit<FeedProductInput, "images" | "status">> {
  id: string; tenantId: string; images: string[]; status: boolean; createdAt: Date; updatedAt: Date;
}

const ASSIGNABLE = [
  "feedId", "supplierId", "matchValue", "gtin", "name", "sku", "mpn", "brand", "description", "shortDescription",
  "price", "priceConverted", "currency", "vat", "stock", "minOrder", "maxOrder", "stockUnit",
  "en", "boy", "yukseklik", "genislik", "weight", "extraShipping", "images", "status", "dataHash",
] as const;

export type UpsertResult = "inserted" | "updated" | "skipped";

/** (feedId, matchValue) ile upsert: yoksa ekle, varsa ve dataHash değiştiyse güncelle, aynıysa atla. */
export async function upsertFeedProduct(tenantId: string, input: FeedProductInput): Promise<UpsertResult> {
  return withTenant(tenantId, async (tx) => {
    const existing = await tx.query.feedProducts.findFirst({
      where: and(eq(schema.feedProducts.feedId, input.feedId), eq(schema.feedProducts.matchValue, input.matchValue)),
    });
    const set: Record<string, unknown> = {};
    for (const k of ASSIGNABLE) if (input[k] !== undefined) set[k] = input[k];
    if (!existing) {
      set.tenantId = tenantId;
      await tx.insert(schema.feedProducts).values(set as typeof schema.feedProducts.$inferInsert);
      return "inserted";
    }
    if ((existing as { dataHash?: string | null }).dataHash !== (input.dataHash ?? null)) {
      set.updatedAt = new Date();
      await tx.update(schema.feedProducts).set(set).where(eq(schema.feedProducts.id, existing.id));
      return "updated";
    }
    return "skipped";
  });
}

export interface BulkUpsertResult { inserted: number; updated: number; skipped: number }

/** Çok-satırlı ON CONFLICT upsert: dataHash değişmeyen satırlar güncellenmez (atlanır). */
export async function bulkUpsertFeedProducts(tenantId: string, inputs: FeedProductInput[]): Promise<BulkUpsertResult> {
  if (inputs.length === 0) return { inserted: 0, updated: 0, skipped: 0 };
  // Parti-içi dedupe (aynı matchValue ON CONFLICT'te iki kez satır etkileyemez) — son kazanır.
  const byMv = new Map<string, FeedProductInput>();
  for (const i of inputs) byMv.set(i.matchValue, i);
  const rows = [...byMv.values()];
  const dupSkipped = inputs.length - rows.length;

  return withTenant(tenantId, async (tx) => {
    const values = rows.map((r) => ({
      tenantId, feedId: r.feedId, supplierId: r.supplierId ?? null, matchValue: r.matchValue,
      gtin: r.gtin ?? null, name: r.name ?? null, sku: r.sku ?? null, mpn: r.mpn ?? null, brand: r.brand ?? null,
      description: r.description ?? null, shortDescription: r.shortDescription ?? null,
      price: r.price ?? null, priceConverted: r.priceConverted ?? null, currency: r.currency ?? null, vat: r.vat ?? null,
      stock: r.stock ?? null, minOrder: r.minOrder ?? null, maxOrder: r.maxOrder ?? null, stockUnit: r.stockUnit ?? null,
      en: r.en ?? null, boy: r.boy ?? null, yukseklik: r.yukseklik ?? null, genislik: r.genislik ?? null,
      weight: r.weight ?? null, extraShipping: r.extraShipping ?? null,
      images: r.images ?? [], status: r.status ?? true, dataHash: r.dataHash ?? null,
    }));

    const ret = await tx.insert(schema.feedProducts).values(values)
      .onConflictDoUpdate({
        target: [schema.feedProducts.feedId, schema.feedProducts.matchValue],
        set: {
          supplierId: sql`excluded.supplier_id`, gtin: sql`excluded.gtin`, name: sql`excluded.name`,
          sku: sql`excluded.sku`, mpn: sql`excluded.mpn`, brand: sql`excluded.brand`,
          description: sql`excluded.description`, shortDescription: sql`excluded.short_description`,
          price: sql`excluded.price`, priceConverted: sql`excluded.price_converted`, currency: sql`excluded.currency`,
          vat: sql`excluded.vat`, stock: sql`excluded.stock`, minOrder: sql`excluded.min_order`,
          maxOrder: sql`excluded.max_order`, stockUnit: sql`excluded.stock_unit`, en: sql`excluded.en`,
          boy: sql`excluded.boy`, yukseklik: sql`excluded.yukseklik`, genislik: sql`excluded.genislik`,
          weight: sql`excluded.weight`, extraShipping: sql`excluded.extra_shipping`, images: sql`excluded.images`,
          status: sql`excluded.status`, dataHash: sql`excluded.data_hash`, updatedAt: sql`now()`,
        },
        setWhere: sql`${schema.feedProducts.dataHash} IS DISTINCT FROM excluded.data_hash`,
      })
      .returning({ inserted: sql<boolean>`(xmax = 0)` });

    const inserted = ret.filter((r) => r.inserted).length;
    const updated = ret.length - inserted;
    const skipped = rows.length - ret.length + dupSkipped;
    return { inserted, updated, skipped };
  });
}

export interface FeedProductsPageQuery { pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean }; search?: string }

export async function listFeedProductsPage(tenantId: string, feedId: string, q: FeedProductsPageQuery): Promise<{ rows: FeedProductRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const conds: SQL[] = [eq(schema.feedProducts.feedId, feedId)];
    if (q.search) conds.push(ilike(schema.feedProducts.name, `%${q.search}%`));
    const where = and(...conds);
    const [{ value: total }] = await tx.select({ value: count() }).from(schema.feedProducts).where(where);
    const SORT_COLS = {
      name: schema.feedProducts.name, brand: schema.feedProducts.brand, sku: schema.feedProducts.sku,
      gtin: schema.feedProducts.gtin, mpn: schema.feedProducts.mpn, price: schema.feedProducts.price,
      vat: schema.feedProducts.vat, stock: schema.feedProducts.stock, currency: schema.feedProducts.currency,
      minOrder: schema.feedProducts.minOrder, status: schema.feedProducts.status,
    } as const;
    const orderCol = (q.sort && q.sort.id in SORT_COLS) ? SORT_COLS[q.sort.id as keyof typeof SORT_COLS] : schema.feedProducts.updatedAt;
    const order = q.sort?.desc ? desc(orderCol) : asc(orderCol);
    const rows = await tx.select().from(schema.feedProducts).where(where).orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as FeedProductRow[], total };
  });
}

export async function countFeedProducts(tenantId: string, feedId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const [{ value }] = await tx.select({ value: count() }).from(schema.feedProducts).where(eq(schema.feedProducts.feedId, feedId));
    return value;
  });
}
