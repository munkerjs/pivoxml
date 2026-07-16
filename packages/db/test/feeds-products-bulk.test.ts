import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb; let tenantId = ""; let feedId = "";
beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-bulk", status: "active" }).returning();
  tenantId = t.id;
  const { createSupplier } = await import("../src/suppliers");
  const s = await createSupplier(tenantId, { name: "T" });
  const { createFeed } = await import("../src/feeds");
  const f = await createFeed(tenantId, { name: "F", supplierId: s.id });
  feedId = f.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

test("bulkUpsert insert/update/skip + parti-içi dedupe", async () => {
  const { bulkUpsertFeedProducts } = await import("../src/feeds-products");
  const mk = (mv: string, name: string, hash: string) => ({ feedId, matchValue: mv, name, dataHash: hash });

  // İlk parti: 2 yeni + 1 parti-içi dup (SKU1 iki kez)
  const r1 = await bulkUpsertFeedProducts(tenantId, [mk("SKU1", "A", "h1"), mk("SKU1", "A2", "h1b"), mk("SKU2", "B", "h2")]);
  expect(r1.inserted).toBe(2);
  expect(r1.skipped).toBe(1); // parti-içi dedupe

  // İkinci parti: SKU1 hash aynı → DEĞİŞMEDİ (atlanmadı!); SKU2 hash değişti → güncellenir; SKU3 yeni
  const r2 = await bulkUpsertFeedProducts(tenantId, [mk("SKU1", "A2", "h1b"), mk("SKU2", "B2", "h2new"), mk("SKU3", "C", "h3")]);
  expect(r2.inserted).toBe(1);
  expect(r2.updated).toBe(1);
  // "değişmedi" artık "atlandı"dan AYRI sayılır (özet yanıltmasın diye).
  expect(r2.unchanged).toBe(1);
  expect(r2.skipped).toBe(0); // gerçek atlama yok (parti-içi dup da yok)
});
