import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantId = "";
let feedId = "";
beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-opp", status: "active" }).returning();
  tenantId = t.id;
  const { createSupplier } = await import("../src/suppliers");
  const s = await createSupplier(tenantId, { name: "Ted" });
  const { createFeed } = await import("../src/feeds");
  const f = await createFeed(tenantId, { name: "Feed", supplierId: s.id });
  feedId = f.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

test("weights default when unset, then persist a patch", async () => {
  const { getOpportunityWeights, updateOpportunityWeights, DEFAULT_OPPORTUNITY_WEIGHTS } = await import("../src/opportunities");
  const def = await getOpportunityWeights(tenantId);
  expect(def).toEqual(DEFAULT_OPPORTUNITY_WEIGHTS);
  expect(def.profit).toBe(35);

  const saved = await updateOpportunityWeights(tenantId, { profit: 30 });
  expect(saved.profit).toBe(30);
  expect(saved.dataQuality).toBe(25);

  const reread = await getOpportunityWeights(tenantId);
  expect(reread.profit).toBe(30);

  // Testin geri kalanı varsayılan ağırlıklarla çalışsın diye geri al.
  await updateOpportunityWeights(tenantId, { profit: 35 });
});

test("scored list ranks complete+stable product above empty one", async () => {
  const { upsertFeedProduct } = await import("../src/feeds-products");
  await upsertFeedProduct(tenantId, { feedId, matchValue: "GOOD", name: "İyi Ürün", sku: "G1", gtin: "869000000001", brand: "Marka", category: "Oto", description: "Uzun açıklama", price: "100.00", priceConverted: "100.00", currency: "TRY", vat: "20", stock: 50, images: ["a.jpg"], dataHash: "g1" });
  await upsertFeedProduct(tenantId, { feedId, matchValue: "BAD", name: "Kötü", price: "100.00", priceConverted: "100.00", currency: "TRY", stock: 0, images: [], dataHash: "b1" });

  const { listPotentialProductsPage, DEFAULT_OPPORTUNITY_WEIGHTS } = await import("../src/opportunities");
  const page = await listPotentialProductsPage(tenantId, {
    pageIndex: 0, pageSize: 10,
    targetMarginType: "percent", targetMarginValue: 40,
    weights: DEFAULT_OPPORTUNITY_WEIGHTS,
  });
  expect(page.total).toBe(2);
  expect(page.rows[0].matchValue).toBe("GOOD");
  expect(page.rows[0].score).toBeGreaterThan(page.rows[1].score);
  expect(page.rows[1].matchValue).toBe("BAD");
});

test("categories aggregate product count + potential profit, opportunity-sorted", async () => {
  const { upsertFeedProduct } = await import("../src/feeds-products");
  await upsertFeedProduct(tenantId, { feedId, matchValue: "K1", name: "Kalem", category: "Kırtasiye", price: "10", priceConverted: "10", currency: "TRY", vat: "20", stock: 5, gtin: "8690000000010", brand: "X", description: "d", images: ["k.jpg"], dataHash: "k1" });
  await upsertFeedProduct(tenantId, { feedId, matchValue: "K2", name: "Defter", category: "Kırtasiye", price: "20", priceConverted: "20", currency: "TRY", vat: "20", stock: 5, gtin: "8690000000011", brand: "X", description: "d", images: ["d.jpg"], dataHash: "k2" });

  const { getOpportunityCategories, DEFAULT_OPPORTUNITY_WEIGHTS } = await import("../src/opportunities");
  const cats = await getOpportunityCategories(tenantId, { targetMarginType: "percent", targetMarginValue: 40, weights: DEFAULT_OPPORTUNITY_WEIGHTS });
  const oto = cats.find((c) => c.category === "Oto");
  const kirtasiye = cats.find((c) => c.category === "Kırtasiye");
  expect(oto?.productCount).toBe(1);
  expect(kirtasiye?.productCount).toBe(2);
  expect(Number(oto?.potentialProfit)).toBeGreaterThan(0);
  for (let i = 1; i < cats.length; i++) expect(cats[i - 1].opportunityScore).toBeGreaterThanOrEqual(cats[i].opportunityScore);
});
