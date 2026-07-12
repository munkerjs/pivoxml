// Faz 2: dükkâna iletilen sipariş kalemleri (snapshot). Tetik manuel; durum geçişleri burada.
import { and, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { getDb, withTenant } from "./client";
import * as schema from "./schema";
import { getDiscoverProductForOrder, getDiscoverCatalogForOrder, decrementDiscoverListingStock } from "./supplier-products";

export interface ShopForBarcode { supplierId: string; shopName: string; fulfillmentMode: string; productPrice: string | null }

export interface SupplierOrderInput {
  supplierId: string | null; buyerSupplierId?: string | null; channelId?: string | null; externalOrderNo: string; customerName?: string | null;
  productName: string; barcode?: string | null; sku?: string | null; quantity: number; unitPrice?: string | null;
  mscId?: string | null; fulfillmentMode: string;
}

export interface SupplierOrderRow {
  id: string; supplierId: string | null; buyerSupplierId: string | null; channelId: string | null; externalOrderNo: string; customerName: string | null;
  productName: string; barcode: string | null; sku: string | null; quantity: number; unitPrice: string | null;
  mscId: string | null; fulfillmentMode: string;
  status: "awaiting" | "approved" | "shipped" | "delivered" | "rejected" | "cancelled";
  trackingNumber: string | null; cargoProvider: string | null; shippingCost: string | null; note: string | null;
  createdAt: Date; updatedAt: Date;
}

/** Barkodu satan (linked) aktif dükkânlar — tetik modalı bunu kullanır. */
export async function findShopsForBarcode(tenantId: string, barcode: string, sku?: string): Promise<ShopForBarcode[]> {
  const b = (barcode ?? "").trim();
  const k = (sku ?? "").trim();
  if (!b && !k) return [];
  return withTenant(tenantId, async (tx) => {
    const sp = schema.supplierProducts, po = schema.supplierPortal, s = schema.suppliers;
    // Ürün eşleşmesi: barkod VEYA SKU (biri tutan dükkân karşılayabilir).
    const keyMatch = b && k ? or(eq(sp.barcode, b), eq(sp.sku, k))! : b ? eq(sp.barcode, b) : eq(sp.sku, k);
    const rows = await tx.select({
      supplierId: sp.supplierId, shopName: s.name, fulfillmentMode: po.fulfillmentMode, productPrice: sp.price,
    }).from(sp)
      .innerJoin(po, eq(po.supplierId, sp.supplierId))
      .innerJoin(s, eq(s.id, sp.supplierId))
      .where(and(keyMatch, ne(sp.status, "rejected"), eq(po.status, "active")));
    return rows as ShopForBarcode[];
  });
}

/** supplier rolündeki kullanıcının id'si (bildirim için). */
export async function getSupplierUserId(tenantId: string, supplierId: string): Promise<string | null> {
  const db = getDb();
  const r = await db.select({ userId: schema.memberships.userId }).from(schema.memberships)
    .where(and(eq(schema.memberships.tenantId, tenantId), eq(schema.memberships.supplierId, supplierId), eq(schema.memberships.role, "supplier")))
    .limit(1);
  return r[0]?.userId ?? null;
}

export async function createSupplierOrder(tenantId: string, input: SupplierOrderInput): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.insert(schema.supplierOrders).values({
      tenantId, supplierId: input.supplierId, buyerSupplierId: input.buyerSupplierId ?? null, channelId: input.channelId ?? null,
      externalOrderNo: input.externalOrderNo, customerName: input.customerName ?? null,
      productName: input.productName, barcode: input.barcode ?? null, sku: input.sku ?? null,
      quantity: Math.max(1, Math.round(input.quantity || 1)), unitPrice: input.unitPrice ?? null,
      mscId: input.mscId ?? null, fulfillmentMode: input.fulfillmentMode, status: "awaiting",
    }).returning({ id: schema.supplierOrders.id });
    return { id: row.id };
  });
}

export async function listShopOrders(
  tenantId: string, supplierId: string, page: number, pageSize: number, status?: string,
): Promise<{ rows: SupplierOrderRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const so = schema.supplierOrders;
    const conds = [eq(so.supplierId, supplierId)];
    if (status) conds.push(eq(so.status, status));
    const where = and(...conds);
    const [{ c }] = await tx.select({ c: sql<number>`count(*)::int` }).from(so).where(where);
    const rows = await tx.select().from(so).where(where).orderBy(desc(so.createdAt)).limit(pageSize).offset(page * pageSize);
    return { rows: rows as SupplierOrderRow[], total: c };
  });
}

export async function listSupplierOrdersForTenant(
  tenantId: string, page: number, pageSize: number, status?: string,
): Promise<{ rows: (SupplierOrderRow & { shopName: string; buyerShopName: string | null })[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const so = schema.supplierOrders, s = schema.suppliers;
    const where = status ? eq(so.status, status) : undefined;
    const [{ c }] = await tx.select({ c: sql<number>`count(*)::int` }).from(so).where(where);
    const rows = await tx.select({
      id: so.id, supplierId: so.supplierId, buyerSupplierId: so.buyerSupplierId, channelId: so.channelId, externalOrderNo: so.externalOrderNo,
      customerName: so.customerName, productName: so.productName, barcode: so.barcode, sku: so.sku,
      quantity: so.quantity, unitPrice: so.unitPrice, mscId: so.mscId, fulfillmentMode: so.fulfillmentMode,
      status: so.status, trackingNumber: so.trackingNumber, cargoProvider: so.cargoProvider, shippingCost: so.shippingCost, note: so.note,
      createdAt: so.createdAt, updatedAt: so.updatedAt,
      shopName: sql<string>`coalesce(${s.name}, 'Platform (Katalog)')`,
      buyerShopName: sql<string | null>`(select b.name from ${s} b where b.id = ${so.buyerSupplierId})`,
    }).from(so).leftJoin(s, eq(s.id, so.supplierId)).where(where)
      .orderBy(desc(so.createdAt)).limit(pageSize).offset(page * pageSize);
    return { rows: rows as (SupplierOrderRow & { shopName: string; buyerShopName: string | null })[], total: c };
  });
}

async function setStatus(tenantId: string, id: string, patch: Record<string, unknown>, supplierId?: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const so = schema.supplierOrders;
    const conds = [eq(so.id, id)];
    if (supplierId) conds.push(eq(so.supplierId, supplierId));
    await tx.update(so).set({ ...patch, updatedAt: new Date() }).where(and(...conds));
  });
}

export const approveShopOrder = (tenantId: string, supplierId: string, id: string) =>
  setStatus(tenantId, id, { status: "approved" }, supplierId);
export const rejectShopOrder = (tenantId: string, supplierId: string, id: string, note?: string) =>
  setStatus(tenantId, id, { status: "rejected", note: note ?? null }, supplierId);
export const shipShopOrder = (tenantId: string, supplierId: string, id: string, trackingNumber: string, cargoProvider?: string) =>
  setStatus(tenantId, id, { status: "shipped", trackingNumber, cargoProvider: cargoProvider ?? null }, supplierId);
export const cancelSupplierOrder = (tenantId: string, id: string) =>
  setStatus(tenantId, id, { status: "cancelled" });

// Katalog (Platform) siparişleri — kaynak dükkân yok (supplier_id IS NULL); karşılayan tenant'ın kendisi.
async function setCatalogStatus(tenantId: string, id: string, patch: Record<string, unknown>): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const so = schema.supplierOrders;
    await tx.update(so).set({ ...patch, updatedAt: new Date() }).where(and(eq(so.id, id), isNull(so.supplierId)));
  });
}
export const tenantApproveCatalogOrder = (tenantId: string, id: string) =>
  setCatalogStatus(tenantId, id, { status: "approved" });
export const tenantShipCatalogOrder = (tenantId: string, id: string, trackingNumber: string, cargoProvider?: string, shippingCost?: number | null) =>
  setCatalogStatus(tenantId, id, { status: "shipped", trackingNumber, cargoProvider: cargoProvider ?? null, shippingCost: shippingCost != null ? String(shippingCost) : null });

/** Toplu durum geçişi. Yalnız tenant'ın (RLS) siparişleri; opsiyonel fromStatus koruması ile. Güncellenen satır sayısını döner. */
export async function bulkSetOrderStatus(tenantId: string, ids: string[], status: string, fromStatus?: string): Promise<number> {
  if (!ids.length) return 0;
  return withTenant(tenantId, async (tx) => {
    const so = schema.supplierOrders;
    const conds = [inArray(so.id, ids)];
    if (fromStatus) conds.push(eq(so.status, fromStatus));
    const rows = await tx.update(so).set({ status, updatedAt: new Date() }).where(and(...conds)).returning({ id: so.id });
    return rows.length;
  });
}
/** Kargolanan siparişleri "teslim edildi" yapar. */
export const bulkDeliverOrders = (tenantId: string, ids: string[]) => bulkSetOrderStatus(tenantId, ids, "delivered", "shipped");

/** Teslim edilen siparişlerin finansal özet satırları (kâr hesabı web katmanında MSC maliyetiyle yapılır). */
export interface DeliveredSummaryRow { mscId: string | null; unitPrice: string | null; quantity: number; shippingCost: string | null }
export async function listDeliveredOrdersForSummary(tenantId: string): Promise<DeliveredSummaryRow[]> {
  return withTenant(tenantId, async (tx) => {
    const so = schema.supplierOrders;
    const rows = await tx.select({ mscId: so.mscId, unitPrice: so.unitPrice, quantity: so.quantity, shippingCost: so.shippingCost })
      .from(so).where(eq(so.status, "delivered"));
    return rows as DeliveredSummaryRow[];
  });
}

// ————————————————————————— Keşfet siparişi (dükkânlar-arası) —————————————————————————

/** Keşfet siparişi. kind='shop' → kaynak dükkâna sipariş; kind='catalog' → tenant kendi ürününü karşılar (supplierId=null). */
export async function placeDiscoverOrder(
  tenantId: string, buyerSupplierId: string, kind: "shop" | "catalog", productId: string, quantity: number,
): Promise<{ ok: boolean; orderId?: string; sourceSupplierId?: string | null; productName?: string; quantity?: number; error?: string }> {
  const qty = Math.max(1, Math.round(quantity || 1));
  const orderNo = "KESFET-" + Date.now().toString(36).toUpperCase();

  if (kind === "catalog") {
    const prod = await getDiscoverCatalogForOrder(tenantId, productId);
    if (!prod) return { ok: false, error: "Ürün Keşfet'te bulunamadı." };
    if (qty > prod.stock) return { ok: false, error: `Yeterli stok yok (mevcut: ${prod.stock}).` };
    const r = await createSupplierOrder(tenantId, {
      supplierId: null, buyerSupplierId, mscId: prod.mscId, externalOrderNo: orderNo, customerName: "Keşfet siparişi (katalog)",
      productName: prod.name, barcode: prod.barcode, sku: prod.sku, quantity: qty, unitPrice: String(prod.price), fulfillmentMode: "pickup",
    });
    await decrementDiscoverListingStock(tenantId, productId, qty);
    return { ok: true, orderId: r.id, sourceSupplierId: null, productName: prod.name, quantity: qty };
  }

  const prod = await getDiscoverProductForOrder(tenantId, buyerSupplierId, productId);
  if (!prod) return { ok: false, error: "Ürün Keşfet'te bulunamadı." };
  if (qty > prod.stock) return { ok: false, error: `Yeterli stok yok (mevcut: ${prod.stock}).` };
  const mode = await withTenant(tenantId, async (tx) => {
    const [p] = await tx.select({ m: schema.supplierPortal.fulfillmentMode }).from(schema.supplierPortal)
      .where(eq(schema.supplierPortal.supplierId, prod.supplierId)).limit(1);
    return p?.m ?? "pickup";
  });
  const r = await createSupplierOrder(tenantId, {
    supplierId: prod.supplierId, buyerSupplierId, externalOrderNo: orderNo, customerName: "Keşfet siparişi",
    productName: prod.name, barcode: prod.barcode, sku: prod.sku, quantity: qty, unitPrice: String(prod.price), fulfillmentMode: mode,
  });
  return { ok: true, orderId: r.id, sourceSupplierId: prod.supplierId, productName: prod.name, quantity: qty };
}

/** Dükkânın Keşfet'ten yaptığı alımlar (buyer = ben). Kaynak dükkân gösterilmez ("Platform"). */
export async function listMyDiscoverPurchases(
  tenantId: string, buyerSupplierId: string, page: number, pageSize: number,
): Promise<{ rows: SupplierOrderRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const so = schema.supplierOrders;
    const where = eq(so.buyerSupplierId, buyerSupplierId);
    const [{ c }] = await tx.select({ c: sql<number>`count(*)::int` }).from(so).where(where);
    const rows = await tx.select().from(so).where(where).orderBy(desc(so.createdAt)).limit(pageSize).offset(page * pageSize);
    return { rows: rows as SupplierOrderRow[], total: c };
  });
}
