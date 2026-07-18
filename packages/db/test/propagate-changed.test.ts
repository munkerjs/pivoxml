import { beforeAll, afterAll, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantId = "";
let feedId = "";

beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-chg", status: "active" }).returning();
  tenantId = t.id;
  const { createSupplier } = await import("../src/suppliers");
  const s = await createSupplier(tenantId, { name: "Tedarikçi" });
  const { createFeed } = await import("../src/feeds");
  const f = await createFeed(tenantId, { name: "Feed", supplierId: s.id });
  feedId = f.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

// Bir feed_product + ona bağlı MSC kurar (başlangıç değerleri kaynakla aynı → "senkronlanmış" durum).
async function pair(sku: string, price: string, stock: number, name = "Ürün"): Promise<{ pid: string; mid: string }> {
  const { schema } = await import("../src/index");
  const [p] = await h.db.insert(schema.feedProducts).values({
    tenantId, feedId, sku, matchValue: sku, name, price, priceConverted: price, stock,
  }).returning();
  const [m] = await h.db.insert(schema.masterStockCards).values({
    tenantId, feedId, sourceFeedProductId: p.id, name, listPrice: price, stock,
    marginType: "percent", marginValue: "10",
  }).returning();
  return { pid: p.id, mid: m.id };
}

test("propagateFeedToMscs YALNIZ fiyat/stok/iskonto/kur değişen MSC id'lerini döndürür", async () => {
  const { schema } = await import("../src/index");
  const { propagateFeedToMscs } = await import("../src/msc");

  const priceChg = await pair("P-PRICE", "100", 10);
  const stockChg = await pair("P-STOCK", "100", 10);
  const nameChg  = await pair("P-NAME",  "100", 10);
  const noChg    = await pair("P-NONE",  "100", 10);

  // İlk propagate: MSC'ler zaten kaynakla aynı → hiçbiri "değişmedi" → boş dönmeli.
  expect(await propagateFeedToMscs(tenantId, feedId)).toEqual([]);

  // Kaynakta değişiklikler:
  await h.db.update(schema.feedProducts).set({ price: "120", priceConverted: "120" }).where(eq(schema.feedProducts.id, priceChg.pid));
  await h.db.update(schema.feedProducts).set({ stock: 3 }).where(eq(schema.feedProducts.id, stockChg.pid));
  await h.db.update(schema.feedProducts).set({ name: "Yeni Ad" }).where(eq(schema.feedProducts.id, nameChg.pid));
  // noChg: hiç dokunulmadı

  const changed = (await propagateFeedToMscs(tenantId, feedId)).sort();
  // Fiyat ve stok değişenler DAHİL; sadece isim değişen ve hiç değişmeyen HARİÇ.
  expect(changed).toEqual([priceChg.mid, stockChg.mid].sort());
  expect(changed).not.toContain(nameChg.mid);  // isim değişimi site fiyat/stok senkronunu tetiklemez
  expect(changed).not.toContain(noChg.mid);

  // İsim yine de MSC'ye yazılmış olmalı (dönüşte olmaması "güncellenmedi" demek değil):
  const [m] = await h.db.select().from(schema.masterStockCards).where(eq(schema.masterStockCards.id, nameChg.mid));
  expect(m.name).toBe("Yeni Ad");
});

test("iskonto değişimi de değişen sayılır (fiyat hesabını etkiler)", async () => {
  const { schema } = await import("../src/index");
  const { propagateFeedToMscs } = await import("../src/msc");

  const p = await pair("P-DISC", "100", 10);
  await propagateFeedToMscs(tenantId, feedId); // senkronla (baseline)
  await h.db.update(schema.feedProducts).set({ discount1: "5" }).where(eq(schema.feedProducts.id, p.pid));

  const changed = await propagateFeedToMscs(tenantId, feedId);
  expect(changed).toContain(p.mid);
});
