import { and, eq } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface MscSourceRow {
  id: string; feedProductId: string; feedId: string | null; supplierId: string | null;
  isPrimary: boolean; priority: number;
  supplierName: string | null; feedName: string | null;
  productName: string | null; gtin: string | null;
  listPrice: string | null; currency: string | null; priceConverted: string | null; stock: number;
  discount1: string | null; discount2: string | null; discount3: string | null; discount4: string | null; discount5: string | null;
  discountsEnabled: boolean;
}

/** Bir MSC'nin tüm tedarikçi kaynakları + canlı feed ürünü fiyat/stok/iskonto verisiyle. */
export async function listMscSources(tenantId: string, mscId: string): Promise<MscSourceRow[]> {
  return withTenant(tenantId, async (tx) => {
    const s = schema.mscSources, fp = schema.feedProducts, sup = schema.suppliers, sf = schema.supplierFeeds;
    const rows = await tx
      .select({
        id: s.id, feedProductId: s.feedProductId, feedId: s.feedId, supplierId: s.supplierId,
        isPrimary: s.isPrimary, priority: s.priority,
        supplierName: sup.name, feedName: sf.name,
        productName: fp.name, gtin: fp.gtin,
        listPrice: fp.price, currency: fp.currency, priceConverted: fp.priceConverted, stock: fp.stock,
        discount1: fp.discount1, discount2: fp.discount2, discount3: fp.discount3, discount4: fp.discount4, discount5: fp.discount5,
        discountsEnabled: sf.discountsEnabled,
      })
      .from(s)
      .innerJoin(fp, eq(fp.id, s.feedProductId))
      .leftJoin(sup, eq(sup.id, s.supplierId))
      .leftJoin(sf, eq(sf.id, s.feedId))
      .where(eq(s.mscId, mscId))
      .orderBy(s.priority);
    return rows as MscSourceRow[];
  });
}

/** Bir feed ürününü MSC'ye kaynak olarak ekler. */
export async function addMscSource(tenantId: string, input: { mscId: string; feedProductId: string; feedId?: string | null; supplierId?: string | null; isPrimary?: boolean; priority?: number }): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.insert(schema.mscSources).values({
      tenantId, mscId: input.mscId, feedProductId: input.feedProductId,
      feedId: input.feedId ?? null, supplierId: input.supplierId ?? null,
      isPrimary: input.isPrimary ?? false, priority: input.priority ?? 0,
    }).onConflictDoNothing().returning({ id: schema.mscSources.id });
    return { id: row?.id ?? "" };
  });
}

/** Kaynağı MSC'den çıkarır (primary çıkarılamaz — önce başkası primary yapılmalı). */
export async function removeMscSource(tenantId: string, mscId: string, sourceId: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.mscSources).where(and(eq(schema.mscSources.id, sourceId), eq(schema.mscSources.mscId, mscId), eq(schema.mscSources.isPrimary, false)));
  });
}

/** Bir kaynağı primary yapar (diğerlerinin primary'sini kaldırır). */
export async function setPrimarySource(tenantId: string, mscId: string, sourceId: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.mscSources).set({ isPrimary: false }).where(eq(schema.mscSources.mscId, mscId));
    await tx.update(schema.mscSources).set({ isPrimary: true }).where(and(eq(schema.mscSources.id, sourceId), eq(schema.mscSources.mscId, mscId)));
  });
}

/** Kaynakların önceliğini toplu günceller. */
export async function setSourcePriorities(tenantId: string, mscId: string, order: { id: string; priority: number }[]): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    for (const o of order) {
      await tx.update(schema.mscSources).set({ priority: o.priority }).where(and(eq(schema.mscSources.id, o.id), eq(schema.mscSources.mscId, mscId)));
    }
  });
}

/** MSC'nin fiyat/stok stratejisini günceller. */
export async function setMscStrategies(tenantId: string, mscId: string, priceStrategy: "cheapest" | "primary" | "manual", stockStrategy: "sum" | "price_source" | "max"): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.masterStockCards).set({ priceStrategy, stockStrategy, updatedAt: new Date() }).where(eq(schema.masterStockCards.id, mscId));
  });
}
