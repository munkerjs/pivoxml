import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface CommissionRow { id: string; category: string; rate: number }
export interface CommissionInput { category: string; rate: number }

export async function listCommissions(tenantId: string, marketplaceType = "trendyol"): Promise<CommissionRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ id: schema.marketplaceCommissions.id, category: schema.marketplaceCommissions.category, rate: schema.marketplaceCommissions.rate })
      .from(schema.marketplaceCommissions).where(eq(schema.marketplaceCommissions.marketplaceType, marketplaceType)).orderBy(asc(schema.marketplaceCommissions.category));
    return rows.map((r) => ({ id: r.id, category: r.category, rate: Number(r.rate) || 0 }));
  });
}

export async function upsertCommission(tenantId: string, input: CommissionInput, marketplaceType = "trendyol"): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.insert(schema.marketplaceCommissions).values({
      tenantId, marketplaceType, category: input.category.trim(), rate: String(Math.max(0, input.rate)),
    }).onConflictDoUpdate({
      target: [schema.marketplaceCommissions.tenantId, schema.marketplaceCommissions.marketplaceType, schema.marketplaceCommissions.category],
      set: { rate: String(Math.max(0, input.rate)), updatedAt: new Date() },
    });
  });
}

export async function bulkSetCommissions(tenantId: string, rows: CommissionInput[], marketplaceType = "trendyol"): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const valid = rows.filter((r) => r.category.trim() && r.rate >= 0);
    let n = 0;
    for (const r of valid) {
      await tx.insert(schema.marketplaceCommissions).values({
        tenantId, marketplaceType, category: r.category.trim(), rate: String(Math.max(0, r.rate)),
      }).onConflictDoUpdate({
        target: [schema.marketplaceCommissions.tenantId, schema.marketplaceCommissions.marketplaceType, schema.marketplaceCommissions.category],
        set: { rate: String(Math.max(0, r.rate)), updatedAt: new Date() },
      });
      n++;
    }
    return n;
  });
}

/** Kategori adlarını komisyon tablosuna 0 oranla ekler; VAR OLAN oranlara dokunmaz (onConflictDoNothing). */
export async function bulkAddCommissionCategories(tenantId: string, categories: string[], marketplaceType = "trendyol"): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const uniq = [...new Set(categories.map((c) => c.trim()).filter(Boolean))];
    let added = 0;
    // Parça parça ekle (çok sayıda kategori olabilir).
    for (let i = 0; i < uniq.length; i += 200) {
      const chunk = uniq.slice(i, i + 200);
      const res = await tx.insert(schema.marketplaceCommissions)
        .values(chunk.map((category) => ({ tenantId, marketplaceType, category, rate: "0" })))
        .onConflictDoNothing({ target: [schema.marketplaceCommissions.tenantId, schema.marketplaceCommissions.marketplaceType, schema.marketplaceCommissions.category] })
        .returning({ id: schema.marketplaceCommissions.id });
      added += res.length;
    }
    return added;
  });
}

export async function deleteCommission(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.marketplaceCommissions).where(eq(schema.marketplaceCommissions.id, id));
  });
}

/** Seçili komisyon kayıtlarını topluca siler. */
export async function deleteCommissions(tenantId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  return withTenant(tenantId, async (tx) => {
    const res = await tx.delete(schema.marketplaceCommissions)
      .where(inArray(schema.marketplaceCommissions.id, ids))
      .returning({ id: schema.marketplaceCommissions.id });
    return res.length;
  });
}

/** Seçili id'lerdeki kayıtların hepsine aynı komisyon oranını atar. */
export async function setCommissionRateForIds(tenantId: string, ids: string[], rate: number, marketplaceType = "trendyol"): Promise<number> {
  if (ids.length === 0) return 0;
  return withTenant(tenantId, async (tx) => {
    const res = await tx.update(schema.marketplaceCommissions)
      .set({ rate: String(Math.max(0, rate)), updatedAt: new Date() })
      .where(and(eq(schema.marketplaceCommissions.marketplaceType, marketplaceType), inArray(schema.marketplaceCommissions.id, ids)))
      .returning({ id: schema.marketplaceCommissions.id });
    return res.length;
  });
}

/** Bir kategori adına en iyi eşleşen komisyon oranı: önce birebir, sonra kategori adı komisyon-kaydını içeriyorsa. */
export async function findCommissionRate(tenantId: string, category: string, marketplaceType = "trendyol"): Promise<number | null> {
  const cat = category.trim();
  if (!cat) return null;
  return withTenant(tenantId, async (tx) => {
    const [exact] = await tx.select({ rate: schema.marketplaceCommissions.rate }).from(schema.marketplaceCommissions)
      .where(and(eq(schema.marketplaceCommissions.marketplaceType, marketplaceType), sql`lower(${schema.marketplaceCommissions.category}) = lower(${cat})`)).limit(1);
    if (exact) return Number(exact.rate) || 0;
    // içeren eşleşme (kategori yolu komisyon adını içeriyorsa) — en uzun eşleşen kayıt
    const [contains] = await tx.select({ rate: schema.marketplaceCommissions.rate }).from(schema.marketplaceCommissions)
      .where(and(eq(schema.marketplaceCommissions.marketplaceType, marketplaceType), sql`lower(${cat}) like '%' || lower(${schema.marketplaceCommissions.category}) || '%'`))
      .orderBy(sql`length(${schema.marketplaceCommissions.category}) desc`).limit(1);
    return contains ? Number(contains.rate) || 0 : null;
  });
}
