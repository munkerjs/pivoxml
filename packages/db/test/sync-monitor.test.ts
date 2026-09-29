import { afterAll, beforeAll, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { startTestDb, type TestDb } from "./helpers/pgContainer";
import * as s from "../src/schema";
import { getSyncMonitorOverview, getSyncMonitorProductHistory, getSyncMonitorTargets, listSyncMonitorProducts, listSyncMonitorSites } from "../src/sync-monitor";
let h: TestDb;
let tenant: string, other: string, channel: string, second: string, disabled: string, feed: string;
const ids: Record<string, string> = {}, pubs: Record<string, string> = {};
const now = new Date("2026-09-29T12:00:00Z");
const query = { pageIndex: 0, pageSize: 100, sorting: [{ id: "name", desc: false }] };
beforeAll(async () => {
  h = await startTestDb();
  const tenants = await h.db.insert(s.tenants).values([{ name: "Monitor", slug: "monitor" }, { name: "Other", slug: "monitor-other" }]).returning();
  tenant = tenants[0].id; other = tenants[1].id;
  const channels = await h.db.insert(s.channels).values([
    { tenantId: tenant, name: "A", type: "woocommerce" }, { tenantId: tenant, name: "B", type: "smartstore" },
    { tenantId: tenant, name: "Disabled", status: false }, { tenantId: other, name: "Foreign" }, { tenantId: tenant, name: "Market", type: "trendyol" },
  ]).returning();
  channel = channels[0].id; second = channels[1].id; disabled = channels[2].id;
  const [supplier] = await h.db.insert(s.suppliers).values({ tenantId: tenant, name: "Supplier" }).returning();
  const [f] = await h.db.insert(s.supplierFeeds).values({ tenantId: tenant, supplierId: supplier.id, name: "Feed" }).returning(); feed = f.id;
  const pools = await h.db.insert(s.feedProducts).values([0, 1].map(i => ({ tenantId: tenant, feedId: feed, matchValue: `pool-${i}`, updatedAt: now }))).returning();
  await h.db.insert(s.feedRuns).values([
    { tenantId: tenant, feedId: feed, startedAt: new Date("2026-09-28"), status: "failed", updatedCount: 1 },
    { tenantId: tenant, feedId: feed, startedAt: now, finishedAt: now, status: "completed", updatedCount: 7 },
  ]);
  const names = ["01 Pending", "02 Retry", "03 Stock only", "04 Disabled", "05 Removed", "06 Accepted", "07 Idle", "08 No target", "09 Priming"];
  const cards = await h.db.insert(s.masterStockCards).values(names.map((name, index) => ({ tenantId: tenant, name, sku: `sku-${index}`, ...(index < 2 ? { feedId: feed, sourceFeedProductId: pools[index].id } : {}) }))).returning();
  cards.forEach(c => { ids[c.name] = c.id; });
  const publications = await h.db.insert(s.mscPublications).values(cards.map((c, i) => ({
    tenantId: tenant, channelId: channel, mscId: c.id, wooProductId: i === 7 ? null : i + 1,
    status: i === 4 ? "removed" as const : "published" as const,
    lastSyncedPrice: i === 2 || i === 8 ? null : "10", lastSyncedStock: 3,
    pendingAt: [0, 1, 3, 4].includes(i) ? now : null,
    syncAttempts: i === 1 || i === 6 ? 2 : 0, lastSyncAttemptAt: i === 1 ? now : null,
    updateFields: i === 2 ? ["stock"] : i === 3 ? [] : i === 8 ? ["price"] : null,
    mpBatchId: i === 5 ? "accepted" : null,
  }))).returning();
  publications.forEach((p, i) => { pubs[names[i]] = p.id; });
  const [foreignCard] = await h.db.insert(s.masterStockCards).values({ tenantId: other, name: "Foreign" }).returning();
  await h.db.insert(s.mscPublications).values([
    { tenantId: tenant, channelId: second, mscId: cards[0].id, externalSku: "external", pendingAt: now },
    { tenantId: tenant, channelId: disabled, mscId: cards[0].id, wooProductId: 2, pendingAt: now },
    { tenantId: other, channelId: channel, mscId: foreignCard.id, wooProductId: 4 },
  ]);
  await h.db.insert(s.channelSyncLogs).values([
    { tenantId: tenant, channelId: channel, mscId: cards[0].id, action: "price-stock", createdAt: now, salePrice: "10", quantity: 3 },
    { tenantId: tenant, channelId: channel, mscId: cards[0].id, action: "error", createdAt: new Date("2026-09-30") },
    { tenantId: tenant, channelId: second, mscId: cards[0].id, action: "publish", createdAt: new Date("2026-10-01") },
    { tenantId: other, channelId: channel, mscId: cards[0].id, action: "publish", createdAt: new Date("2026-10-02") },
  ]);
});
afterAll(async () => { if (h) await h.stop(); });

test("durumlar priming, kaldırma, izin ve bekleyen deneme semantiğini korur", async () => {
  const result = await listSyncMonitorProducts(tenant, channel, query);
  expect(result.total).toBe(9);
  expect(result.rows.map(r => r.state)).toEqual(["pending", "retry", "idle", "disabled", "removed", "accepted", "idle", "unlinked", "pending"]);
  for (const state of new Set(result.rows.map(r => r.state))) {
    const filtered = await listSyncMonitorProducts(tenant, channel, query, { state });
    expect(filtered.rows.length).toBeGreaterThan(0);
    expect(filtered.rows.every(r => r.state === state)).toBe(true);
  }
  expect(result.rows[0].lastSentAt).toEqual(now);
  expect(result.rows[1].nextRetryAt).toEqual(new Date("2026-09-29T12:20:00Z"));
  expect(result.rows[2].lastSentAt).toBeNull();
  expect(result.rows[2].poolUpdatedAt).toBeNull();
  expect(result.rows[6].nextRetryAt).toBeNull();
  expect((await listSyncMonitorProducts(tenant, disabled, query)).rows[0].state).toBe("disabled");
});

test("liste, sayaç, arama, kaynak ve tarih filtreleri; sıralama ve sayfalama", async () => {
  expect((await listSyncMonitorProducts(tenant, channel, query, { feedId: feed })).total).toBe(2);
  expect((await listSyncMonitorProducts(tenant, channel, query, { state: "retry" })).rows[0].name).toBe("02 Retry");
  expect((await listSyncMonitorProducts(tenant, channel, query, { from: "2026-09-29", to: "2026-09-29" })).total).toBe(2);
  expect((await listSyncMonitorProducts(tenant, channel, query, { from: "2026-09-30" })).total).toBe(0);
  expect((await listSyncMonitorProducts(tenant, channel, { ...query, globalFilter: "sku-2" })).rows[0].name).toBe("03 Stock only");
  const page = await listSyncMonitorProducts(tenant, channel, { ...query, pageSize: 2, pageIndex: 1 });
  expect(page.total).toBe(9); expect(page.rows.map(r => r.name)).toEqual(["03 Stock only", "04 Disabled"]);
  expect((await listSyncMonitorProducts(tenant, channel, { ...query, sorting: [{ id: "name", desc: true }] })).rows[0].name).toBe("09 Priming");
  expect((await listSyncMonitorProducts(tenant, channel, { ...query, pageIndex: 99 })).total).toBe(9);
  await expect(listSyncMonitorProducts(tenant, channel, query, { from: "bad" })).rejects.toThrow("Geçersiz tarih");
});

test("RLS, kanal kapsamı, log geçmişi ve son başarılı gönderim", async () => {
  expect((await listSyncMonitorSites(tenant)).map(r => r.name)).toEqual(["A", "B", "Disabled"]);
  expect((await listSyncMonitorProducts(other, channel, query)).total).toBe(0);
  expect(await getSyncMonitorProductHistory(other, channel, pubs["01 Pending"])).toBeNull();
  expect(await getSyncMonitorProductHistory(tenant, second, pubs["01 Pending"])).toBeNull();
  const history = await getSyncMonitorProductHistory(tenant, channel, pubs["01 Pending"]);
  expect(history?.events.map(e => e.action)).toEqual(["error", "price-stock"]);
  const overview = await getSyncMonitorOverview(tenant, channel);
  expect(overview).toMatchObject({ total: 9, pending: 3, retrying: 1, lastSentAt: now });
  expect(overview.feeds[0]).toMatchObject({ id: feed, lastRunAt: now, status: "completed", updatedCount: 7 });
  expect((await getSyncMonitorOverview(other, channel)).total).toBe(0);
  expect((await getSyncMonitorSitesForTest()).pending).toBe(3);
  expect(await getSyncMonitorTargets(tenant, [ids["01 Pending"], ids["01 Pending"]], channel)).toEqual([{ channelId: channel, total: 1 }]);
});
async function getSyncMonitorSitesForTest() { return (await listSyncMonitorSites(tenant)).find(r => r.id === channel)!; }


test("detay geçmişi ve sayfa boyutu sınırlıdır; sıralama kimlikle kararlıdır", async () => {
  await h.db.insert(s.channelSyncLogs).values(Array.from({ length: 60 }, (_, i) => ({
    tenantId: tenant, channelId: channel, mscId: ids["07 Idle"], action: "error", createdAt: new Date(now.getTime() + i * 1000),
  })));
  const detail = await getSyncMonitorProductHistory(tenant, channel, pubs["07 Idle"]);
  expect(detail?.events).toHaveLength(50);
  expect(detail?.product.lastSentAt).toBeNull();
  const invalidSort = { ...query, pageSize: -3, sorting: [{ id: "name; drop table channels", desc: true }] };
  const first = await listSyncMonitorProducts(tenant, channel, invalidSort);
  expect(first.rows).toHaveLength(1);
  expect((await listSyncMonitorProducts(tenant, channel, invalidSort)).rows[0].id).toBe(first.rows[0].id);
});


test("havuzdan kaldırılmış kaynak sessizce güncel görünmez", async () => {
  const [pool] = await h.db.insert(s.feedProducts).values({ tenantId: tenant, feedId: feed, matchValue: "removed", removedAt: now }).returning();
  const [card] = await h.db.insert(s.masterStockCards).values({ tenantId: tenant, name: "Removed source", feedId: feed, sourceFeedProductId: pool.id }).returning();
  const [publication] = await h.db.insert(s.mscPublications).values({ tenantId: tenant, channelId: channel, mscId: card.id, wooProductId: 100, lastSyncedPrice: "10", lastSyncedStock: 0, updateFields: [] }).returning();
  try {
    const page = await listSyncMonitorProducts(tenant, channel, query, { state: "removal_pending" });
    expect(page.total).toBe(1); expect(page.rows[0].id).toBe(publication.id);
    expect((await getSyncMonitorOverview(tenant, channel)).pending).toBe(4);
    expect((await getSyncMonitorSitesForTest()).pending).toBe(4);
    expect(await getSyncMonitorTargets(tenant, [card.id], channel)).toEqual([{ channelId: channel, total: 1 }]);
    await h.db.update(s.feedProducts).set({ updatedAt: new Date("2026-09-28T21:30:00Z") }).where(eq(s.feedProducts.id, pool.id));
    expect((await listSyncMonitorProducts(tenant, channel, query, { state: "removal_pending", from: "2026-09-29", to: "2026-09-29" })).total).toBe(1);
    expect((await listSyncMonitorProducts(tenant, channel, query, { state: "removal_pending", to: "2026-09-28" })).total).toBe(0);
  } finally {
    await h.db.delete(s.masterStockCards).where(eq(s.masterStockCards.id, card.id));
  }
});
