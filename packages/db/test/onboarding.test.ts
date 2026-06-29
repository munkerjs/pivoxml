import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantId = "";
let userId = "";
let packageId = "";

beforeAll(async () => {
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-onb", status: "onboarding" }).returning();
  const [u] = await h.db.insert(schema.users).values({ email: "onb@acme.com", name: "Onb" }).returning();
  await h.db.insert(schema.memberships).values({ tenantId: t.id, userId: u.id, role: "owner" });
  const { createPackage } = await import("../src/packages");
  const p = await createPackage({ name: "Pro", slug: "pro-onb", priceMonthlyUsd: "49.00", priceYearlyUsd: "490.00" }, h.db);
  tenantId = t.id; userId = u.id; packageId = p.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

test("subscription lifecycle: pending -> active", async () => {
  const { createPendingSubscription, activateSubscription, getActiveSubscription } = await import("../src/subscriptions");
  const sub = await createPendingSubscription({
    tenantId, packageId, billingCycle: "monthly",
    priceUsd: "49.00", priceTryLocked: "1600.00", fxRate: "32.65", fxSource: "tcmb",
  }, h.db);
  expect(sub.status).toBe("pending_payment");
  expect(await getActiveSubscription(tenantId, h.db)).toBeUndefined();

  await activateSubscription(sub.id, h.db);
  const active = await getActiveSubscription(tenantId, h.db);
  expect(active?.id).toBe(sub.id);
  expect(active?.status).toBe("active");
  expect(active?.currentPeriodEnd).toBeTruthy();
});

test("order create + status update + paged list", async () => {
  const { createOrder, updateOrderStatus, listOrdersPage } = await import("../src/orders");
  const o = await createOrder({
    tenantId, userId, provider: "sandbox",
    amountUsd: "49.00", amountTry: "1600.00", fxRate: "32.65",
  }, h.db);
  expect(o.status).toBe("initiated");
  await updateOrderStatus(o.id, { status: "failed", errorCode: "DECLINED", errorMessage: "Kart reddedildi" }, h.db);
  const page = await listOrdersPage({ pageIndex: 0, pageSize: 10 }, h.db);
  expect(page.total).toBeGreaterThanOrEqual(1);
  expect(page.rows[0].errorCode).toBe("DECLINED");
});

test("company profile upsert by tenant", async () => {
  const { upsertCompanyProfile, getCompanyProfile } = await import("../src/company");
  await upsertCompanyProfile({
    tenantId, legalName: "Acme A.Ş.", taxOffice: "Kadıköy", taxNumber: "1234567890",
    billingAddress: "Adres 1", city: "İstanbul", phone: "02161234567", email: "fatura@acme.com",
  }, h.db);
  let c = await getCompanyProfile(tenantId, h.db);
  expect(c?.legalName).toBe("Acme A.Ş.");
  await upsertCompanyProfile({
    tenantId, legalName: "Acme Ltd.", taxOffice: "Kadıköy", taxNumber: "1234567890",
    billingAddress: "Adres 2", city: "İstanbul", phone: "02161234567", email: "fatura@acme.com",
  }, h.db);
  c = await getCompanyProfile(tenantId, h.db);
  expect(c?.legalName).toBe("Acme Ltd.");
  expect(c?.billingAddress).toBe("Adres 2");
});
