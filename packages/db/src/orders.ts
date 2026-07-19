import { count, desc, eq } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";

export interface OrderRow {
  id: string; tenantId: string; userId: string; subscriptionId: string | null;
  provider: "sandbox" | "iyzico" | "paytr";
  amountUsd: string; amountTry: string; fxRate: string;
  status: "initiated" | "pending" | "success" | "failed" | "refunded";
  providerRef: string | null; errorCode: string | null; errorMessage: string | null;
  raw: unknown; createdAt: Date; updatedAt: Date;
}

export interface CreateOrderInput {
  tenantId: string; userId: string; subscriptionId?: string | null;
  provider: "sandbox" | "iyzico" | "paytr";
  amountUsd: string; amountTry: string; fxRate: string;
  /** Sipariş amacı meta'sı (örn. {type:"upgrade", subscriptionId, newPackageId}) — finalize bunu okur. */
  raw?: unknown;
}

export async function createOrder(input: CreateOrderInput, db: Database = getDb()): Promise<OrderRow> {
  const [row] = await db.insert(schema.paymentOrders).values({
    tenantId: input.tenantId, userId: input.userId, subscriptionId: input.subscriptionId ?? null,
    provider: input.provider, amountUsd: input.amountUsd, amountTry: input.amountTry, fxRate: input.fxRate,
    status: "initiated", raw: input.raw ?? null,
  }).returning();
  return row as OrderRow;
}

export async function getOrder(id: string, db: Database = getDb()): Promise<OrderRow | undefined> {
  const row = await db.query.paymentOrders.findFirst({ where: eq(schema.paymentOrders.id, id) });
  return row as OrderRow | undefined;
}

export async function updateOrderStatus(id: string, patch: {
  status: OrderRow["status"]; providerRef?: string; errorCode?: string; errorMessage?: string; raw?: unknown;
}, db: Database = getDb()): Promise<void> {
  // raw'ı YALNIZ patch'te verildiğinde güncelle: verilmediğinde null'a çekmek, upgrade sipariş
  // meta'sını (type/subscriptionId/newPackageId) siliyordu → başarısız denemeden sonra yeniden
  // ödenen yükseltmede paket değişmiyordu (para çekilir, paket eski kalır). "raw" in patch ile korunur.
  const set: Record<string, unknown> = {
    status: patch.status,
    providerRef: patch.providerRef ?? null,
    errorCode: patch.errorCode ?? null,
    errorMessage: patch.errorMessage ?? null,
    updatedAt: new Date(),
  };
  if ("raw" in patch) set.raw = patch.raw;
  await db.update(schema.paymentOrders).set(set).where(eq(schema.paymentOrders.id, id));
}

/** Tenant'ın kendi ödemeleri (Satın Alımlar) — paket adıyla. */
export interface TenantOrderRow extends OrderRow { packageName: string | null; billingCycle: string | null }
export async function listOrdersForTenant(tenantId: string, db: Database = getDb()): Promise<TenantOrderRow[]> {
  const rows = await db.select({
    o: schema.paymentOrders,
    packageName: schema.packages.name,
    billingCycle: schema.subscriptions.billingCycle,
  }).from(schema.paymentOrders)
    .leftJoin(schema.subscriptions, eq(schema.subscriptions.id, schema.paymentOrders.subscriptionId))
    .leftJoin(schema.packages, eq(schema.packages.id, schema.subscriptions.packageId))
    .where(eq(schema.paymentOrders.tenantId, tenantId))
    .orderBy(desc(schema.paymentOrders.createdAt)).limit(200);
  return rows.map((r) => ({ ...(r.o as OrderRow), packageName: r.packageName ?? null, billingCycle: r.billingCycle ?? null }));
}

export interface OrdersPageQuery { pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean }; search?: string }

export async function listOrdersPage(q: OrdersPageQuery, db: Database = getDb()): Promise<{ rows: OrderRow[]; total: number }> {
  const [{ value: total }] = await db.select({ value: count() }).from(schema.paymentOrders);
  const rows = await db.select().from(schema.paymentOrders)
    .orderBy(desc(schema.paymentOrders.createdAt))
    .limit(q.pageSize).offset(q.pageIndex * q.pageSize);
  return { rows: rows as OrderRow[], total };
}
