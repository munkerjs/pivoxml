import { sql } from "drizzle-orm";
import { pgTable, pgEnum, uuid, text, boolean, integer, numeric, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { channels } from "./channels";

export const pricingRuleField = pgEnum("pricing_rule_field", ["sku", "category", "brand", "name"]);
export const pricingRuleOperator = pgEnum("pricing_rule_operator", ["eq", "contains", "starts_with", "in_list", "not_in_list"]);
export const pricingRuleLogic = pgEnum("pricing_rule_logic", ["and", "or"]);
export const pricingRuleEffect = pgEnum("pricing_rule_effect", ["percent", "fixed"]);

/** Yayına giderken satış fiyatına ekstra kâr uygulayan kural. channelIds boş = tüm siteler; dolu = yalnız
 *  o siteler. (Eski tek channelId kolonu geriye-uyum için duruyor ama artık okunmaz.) */
export const pricingRules = pgTable("pricing_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  channelId: uuid("channel_id").references(() => channels.id, { onDelete: "cascade" }),
  channelIds: uuid("channel_ids").array().notNull().default(sql`'{}'::uuid[]`),
  conditionLogic: pricingRuleLogic("condition_logic").notNull().default("and"),
  effectType: pricingRuleEffect("effect_type").notNull().default("percent"),
  effectValue: numeric("effect_value", { precision: 12, scale: 2 }).notNull().default("0"), // işaretli: +3, -7
  priority: integer("priority").notNull().default(100),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("pricing_rules_tenant_idx").on(t.tenantId),
}));

export const pricingRuleConditions = pgTable("pricing_rule_conditions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  ruleId: uuid("rule_id").notNull().references(() => pricingRules.id, { onDelete: "cascade" }),
  field: pricingRuleField("field").notNull(),
  operator: pricingRuleOperator("operator").notNull(),
  value: text("value").notNull().default(""),
}, (t) => ({
  ruleIdx: index("pricing_rule_conditions_rule_idx").on(t.ruleId),
}));
