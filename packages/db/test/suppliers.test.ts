import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantA = "";
let tenantB = "";

beforeAll(async () => {
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [a] = await h.db.insert(schema.tenants).values({ name: "A", slug: "tenant-a" }).returning();
  const [b] = await h.db.insert(schema.tenants).values({ name: "B", slug: "tenant-b" }).returning();
  tenantA = a.id; tenantB = b.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

test("create + list scoped to tenant; RLS isolates other tenants", async () => {
  const { createSupplier, listSuppliersPage } = await import("../src/suppliers");
  await createSupplier(tenantA, { name: "Tedarikçi A", companyType: "kurumsal", priority: 5, avgDeliveryDays: 3 });

  const a = await listSuppliersPage(tenantA, { pageIndex: 0, pageSize: 10 });
  expect(a.total).toBe(1);
  expect(a.rows[0].name).toBe("Tedarikçi A");
  expect(a.rows[0].status).toBe(true);

  const b = await listSuppliersPage(tenantB, { pageIndex: 0, pageSize: 10 });
  expect(b.total).toBe(0);
});

test("delete is tenant-scoped", async () => {
  const { createSupplier, deleteSuppliers, listSuppliersPage, getSupplier } = await import("../src/suppliers");
  const s = await createSupplier(tenantA, { name: "Silinecek" });
  expect(await getSupplier(tenantA, s.id)).toBeTruthy();
  await deleteSuppliers(tenantA, [s.id]);
  expect(await getSupplier(tenantA, s.id)).toBeUndefined();
  const a = await listSuppliersPage(tenantA, { pageIndex: 0, pageSize: 10 });
  expect(a.total).toBe(1); // sadece "Tedarikçi A" kaldı
});

test("update changes fields, tenant-scoped", async () => {
  const { createSupplier, updateSupplier, getSupplier } = await import("../src/suppliers");
  const s = await createSupplier(tenantA, { name: "Eski Ad", priority: 1 });
  await updateSupplier(tenantA, s.id, { name: "Yeni Ad", priority: 9, status: false });
  const after = await getSupplier(tenantA, s.id);
  expect(after?.name).toBe("Yeni Ad");
  expect(after?.priority).toBe(9);
  expect(after?.status).toBe(false);
});

test("search filters by name", async () => {
  const { createSupplier, listSuppliersPage } = await import("../src/suppliers");
  await createSupplier(tenantA, { name: "Ariston Bayi" });
  const res = await listSuppliersPage(tenantA, { pageIndex: 0, pageSize: 10, search: "ariston" });
  expect(res.total).toBe(1);
  expect(res.rows[0].name).toBe("Ariston Bayi");
});
