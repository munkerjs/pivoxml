import { and, asc, desc, eq, gte, lt } from "drizzle-orm";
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

export async function purgeFeedRunsOlderThan(tenantId: string, days = 14): Promise<void> {
  const cutoff = new Date(Date.now() - days * 86400000);
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.feedRuns).where(lt(schema.feedRuns.startedAt, cutoff)); // events cascade
  });
}
