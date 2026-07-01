import { desc, eq } from "drizzle-orm";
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
