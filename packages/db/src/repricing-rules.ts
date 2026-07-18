import { and, eq, asc, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type RepricingRuleRow = typeof schema.repricingRules.$inferSelect;
export type RepricingRuleInput = Partial<Omit<typeof schema.repricingRules.$inferInsert, "id" | "tenantId">>;

export async function listRepricingRules(tenantId: string): Promise<RepricingRuleRow[]> {
  return withTenant(tenantId, (tx) => tx.select().from(schema.repricingRules).where(eq(schema.repricingRules.tenantId, tenantId)).orderBy(asc(schema.repricingRules.priority)));
}
export async function listActiveRepricingRules(tenantId: string): Promise<RepricingRuleRow[]> {
  return withTenant(tenantId, (tx) => tx.select().from(schema.repricingRules).where(and(eq(schema.repricingRules.tenantId, tenantId), eq(schema.repricingRules.isActive, true))).orderBy(asc(schema.repricingRules.priority)));
}
export async function createRepricingRule(tenantId: string, input: RepricingRuleInput & { name: string }): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.insert(schema.repricingRules).values({ tenantId, ...input } as typeof schema.repricingRules.$inferInsert).returning({ id: schema.repricingRules.id });
    return { id: r.id };
  });
}
export async function updateRepricingRule(tenantId: string, id: string, patch: RepricingRuleInput): Promise<{ affectedMscIds: string[] }> {
  return withTenant(tenantId, async (tx) => {
    await tx.update(schema.repricingRules).set({ ...patch, updatedAt: new Date() }).where(eq(schema.repricingRules.id, id));
    // Kural PASİF yapıldıysa yazdığı reprice override'ları da kalkmalı; yoksa ürünler
    // eski repriced fiyatta "takılı" kalır (channelExVatPrice repricePrice'ı körlemesine kullanır)
    // ve Ekstra Kâr Değeri sessizce devre dışı görünür. Silme gibi baz fiyata döndürüyoruz.
    if (patch.isActive === false) {
      const affected = await tx.update(schema.masterStockCards)
        .set({ repricePrice: null, repriceRuleId: null, repriceUpdatedAt: new Date(), updatedAt: new Date() })
        .where(eq(schema.masterStockCards.repriceRuleId, id))
        .returning({ id: schema.masterStockCards.id });
      return { affectedMscIds: affected.map((a) => a.id) };
    }
    return { affectedMscIds: [] };
  });
}
/** Kuralı siler VE bu kuralın yazdığı reprice override'larını temizler (fiyat baz hesaba döner).
 *  Etkilenen MSC id'lerini döndürür → çağıran kanallara güncel fiyatı gönderebilsin. */
export async function deleteRepricingRule(tenantId: string, id: string): Promise<{ affectedMscIds: string[] }> {
  return withTenant(tenantId, async (tx) => {
    const affected = await tx.update(schema.masterStockCards)
      .set({ repricePrice: null, repriceRuleId: null, repriceUpdatedAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.masterStockCards.repriceRuleId, id))
      .returning({ id: schema.masterStockCards.id });
    await tx.delete(schema.repricingRules).where(eq(schema.repricingRules.id, id));
    return { affectedMscIds: affected.map((a) => a.id) };
  });
}

/** Geçersiz reprice override'ları temizler → baz fiyata (Ekstra Kâr dahil) döndürür.
 *  "Geçersiz" = repricePrice dolu AMA arkasında ETKİN bir kural yok:
 *    · repriceRuleId null, VEYA
 *    · o kural artık repricing_rules'da yok (silinmiş), VEYA
 *    · o kural var ama is_active = false (pasif).
 *  channelExVatPrice repricePrice'ı geçerlilik kontrolü YAPMADAN kullandığı için, pasif/silinmiş
 *  kuralın fiyatı üründe takılı kalıp Ekstra Kâr'ı sessizce eziyordu. Etkilenen MSC id'lerini döndürür. */
export async function clearOrphanReprices(tenantId: string): Promise<{ affectedMscIds: string[] }> {
  return withTenant(tenantId, async (tx) => {
    const affected = await tx.update(schema.masterStockCards)
      .set({ repricePrice: null, repriceRuleId: null, repriceUpdatedAt: new Date(), updatedAt: new Date() })
      .where(and(
        sql`${schema.masterStockCards.repricePrice} is not null`,
        sql`not exists (select 1 from repricing_rules r where r.id = ${schema.masterStockCards.repriceRuleId} and r.is_active = true)`,
      ))
      .returning({ id: schema.masterStockCards.id });
    return { affectedMscIds: affected.map((a) => a.id) };
  });
}
export async function setMscReprice(tenantId: string, mscId: string, price: number | null, ruleId: string | null): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.masterStockCards).set({
    repricePrice: price != null ? String(price) : null, repriceRuleId: ruleId, repriceUpdatedAt: new Date(), updatedAt: new Date(),
  }).where(eq(schema.masterStockCards.id, mscId)));
}
