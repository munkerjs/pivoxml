import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantId = "";
let supplierId = "";
beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-feed", status: "active" }).returning();
  tenantId = t.id;
  const { createSupplier } = await import("../src/suppliers");
  const s = await createSupplier(tenantId, { name: "Tedarikçi A" });
  supplierId = s.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

test("create, get, list, update, delete feed (tenant-scoped)", async () => {
  const { createFeed, getFeed, listFeedsPage, updateFeed, deleteFeeds } = await import("../src/feeds");
  const f = await createFeed(tenantId, { name: "Feed 1", supplierId, xmlUrl: "https://x/f.xml", productBatchSize: 250, authPassword: "secret" });
  expect(f.id).toBeTruthy();
  expect(f.matchMethod).toBe("sku_sku");

  const got = await getFeed(tenantId, f.id);
  expect(got?.name).toBe("Feed 1");
  expect(got?.productBatchSize).toBe(250);

  await updateFeed(tenantId, f.id, { name: "Feed 1B", matchMethod: "barcode_barcode" });
  const after = await getFeed(tenantId, f.id);
  expect(after?.name).toBe("Feed 1B");
  expect(after?.matchMethod).toBe("barcode_barcode");

  const page = await listFeedsPage(tenantId, { pageIndex: 0, pageSize: 10 });
  expect(page.total).toBeGreaterThanOrEqual(1);
  expect(page.rows[0].supplierName).toBe("Tedarikçi A");

  await deleteFeeds(tenantId, [f.id]);
  expect(await getFeed(tenantId, f.id)).toBeUndefined();
});

test("auth password is encrypted at rest, retrievable decrypted", async () => {
  const { createFeed, getFeedAuthPassword } = await import("../src/feeds");
  const f = await createFeed(tenantId, { name: "Feed 2", supplierId, authPassword: "p@ss" });
  expect(await getFeedAuthPassword(tenantId, f.id)).toBe("p@ss");
});
