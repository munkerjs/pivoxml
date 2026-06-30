import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantId = "";
let feedId = "";
beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-rule", status: "active" }).returning();
  tenantId = t.id;
  const { createSupplier } = await import("../src/suppliers");
  const s = await createSupplier(tenantId, { name: "Ted" });
  const { createFeed } = await import("../src/feeds");
  const f = await createFeed(tenantId, { name: "Feed", supplierId: s.id });
  feedId = f.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

test("rule + conditions: create, list with count, getWithConditions, delete", async () => {
  const { createRule, listRules, createCondition, getRulesWithConditions, deleteRules } = await import("../src/feeds-rules");
  const r = await createRule(tenantId, { feedId, name: "Stoksuzları atla", actionType: "skip", conditionLogic: "and", priority: 1 });
  expect(r.id).toBeTruthy();

  await createCondition(tenantId, { ruleId: r.id, sourcePath: "Product.Stock", operator: "eq", compareValue: "0", sortOrder: 0 });
  await createCondition(tenantId, { ruleId: r.id, sourcePath: "Product.Brand", operator: "not_empty", sortOrder: 1 });

  const list = await listRules(tenantId, feedId);
  expect(list).toHaveLength(1);
  expect(list[0].conditionCount).toBe(2);
  expect(list[0].actionType).toBe("skip");

  const withConds = await getRulesWithConditions(tenantId, feedId);
  expect(withConds[0].conditions).toHaveLength(2);
  expect(withConds[0].conditions[0].operator).toBe("eq");

  await deleteRules(tenantId, [r.id]);
  expect(await listRules(tenantId, feedId)).toHaveLength(0);
});
