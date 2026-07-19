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
  const first = await propagateFeedToMscs(tenantId, feedId);
  expect(first.volatile).toEqual([]);
  expect(first.content).toEqual([]);

  // Kaynakta değişiklikler:
  await h.db.update(schema.feedProducts).set({ price: "120", priceConverted: "120" }).where(eq(schema.feedProducts.id, priceChg.pid));
  await h.db.update(schema.feedProducts).set({ stock: 3 }).where(eq(schema.feedProducts.id, stockChg.pid));
  await h.db.update(schema.feedProducts).set({ name: "Yeni Ad" }).where(eq(schema.feedProducts.id, nameChg.pid));
  // noChg: hiç dokunulmadı

  const r = await propagateFeedToMscs(tenantId, feedId);
  // Fiyat ve stok değişenler VOLATILE'da; sadece isim değişen orada DEĞİL (fiyat/stok senkronu tetiklemez)...
  expect(r.volatile.sort()).toEqual([priceChg.mid, stockChg.mid].sort());
  expect(r.volatile).not.toContain(nameChg.mid);
  expect(r.volatile).not.toContain(noChg.mid);
  // ...ama CONTENT'te alan adıyla raporlanır → siteye içerik senkronu olarak gider (Kilitli Alanlar sözleşmesi).
  const nameEntry = r.content.find((c) => c.id === nameChg.mid);
  expect(nameEntry?.fields).toEqual(["name"]);
  expect(r.content.map((c) => c.id)).not.toContain(noChg.mid);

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

  const r2 = await propagateFeedToMscs(tenantId, feedId);
  expect(r2.volatile).toContain(p.mid);
});

test("KİLİTLİ alan XML'de değişse bile ne MSC'ye yazılır ne content'e düşer (Kilitli Alanlar sözleşmesi)", async () => {
  const { schema } = await import("../src/index");
  const { propagateFeedToMscs } = await import("../src/msc");

  const p = await pair("P-LOCK", "100", 10, "Orijinal Ad");
  // Kullanıcı Ürün Adı'nı kilitledi (sitedeki/karttaki hâli korunacak).
  await h.db.update(schema.masterStockCards).set({ lockedFields: ["name"] }).where(eq(schema.masterStockCards.id, p.mid));
  await propagateFeedToMscs(tenantId, feedId); // baseline

  await h.db.update(schema.feedProducts).set({ name: "Tedarikçinin Yeni Adı" }).where(eq(schema.feedProducts.id, p.pid));
  const r = await propagateFeedToMscs(tenantId, feedId);

  // Kilitli → MSC'de eski ad durur, content diff'ine düşmez → siteye de gitmez.
  expect(r.content.find((c) => c.id === p.mid)).toBeUndefined();
  const [m] = await h.db.select().from(schema.masterStockCards).where(eq(schema.masterStockCards.id, p.mid));
  expect(m.name).toBe("Orijinal Ad");
});
