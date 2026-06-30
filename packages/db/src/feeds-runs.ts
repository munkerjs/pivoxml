import { and, asc, count, desc, eq, gte, ilike, lt, or } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type RunTrigger = "manual" | "scheduled";
export type RunStatus = "running" | "success" | "error";
export type RunEventType =
  | "skipped_no_match" | "skipped_rule" | "skipped_no_value"
  | "mapping_failed" | "http_error" | "parse_error" | "error";

export interface FeedRunRow {
  id: string; tenantId: string; feedId: string; trigger: RunTrigger; status: RunStatus;
  startedAt: Date; finishedAt: Date | null; readCount: number; insertedCount: number;
  updatedCount: number; skippedCount: number; errorCount: number; errorMessage: string | null;
  processedCount: number; totalBytes: number; lastRef: string | null;
}
export interface FeedRunEventRow {
  id: string; tenantId: string; runId: string; feedId: string; level: "warn" | "error";
  type: RunEventType; productRef: string | null;
  productName: string | null; productSku: string | null; productPrice: string | null; productStock: string | null;
  message: string; createdAt: Date;
}
export interface FinishRunPatch {
  status: RunStatus; readCount: number; insertedCount: number; updatedCount: number;
  skippedCount: number; errorCount: number; errorMessage?: string | null;
}

export async function createFeedRun(tenantId: string, feedId: string, trigger: RunTrigger): Promise<string> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.insert(schema.feedRuns).values({ tenantId, feedId, trigger }).returning({ id: schema.feedRuns.id });
    return row.id;
  });
}

export async function finishFeedRun(tenantId: string, runId: string, patch: FinishRunPatch): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.feedRuns).set({ ...patch, finishedAt: new Date() }).where(eq(schema.feedRuns.id, runId));
  });
}

export async function addFeedRunEvent(tenantId: string, e: {
  runId: string; feedId: string; level: "warn" | "error"; type: RunEventType; productRef?: string | null;
  productName?: string | null; productSku?: string | null; productPrice?: string | null; productStock?: string | null;
  message?: string;
}): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.insert(schema.feedRunEvents).values({
      tenantId, runId: e.runId, feedId: e.feedId, level: e.level, type: e.type,
      productRef: e.productRef ?? null, productName: e.productName ?? null, productSku: e.productSku ?? null,
      productPrice: e.productPrice ?? null, productStock: e.productStock ?? null, message: e.message ?? "",
    });
  });
}

export async function listFeedRuns(tenantId: string, feedId: string, days = 14): Promise<FeedRunRow[]> {
  const since = new Date(Date.now() - days * 86400000);
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.feedRuns)
      .where(and(eq(schema.feedRuns.feedId, feedId), gte(schema.feedRuns.startedAt, since)))
      .orderBy(desc(schema.feedRuns.startedAt));
    return rows as FeedRunRow[];
  });
}

export async function listFeedRunEvents(tenantId: string, runId: string): Promise<FeedRunEventRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.feedRunEvents)
      .where(eq(schema.feedRunEvents.runId, runId))
      .orderBy(asc(schema.feedRunEvents.createdAt));
    return rows as FeedRunEventRow[];
  });
}

export async function updateFeedRunProgress(tenantId: string, runId: string, p: { processedCount: number; totalBytes: number; lastRef: string }): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.feedRuns).set({ processedCount: p.processedCount, totalBytes: p.totalBytes, lastRef: p.lastRef }).where(eq(schema.feedRuns.id, runId));
  });
}

export async function getLatestFeedRun(tenantId: string, feedId: string): Promise<FeedRunRow | null> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.feedRuns).where(eq(schema.feedRuns.feedId, feedId)).orderBy(desc(schema.feedRuns.startedAt)).limit(1);
    return (rows[0] as FeedRunRow) ?? null;
  });
}

export interface RunEventsPageQuery { pageIndex: number; pageSize: number; search?: string }
export async function listFeedRunEventsPage(tenantId: string, runId: string, q: RunEventsPageQuery): Promise<{ rows: FeedRunEventRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const e = schema.feedRunEvents;
    const conds = [eq(e.runId, runId)];
    if (q.search) {
      const s = `%${q.search}%`;
      conds.push(or(ilike(e.productName, s), ilike(e.productSku, s), ilike(e.productRef, s))!);
    }
    const where = and(...conds);
    const [{ value: total }] = await tx.select({ value: count() }).from(e).where(where);
    const rows = await tx.select().from(e).where(where).orderBy(asc(e.createdAt)).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as FeedRunEventRow[], total };
  });
}

export async function purgeFeedRunsOlderThan(tenantId: string, days = 14): Promise<void> {
  const cutoff = new Date(Date.now() - days * 86400000);
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.feedRuns).where(lt(schema.feedRuns.startedAt, cutoff)); // events cascade
  });
}
