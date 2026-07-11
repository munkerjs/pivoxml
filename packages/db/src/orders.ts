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
}

export async function createOrder(input: CreateOrderInput, db: Database = getDb()): Promise<OrderRow> {
  const [row] = await db.insert(schema.paymentOrders).values({
    tenantId: input.tenantId, userId: input.userId, subscriptionId: input.subscriptionId ?? null,
    provider: input.provider, amountUsd: input.amountUsd, amountTry: input.amountTry, fxRate: input.fxRate,
    status: "initiated",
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
  await db.update(schema.paymentOrders).set({
    status: patch.status,
    providerRef: patch.providerRef ?? null,
    errorCode: patch.errorCode ?? null,
    errorMessage: patch.errorMessage ?? null,
    raw: patch.raw ?? null,
    updatedAt: new Date(),
  }).where(eq(schema.paymentOrders.id, id));
}

export interface OrdersPageQuery { pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean }; search?: string }

export async function listOrdersPage(q: OrdersPageQuery, db: Database = getDb()): Promise<{ rows: OrderRow[]; total: number }> {
  const [{ value: total }] = await db.select({ value: count() }).from(schema.paymentOrders);
  const rows = await db.select().from(schema.paymentOrders)
    .orderBy(desc(schema.paymentOrders.createdAt))
    .limit(q.pageSize).offset(q.pageIndex * q.pageSize);
  return { rows: rows as OrderRow[], total };
}
