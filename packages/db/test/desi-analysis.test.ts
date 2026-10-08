import { afterAll, beforeAll, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { startTestDb, type TestDb } from "./helpers/pgContainer";
import { upsertDesiEstimates, getDesiEstimates, upsertDesiRows, listDesiRowsPage, desiSummary, pruneDesiRows, addExtraShipping, writeDesiDimsToCards, listDesiCandidatesPage, listDesiRowsByIds } from "../src/desi-analysis";
import * as s from "../src/schema";

let h: TestDb;
let tenantId: string, channelId: string, a: string, b: string;
beforeAll(async () => {
  h = await startTestDb();
  [tenantId] = (await h.db.insert(s.tenants).values({ name: "Desi", slug: "desi", status: "active" }).returning()).map((t) => t.id);
  [channelId] = (await h.db.insert(s.channels).values({ tenantId, name: "Site", type: "woocommerce" }).returning()).map((c) => c.id);
  const cards = await h.db.insert(s.masterStockCards).values([{ tenantId, name: "ATX Kasa" }, { tenantId, name: "Kalem", weight: "0.1" }]).returning();
  [a, b] = cards.map((c) => c.id);
  await h.db.insert(s.mscPublications).values([
    { tenantId, channelId, mscId: a, status: "published", wooProductId: 1, lastSyncedPrice: "1200" },
    { tenantId, channelId, mscId: b, status: "published", wooProductId: 2, lastSyncedPrice: "50" },
  ]);
});
afterAll(async () => { if (h) await h.stop(); });

const row = (mscId: string, netProfit: number, status: "loss" | "profit") => ({ mscId, en: 60, boy: 50, yukseklik: 40, weight: 8, desi: 40, desiSource: "ai", shippingCost: 337.11, shippingToUs: 241.28, salePrice: 1200, saleExVat: 1000, netCost: 850, netProfit, status });

test("adaylar yalnız sitede ürünü olan yayınlar", async () => {
  expect((await listDesiCandidatesPage(tenantId, channelId, null, 10)).map((r) => r.mscId).sort()).toEqual([a, b].sort());
});

test("elle girilen ölçü AI tahmini tarafından ezilmez", async () => {
  await upsertDesiEstimates(tenantId, [{ mscId: a, en: 10, boy: 10, yukseklik: 10, weight: null, source: "manual", confidence: 1, basisHash: null }]);
  await upsertDesiEstimates(tenantId, [{ mscId: a, en: 60, boy: 50, yukseklik: 40, weight: 8, source: "ai", confidence: 0.7, basisHash: "x" }]);
  expect((await getDesiEstimates(tenantId, [a])).get(a)).toMatchObject({ source: "manual", en: 10 });
});

test("satır yazma, sayfalı tablo, özet ve eski satır temizliği", async () => {
  const before = new Date(Date.now() - 1000);
  await upsertDesiRows(tenantId, channelId, [row(a, -91.28, "loss"), row(b, 20, "profit")]);
  const page = await listDesiRowsPage(tenantId, channelId, { pageIndex: 0, pageSize: 10, status: "loss" });
  expect(page.total).toBe(1);
  expect(page.rows[0]).toMatchObject({ mscId: a, name: "ATX Kasa", status: "loss" });
  const sum = await desiSummary(tenantId, channelId);
  expect(sum).toMatchObject({ total: 2, loss: 1, profit: 1, lossSum: -91.28 });
  expect(await pruneDesiRows(tenantId, channelId, before)).toBe(0);
  expect((await listDesiRowsByIds(tenantId, channelId, [b]))[0].netProfit).toBe("20.00");
});

test("ek kargo ücreti eklenir ve yayın senkron kuyruğuna girer; ölçüler karta yazılır", async () => {
  expect(await addExtraShipping(tenantId, [{ mscId: a, add: 141.28 }, { mscId: b, add: 0 }])).toBe(1);
  const [card] = await h.db.select().from(s.masterStockCards).where(eq(s.masterStockCards.id, a));
  expect(card.extraShipping).toBe("141.28");
  const [pub] = await h.db.select().from(s.mscPublications).where(eq(s.mscPublications.mscId, a));
  expect(pub.pendingAt).not.toBeNull();
  expect(await writeDesiDimsToCards(tenantId, [{ mscId: b, en: 15, boy: 2, yukseklik: 2, weight: 0.5 }])).toBe(1);
  const [kalem] = await h.db.select().from(s.masterStockCards).where(eq(s.masterStockCards.id, b));
  expect(kalem).toMatchObject({ en: "15.000", weight: "0.100" }); // kart ağırlığı doluysa korunur
});
