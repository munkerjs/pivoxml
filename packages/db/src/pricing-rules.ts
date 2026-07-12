import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type PricingRuleField = "sku" | "category" | "brand" | "name";
export type PricingRuleOperator = "eq" | "contains" | "starts_with" | "in_list" | "not_in_list";
export type PricingRuleLogic = "and" | "or";
export type PricingRuleEffect = "percent" | "fixed";

export interface PricingCondition { field: PricingRuleField; operator: PricingRuleOperator; value: string }
export interface PricingRuleRow {
  id: string; tenantId: string; name: string; channelId: string | null;
  conditionLogic: PricingRuleLogic; effectType: PricingRuleEffect; effectValue: string;
  priority: number; isActive: boolean; conditions: PricingCondition[];
  createdAt: Date; updatedAt: Date;
}
export interface PricingRuleInput {
  name: string; channelId?: string | null; conditionLogic?: PricingRuleLogic;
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
      tenantId, name: input.name, channelId: input.channelId ?? null,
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

export async function updatePricingRule(tenantId: string, id: string, input: PricingRuleInput): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.pricingRules).set({
      name: input.name, channelId: input.channelId ?? null, conditionLogic: input.conditionLogic ?? "and",
      effectType: input.effectType, effectValue: input.effectValue, priority: input.priority ?? 100,
      isActive: input.isActive ?? true, updatedAt: new Date(),
    }).where(eq(schema.pricingRules.id, id));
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

// ——— Marka-bazlı marj (toplu) ———
// Marka-marj kuralı = tek koşullu (brand eq X) + percent fiyat kuralı. Ad kalıbı: "Marka: <X>".
const BRAND_RULE_PRIORITY = 50;
function isBrandMarginRule(r: PricingRuleRow): string | null {
  if (r.effectType !== "percent" || r.conditions.length !== 1) return null;
  const c = r.conditions[0];
  return c.field === "brand" && c.operator === "eq" && c.value.trim() ? c.value.trim() : null;
}

/** Sistemdeki ürünlerin (MSC) markaları — boş olmayan, tekil, alfabetik. */
export async function listDistinctBrands(tenantId: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(sql`
      select distinct trim(brand) as brand from master_stock_cards
      where tenant_id = ${tenantId} and brand is not null and trim(brand) <> ''
      order by 1
    `);
    return (rows as unknown as { brand: string }[]).map((r) => r.brand);
  });
}

export interface BrandMargin { brand: string; percent: number; ruleId: string | null }
/** Mevcut marka-marj kurallarını {brand → percent} olarak döner. */
export async function getBrandMargins(tenantId: string): Promise<BrandMargin[]> {
  const rules = await listPricingRules(tenantId);
  const out: BrandMargin[] = [];
  for (const r of rules) {
    const brand = isBrandMarginRule(r);
    if (brand) out.push({ brand, percent: parseFloat(r.effectValue) || 0, ruleId: r.id });
  }
  return out;
}

/** Toplu marka-marj kaydı: percent>0 → kuralı upsert; boş/0 → varsa sil. Yalnız marka-marj kuralları yönetilir. */
export async function saveBrandMargins(tenantId: string, entries: { brand: string; percent: number }[]): Promise<void> {
  const existing = await getBrandMargins(tenantId);
  const byBrand = new Map(existing.map((e) => [e.brand.toLocaleLowerCase("tr-TR"), e]));
  for (const e of entries) {
    const brand = e.brand.trim();
    if (!brand) continue;
    const cur = byBrand.get(brand.toLocaleLowerCase("tr-TR"));
    if (!e.percent || e.percent === 0) {
      if (cur?.ruleId) await deletePricingRules(tenantId, [cur.ruleId]);
      continue;
    }
    const input: PricingRuleInput = {
      name: `Marka: ${brand}`, channelId: null, conditionLogic: "and",
      effectType: "percent", effectValue: String(e.percent), priority: BRAND_RULE_PRIORITY, isActive: true,
      conditions: [{ field: "brand", operator: "eq", value: brand }],
    };
    if (cur?.ruleId) await updatePricingRule(tenantId, cur.ruleId, input);
    else await createPricingRule(tenantId, input);
  }
}
