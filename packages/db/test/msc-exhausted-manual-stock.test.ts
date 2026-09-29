import { afterAll, beforeAll, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { startTestDb, type TestDb } from "./helpers/pgContainer";
import { countAllMscIds, listAllMscIds, listMasterStockCardsPage, type MscFilters } from "../src/msc";
import * as s from "../src/schema";

let h: TestDb;
let tenantId: string, otherTenantId: string, a: string, b: string;
const ids: Record<string, string> = {};
const filters: MscFilters = { exhaustedManualStock: true };
const page = { pageIndex: 0, pageSize: 100, filters, sort: { id: "name", desc: false } };

beforeAll(async () => {
  h = await startTestDb();
  const tenants = await h.db.insert(s.tenants).values([
    { name: "Main", slug: "exhausted-main", status: "active" },
    { name: "Other", slug: "exhausted-other", status: "active" },
  ]).returning();
  tenantId = tenants[0].id; otherTenantId = tenants[1].id;
  const channels = await h.db.insert(s.channels).values([
    { tenantId, name: "Site A", type: "woocommerce" },
    { tenantId, name: "Site B", type: "woocommerce" },
  ]).returning();
  a = channels[0].id; b = channels[1].id;
  const [supplier] = await h.db.insert(s.suppliers).values({ tenantId, name: "Supplier" }).returning();
  const [feed] = await h.db.insert(s.supplierFeeds).values({ tenantId, supplierId: supplier.id, name: "Feed" }).returning();
  const cards = await h.db.insert(s.masterStockCards).values([
    { tenantId, name: "01 Shared", brand: "Alpha", stock: 0 },
    { tenantId, name: "02 Locked", brand: "Alpha", feedId: feed.id, lockedFields: ["stock"], stock: -1 },
    { tenantId, name: "03 Extra A", brand: "Beta", feedId: feed.id, stock: 8 },
    { tenantId, name: "04 Extra B", brand: "Beta", feedId: feed.id, stock: 8 },
    { tenantId, name: "05 Both", brand: "Alpha", stock: 0 },
    { tenantId, name: "06 Feed zero", feedId: feed.id, stock: 0 },
    { tenantId, name: "07 Never configured", feedId: feed.id, stock: 8 },
    { tenantId, name: "08 Refilled", feedId: feed.id, stock: 8 },
    { tenantId, name: "09 Trashed", stock: 0, deletedAt: new Date() },
    { tenantId: otherTenantId, name: "10 Other tenant", stock: 0 },
    { tenantId, name: "11 Foreign publication", feedId: feed.id, stock: 8 },
  ]).returning();
  cards.forEach((row) => { ids[row.name] = row.id; });
  await h.db.insert(s.mscPublications).values([
    { tenantId, channelId: a, mscId: ids["01 Shared"], wooProductId: 1 },
    { tenantId, channelId: a, mscId: ids["03 Extra A"], wooProductId: 3, manualStock: 0, manualStockExhaustedAt: new Date() },
    { tenantId, channelId: b, mscId: ids["04 Extra B"], wooProductId: 4, manualStock: 0, manualStockExhaustedAt: new Date() },
    { tenantId, channelId: a, mscId: ids["04 Extra B"], wooProductId: 44 },
    { tenantId, channelId: a, mscId: ids["05 Both"], wooProductId: 5, manualStock: 0, manualStockExhaustedAt: new Date() },
    { tenantId, channelId: b, mscId: ids["05 Both"], wooProductId: 55, manualStock: 0, manualStockExhaustedAt: new Date() },
    { tenantId, channelId: a, mscId: ids["07 Never configured"], wooProductId: 7, manualStock: 0 },
    { tenantId, channelId: a, mscId: ids["08 Refilled"], wooProductId: 8, manualStock: 2, manualStockExhaustedAt: new Date() },
    // Bozuk tenant referansı da EXISTS ve detay sorgusundan RLS ile elenmeli.
    { tenantId: otherTenantId, channelId: a, mscId: ids["11 Foreign publication"], manualStock: 0, manualStockExhaustedAt: new Date() },
    { tenantId: otherTenantId, channelId: b, mscId: ids["01 Shared"], manualStock: 0, manualStockExhaustedAt: new Date() },
  ]);
});
afterAll(async () => { if (h) await h.stop(); });

test("liste, toplam ve tümünü seç aynı kart kümesini kullanır; iki tükenme bir karttır", async () => {
  const result = await listMasterStockCardsPage(tenantId, page);
  expect(result.total).toBe(5);
  expect(result.rows.map((r) => r.name)).toEqual(["01 Shared", "02 Locked", "03 Extra A", "04 Extra B", "05 Both"]);
  expect(await countAllMscIds(tenantId, filters)).toBe(5);
  expect((await listAllMscIds(tenantId, filters)).sort()).toEqual(result.rows.map((r) => r.id).sort());
  expect(result.rows[0].exhaustedManualStock).toEqual({ shared: true, channels: [] });
  expect(result.rows[2].exhaustedManualStock).toEqual({ shared: false, channels: [{ id: a, name: "Site A" }] });
  expect(result.rows[4].exhaustedManualStock).toEqual({ shared: true, channels: [{ id: a, name: "Site A" }, { id: b, name: "Site B" }] });
  const second = await listMasterStockCardsPage(tenantId, { ...page, pageIndex: 1, pageSize: 2 });
  expect(second.total).toBe(5);
  expect(second.rows.map((r) => r.name)).toEqual(["03 Extra A", "04 Extra B"]);
});

test("marka, arama, kanal ve canlı yayın koşulları ortak filtreye eklenir", async () => {
  const narrowed = { ...filters, brand: "Beta", channelId: a };
  const result = await listMasterStockCardsPage(tenantId, { ...page, filters: narrowed });
  expect(result.rows.map((r) => r.id)).toEqual([ids["03 Extra A"]]);
  expect(await listAllMscIds(tenantId, narrowed)).toEqual([ids["03 Extra A"]]);
  expect(await countAllMscIds(tenantId, narrowed)).toBe(1);
  expect(await countAllMscIds(tenantId, filters, "Shared")).toBe(1);
  expect(await countAllMscIds(tenantId, narrowed, undefined, [ids["03 Extra A"]])).toBe(0);
  const channelResult = await listMasterStockCardsPage(tenantId, { ...page, filters: { ...filters, channelId: a } });
  expect(channelResult.rows.map((r) => r.name)).toEqual(["01 Shared", "03 Extra A", "05 Both"]);
  expect(channelResult.rows[2].exhaustedManualStock?.channels).toEqual([{ id: a, name: "Site A" }]);
});

test("tenant yalıtımı korunur; normal grid tükenme ayrıntısı taşımaz", async () => {
  expect(await listAllMscIds(otherTenantId, filters)).toEqual([ids["10 Other tenant"]]);
  expect(await countAllMscIds(otherTenantId, filters)).toBe(1);
  const result = await listMasterStockCardsPage(tenantId, { ...page, filters: {} });
  expect(result.rows.every((r) => r.exhaustedManualStock === undefined)).toBe(true);
});

test("ortak ve ek stok yenilenince ilgili kart rapordan çıkar", async () => {
  await h.db.update(s.masterStockCards).set({ stock: 9 }).where(eq(s.masterStockCards.id, ids["01 Shared"]));
  await h.db.update(s.mscPublications).set({ manualStock: 9 }).where(eq(s.mscPublications.mscId, ids["03 Extra A"]));
  expect(await countAllMscIds(tenantId, filters)).toBe(3);
});
