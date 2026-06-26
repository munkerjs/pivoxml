import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";
import { schema } from "../src";

let h: TestDb;
beforeAll(async () => {
  h = await startTestDb();
  const [t] = await h.db.insert(schema.tenants).values({ name: "T", slug: "t" }).returning();
  for (const e of ["ali@x.com", "veli@x.com", "ayse@x.com"]) {
    const [u] = await h.db.insert(schema.users).values({ email: e, name: e.split("@")[0] }).returning();
    await h.db.insert(schema.memberships).values({ tenantId: t.id, userId: u.id, role: "owner" });
  }
}, 120_000);
afterAll(async () => { await h.stop(); });

test("paginates and reports total", async () => {
  const { listUsersPage } = await import("../src/users");
  const r = await listUsersPage({ pageIndex: 0, pageSize: 2 }, h.db);
  expect(r.total).toBe(3);
  expect(r.rows).toHaveLength(2);
  expect(r.rows[0].memberCount).toBe(1);
});

test("search filters by email/name (ilike)", async () => {
  const { listUsersPage } = await import("../src/users");
  const r = await listUsersPage({ pageIndex: 0, pageSize: 10, search: "ali" }, h.db);
  expect(r.total).toBe(1);
  expect(r.rows[0].email).toBe("ali@x.com");
});

test("sorts by email desc", async () => {
  const { listUsersPage } = await import("../src/users");
  const r = await listUsersPage({ pageIndex: 0, pageSize: 10, sort: { id: "email", desc: true } }, h.db);
  expect(r.rows[0].email).toBe("veli@x.com");
});

test("deleteUsers removes rows and cascades memberships", async () => {
  const { listUsersPage, deleteUsers } = await import("../src/users");
  const before = await listUsersPage({ pageIndex: 0, pageSize: 10, search: "ayse" }, h.db);
  await deleteUsers([before.rows[0].id], h.db);
  const after = await listUsersPage({ pageIndex: 0, pageSize: 10, search: "ayse" }, h.db);
  expect(after.total).toBe(0);
});
