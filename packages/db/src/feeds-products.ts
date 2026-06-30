import { and, asc, count, desc, eq, ilike, type SQL } from "drizzle-orm";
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

export interface FeedProductsPageQuery { pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean }; search?: string }

export async function listFeedProductsPage(tenantId: string, feedId: string, q: FeedProductsPageQuery): Promise<{ rows: FeedProductRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const conds: SQL[] = [eq(schema.feedProducts.feedId, feedId)];
    if (q.search) conds.push(ilike(schema.feedProducts.name, `%${q.search}%`));
    const where = and(...conds);
    const [{ value: total }] = await tx.select({ value: count() }).from(schema.feedProducts).where(where);
    const orderCol = q.sort?.id === "name" ? schema.feedProducts.name : schema.feedProducts.updatedAt;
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
