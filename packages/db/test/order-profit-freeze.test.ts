import { beforeAll, afterAll, expect, test } from "vitest";
import { eq, and } from "drizzle-orm";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantId = "";
let channelId = "";

beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-ord", status: "active" }).returning();
  tenantId = t.id;
  const [ch] = await h.db.insert(schema.channels).values({ tenantId, name: "Woo", type: "woocommerce", storeUrl: "https://ex.test" }).returning();
  channelId = ch.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

function order(over: Partial<import("../src/order-pool").OrderUpsertInput> = {}): import("../src/order-pool").OrderUpsertInput {
  return {
    source: "woocommerce", channelId, externalOrderNo: "W-1",
    orderNumber: "1001", orderDate: new Date(), status: "processing", normalizedStatus: "processing",
    customerName: "Ali", customerEmail: null, customerPhone: null, customerTaxId: null,
    currency: "TRY", totalAmount: 200, costTotal: 100, profitTotal: 80, commissionTotal: 0,
    shippingCost: null, profitSource: "msc", shippingAddress: null,
    cargoProvider: null, cargoTrackingNumber: null, note: null, raw: {}, readOnly: false, items: [],
    ...over,
  };
}

test("net kâr DONAR: ikinci senkron güncel maliyetle YENİDEN yazamaz", async () => {
  const { upsertOrders, schema } = await import("../src/index");
  await upsertOrders(tenantId, [order({ profitTotal: 80, costTotal: 100 })]);

  // İkinci senkron: kart maliyeti değişmiş (kâr 30'a düşmüş) — ama sipariş anındaki 80 KORUNMALI.
  await upsertOrders(tenantId, [order({ profitTotal: 30, costTotal: 150, status: "shipped" })]);

  const [row] = await h.db.select().from(schema.orders)
    .where(and(eq(schema.orders.tenantId, tenantId), eq(schema.orders.externalOrderNo, "W-1")));
  expect(Number(row.profitTotal)).toBe(80);   // dondu
  expect(Number(row.costTotal)).toBe(100);    // dondu
  expect(row.status).toBe("shipped");          // statü GÜNCELLENİR (donmaz)
});

test("kâr NULL kaldıysa (eşleşme yoktu) sonraki senkron DOLDURUR", async () => {
  const { upsertOrders, schema } = await import("../src/index");
  await upsertOrders(tenantId, [order({ externalOrderNo: "W-2", profitTotal: null, costTotal: null, profitSource: null })]);
  await upsertOrders(tenantId, [order({ externalOrderNo: "W-2", profitTotal: 45, costTotal: 120, profitSource: "msc" })]);

  const [row] = await h.db.select().from(schema.orders)
    .where(and(eq(schema.orders.tenantId, tenantId), eq(schema.orders.externalOrderNo, "W-2")));
  expect(Number(row.profitTotal)).toBe(45); // null'du → dolduruldu
});

test("kargo takip no KORUNUR: senkron NULL getirince shipOrder'ın yazdığı silinmez", async () => {
  const { upsertOrders, schema } = await import("../src/index");
  await upsertOrders(tenantId, [order({ externalOrderNo: "W-3" })]);

  // shipOrder simülasyonu: takip no + sağlayıcı elle yazılır.
  await h.db.update(schema.orders)
    .set({ cargoProvider: "Yurtiçi", cargoTrackingNumber: "TR-999", normalizedStatus: "shipped" })
    .where(and(eq(schema.orders.tenantId, tenantId), eq(schema.orders.externalOrderNo, "W-3")));

  // Woo senkronu kargo bilgisi göndermez (null) — takip no SİLİNMEMELİ.
  await upsertOrders(tenantId, [order({ externalOrderNo: "W-3", cargoProvider: null, cargoTrackingNumber: null })]);

  const [row] = await h.db.select().from(schema.orders)
    .where(and(eq(schema.orders.tenantId, tenantId), eq(schema.orders.externalOrderNo, "W-3")));
  expect(row.cargoTrackingNumber).toBe("TR-999");
  expect(row.cargoProvider).toBe("Yurtiçi");
});
