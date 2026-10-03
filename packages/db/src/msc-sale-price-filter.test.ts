import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import * as schema from "./schema";
import { mscSalePriceExpression, type MscPriceFilterRule } from "./msc-sale-price-filter";

const toQuery = (rules: MscPriceFilterRule[] = []) => new PgDialect().sqlToQuery(mscSalePriceExpression(schema.masterStockCards, rules));

describe("mscSalePriceExpression", () => {
  it("computes filter price from discounts, exchange rate, margin and VAT", () => {
    const { sql: query } = toQuery();
    expect(query).toContain("list_price");
    expect(query).toContain("fx_rate");
    expect(query).toContain("discount1");
    expect(query).toContain("supplier_margin");
    expect(query).toContain("margin_value");
    expect(query).toContain("vat_rate");
    expect(query).not.toMatch(/list_price.*>=/);
  });

  it("includes matching global pricing rules in priority order", () => {
    const { sql: query, params } = toQuery([
      { priority: 10, conditionLogic: "and", effectType: "percent", effectValue: "10", conditions: [{ field: "brand", operator: "eq", value: "Kraf" }] },
      { priority: 20, conditionLogic: "and", effectType: "fixed", effectValue: "5", conditions: [{ field: "sku", operator: "contains", value: "169" }] },
    ]);
    expect(query).toContain("brand");
    expect(query).toContain("sku");
    expect(params).toContain("kraf");
    expect(params).toContain("169");
    expect(params).toContain(10);
    expect(params).toContain(5);
  });
});
