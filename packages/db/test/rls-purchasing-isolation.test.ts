import { beforeAll, afterAll, expect, test } from "vitest";
import { sql } from "drizzle-orm";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

// Daha önce POLİTİKASIZ olan tabloların (satın alma + komisyon) gerçekten izole olduğunu
// SATIR düzeyinde kanıtlar — isolation.test.ts (audit_logs) deseniyle, ama gerçek açıktaki modüller.
let h: TestDb;
let A = "", B = "";
beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [a] = await h.db.insert(schema.tenants).values({ name: "A", slug: "rls-a", status: "active" }).returning();
  const [b] = await h.db.insert(schema.tenants).values({ name: "B", slug: "rls-b", status: "active" }).returning();
  A = a.id; B = b.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

test("purchase_orders: A'nın PO'su B'ye GÖRÜNMEZ; B, A adına PO yazamaz", async () => {
  const { withTenant, schema } = await import("../src/index");
  const [aSup] = await h.db.insert(schema.suppliers).values({ tenantId: A, name: "Tedarikçi A" }).returning();

  // A kendi bağlamında PO yazar.
  const poId = await withTenant(A, async (tx) => {
    const [po] = await tx.insert(schema.purchaseOrders).values({
      tenantId: A, supplierId: aSup.id, code: "SA-2026-0001", status: "draft",
    }).returning();
    return po.id;
  });

  // A görür.
  const seenByA = await withTenant(A, (tx) => tx.select().from(schema.purchaseOrders));
  expect(seenByA.map((r) => r.id)).toContain(poId);

  // B HİÇ göremez (asıl açık buydu — id ile filtreleyen sorgu bile RLS'e takılır).
  const seenByB = await withTenant(B, (tx) => tx.select().from(schema.purchaseOrders));
  expect(seenByB).toHaveLength(0);

  // B, id'yi bilse bile getPurchaseOrder tarzı bir okuma sıfır döner (IDOR kapalı).
  const idorRead = await withTenant(B, (tx) =>
    tx.select().from(schema.purchaseOrders).where(sql`id = ${poId}::uuid`));
  expect(idorRead).toHaveLength(0);

  // B, A adına PO yazamaz — WITH CHECK reddeder.
  await expect(withTenant(B, (tx) =>
    tx.insert(schema.purchaseOrders).values({ tenantId: A, supplierId: aSup.id, code: "SA-2026-0002", status: "draft" }),
  )).rejects.toThrow();
});

test("marketplace_commissions: A'nın komisyon oranı B'ye görünmez", async () => {
  const { withTenant, schema } = await import("../src/index");
  await withTenant(A, (tx) => tx.insert(schema.marketplaceCommissions).values({
    tenantId: A, marketplaceType: "trendyol", category: "Kırtasiye", ratePct: "12.5",
  }));

  const seenByA = await withTenant(A, (tx) => tx.select().from(schema.marketplaceCommissions));
  expect(seenByA).toHaveLength(1);

  const seenByB = await withTenant(B, (tx) => tx.select().from(schema.marketplaceCommissions));
  expect(seenByB).toHaveLength(0);
});

test("no-context güvenlik ağı: velocity_app rolü tenant bağlamı olmadan 0 satır görür", async () => {
  const rows = await h.db.transaction(async (tx) => {
    await tx.execute(sql`set local role velocity_app`);
    return tx.execute(sql`select id from purchase_orders`);
  });
  const list = (rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown as unknown[]);
  expect((list as unknown[]).length).toBe(0);
});
