import { afterAll, beforeAll, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { startTestDb, type TestDb } from "./helpers/pgContainer";
import { linkMscToFeedProduct } from "../src/msc";
import * as s from "../src/schema";

// Bağlama/birleştirme kartı değiştirdiği transaction'da yayınları da senkron kuyruğuna işaretlemeli:
// commit sonrası anlık resync (HTTP) bağlantı koparsa kaybolsa bile drain cron'u siteye gönderir.
let h: TestDb;
let tenantId: string, channelId: string, otherChannelId: string, feedId: string;
beforeAll(async () => {
  h = await startTestDb();
  [tenantId] = (await h.db.insert(s.tenants).values({ name: "Link", slug: "link-pending", status: "active" }).returning()).map(t => t.id);
  const chs = await h.db.insert(s.channels).values([
    { tenantId, name: "Site A", type: "woocommerce" }, { tenantId, name: "Site B", type: "woocommerce" },
  ]).returning();
  channelId = chs[0].id; otherChannelId = chs[1].id;
  const [supplier] = await h.db.insert(s.suppliers).values({ tenantId, name: "Tedarikçi" }).returning();
  [feedId] = (await h.db.insert(s.supplierFeeds).values({ tenantId, supplierId: supplier.id, name: "Feed" }).returning()).map(f => f.id);
});
afterAll(async () => { if (h) await h.stop(); });

const fpRow = async (sku: string) => (await h.db.insert(s.feedProducts).values({ tenantId, feedId, sku, matchValue: sku, name: sku, price: "100", priceConverted: "100", currency: "TRY", stock: 7 }).returning())[0];
const pubOf = async (mscId: string) => (await h.db.select().from(s.mscPublications).where(eq(s.mscPublications.mscId, mscId)));

test("manuel karta kaynak bağlanınca yayınlı site senkron bekliyor olarak işaretlenir", async () => {
  const fp = await fpRow("LNK-1");
  const [card] = await h.db.insert(s.masterStockCards).values({ tenantId, name: "Manuel", sku: "LNK-1" }).returning();
  await h.db.insert(s.mscPublications).values([
    { tenantId, channelId, mscId: card.id, status: "published", wooProductId: 11 },
    { tenantId, channelId: otherChannelId, mscId: card.id, status: "draft" }, // hedefsiz taslak: drain gönderemez
  ]);
  const r = await linkMscToFeedProduct(tenantId, card.id, fp.id);
  expect(r.ok).toBe(true);
  const pubs = await pubOf(card.id);
  expect(pubs.find(p => p.channelId === channelId)!.pendingAt).not.toBeNull();
  expect(pubs.find(p => p.channelId === otherChannelId)!.pendingAt).toBeNull();
});

test("birleştirmede taşınan yayın senkron bekliyor olarak işaretlenir, eski kart çöpe gider", async () => {
  const fp = await fpRow("MRG-1");
  const [manual] = await h.db.insert(s.masterStockCards).values({ tenantId, name: "Manuel", sku: "MRG-1" }).returning();
  const [sourced] = await h.db.insert(s.masterStockCards).values({ tenantId, name: "Feed kartı", sku: "MRG-1", feedId, sourceFeedProductId: fp.id }).returning();
  await h.db.insert(s.mscPublications).values([
    { tenantId, channelId, mscId: manual.id, status: "published", wooProductId: 21 },
    { tenantId, channelId: otherChannelId, mscId: sourced.id, status: "published", wooProductId: 22 },
  ]);
  const r = await linkMscToFeedProduct(tenantId, manual.id, fp.id, sourced.id, undefined, true);
  expect(r).toMatchObject({ ok: true, mergedMscId: sourced.id });
  const pubs = await pubOf(manual.id);
  expect(pubs).toHaveLength(2);
  expect(pubs.every(p => p.pendingAt !== null)).toBe(true);
  const [old] = await h.db.select().from(s.masterStockCards).where(eq(s.masterStockCards.id, sourced.id));
  expect(old.deletedAt).not.toBeNull();
});
