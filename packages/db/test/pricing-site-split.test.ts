import { beforeAll, afterAll, test, expect } from "vitest";
import { eq, sql } from "drizzle-orm";
import { startTestDb, type TestDb } from "./helpers/pgContainer";
import * as schema from "../src/schema";
import {
  createPricingRule,
  listPricingRules,
  updatePricingRule,
} from "../src/pricing-rules";
import { splitPricingRulesForSite } from "../src/pricing-rule-site-split";
import {
  ruleMatches,
  applyPricingRules,
} from "../../../apps/web/src/lib/msc/pricingRules";
let h: TestDb;
let tenant: string, foreign: string, a: string, b: string, foreignSite: string;
beforeAll(async () => {
  h = await startTestDb();
  [tenant, foreign] = await Promise.all(
    ["split-a", "split-b"].map(
      async (slug) =>
        (
          await h.db
            .insert(schema.tenants)
            .values({ name: slug, slug })
            .returning()
        )[0].id,
    ),
  );
  [a, b, foreignSite] = await Promise.all(
    [tenant, tenant, foreign].map(
      async (tenantId, i) =>
        (
          await h.db
            .insert(schema.channels)
            .values({
              tenantId,
              name: `Site ${i}`,
              storeUrl: `https://site${i}.test`,
            })
            .returning()
        )[0].id,
    ),
  );
});
afterAll(async () => {
  if (h) await h.stop();
});
const input = (over: Record<string, unknown> = {}) => ({
  name: "Kraf",
  channelIds: [a, b],
  effectType: "percent" as const,
  effectValue: "20",
  priority: 100,
  isActive: true,
  conditions: [
    { field: "brand" as const, operator: "eq" as const, value: "Kraf" },
  ],
  ...over,
});
async function rule(over: Record<string, unknown> = {}) {
  const { id } = await createPricingRule(tenant, input(over));
  return (await listPricingRules(tenant)).find((r) => r.id === id)!;
}
const edit = (r: Awaited<ReturnType<typeof rule>>, effectValue = "25") => ({
  id: r.id,
  expectedUpdatedAt: r.updatedAt.toISOString(),
  effectValue,
});
const product = {
  name: "Kraf A4",
  sku: "A4",
  brand: "Kraf",
  category: "Kağıt",
};
async function pub(brand = "Kraf", status = "published") {
  const [m] = await h.db
    .insert(schema.masterStockCards)
    .values({ tenantId: tenant, ...product, brand })
    .returning();
  return Promise.all(
    [a, b].map(
      async (channelId) =>
        (
          await h.db
            .insert(schema.mscPublications)
            .values({
              tenantId: tenant,
              mscId: m.id,
              channelId,
              wooProductId: 1,
              status: status as "published",
              lastSyncedPrice: "120",
              lastSyncedStock: 5,
            })
            .returning()
        )[0],
    ),
  );
}
test("splits without double application, preserves conditions/order and marks only matching target once", async () => {
  const r = await rule();
  const [pa, pb] = await pub();
  const [, unmatched] = await pub("Other");
  const [, removed] = await pub("Kraf", "removed");
  const result = await splitPricingRulesForSite(
    tenant,
    { channelId: b, rules: [edit(r)] },
    ruleMatches,
  );
  expect(result).toMatchObject({ changed: 1, created: 1, queued: 1 });
  const all = await listPricingRules(tenant);
  const original = all.find((x) => x.id === r.id)!;
  const copy = all.find(
    (x) => x.id !== r.id && x.channelIds.length === 1 && x.channelIds[0] === b,
  )!;
  expect(original.channelIds).toEqual([a]);
  expect(original.effectValue).toBe("20.00");
  expect(copy.conditions).toEqual(r.conditions);
  expect(copy.createdAt).toEqual(r.createdAt);
  expect(copy.priority).toBe(r.priority);
  expect(applyPricingRules(100, product, [original, copy], a).finalExVat).toBe(
    120,
  );
  expect(applyPricingRules(100, product, [original, copy], b).finalExVat).toBe(
    125,
  );
  for (const id of [pa.id, unmatched.id, removed.id])
    expect(
      (
        await h.db
          .select()
          .from(schema.mscPublications)
          .where(eq(schema.mscPublications.id, id))
      )[0].pendingAt,
    ).toBeNull();
  const saved = (
    await h.db
      .select()
      .from(schema.mscPublications)
      .where(eq(schema.mscPublications.id, pb.id))
  )[0];
  expect(saved.pendingAt).not.toBeNull();
  expect(saved.lastSyncedPrice).toBe("120.00");
  await expect(
    splitPricingRulesForSite(
      tenant,
      { channelId: b, rules: [edit(r)] },
      ruleMatches,
    ),
  ).rejects.toThrow();
});
test("all rows rollback on stale snapshot; no partial split", async () => {
  const r1 = await rule(),
    r2 = await rule();
  await updatePricingRule(tenant, r2.id, input({ effectValue: "30" }));
  await expect(
    splitPricingRulesForSite(
      tenant,
      { channelId: b, rules: [edit(r1), edit(r2)] },
      ruleMatches,
    ),
  ).rejects.toThrow(/değiş/);
  expect(
    (await listPricingRules(tenant)).find((x) => x.id === r1.id)?.channelIds,
  ).toEqual([a, b]);
});
test("single-site rules update in place; equal rates and inactive rules do not enqueue", async () => {
  const r = await rule({ channelIds: [b], isActive: false });
  const before = (await listPricingRules(tenant)).length;
  expect(
    await splitPricingRulesForSite(
      tenant,
      { channelId: b, rules: [edit(r)] },
      ruleMatches,
    ),
  ).toMatchObject({ created: 0, queued: 0 });
  expect((await listPricingRules(tenant)).length).toBe(before);
  const shared = await rule();
  expect(
    await splitPricingRulesForSite(
      tenant,
      { channelId: b, rules: [edit(shared, "20")] },
      ruleMatches,
    ),
  ).toMatchObject({ created: 1, queued: 0 });
});
test("rejects global scope, foreign tenant/channel, duplicates, invalid values", async () => {
  const r = await rule(),
    global = await rule({ channelIds: [] });
  for (const [tid, channelId, rows] of [
    [tenant, b, [edit(global)]],
    [foreign, b, [edit(r)]],
    [tenant, foreignSite, [edit(r)]],
    [tenant, b, [edit(r), edit(r)]],
    [tenant, b, [edit(r, "NaN")]],
    [tenant, b, [edit(r, "1.234")]],
    [tenant, b, [edit(r, "-101")]],
  ] as const)
    await expect(
      splitPricingRulesForSite(
        tid,
        { channelId, rules: [...rows] },
        ruleMatches,
      ),
    ).rejects.toThrow();
  expect(
    (await listPricingRules(tenant)).find((x) => x.id === r.id)?.channelIds,
  ).toEqual([a, b]);
});
test("overlapping concurrent submissions apply exactly once", async () => {
  const r = await rule();
  const req = { channelId: b, rules: [edit(r)] };
  const results = await Promise.allSettled([
    splitPricingRulesForSite(tenant, req, ruleMatches),
    splitPricingRulesForSite(tenant, req, ruleMatches),
  ]);
  expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  expect(results.filter((x) => x.status === "rejected")).toHaveLength(1);
});

test("preserves microsecond ordering of mixed fixed and percent rules", async () => {
  const fixed = await rule({ effectType: "fixed", effectValue: "10" });
  const percentage = await rule({ effectValue: "10" });
  await h.db
    .update(schema.pricingRules)
    .set({ createdAt: sql`'2020-01-01 00:00:00.000100+00'::timestamptz` })
    .where(eq(schema.pricingRules.id, fixed.id));
  await h.db
    .update(schema.pricingRules)
    .set({ createdAt: sql`'2020-01-01 00:00:00.000200+00'::timestamptz` })
    .where(eq(schema.pricingRules.id, percentage.id));
  const before = (await listPricingRules(tenant)).filter((r) =>
    [fixed.id, percentage.id].includes(r.id),
  );
  expect(applyPricingRules(100, product, before, b).finalExVat).toBe(121);
  const priorIds = new Set((await listPricingRules(tenant)).map((r) => r.id));
  await splitPricingRulesForSite(
    tenant,
    { channelId: b, rules: [edit(percentage, "10")] },
    ruleMatches,
  );
  const after = (await listPricingRules(tenant)).filter(
    (r) => r.id === fixed.id || !priorIds.has(r.id),
  );
  expect(applyPricingRules(100, product, after, b).finalExVat).toBe(121);
});
test("deduplicates overlapping rules, preserves content markers and advances pending CAS stamp", async () => {
  const brand = "QUEUE-UNIQUE";
  const r1 = await rule({
      conditions: [{ field: "brand", operator: "eq", value: brand }],
    }),
    r2 = await rule({
      conditions: [{ field: "brand", operator: "eq", value: brand }],
    });
  const [pa, pb] = await pub(brand);
  const future = new Date("2040-01-01T00:00:00Z");
  await h.db
    .update(schema.mscPublications)
    .set({ pendingAt: future, pendingFields: ["name"], syncAttempts: 4 })
    .where(eq(schema.mscPublications.id, pb.id));
  const result = await splitPricingRulesForSite(
    tenant,
    { channelId: b, rules: [edit(r1), edit(r2)] },
    ruleMatches,
  );
  expect(result.queued).toBe(1);
  const saved = (
    await h.db
      .select()
      .from(schema.mscPublications)
      .where(eq(schema.mscPublications.id, pb.id))
  )[0];
  expect(saved.pendingAt!.getTime()).toBeGreaterThan(future.getTime());
  expect(saved.pendingFields).toEqual(["name"]);
  expect(saved.syncAttempts).toBe(0);
  expect(
    (
      await h.db
        .select()
        .from(schema.mscPublications)
        .where(eq(schema.mscPublications.id, pa.id))
    )[0].pendingAt,
  ).toBeNull();
});
test("failure during marking rolls back scope changes and inserted copies", async () => {
  const r = await rule();
  const before = await listPricingRules(tenant);
  await expect(
    splitPricingRulesForSite(tenant, { channelId: b, rules: [edit(r)] }, () => {
      throw new Error("mark failed");
    }),
  ).rejects.toThrow("mark failed");
  expect(await listPricingRules(tenant)).toEqual(before);
});

test("ordinary editor opened before split cannot restore target scope and double prices", async () => {
  const r = await rule();
  await splitPricingRulesForSite(
    tenant,
    { channelId: b, rules: [edit(r)] },
    ruleMatches,
  );
  await expect(
    updatePricingRule(
      tenant,
      r.id,
      input({ effectValue: "40" }),
      r.updatedAt.toISOString(),
    ),
  ).rejects.toThrow(/değiş/);
  expect(
    (await listPricingRules(tenant)).find((row) => row.id === r.id)?.channelIds,
  ).toEqual([a]);
});
