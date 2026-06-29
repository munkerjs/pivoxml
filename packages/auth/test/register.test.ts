import { beforeAll, afterAll, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { startTestDb, type TestDb } from "../../db/test/helpers/pgContainer";
import { schema } from "@velocity/db";
import { registerTenantOwner } from "../src/register";

let h: TestDb;
beforeAll(async () => { h = await startTestDb(); }, 120_000);
afterAll(async () => { await h.stop(); });

const base = {
  fullName: "Ali Veli",
  companyName: "Acme Ltd",
  phone: "+90 555 000 0000",
  password: "pw123456",
  consents: { kvkk: true, privacy: true, commercialMessage: false },
  ip: "127.0.0.1",
};

test("creates user + tenant(onboarding) + owner membership + consent rows", async () => {
  const principal = await registerTenantOwner(h.db, { ...base, email: "ali@x.com" });
  expect(principal.email).toBe("ali@x.com");
  expect(principal.memberships).toHaveLength(1);
  expect(principal.memberships[0].role).toBe("owner");

  const user = await h.db.query.users.findFirst({ where: eq(schema.users.email, "ali@x.com") });
  expect(user?.phone).toBe("+90 555 000 0000");

  const tenant = await h.db.query.tenants.findFirst({ where: eq(schema.tenants.id, principal.memberships[0].tenantId) });
  expect(tenant?.name).toBe("Acme Ltd");
  expect(tenant?.status).toBe("onboarding");

  const rows = await h.db.select().from(schema.consents).where(eq(schema.consents.userId, user!.id));
  expect(rows).toHaveLength(3);
  const commercial = rows.find((r) => r.documentType === "commercial_message");
  expect(commercial?.accepted).toBe(false);
  const privacy = rows.find((r) => r.documentType === "privacy");
  expect(privacy?.accepted).toBe(true);
});

test("rejects when a required consent is missing", async () => {
  await expect(
    registerTenantOwner(h.db, { ...base, email: "b@x.com", consents: { kvkk: false, privacy: true, commercialMessage: false } }),
  ).rejects.toThrow("REQUIRED_CONSENT_MISSING");
});

test("rejects a duplicate email", async () => {
  await registerTenantOwner(h.db, { ...base, email: "dupe@x.com" });
  await expect(
    registerTenantOwner(h.db, { ...base, email: "dupe@x.com" }),
  ).rejects.toThrow("EMAIL_TAKEN");
});

test("generates unique slugs for identical company names", async () => {
  const p1 = await registerTenantOwner(h.db, { ...base, email: "s1@x.com", companyName: "Same Co" });
  const p2 = await registerTenantOwner(h.db, { ...base, email: "s2@x.com", companyName: "Same Co" });
  expect(p1.memberships[0].tenantSlug).not.toBe(p2.memberships[0].tenantSlug);
});
