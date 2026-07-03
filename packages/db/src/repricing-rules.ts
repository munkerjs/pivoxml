import { and, eq, asc } from "drizzle-orm";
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
export async function updateRepricingRule(tenantId: string, id: string, patch: RepricingRuleInput): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.repricingRules).set({ ...patch, updatedAt: new Date() }).where(eq(schema.repricingRules.id, id)));
}
export async function deleteRepricingRule(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.repricingRules).where(eq(schema.repricingRules.id, id)));
}
export async function setMscReprice(tenantId: string, mscId: string, price: number | null, ruleId: string | null): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.masterStockCards).set({
    repricePrice: price != null ? String(price) : null, repriceRuleId: ruleId, repriceUpdatedAt: new Date(), updatedAt: new Date(),
  }).where(eq(schema.masterStockCards.id, mscId)));
}
