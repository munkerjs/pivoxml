import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantId = "";
let feedId = "";
beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-prod", status: "active" }).returning();
  tenantId = t.id;
  const { createSupplier } = await import("../src/suppliers");
  const s = await createSupplier(tenantId, { name: "Ted" });
  const { createFeed } = await import("../src/feeds");
  const f = await createFeed(tenantId, { name: "Feed", supplierId: s.id });
  feedId = f.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

test("upsert by hash: inserted / skipped / updated", async () => {
  const { upsertFeedProduct, listFeedProductsPage, countFeedProducts } = await import("../src/feeds-products");
  expect(await upsertFeedProduct(tenantId, { feedId, matchValue: "SKU1", name: "Ürün", price: "100.00", images: ["a.jpg"], dataHash: "h1" })).toBe("inserted");
  expect(await upsertFeedProduct(tenantId, { feedId, matchValue: "SKU1", name: "Ürün", price: "100.00", dataHash: "h1" })).toBe("skipped");
  expect(await upsertFeedProduct(tenantId, { feedId, matchValue: "SKU1", name: "Ürün Yeni", price: "120.00", dataHash: "h2" })).toBe("updated");

  expect(await countFeedProducts(tenantId, feedId)).toBe(1);
  const page = await listFeedProductsPage(tenantId, feedId, { pageIndex: 0, pageSize: 10 });
  expect(page.total).toBe(1);
  expect(page.rows[0].name).toBe("Ürün Yeni");
  expect(page.rows[0].images).toEqual(["a.jpg"]);
});
