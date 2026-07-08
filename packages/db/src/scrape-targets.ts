import { and, eq, asc } from "drizzle-orm";
import { withTenant, getDb } from "./client";
import * as schema from "./schema";

export type ScrapeTargetRow = typeof schema.scrapeTargets.$inferSelect;
export type ScrapeTargetInput = Partial<Omit<typeof schema.scrapeTargets.$inferInsert, "id" | "tenantId">>;

export async function listScrapeTargets(tenantId: string): Promise<ScrapeTargetRow[]> {
  return withTenant(tenantId, (tx) => tx.select().from(schema.scrapeTargets).where(eq(schema.scrapeTargets.tenantId, tenantId)).orderBy(asc(schema.scrapeTargets.name)));
}
export async function getScrapeTarget(tenantId: string, id: string): Promise<ScrapeTargetRow | null> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select().from(schema.scrapeTargets).where(eq(schema.scrapeTargets.id, id)).limit(1);
    return r ?? null;
  });
}
export async function createScrapeTarget(tenantId: string, input: ScrapeTargetInput & { name: string }): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.insert(schema.scrapeTargets).values({ tenantId, ...input } as typeof schema.scrapeTargets.$inferInsert).returning({ id: schema.scrapeTargets.id });
    return { id: r.id };
  });
}
export async function updateScrapeTarget(tenantId: string, id: string, patch: ScrapeTargetInput): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.scrapeTargets).set({ ...patch, updatedAt: new Date() }).where(eq(schema.scrapeTargets.id, id)));
}
export async function deleteScrapeTarget(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.scrapeTargets).where(eq(schema.scrapeTargets.id, id)));
}
export async function setTargetHealth(tenantId: string, id: string, health: "ok" | "failing"): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.scrapeTargets).set({ health, lastRunAt: new Date(), updatedAt: new Date() }).where(eq(schema.scrapeTargets.id, id)));
}
/** Zamanlayıcı enqueue anında son-çalışma damgası — aynı cron slot'unda mükerrer kuyruğa girmeyi önler
 *  (iş bitene kadar 60sn'lik tick'ler tekrar tetiklemesin). tenantId'siz: worker global sorgudan çağırır. */
export async function setScrapeTargetLastRun(id: string, at: Date): Promise<void> {
  await getDb().update(schema.scrapeTargets).set({ lastRunAt: at }).where(eq(schema.scrapeTargets.id, id));
}
export async function listScheduledTargets(): Promise<{ id: string; tenantId: string; cron: string; lastRunAt: Date | null }[]> {
  const rows = await getDb().select({ id: schema.scrapeTargets.id, tenantId: schema.scrapeTargets.tenantId, cron: schema.scrapeTargets.cron, lastRunAt: schema.scrapeTargets.lastRunAt })
    .from(schema.scrapeTargets).where(and(eq(schema.scrapeTargets.active, true), eq(schema.scrapeTargets.scheduleActive, true)));
  return rows;
}
