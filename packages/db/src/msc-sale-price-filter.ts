import { sql, type SQL } from "drizzle-orm";
import * as schema from "./schema";

export interface MscPriceFilterCondition { field: "sku" | "category" | "brand" | "name"; operator: "eq" | "contains" | "starts_with" | "in_list" | "not_in_list"; value: string }
export interface MscPriceFilterRule { priority: number; conditionLogic: "and" | "or"; effectType: "percent" | "fixed"; effectValue: string; conditions: MscPriceFilterCondition[] }

function conditionSql(c: typeof schema.masterStockCards, condition: MscPriceFilterCondition): SQL {
  const column = condition.field === "sku" ? c.sku : condition.field === "category" ? c.category : condition.field === "brand" ? c.brand : c.name;
  const left = sql`lower(trim(coalesce(${column}, '')))`;
  const value = condition.value.toLocaleLowerCase("tr-TR");
  if (condition.operator === "eq") return sql`${left} = ${value}`;
  if (condition.operator === "contains") return sql`position(${value} in ${left}) > 0`;
  if (condition.operator === "starts_with") return sql`left(${left}, length(${value})) = ${value}`;
  const has = sql`exists (select 1 from unnest(string_to_array(${left}, ',')) as item(value) where trim(item.value) = any(string_to_array(${value}, ',')))`;
  return condition.operator === "in_list" ? has : sql`not ${has}`;
}

/** Grid'in fiyat motoruyla (computeMscPricing + applyPricingRules) aynı hesap, SQL ifadeleri olarak:
 *  finalExVat (kurallar sonrası KDV hariç satış), saleIncVat, netCost (iskontolu maliyet × kur), profit, profitPct.
 *  Sıralama + filtre aynı ifadeyi kullanır → ekrandaki değerle tutarlı. */
export function mscPriceSql(c: typeof schema.masterStockCards, rules: MscPriceFilterRule[] = []): { finalExVat: SQL; saleIncVat: SQL; netCost: SQL; profit: SQL; profitPct: SQL } {
  const exVat = mscFinalExVatExpression(c, rules);
  const discounted = sql`coalesce(${c.listPrice}, 0)
    * (1 - coalesce(${c.discount1}, 0) / 100) * (1 - coalesce(${c.discount2}, 0) / 100) * (1 - coalesce(${c.discount3}, 0) / 100)
    * (1 - coalesce(${c.discount4}, 0) / 100) * (1 - coalesce(${c.discount5}, 0) / 100)`;
  const netCost = sql`(${discounted} * coalesce(nullif(${c.fxRate}, 0), 1))`;
  const profit = sql`(${exVat} - ${netCost})`;
  return {
    finalExVat: exVat, netCost, profit,
    saleIncVat: sql`(${exVat} * (1 + coalesce(${c.vatRate}, 0) / 100))`,
    profitPct: sql`(case when ${netCost} > 0 then ${profit} / ${netCost} * 100 else 0 end)`,
  };
}

/** Gridde görünen KDV dahil satış fiyatıyla aynı maliyet→marj→KDV hesabı ve global fiyat kuralları. */
export function mscSalePriceExpression(c: typeof schema.masterStockCards, rules: MscPriceFilterRule[] = []): SQL {
  return sql`(${mscFinalExVatExpression(c, rules)} * (1 + coalesce(${c.vatRate}, 0) / 100))`;
}

/** Kurallar sonrası KDV HARİÇ satış (negatif → 0). */
function mscFinalExVatExpression(c: typeof schema.masterStockCards, rules: MscPriceFilterRule[] = []): SQL {
  const discounted = sql`coalesce(${c.listPrice}, 0)
    * (1 - coalesce(${c.discount1}, 0) / 100)
    * (1 - coalesce(${c.discount2}, 0) / 100)
    * (1 - coalesce(${c.discount3}, 0) / 100)
    * (1 - coalesce(${c.discount4}, 0) / 100)
    * (1 - coalesce(${c.discount5}, 0) / 100)`;
  const fx = sql`coalesce(nullif(${c.fxRate}, 0), 1)`;
  const afterSupplier = sql`(${discounted} * ${fx} * (1 + coalesce(${c.supplierMargin}, 0) / 100))`;
  const baseExVat: SQL = sql`case
    when ${c.marginType} = 'fixed' then (${afterSupplier} + coalesce(${c.marginValue}, 0))
    when ${c.marginType} = 'multiplier' then (${afterSupplier} * case when coalesce(${c.marginValue}, 0) = 0 then 1 else ${c.marginValue} end)
    else (${afterSupplier} * (1 + coalesce(${c.marginValue}, 0) / 100)) end`;

  let step = 0;
  let from = sql`(select ${baseExVat} as value) as sale_step_0`;
  for (const rule of [...rules].sort((a, b) => a.priority - b.priority)) {
    if (!rule.conditions.length) continue;
    const parts = rule.conditions.map((condition) => conditionSql(c, condition));
    const match = rule.conditionLogic === "or" ? sql`(${sql.join(parts, sql` or `)})` : sql`(${sql.join(parts, sql` and `)})`;
    const value = Number(rule.effectValue) || 0;
    const previous = sql.raw(`sale_step_${step}.value`);
    const next = sql.raw(`sale_step_${step + 1}`);
    const changed = rule.effectType === "percent" ? sql`(${previous} + (${previous} * ${value} / 100))` : sql`(${previous} + ${value})`;
    from = sql`${from} cross join lateral (select case when ${match} then ${changed} else ${previous} end as value) as ${next}`;
    step++;
  }
  const final = sql.raw(`sale_step_${step}.value`);
  return sql`(select greatest(${final}, 0) from ${from})`;
}
