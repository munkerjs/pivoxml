import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";
import { withTenant } from "../src/client";
import { schema } from "../src";

let h: TestDb;
let tenant: string;

beforeAll(async () => {
  h = await startTestDb();
  const [t] = await h.db.insert(schema.tenants).values({ name: "T", slug: "t" }).returning();
  tenant = t.id;
}, 120_000);

afterAll(async () => { await h.stop(); });

test("withTenant returns the callback's value", async () => {
  const result = await withTenant(tenant, async () => 42);
  expect(result).toBe(42);
});

test("withTenant rolls back on error (no partial writes)", async () => {
  await expect(
    withTenant(tenant, async (tx) => {
      await tx.insert(schema.jobRuns).values({ tenantId: tenant, type: "x" });
      throw new Error("boom");
    }),
  ).rejects.toThrow("boom");

  const rows = await withTenant(tenant, (tx) => tx.select().from(schema.jobRuns));
  expect(rows).toHaveLength(0);
});
