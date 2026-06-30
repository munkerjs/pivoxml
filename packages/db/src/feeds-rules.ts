import { asc, count, eq, inArray } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import type { OperatorKey, ConditionLogic, ActionType, RuleActionConfig } from "./feeds-rules-eval";

export interface RuleRow {
  id: string; tenantId: string; feedId: string; name: string; isActive: boolean; priority: number;
  conditionLogic: ConditionLogic; actionType: ActionType; actionConfig: RuleActionConfig;
  createdAt: Date; updatedAt: Date;
}
export interface RuleListRow extends RuleRow { conditionCount: number }
export interface ConditionRow {
  id: string; tenantId: string; ruleId: string; sourcePath: string; operator: OperatorKey;
  compareValue: string | null; sortOrder: number; createdAt: Date;
}
export interface RuleWithConditions extends RuleRow { conditions: ConditionRow[] }

export interface RuleInput {
  feedId: string; name: string; isActive?: boolean; priority?: number;
  conditionLogic?: ConditionLogic; actionType: ActionType; actionConfig?: RuleActionConfig;
}
export interface ConditionInput { ruleId: string; sourcePath: string; operator?: OperatorKey; compareValue?: string | null; sortOrder?: number }

const RULE_KEYS = ["feedId", "name", "isActive", "priority", "conditionLogic", "actionType", "actionConfig"] as const;
const COND_KEYS = ["ruleId", "sourcePath", "operator", "compareValue", "sortOrder"] as const;

export async function listRules(tenantId: string, feedId: string): Promise<RuleListRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({
      id: schema.feedFilterRules.id, tenantId: schema.feedFilterRules.tenantId, feedId: schema.feedFilterRules.feedId,
      name: schema.feedFilterRules.name, isActive: schema.feedFilterRules.isActive, priority: schema.feedFilterRules.priority,
      conditionLogic: schema.feedFilterRules.conditionLogic, actionType: schema.feedFilterRules.actionType,
      actionConfig: schema.feedFilterRules.actionConfig, createdAt: schema.feedFilterRules.createdAt, updatedAt: schema.feedFilterRules.updatedAt,
      conditionCount: count(schema.feedFilterConditions.id),
    }).from(schema.feedFilterRules)
      .leftJoin(schema.feedFilterConditions, eq(schema.feedFilterConditions.ruleId, schema.feedFilterRules.id))
      .where(eq(schema.feedFilterRules.feedId, feedId))
      .groupBy(schema.feedFilterRules.id)
      .orderBy(asc(schema.feedFilterRules.priority), asc(schema.feedFilterRules.createdAt));
    return rows as RuleListRow[];
  });
}

export async function getRule(tenantId: string, id: string): Promise<RuleRow | undefined> {
  return withTenant(tenantId, async (tx) => {
    const row = await tx.query.feedFilterRules.findFirst({ where: eq(schema.feedFilterRules.id, id) });
    return row as RuleRow | undefined;
  });
}

export async function createRule(tenantId: string, input: RuleInput): Promise<RuleRow> {
  return withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { tenantId };
    for (const k of RULE_KEYS) if (input[k] !== undefined) set[k] = input[k];
    const [row] = await tx.insert(schema.feedFilterRules).values(set as typeof schema.feedFilterRules.$inferInsert).returning();
    return row as RuleRow;
  });
}

export async function updateRule(tenantId: string, id: string, patch: Partial<RuleInput>): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    for (const k of RULE_KEYS) if (patch[k] !== undefined) set[k] = patch[k];
    await tx.update(schema.feedFilterRules).set(set).where(eq(schema.feedFilterRules.id, id));
  });
}

export async function deleteRules(tenantId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.feedFilterRules).where(inArray(schema.feedFilterRules.id, ids));
  });
}

export async function listConditions(tenantId: string, ruleId: string): Promise<ConditionRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.feedFilterConditions)
      .where(eq(schema.feedFilterConditions.ruleId, ruleId))
      .orderBy(asc(schema.feedFilterConditions.sortOrder), asc(schema.feedFilterConditions.createdAt));
    return rows as ConditionRow[];
  });
}

export async function createCondition(tenantId: string, input: ConditionInput): Promise<ConditionRow> {
  return withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { tenantId };
    for (const k of COND_KEYS) if (input[k] !== undefined) set[k] = input[k];
    const [row] = await tx.insert(schema.feedFilterConditions).values(set as typeof schema.feedFilterConditions.$inferInsert).returning();
    return row as ConditionRow;
  });
}

export async function deleteConditions(tenantId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.feedFilterConditions).where(inArray(schema.feedFilterConditions.id, ids));
  });
}

/** Bir feed'in tüm kurallarını koşullarıyla, öncelik sırasıyla döner (A/B testi + içe-aktarma motoru). */
export async function getRulesWithConditions(tenantId: string, feedId: string): Promise<RuleWithConditions[]> {
  return withTenant(tenantId, async (tx) => {
    const rules = await tx.select().from(schema.feedFilterRules)
      .where(eq(schema.feedFilterRules.feedId, feedId))
      .orderBy(asc(schema.feedFilterRules.priority), asc(schema.feedFilterRules.createdAt));
    const ids = rules.map((r) => r.id);
    const conds = ids.length
      ? await tx.select().from(schema.feedFilterConditions).where(inArray(schema.feedFilterConditions.ruleId, ids)).orderBy(asc(schema.feedFilterConditions.sortOrder))
      : [];
    return rules.map((r) => ({ ...(r as RuleRow), conditions: conds.filter((c) => c.ruleId === r.id) as ConditionRow[] }));
  });
}
