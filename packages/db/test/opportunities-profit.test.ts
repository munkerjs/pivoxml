import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantId = "";
let feedId = "";

beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-opp", status: "active" }).returning();
  tenantId = t.id;
  const { createSupplier } = await import("../src/suppliers");
  const s = await createSupplier(tenantId, { name: "Tedarikçi" });
  const { createFeed } = await import("../src/feeds");
  const f = await createFeed(tenantId, { name: "Feed", supplierId: s.id });
  feedId = f.id;

  // Aynı kategoride: 2 stoklu (100₺ + 100₺) + 1 stoksuz (1000₺) + 1 stok=0 (500₺).
  // Stoksuzların fiyatı kasten YÜKSEK: kâra sızarlarsa test bunu bağırarak yakalar.
  await h.db.insert(schema.feedProducts).values([
    { tenantId, feedId, sku: "S1", matchValue: "S1", name: "Stoklu 1", category: "Kırtasiye", brand: "A", priceConverted: "100", stock: 5 },
    { tenantId, feedId, sku: "S2", matchValue: "S2", name: "Stoklu 2", category: "Kırtasiye", brand: "A", priceConverted: "100", stock: 1 },
    { tenantId, feedId, sku: "N1", matchValue: "N1", name: "Stoksuz", category: "Kırtasiye", brand: "A", priceConverted: "1000", stock: 0 },
    { tenantId, feedId, sku: "N2", matchValue: "N2", name: "Stok null", category: "Kırtasiye", brand: "A", priceConverted: "500", stock: null },
  ]);
}, 120_000);
afterAll(async () => { await h.stop(); });

const WEIGHTS = { profit: 35, dataQuality: 25, stockStability: 20, priceStability: 10, penaltyNoVat: 10, penaltyNoCategory: 10, penaltyNoBarcode: 5 };

test("potansiyel kâr YALNIZ stoklu ürünlerden hesaplanır", async () => {
  const { getOpportunityCategories } = await import("../src/opportunities");

  // %10 hedef marj → stoklu 2 ürün: (100 + 100) * %10 = 20₺.
  // Stoksuzlar sayılsaydı (1000 + 500) * %10 = 150₺ daha eklenip 170₺ olurdu.
  const { rows } = await getOpportunityCategories(tenantId, {
    pageIndex: 0, pageSize: 20, weights: WEIGHTS, targetMarginType: "percent", targetMarginValue: 10,
  });
  const cat = rows.find((r) => r.category === "Kırtasiye");
  expect(cat).toBeDefined();
  expect(Number(cat!.potentialProfit)).toBe(20);
  // Ürün sayısı DEĞİŞMEZ: stoksuzlar kategoride durur, yalnız kâra sayılmazlar.
  expect(cat!.productCount).toBe(4);
});

test("kâr filtresi (HAVING) de stoklu-kârı kullanır — select ile aynı sayı", async () => {
  const { getOpportunityCategories } = await import("../src/opportunities");
  const base = { pageIndex: 0, pageSize: 20, weights: WEIGHTS, targetMarginType: "percent" as const, targetMarginValue: 10 };

  // 20₺ gerçek kâr: 25₺ alt sınırı kategoriyi ELEMELİ (eski davranışta 170₺ olup geçerdi).
  const strict = await getOpportunityCategories(tenantId, { ...base, profitMin: 25 });
  expect(strict.rows.find((r) => r.category === "Kırtasiye")).toBeUndefined();
  expect(strict.total).toBe(0);

  // 20₺ tam sınırda → geçmeli (filtre ile gösterilen sayı tutarlı olmalı).
  const ok = await getOpportunityCategories(tenantId, { ...base, profitMin: 20 });
  expect(ok.rows.find((r) => r.category === "Kırtasiye")).toBeDefined();
});

test("slider üst sınırı (bounds) da stoklu-kârı yansıtır", async () => {
  const { getOpportunityCategoryBounds } = await import("../src/opportunities");
  const b = await getOpportunityCategoryBounds(tenantId, { targetMarginType: "percent", targetMarginValue: 10 });
  // ceil(20) = 20; stoksuzlar sızsaydı 170 olurdu.
  expect(b.profitMax).toBe(20);
});
