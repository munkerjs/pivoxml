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

test("bulkUpdateVolatileIfExists: mevcut ürünün fiyat/stoğu güncellenir, yeni ürün INSERT EDİLMEZ", async () => {
  const { upsertFeedProduct, bulkUpdateVolatileIfExists, getFeedProduct, listFeedProductsPage } = await import("../src/feeds-products");
  const { createFeedRun } = await import("../src/feeds-runs");

  await upsertFeedProduct(tenantId, { feedId, matchValue: "PV1", name: "Var Olan", price: "100", priceConverted: "100", currency: "TRY", stock: 3, dataHash: "pv1" });
  const before = await listFeedProductsPage(tenantId, feedId, { pageIndex: 0, pageSize: 100 });
  const runId = await createFeedRun(tenantId, feedId, "manual");

  const okMvs = await bulkUpdateVolatileIfExists(tenantId, feedId, [
    { matchValue: "PV1", price: "250", priceConverted: "250", stock: 42 },   // mevcut → güncellenir
    { matchValue: "YOK", price: "999", priceConverted: "999", stock: 5 },    // yok → insert EDİLMEZ
  ], runId);

  expect(okMvs).toEqual(["PV1"]);
  const after = await listFeedProductsPage(tenantId, feedId, { pageIndex: 0, pageSize: 100 });
  expect(after.total).toBe(before.total); // yeni satır oluşmadı
  const pv1 = after.rows.find((r) => r.matchValue === "PV1")!;
  expect(pv1.stock).toBe(42);
  expect(Number(pv1.price)).toBe(250);
  expect(pv1.removedAt).toBeNull(); // "görüldü" → kaldırılmış sayılmaz
  expect(pv1.name).toBe("Var Olan"); // diğer alanlara dokunulmaz
  void getFeedProduct;
});

test("bulkUpdateVolatileIfExists: boş gelen alan mevcut değeri SİLMEZ (COALESCE)", async () => {
  const { upsertFeedProduct, bulkUpdateVolatileIfExists, listFeedProductsPage } = await import("../src/feeds-products");
  const { createFeedRun } = await import("../src/feeds-runs");
  await upsertFeedProduct(tenantId, { feedId, matchValue: "PV2", name: "Fiyatı Korunan", price: "77", priceConverted: "77", currency: "TRY", stock: 1, dataHash: "pv2" });
  const runId = await createFeedRun(tenantId, feedId, "manual");
  // Zorunlu eksik alan price'ın kendisiyse → yalnız stok yazılır, fiyat korunur.
  await bulkUpdateVolatileIfExists(tenantId, feedId, [{ matchValue: "PV2", price: null, priceConverted: null, stock: 9 }], runId);
  const page = await listFeedProductsPage(tenantId, feedId, { pageIndex: 0, pageSize: 100 });
  const pv2 = page.rows.find((r) => r.matchValue === "PV2")!;
  expect(pv2.stock).toBe(9);
  expect(Number(pv2.price)).toBe(77); // SİLİNMEDİ
});
