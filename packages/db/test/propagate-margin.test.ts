import { beforeAll, afterAll, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantId = "";
let feedId = "";
let productId = "";

beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-prop", status: "active" }).returning();
  tenantId = t.id;
  const { createSupplier } = await import("../src/suppliers");
  const s = await createSupplier(tenantId, { name: "Tedarikçi" });
  const { createFeed } = await import("../src/feeds");
  const f = await createFeed(tenantId, { name: "Feed", supplierId: s.id });
  feedId = f.id;
  const [p] = await h.db.insert(schema.feedProducts).values({
    tenantId, feedId, sku: "SKU1", matchValue: "SKU1", name: "Ürün", price: "100", priceConverted: "100", stock: 10,
  }).returning();
  productId = p.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

test("propagateFeedToMscs: kullanıcının Ekstra Kâr Değeri (margin_value/type) senkronda KORUNUR", async () => {
  const { schema } = await import("../src/index");
  const { propagateFeedToMscs } = await import("../src/msc");

  // Kullanıcının kaydettiği MSC: Ekstra Kâr Değeri = 20, tip = percent.
  const [m] = await h.db.insert(schema.masterStockCards).values({
    tenantId, feedId, sourceFeedProductId: productId, name: "Kart",
    listPrice: "100", stock: 10, marginType: "percent", marginValue: "20", supplierMargin: "5",
  }).returning();

  // Tedarikçi XML güncellendi: fiyat 100 → 120 (senkron bunu getirmeli).
  await h.db.update(schema.feedProducts).set({ price: "120", priceConverted: "120", stock: 8 })
    .where(eq(schema.feedProducts.id, productId));

  await propagateFeedToMscs(tenantId, feedId);

  const [after] = await h.db.select().from(schema.masterStockCards).where(eq(schema.masterStockCards.id, m.id));
  // Fiyat/stok KAYNAĞI takip etmeli:
  expect(Number(after.listPrice)).toBe(120);
  expect(after.stock).toBe(8);
  // ...ama kullanıcının kâr ayarları DEĞİŞMEMELİ:
  expect(Number(after.marginValue)).toBe(20);
  expect(after.marginType).toBe("percent");
  expect(Number(after.supplierMargin)).toBe(5);
});
