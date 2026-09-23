import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type PricingRuleField = "sku" | "category" | "brand" | "name";
export type PricingRuleOperator = "eq" | "contains" | "starts_with" | "in_list" | "not_in_list";
export type PricingRuleLogic = "and" | "or";
export type PricingRuleEffect = "percent" | "fixed";

export interface PricingCondition { field: PricingRuleField; operator: PricingRuleOperator; value: string }
export interface PricingRuleRow {
  id: string; tenantId: string; name: string; channelIds: string[];
  conditionLogic: PricingRuleLogic; effectType: PricingRuleEffect; effectValue: string;
  priority: number; isActive: boolean; conditions: PricingCondition[];
  createdAt: Date; updatedAt: Date;
}
export interface PricingRuleInput {
  name: string; channelIds?: string[]; conditionLogic?: PricingRuleLogic;
  effectType: PricingRuleEffect; effectValue: string; priority?: number; isActive?: boolean;
  conditions: PricingCondition[];
}

/** Tüm kurallar (koşullarıyla), öncelik sırasıyla. */
export async function listPricingRules(tenantId: string): Promise<PricingRuleRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rules = await tx.select().from(schema.pricingRules)
      .orderBy(asc(schema.pricingRules.priority), asc(schema.pricingRules.createdAt));
    if (rules.length === 0) return [];
    const conds = await tx.select().from(schema.pricingRuleConditions)
      .where(inArray(schema.pricingRuleConditions.ruleId, rules.map((r) => r.id)));
    const byRule = new Map<string, PricingCondition[]>();
    for (const c of conds) {
      const arr = byRule.get(c.ruleId) ?? [];
      arr.push({ field: c.field as PricingRuleField, operator: c.operator as PricingRuleOperator, value: c.value });
      byRule.set(c.ruleId, arr);
    }
    return rules.map((r) => ({ ...r, conditions: byRule.get(r.id) ?? [] })) as PricingRuleRow[];
  });
}

/** Yayınlama/senkron için hafif kural listesi (uygulama motoruna verilir). */
export async function listActivePricingRules(tenantId: string): Promise<PricingRuleRow[]> {
  const all = await listPricingRules(tenantId);
  return all.filter((r) => r.isActive);
}

export async function createPricingRule(tenantId: string, input: PricingRuleInput): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.insert(schema.pricingRules).values({
      tenantId, name: input.name, channelId: null, channelIds: input.channelIds ?? [],
      conditionLogic: input.conditionLogic ?? "and", effectType: input.effectType, effectValue: input.effectValue,
      priority: input.priority ?? 100, isActive: input.isActive ?? true,
    }).returning({ id: schema.pricingRules.id });
    if (input.conditions.length) {
      await tx.insert(schema.pricingRuleConditions).values(
        input.conditions.map((c) => ({ tenantId, ruleId: row.id, field: c.field, operator: c.operator, value: c.value })),
      );
    }
    return { id: row.id };
  });
}

export async function updatePricingRule(tenantId: string, id: string, input: PricingRuleInput, expectedUpdatedAt?: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    if (expectedUpdatedAt !== undefined && !Number.isFinite(Date.parse(expectedUpdatedAt))) throw new Error("Kural sürümü geçersiz. Listeyi yenileyin.");
    const updated = await tx.update(schema.pricingRules).set({
      name: input.name, channelId: null, channelIds: input.channelIds ?? [], conditionLogic: input.conditionLogic ?? "and",
      effectType: input.effectType, effectValue: input.effectValue, priority: input.priority ?? 100,
      isActive: input.isActive ?? true,
      updatedAt: sql`greatest(clock_timestamp(), date_trunc('milliseconds', ${schema.pricingRules.updatedAt}) + interval '1 millisecond')`,
    }).where(and(eq(schema.pricingRules.id, id), expectedUpdatedAt === undefined ? undefined :
      sql`date_trunc('milliseconds', ${schema.pricingRules.updatedAt}) = ${new Date(expectedUpdatedAt).toISOString()}::timestamptz`
    )).returning({id:schema.pricingRules.id});
    if (!updated.length) throw new Error("Kural silinmiş veya başka bir işlemde değişmiş. Listeyi yenileyip tekrar deneyin.");
    await tx.delete(schema.pricingRuleConditions).where(eq(schema.pricingRuleConditions.ruleId, id));
    if (input.conditions.length) {
      await tx.insert(schema.pricingRuleConditions).values(
        input.conditions.map((c) => ({ tenantId, ruleId: id, field: c.field, operator: c.operator, value: c.value })),
      );
    }
  });
}

export async function deletePricingRules(tenantId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.pricingRules).where(and(inArray(schema.pricingRules.id, ids)));
  });
}
