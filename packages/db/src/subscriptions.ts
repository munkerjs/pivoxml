import { and, desc, eq } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";
import { getPackage } from "./packages";
import type { ModuleKey, LimitKey } from "./catalog";

export interface SubscriptionRow {
  id: string; tenantId: string; packageId: string;
  billingCycle: "monthly" | "yearly";
  status: "pending_payment" | "active" | "past_due" | "canceled" | "expired";
  priceUsd: string; priceTryLocked: string; fxRate: string; fxSource: string;
  currentPeriodStart: Date | null; currentPeriodEnd: Date | null;
  createdAt: Date; updatedAt: Date; canceledAt: Date | null;
}

export interface CreateSubscriptionInput {
  tenantId: string; packageId: string;
  billingCycle: "monthly" | "yearly";
  priceUsd: string; priceTryLocked: string; fxRate: string; fxSource: string;
}

export async function createPendingSubscription(input: CreateSubscriptionInput, db: Database = getDb()): Promise<SubscriptionRow> {
  const [row] = await db.insert(schema.subscriptions).values({
    tenantId: input.tenantId, packageId: input.packageId, billingCycle: input.billingCycle,
    status: "pending_payment", priceUsd: input.priceUsd, priceTryLocked: input.priceTryLocked,
    fxRate: input.fxRate, fxSource: input.fxSource,
  }).returning();
  return row as SubscriptionRow;
}

export async function activateSubscription(id: string, db: Database = getDb()): Promise<void> {
  const now = new Date();
  const sub = await db.query.subscriptions.findFirst({ where: eq(schema.subscriptions.id, id) });
  const end = new Date(now);
  if (sub?.billingCycle === "yearly") end.setFullYear(end.getFullYear() + 1);
  else end.setMonth(end.getMonth() + 1);
  await db.update(schema.subscriptions).set({
    status: "active", currentPeriodStart: now, currentPeriodEnd: end, updatedAt: now,
  }).where(eq(schema.subscriptions.id, id));
}

export async function getActiveSubscription(tenantId: string, db: Database = getDb()): Promise<SubscriptionRow | undefined> {
  const row = await db.query.subscriptions.findFirst({
    where: and(eq(schema.subscriptions.tenantId, tenantId), eq(schema.subscriptions.status, "active")),
    orderBy: desc(schema.subscriptions.createdAt),
  });
  return row as SubscriptionRow | undefined;
}

export async function getLatestSubscription(tenantId: string, db: Database = getDb()): Promise<SubscriptionRow | undefined> {
  const row = await db.query.subscriptions.findFirst({
    where: eq(schema.subscriptions.tenantId, tenantId),
    orderBy: desc(schema.subscriptions.createdAt),
  });
  return row as SubscriptionRow | undefined;
}

/** Tenant'ın aktif abonelik paketi verilen modülü/özelliği içeriyor mu. */
export async function tenantHasModule(tenantId: string, moduleKey: ModuleKey, db: Database = getDb()): Promise<boolean> {
  const sub = await getActiveSubscription(tenantId, db);
  if (!sub) return false;
  const pkg = await getPackage(sub.packageId, db);
  return !!pkg?.modules.includes(moduleKey);
}

/** Üyelik-bazlı özellik: Tedarikçi/Dükkân Portalı erişimi. Pakete DEĞİL, müşteriye özel açılır (tenants sütunları). */
export async function getTenantPortalAccess(tenantId: string, db: Database = getDb()): Promise<{ enabled: boolean; shopLimit: number | null }> {
  const [row] = await db.select({ enabled: schema.tenants.supplierPortalEnabled, shopLimit: schema.tenants.supplierShopLimit })
    .from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
  return { enabled: !!row?.enabled, shopLimit: row?.shopLimit ?? null };
}
/** Admin: müşteriye Dükkân Portalı üyeliğini açar/kapatır + dükkân limitini ayarlar. */
export async function setTenantPortalAccess(tenantId: string, enabled: boolean, shopLimit: number | null, db: Database = getDb()): Promise<void> {
  await db.update(schema.tenants).set({ supplierPortalEnabled: enabled, supplierShopLimit: shopLimit, updatedAt: new Date() })
    .where(eq(schema.tenants.id, tenantId));
}

/** Aktif paketteki sayısal limit. Tanımsız/null → sınırsız (null döner). */
export async function getTenantLimit(tenantId: string, limitKey: LimitKey, db: Database = getDb()): Promise<number | null> {
  const sub = await getActiveSubscription(tenantId, db);
  if (!sub) return null;
  const pkg = await getPackage(sub.packageId, db);
  const v = pkg?.limits?.[limitKey];
  return typeof v === "number" ? v : null;
}
