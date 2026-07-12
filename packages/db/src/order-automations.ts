// Sipariş Otomasyonları veri katmanı: tenant-bazlı CRUD + aktif kural listeleme.
// Kurallar yeni sipariş havuza düşünce (webhook + cron) değerlendirilir; motor web katmanında.
import { and, asc, eq, sql } from "drizzle-orm";
import { getDb, withTenant } from "./client";
import * as schema from "./schema";
import type { AutomationCondition, AutomationAction } from "./schema/order-automations";

export type { AutomationCondition, AutomationAction } from "./schema/order-automations";

export interface OrderAutomationRow {
  id: string;
  name: string;
  enabled: boolean;
  logic: "and" | "or";
  conditions: AutomationCondition[];
  actions: AutomationAction[];
  fireCount: number;
  lastFiredAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AutomationInput {
  name: string;
  enabled: boolean;
  logic: "and" | "or";
  conditions: AutomationCondition[];
  actions: AutomationAction[];
}

const a = schema.orderAutomations;

function toRow(r: typeof schema.orderAutomations.$inferSelect): OrderAutomationRow {
  return {
    id: r.id,
    name: r.name,
    enabled: r.enabled,
    logic: (r.logic === "or" ? "or" : "and"),
    conditions: Array.isArray(r.conditions) ? r.conditions : [],
    actions: Array.isArray(r.actions) ? r.actions : [],
    fireCount: r.fireCount,
    lastFiredAt: r.lastFiredAt,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

/** Tenant'ın tüm otomasyonları (yeni→eski). */
export async function listOrderAutomations(tenantId: string): Promise<OrderAutomationRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(a).where(eq(a.tenantId, tenantId)).orderBy(asc(a.createdAt));
    return rows.map(toRow);
  });
}

export async function getOrderAutomation(tenantId: string, id: string): Promise<OrderAutomationRow | null> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(a).where(and(eq(a.tenantId, tenantId), eq(a.id, id))).limit(1);
    return rows[0] ? toRow(rows[0]) : null;
  });
}

export async function createOrderAutomation(tenantId: string, input: AutomationInput): Promise<string> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.insert(a).values({
      tenantId,
      name: input.name,
      enabled: input.enabled,
      logic: input.logic,
      conditions: input.conditions,
      actions: input.actions,
    }).returning({ id: a.id });
    return row.id;
  });
}

export async function updateOrderAutomation(tenantId: string, id: string, input: AutomationInput): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(a).set({
      name: input.name,
      enabled: input.enabled,
      logic: input.logic,
      conditions: input.conditions,
      actions: input.actions,
      updatedAt: new Date(),
    }).where(and(eq(a.tenantId, tenantId), eq(a.id, id)));
  });
}

export async function setOrderAutomationEnabled(tenantId: string, id: string, enabled: boolean): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(a).set({ enabled, updatedAt: new Date() }).where(and(eq(a.tenantId, tenantId), eq(a.id, id)));
  });
}

export async function deleteOrderAutomation(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.delete(a).where(and(eq(a.tenantId, tenantId), eq(a.id, id)));
  });
}

/**
 * Aktif otomasyonlar — worker/weblik ingest içinde çağrılır (RLS'siz, tenant filtreli).
 * Motor bunları senkron anında değerlendirir.
 */
export async function listActiveAutomations(tenantId: string): Promise<OrderAutomationRow[]> {
  const db = getDb();
  const rows = await db.select().from(a)
    .where(and(eq(a.tenantId, tenantId), eq(a.enabled, true)))
    .orderBy(asc(a.createdAt));
  return rows.map(toRow);
}

/** Kural tetiklendiğinde sayaç + son tetik zamanı güncelle (best-effort, RLS'siz). */
export async function markAutomationFired(tenantId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = getDb();
  for (const id of ids) {
    await db.update(a)
      .set({ fireCount: sql`${a.fireCount} + 1`, lastFiredAt: new Date() })
      .where(and(eq(a.tenantId, tenantId), eq(a.id, id)));
  }
}
