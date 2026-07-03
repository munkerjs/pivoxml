import { and, eq, desc, inArray } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type ScrapeEventRow = typeof schema.scrapeEvents.$inferSelect;
export type ScrapeEventKind = ScrapeEventRow["kind"];

export interface ScrapeEventInput {
  targetId: string;
  linkId?: string | null;
  mscId?: string | null;
  kind: ScrapeEventKind;
  message?: string;
  oldValue?: number | null;
  newValue?: number | null;
}

/** Bir scraper olayını (hata / fiyat değişimi / repricing / özet) kaydeder. */
export async function logScrapeEvent(tenantId: string, e: ScrapeEventInput): Promise<void> {
  await withTenant(tenantId, (tx) => tx.insert(schema.scrapeEvents).values({
    tenantId, targetId: e.targetId, linkId: e.linkId ?? null, mscId: e.mscId ?? null,
    kind: e.kind, message: e.message ?? "",
    oldValue: e.oldValue != null ? String(e.oldValue) : null,
    newValue: e.newValue != null ? String(e.newValue) : null,
  }));
}

/** Seçili olay kayıtlarını siler (toplu). */
export async function deleteScrapeEvents(tenantId: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await withTenant(tenantId, (tx) => tx.delete(schema.scrapeEvents).where(and(eq(schema.scrapeEvents.tenantId, tenantId), inArray(schema.scrapeEvents.id, ids))));
}
/** Tüm olayları (veya bir target'ınkileri) temizler. */
export async function clearScrapeEvents(tenantId: string, targetId?: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.scrapeEvents).where(targetId ? and(eq(schema.scrapeEvents.tenantId, tenantId), eq(schema.scrapeEvents.targetId, targetId)) : eq(schema.scrapeEvents.tenantId, tenantId)));
}

/** Olay geçmişini yeniden-eskiye döner; targetId verilirse o hedefe daraltır. */
export async function listScrapeEvents(tenantId: string, opts?: { targetId?: string; limit?: number }): Promise<ScrapeEventRow[]> {
  const limit = opts?.limit ?? 50;
  return withTenant(tenantId, (tx) => tx.select().from(schema.scrapeEvents)
    .where(opts?.targetId ? and(eq(schema.scrapeEvents.tenantId, tenantId), eq(schema.scrapeEvents.targetId, opts.targetId)) : eq(schema.scrapeEvents.tenantId, tenantId))
    .orderBy(desc(schema.scrapeEvents.createdAt)).limit(limit));
}
