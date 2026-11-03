// AI ürün videosu işleri (0191, RLS). Akış: senaryo (status script) → kuyruk (queued) → worker (rendering) → done | failed.
// Senaryo/ayar yalnız render sürmüyorken değişir; render başlatmak CAS'lıdır (aynı iş iki kez kuyruğa girmez).
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import type { ProductVideoOptions, ProductVideoOutput, ProductVideoProgress, ProductVideoScript, ProductVideoStatus } from "./schema";

export interface ProductVideoJobRow {
  id: string; mscId: string; status: ProductVideoStatus;
  options: ProductVideoOptions; script: ProductVideoScript; progress: ProductVideoProgress; notes: string[];
  costUsd: number; output: ProductVideoOutput | null; error: string | null; cache: Record<string, string>;
  createdAt: Date; updatedAt: Date;
}

const j = schema.productVideoJobs;
const toRow = (r: typeof j.$inferSelect): ProductVideoJobRow => ({
  id: r.id, mscId: r.mscId, status: r.status, options: r.options, script: r.script, progress: r.progress ?? {}, notes: r.notes ?? [],
  costUsd: Number(r.costUsd) || 0, output: r.output ?? null, error: r.error, cache: r.cache ?? {}, createdAt: r.createdAt, updatedAt: r.updatedAt,
});
/** Düzenlenebilir durumlar (render sürmüyor). */
const EDITABLE: ProductVideoStatus[] = ["script", "done", "failed", "cancelled"];

export async function createProductVideoJob(tenantId: string, input: { mscId: string; options: ProductVideoOptions; script: ProductVideoScript; createdBy?: string | null }): Promise<ProductVideoJobRow> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.insert(j).values({ tenantId, mscId: input.mscId, options: input.options, script: input.script, createdBy: input.createdBy ?? null }).returning();
    return toRow(r);
  });
}

export async function getProductVideoJob(tenantId: string, id: string): Promise<ProductVideoJobRow | null> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select().from(j).where(eq(j.id, id)).limit(1);
    return r ? toRow(r) : null;
  });
}

export async function listProductVideoJobs(tenantId: string, mscId: string, limit = 20): Promise<ProductVideoJobRow[]> {
  return withTenant(tenantId, async (tx) => (await tx.select().from(j).where(eq(j.mscId, mscId)).orderBy(desc(j.createdAt)).limit(limit)).map(toRow));
}

/** Senaryo + ayar kaydı (render sürerken reddedilir). */
export async function saveProductVideoScript(tenantId: string, id: string, patch: { script: ProductVideoScript; options: ProductVideoOptions }): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    const r = await tx.update(j).set({ script: patch.script, options: patch.options, updatedAt: new Date() })
      .where(and(eq(j.id, id), inArray(j.status, EDITABLE))).returning({ id: j.id });
    return r.length > 0;
  });
}

/** Render'ı kuyruğa al (CAS: yalnız düzenlenebilir durumdan). Önceki hata/ilerleme temizlenir; çıktı yeni render bitince değişir. */
export async function queueProductVideoJob(tenantId: string, id: string): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    const r = await tx.update(j).set({ status: "queued", error: null, progress: { stage: "queued" }, notes: [], updatedAt: new Date() })
      .where(and(eq(j.id, id), inArray(j.status, EDITABLE))).returning({ id: j.id });
    return r.length > 0;
  });
}

/** Worker işi devraldı (queued → rendering). Yeniden başlatmada (deploy sonrası) rendering de kabul edilir. */
export async function startProductVideoJob(tenantId: string, id: string): Promise<ProductVideoJobRow | null> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.update(j).set({ status: "rendering", updatedAt: new Date() })
      .where(and(eq(j.id, id), inArray(j.status, ["queued", "rendering"]))).returning();
    return r ? toRow(r) : null;
  });
}

export async function setProductVideoProgress(tenantId: string, id: string, progress: ProductVideoProgress, extra?: { costUsd?: number; notes?: string[]; cache?: Record<string, string> }): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(j).set({
      progress, updatedAt: new Date(),
      ...(extra?.cache ? { cache: extra.cache } : {}),
      ...(extra?.costUsd !== undefined ? { costUsd: extra.costUsd.toFixed(4) } : {}),
      ...(extra?.notes ? { notes: extra.notes.slice(0, 40) } : {}),
    }).where(and(eq(j.id, id), eq(j.status, "rendering")));
  });
}

export async function finishProductVideoJob(tenantId: string, id: string, r: { output: ProductVideoOutput; costUsd: number; notes: string[] }): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(j).set({ status: "done", output: r.output, costUsd: r.costUsd.toFixed(4), notes: r.notes.slice(0, 40), progress: { stage: "done" }, error: null, updatedAt: new Date() })
      .where(and(eq(j.id, id), eq(j.status, "rendering")));
  });
}

export async function failProductVideoJob(tenantId: string, id: string, error: string, r?: { costUsd?: number; notes?: string[]; cancelled?: boolean }): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(j).set({
      status: r?.cancelled ? "cancelled" : "failed", error: error.slice(0, 1000), progress: {}, updatedAt: new Date(),
      ...(r?.costUsd !== undefined ? { costUsd: r.costUsd.toFixed(4) } : {}),
      ...(r?.notes ? { notes: r.notes.slice(0, 40) } : {}),
    }).where(and(eq(j.id, id), inArray(j.status, ["queued", "rendering"])));
  });
}

/** Kuyruktaki/süren işi iptal işaretle (worker sahne aralarında denetler). */
export async function cancelProductVideoJob(tenantId: string, id: string): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    const r = await tx.update(j).set({ status: "cancelled", error: "İptal edildi.", progress: {}, updatedAt: new Date() })
      .where(and(eq(j.id, id), inArray(j.status, ["queued", "rendering"]))).returning({ id: j.id });
    return r.length > 0;
  });
}

export async function deleteProductVideoJob(tenantId: string, id: string): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    const r = await tx.delete(j).where(and(eq(j.id, id), inArray(j.status, EDITABLE))).returning({ id: j.id });
    return r.length > 0;
  });
}

/** Bu ay video üretiminde harcanan (gerçek) tutar — panel özeti için. */
export async function productVideoSpendThisMonth(tenantId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select({ s: sql<string>`coalesce(sum(${j.costUsd}), 0)` }).from(j)
      .where(sql`${j.createdAt} >= date_trunc('month', now() at time zone 'Europe/Istanbul') at time zone 'Europe/Istanbul'`);
    return Number(r?.s ?? 0);
  });
}
