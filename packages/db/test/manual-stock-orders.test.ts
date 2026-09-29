import { afterAll, beforeAll, expect, test } from "vitest";
import { eq, sql } from "drizzle-orm";
import { startTestDb, type TestDb } from "./helpers/pgContainer";
import { upsertOrders, type OrderUpsertInput } from "../src/order-pool";
import * as s from "../src/schema";
let h: TestDb;
let tenantId: string, channelId: string;
const wooIds = new Map<string, number>();
beforeAll(async () => {
  h = await startTestDb();
  [tenantId] = (await h.db.insert(s.tenants).values({ name: "Stock", slug: "manual-stock-orders", status: "active" }).returning()).map(t => t.id);
  [channelId] = (await h.db.insert(s.channels).values({ tenantId, name: "Woo", type: "woocommerce", storeUrl: "https://example.test" }).returning()).map(c => c.id);
});
afterAll(async () => { if (h) await h.stop(); });
async function fixture(stock = 20, extra = 0) {
  const [msc] = await h.db.insert(s.masterStockCards).values({ tenantId, name: "Deneme", stock, lockedFields: ["stock"] }).returning();
  const wooId = wooIds.size + 100; wooIds.set(msc.id, wooId);
  const [pub] = await h.db.insert(s.mscPublications).values({ tenantId, channelId, mscId: msc.id, status: "published", manualStock: extra, wooProductId: wooId }).returning();
  return { msc, pub };
}
function order(mscId: string, id: string, quantity = 3, extra: Partial<OrderUpsertInput> = {}): OrderUpsertInput {
  return { source: "woocommerce", channelId, externalOrderNo: id, orderNumber: id, orderDate: new Date(Date.now() + 1000), status: "processing", normalizedStatus: "processing", customerName: null, customerEmail: null, customerPhone: null, customerTaxId: null, currency: "TRY", totalAmount: 10, costTotal: 1, profitTotal: 9, commissionTotal: 0, shippingCost: null, profitSource: "msc", shippingAddress: null, cargoProvider: null, cargoTrackingNumber: null, note: null, raw: {}, readOnly: false, items: [{ productName: null, sku: null, barcode: null, quantity, externalProductId: wooIds.get(mscId), unitPrice: 10, mscId, unitCost: 1, lineProfit: 9 }], ...extra };
}
async function stock(id: string) { return (await h.db.select().from(s.masterStockCards).where(eq(s.masterStockCards.id, id)))[0]; }
test("concurrent repeated order ingestion debits once; distinct orders subtract atomically", async () => {
  const { msc } = await fixture();
  const same = order(msc.id, "race-same");
  await Promise.all([upsertOrders(tenantId, [same]), upsertOrders(tenantId, [same])]);
  expect((await stock(msc.id)).stock).toBe(17);
  await Promise.all([upsertOrders(tenantId, [order(msc.id, "race-1")]), upsertOrders(tenantId, [order(msc.id, "race-2")])]);
  expect((await stock(msc.id)).stock).toBe(11);
});
test("extra stock first; both depleted targets notify once and all publications become pending", async () => {
  const { msc, pub } = await fixture(2, 1);
  const r = order(msc.id, "exhaustion");
  await upsertOrders(tenantId, [r]);
  await upsertOrders(tenantId, [r]);
  expect((await stock(msc.id)).stock).toBe(0);
  const [p] = await h.db.select().from(s.mscPublications).where(eq(s.mscPublications.id, pub.id));
  expect(p.manualStock).toBe(0); expect(p.pendingAt).not.toBeNull();
  const notices = await h.db.select().from(s.notifications).where(sql`${s.notifications.body} like ${"%Deneme%"}`);
  expect(notices).toHaveLength(2);
});
test("historical and undated orders do not touch balances; stock reset excludes old orders", async () => {
  const { msc } = await fixture();
  await upsertOrders(tenantId, [order(msc.id, "old", 3, { orderDate: new Date("2020-01-01") }), order(msc.id, "unknown", 3, { orderDate: null })]);
  expect((await stock(msc.id)).stock).toBe(20);
  const recent = order(msc.id, "reset-old", 3, { orderDate: new Date() });
  await h.db.update(s.masterStockCards).set({ stock: 30 }).where(eq(s.masterStockCards.id, msc.id));
  await upsertOrders(tenantId, [recent]);
  expect((await stock(msc.id)).stock).toBe(30);
});
test("refund or cancellation alone never invents returned physical stock", async () => {
  const { msc } = await fixture(); const r = order(msc.id, "refund");
  await upsertOrders(tenantId, [r]);
  await upsertOrders(tenantId, [{ ...r, normalizedStatus: "refunded" }]);
  expect((await stock(msc.id)).stock).toBe(17);
});
test("cross tenant MSC reference cannot debit another tenant", async () => {
  const { msc } = await fixture();
  const [other] = await h.db.insert(s.tenants).values({ name: "Other", slug: "stock-other", status: "active" }).returning();
  await upsertOrders(other.id, [order(msc.id, "other-order")]);
  expect((await stock(msc.id)).stock).toBe(20);
});
test("an uncertain Woo SKU-cost match cannot debit stock", async () => {
  const { msc } = await fixture(); const r = order(msc.id, "no-exact-product");
  r.items[0].externalProductId = 987654;
  await upsertOrders(tenantId, [r]);
  expect((await stock(msc.id)).stock).toBe(20);
});
test("ledger does not reset stock epoch; increased quantity only debits the difference", async () => {
  const { msc } = await fixture(); const r = order(msc.id, "increase");
  await upsertOrders(tenantId, [r]);
  await upsertOrders(tenantId, [{ ...r, items: [{ ...r.items[0], quantity: 5 }] }]);
  expect((await stock(msc.id)).stock).toBe(15);
  expect((await stock(msc.id)).manualStockStartedAt).toEqual(msc.manualStockStartedAt);
});
test("failed batch rolls back order, ledger and stock together", async () => {
  const { msc } = await fixture();
  await expect(upsertOrders(tenantId, [order(msc.id, "rollback-a"), order(msc.id, "rollback-z", 1, { normalizedStatus: "not-a-status" as never })])).rejects.toThrow();
  expect((await stock(msc.id)).stock).toBe(20);
  const ledger = await h.db.select().from(s.orderManualStockLedger).where(eq(s.orderManualStockLedger.mscId, msc.id));
  expect(ledger).toHaveLength(0);
});
test("pending marker advances beyond future prior marker, so older acknowledgements cannot clear it", async () => {
  const { msc, pub } = await fixture();
  const future = new Date(Date.now() + 100_000);
  await h.db.update(s.mscPublications).set({ pendingAt: future }).where(eq(s.mscPublications.id, pub.id));
  await upsertOrders(tenantId, [order(msc.id, "future-pending")]);
  const [p] = await h.db.select().from(s.mscPublications).where(eq(s.mscPublications.id, pub.id));
  expect(p.pendingAt!.getTime()).toBeGreaterThan(future.getTime());
});
test("exhausted UI query preserves depleted extra-stock rows, paginates and removes replenished rows", async () => {
  const { listExhaustedManualStocks } = await import("../src/manual-stock");
  const { msc, pub } = await fixture(2, 1);
  await h.db.update(s.masterStockCards).set({ name: "Unique exhausted row" }).where(eq(s.masterStockCards.id, msc.id));
  await upsertOrders(tenantId, [order(msc.id, "query-exhausted")]);
  const result = await listExhaustedManualStocks(tenantId, { search: "Unique exhausted", pageSize: 1 });
  expect(result.total).toBe(2); expect(result.rows).toHaveLength(1);
  await h.db.update(s.mscPublications).set({ manualStock: 10 }).where(eq(s.mscPublications.id, pub.id));
  expect((await listExhaustedManualStocks(tenantId, { search: "Unique exhausted" })).total).toBe(1);
});
test("marketplace debit follows channel external SKU, not the cost card barcode; ambiguous keys are skipped", async () => {
  const { msc, pub } = await fixture();
  await h.db.update(s.masterStockCards).set({ barcode: "cost-barcode" }).where(eq(s.masterStockCards.id, msc.id));
  await h.db.update(s.mscPublications).set({ externalSku: "PUBLISHED-OVERRIDE" }).where(eq(s.mscPublications.id, pub.id));
  const r = order(msc.id, "marketplace-override", 3, { source: "trendyol", normalizedStatus: "pending", status: "Created" });
  r.items[0].externalProductId = null; r.items[0].externalStockCode = "PUBLISHED-OVERRIDE"; r.items[0].barcode = "cost-barcode";
  await upsertOrders(tenantId, [r]);
  expect((await stock(msc.id)).stock).toBe(17);
  const second = await fixture();
  await h.db.update(s.mscPublications).set({ externalSku: "PUBLISHED-OVERRIDE" }).where(eq(s.mscPublications.id, second.pub.id));
  await upsertOrders(tenantId, [{ ...r, externalOrderNo: "ambiguous-marketplace" }]);
  expect((await stock(msc.id)).stock).toBe(17); expect((await stock(second.msc.id)).stock).toBe(20);
});
test("shared manual stock marks every published channel pending", async () => {
  const { msc } = await fixture();
  const [other] = await h.db.insert(s.channels).values({ tenantId, name: "Other Woo", type: "woocommerce", storeUrl: "https://other.test" }).returning();
  const [publication] = await h.db.insert(s.mscPublications).values({ tenantId, channelId: other.id, mscId: msc.id, status: "published" }).returning();
  await upsertOrders(tenantId, [order(msc.id, "all-sites")]);
  const [updated] = await h.db.select().from(s.mscPublications).where(eq(s.mscPublications.id, publication.id));
  expect(updated.pendingAt).not.toBeNull();
});
test("stale manual edit cannot replenish an already sold balance", async () => {
  const { updateMasterStockCard } = await import("../src/msc");
  const { msc } = await fixture();
  await upsertOrders(tenantId, [order(msc.id, "stale-form")]);
  await expect(updateMasterStockCard(tenantId, msc.id, { stock: 25 }, 20)).rejects.toThrow();
  await updateMasterStockCard(tenantId, msc.id, { name: "Only name changed" });
  expect((await stock(msc.id)).stock).toBe(17);
});
