import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "../../db/test/helpers/pgContainer";
import { schema } from "@velocity/db";
import { authenticate } from "../src/authenticate";
import { hashPassword } from "../src/password";

let h: TestDb;

beforeAll(async () => {
  h = await startTestDb();
  const [tenant] = await h.db.insert(schema.tenants)
    .values({ name: "Acme", slug: "acme" }).returning();
  const [user] = await h.db.insert(schema.users)
    .values({ email: "boss@acme.com", name: "Boss", passwordHash: await hashPassword("pw12345") })
    .returning();
  await h.db.insert(schema.memberships)
    .values({ tenantId: tenant.id, userId: user.id, role: "owner" });
}, 120_000);

afterAll(async () => { await h.stop(); });

test("authenticate returns a principal for valid credentials", async () => {
  const principal = await authenticate(h.db, "boss@acme.com", "pw12345");
  expect(principal).not.toBeNull();
  expect(principal!.email).toBe("boss@acme.com");
  expect(principal!.memberships).toEqual([
    expect.objectContaining({ tenantSlug: "acme", role: "owner" }),
  ]);
});

test("authenticate returns null for a wrong password", async () => {
  expect(await authenticate(h.db, "boss@acme.com", "nope")).toBeNull();
});

test("authenticate returns null for an unknown email", async () => {
  expect(await authenticate(h.db, "ghost@acme.com", "pw12345")).toBeNull();
});
