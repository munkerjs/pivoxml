import { beforeAll, afterAll, expect, test } from "vitest";
import { sql } from "drizzle-orm";
import { startTestDb, type TestDb } from "./helpers/pgContainer";
import { withTenant } from "../src/client";
import { schema } from "../src";

let h: TestDb;
let tenantA: string;
let tenantB: string;

beforeAll(async () => {
  h = await startTestDb();
  // Seed two tenants using the admin handle (tenants table has no RLS).
  const [a] = await h.db.insert(schema.tenants).values({ name: "A", slug: "a" }).returning();
  const [b] = await h.db.insert(schema.tenants).values({ name: "B", slug: "b" }).returning();
  tenantA = a.id;
  tenantB = b.id;
}, 120_000);

afterAll(async () => { await h.stop(); });

test("a write inside withTenant is tagged to that tenant and visible to it", async () => {
  await withTenant(tenantA, async (tx) => {
    await tx.insert(schema.auditLogs).values({ tenantId: tenantA, action: "ping" });
  });
  const rows = await withTenant(tenantA, (tx) => tx.select().from(schema.auditLogs));
  expect(rows).toHaveLength(1);
  expect(rows[0].action).toBe("ping");
});

test("tenant B cannot see tenant A's rows", async () => {
  const rows = await withTenant(tenantB, (tx) => tx.select().from(schema.auditLogs));
  expect(rows).toHaveLength(0);
});

test("RLS rejects writing a row for a different tenant than the active context", async () => {
  await expect(
    withTenant(tenantB, async (tx) => {
      // WITH CHECK should reject: active context is B, row claims A.
      await tx.insert(schema.auditLogs).values({ tenantId: tenantA, action: "evil" });
    }),
  ).rejects.toThrow();
});

test("under the app role with no tenant context, RLS yields zero rows (safety net)", async () => {
  // Switch to the restricted role WITHOUT setting app.current_tenant_id.
  // current_setting(..., true) is NULL → the policy matches nothing.
  const rows = await h.db.transaction(async (tx) => {
    await tx.execute(sql`set local role velocity_app`);
    return tx.execute(sql`select * from audit_logs`);
  });
  expect(rows.length).toBe(0);
});
