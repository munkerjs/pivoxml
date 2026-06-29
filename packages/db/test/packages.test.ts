import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
beforeAll(async () => { h = await startTestDb(); }, 120_000);
afterAll(async () => { await h.stop(); });

test("create, get, update a package", async () => {
  const { createPackage, getPackage, updatePackage } = await import("../src/packages");
  const created = await createPackage({
    name: "Başlangıç", slug: "baslangic", priceMonthlyUsd: "29.00", priceYearlyUsd: "290.00",
    modules: ["suppliers", "products"], limits: { maxSuppliers: 1, maxProducts: 1000 },
  }, h.db);
  expect(created.id).toBeTruthy();

  const got = await getPackage(created.id, h.db);
  expect(got?.name).toBe("Başlangıç");
  expect(got?.modules).toContain("suppliers");
  expect(got?.limits.maxProducts).toBe(1000);

  await updatePackage(created.id, { name: "Pro", isActive: false }, h.db);
  const after = await getPackage(created.id, h.db);
  expect(after?.name).toBe("Pro");
  expect(after?.isActive).toBe(false);
});

test("list active and paged", async () => {
  const { createPackage, listActivePackages, listPackagesPage, deletePackages, getPackage } = await import("../src/packages");
  const a = await createPackage({ name: "Aktif1", slug: "aktif1", isActive: true }, h.db);
  await createPackage({ name: "Pasif1", slug: "pasif1", isActive: false }, h.db);

  const active = await listActivePackages(h.db);
  expect(active.find((p) => p.slug === "aktif1")).toBeTruthy();
  expect(active.find((p) => p.slug === "pasif1")).toBeFalsy();

  const page = await listPackagesPage({ pageIndex: 0, pageSize: 10 }, h.db);
  expect(page.total).toBeGreaterThanOrEqual(2);

  await deletePackages([a.id], h.db);
  expect(await getPackage(a.id, h.db)).toBeUndefined();
});
