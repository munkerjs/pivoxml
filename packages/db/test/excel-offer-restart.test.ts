import { afterAll, beforeAll, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { startTestDb, type TestDb } from "./helpers/pgContainer";
import { restartExcelOfferDb } from "../src/excel-management";
import * as s from "../src/schema";

let h: TestDb;
let tenantId: string, channelId: string, profileId: string, importId: string;
beforeAll(async () => {
  h = await startTestDb();
  [tenantId] = (await h.db.insert(s.tenants).values({ name: "Excel", slug: "excel-restart", status: "active" }).returning()).map(t => t.id);
  [channelId] = (await h.db.insert(s.channels).values({ tenantId, name: "Woo", type: "woocommerce", storeUrl: "https://example.test" }).returning()).map(c => c.id);
  [profileId] = (await h.db.insert(s.excelProfiles).values({ tenantId, name: "P", channelId, settings: {} }).returning()).map(p => p.id);
  [importId] = (await h.db.insert(s.excelImports).values({ tenantId, profileId, fileName: "a.xlsx", hash: "h1", data: {}, preview: {}, fileDate: new Date(Date.now() - 3600_000), profileVersion: 1, state: "approved" } as typeof s.excelImports.$inferInsert).returning()).map(i => i.id);
});
afterAll(async () => { if (h) await h.stop(); });

async function offer(state: string, mscName = "Ürün") {
  const [msc] = await h.db.insert(s.masterStockCards).values({ tenantId, name: mscName }).returning();
  const [pub] = await h.db.insert(s.mscPublications).values({ tenantId, channelId, mscId: msc.id, status: "published", wooProductId: Math.floor(Math.random() * 1e6) }).returning();
  const [o] = await h.db.insert(s.excelOffers).values({
    tenantId, profileId, mscId: msc.id, channelId, importId, sourceKey: msc.id, state,
    sourceStock: 50, safetyStock: 5, quota: 10, consumed: 10, baselineConsumed: 2,
    cost: "10", vat: "20", currency: "TRY", pricing: {}, snapshotAt: new Date(Date.now() - 3600_000),
    expiresAt: new Date(Date.now() + 3600_000), endedAt: new Date(),
  } as typeof s.excelOffers.$inferInsert).returning();
  return { o, pub };
}
const read = async (id: string) => (await h.db.select().from(s.excelOffers).where(eq(s.excelOffers.id, id)))[0];

test("kotası dolmuş teklif yeni kota ile sıfırlanır, stok 0'da teyit bekler ve yayın senkrona işaretlenir", async () => {
  const { o, pub } = await offer("exhausted");
  const before = await read(o.id);
  await restartExcelOfferDb(tenantId, o.id, 25);
  const after = await read(o.id);
  expect(after.state).toBe("confirmation");
  expect(after.quota).toBe(25);
  expect(after.consumed).toBe(0);
  expect(after.baselineConsumed).toBe(0);
  expect(after.endedAt).toBeNull();
  expect(after.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 1000); // aktiflik için yeni dosya şart
  expect(after.startedAt.getTime()).toBeGreaterThanOrEqual(before.startedAt.getTime());
  expect(after.updatedAt.getTime()).toBeGreaterThan(before.updatedAt.getTime()); // yeni revizyon
  const [p] = await h.db.select().from(s.mscPublications).where(eq(s.mscPublications.id, pub.id));
  expect(p.pendingAt).not.toBeNull();
});

test("sonlandırılmış teklif de yeniden başlatılabilir", async () => {
  const { o } = await offer("ended");
  await restartExcelOfferDb(tenantId, o.id, 5);
  expect((await read(o.id)).state).toBe("confirmation");
});

test("canlı teklif yeniden başlatılamaz; geçersiz kota reddedilir", async () => {
  const { o } = await offer("active");
  await expect(restartExcelOfferDb(tenantId, o.id, 5)).rejects.toThrow(/Yalnız kotası dolmuş/);
  const { o: ex } = await offer("exhausted");
  await expect(restartExcelOfferDb(tenantId, ex.id, 0)).rejects.toThrow(/Kota/);
  expect((await read(ex.id)).state).toBe("exhausted");
});
