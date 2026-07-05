import { and, eq, desc } from "drizzle-orm";
import { withTenant, getDb } from "./client";
import * as schema from "./schema";

export type BlogPlanRow = typeof schema.blogPlans.$inferSelect;
export type BlogPlanInput = Partial<Omit<typeof schema.blogPlans.$inferInsert, "id" | "tenantId" | "channelId">>;

/** Başlığı dedup için normalize eder: küçük harf, noktalama yok, tek boşluk. */
export function normalizeBlogTitle(s: string): string {
  return (s || "")
    .toLocaleLowerCase("tr")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ————————————————————————————————— Planlar —————————————————————————————————
export async function listBlogPlans(tenantId: string, channelId: string): Promise<BlogPlanRow[]> {
  return withTenant(tenantId, (tx) => tx.select().from(schema.blogPlans).where(eq(schema.blogPlans.channelId, channelId)).orderBy(desc(schema.blogPlans.createdAt)));
}
export async function getBlogPlan(tenantId: string, id: string): Promise<BlogPlanRow | null> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select().from(schema.blogPlans).where(eq(schema.blogPlans.id, id)).limit(1);
    return r ?? null;
  });
}
export async function createBlogPlan(tenantId: string, channelId: string, input: BlogPlanInput & { name: string }): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.insert(schema.blogPlans).values({ tenantId, channelId, ...input } as typeof schema.blogPlans.$inferInsert).returning({ id: schema.blogPlans.id });
    return { id: r.id };
  });
}
export async function updateBlogPlan(tenantId: string, id: string, patch: BlogPlanInput): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.blogPlans).set({ ...patch, updatedAt: new Date() }).where(eq(schema.blogPlans.id, id)));
}
export async function deleteBlogPlan(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.blogPlans).where(eq(schema.blogPlans.id, id)));
}
/** Plan çalıştıktan sonra son çalışma zamanı + hata durumunu günceller. */
export async function setBlogPlanRun(tenantId: string, id: string, lastError: string | null): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.blogPlans).set({ lastRunAt: new Date(), lastError, updatedAt: new Date() }).where(eq(schema.blogPlans.id, id)));
}

/** Worker zamanlayıcısı için: tüm tenant'larda aktif-zamanlı planlar (RLS'siz — global). */
export async function listScheduledBlogPlans(): Promise<{ id: string; tenantId: string; cron: string; lastRunAt: Date | null }[]> {
  return getDb().select({ id: schema.blogPlans.id, tenantId: schema.blogPlans.tenantId, cron: schema.blogPlans.cron, lastRunAt: schema.blogPlans.lastRunAt })
    .from(schema.blogPlans).where(eq(schema.blogPlans.scheduleActive, true));
}

export interface BlogPlanAdminRow {
  id: string; tenantName: string | null; name: string; topic: string; cron: string;
  scheduleActive: boolean; targetStatus: string; lastRunAt: Date | null; lastError: string | null;
}
/** Admin: tüm içerik planları (cross-tenant; mobese içerik planı panosu). */
export async function listBlogPlansAdmin(limit = 200): Promise<BlogPlanAdminRow[]> {
  const rows = await getDb().select({
    id: schema.blogPlans.id, tenantName: schema.tenants.name, name: schema.blogPlans.name, topic: schema.blogPlans.topic,
    cron: schema.blogPlans.cron, scheduleActive: schema.blogPlans.scheduleActive, targetStatus: schema.blogPlans.targetStatus,
    lastRunAt: schema.blogPlans.lastRunAt, lastError: schema.blogPlans.lastError,
  }).from(schema.blogPlans)
    .leftJoin(schema.tenants, eq(schema.tenants.id, schema.blogPlans.tenantId))
    .orderBy(desc(schema.blogPlans.scheduleActive), desc(schema.blogPlans.updatedAt)).limit(limit);
  return rows as BlogPlanAdminRow[];
}

// ————————————————————————————————— Dedup log —————————————————————————————————
/** Kanaldaki daha önce üretilmiş başlıklar (normalize). Dedup + "şunları tekrarlama" bağlamı için. */
export async function listGeneratedTitles(tenantId: string, channelId: string, limit = 200): Promise<{ title: string; titleNorm: string }[]> {
  return withTenant(tenantId, (tx) => tx.select({ title: schema.blogGeneratedPosts.title, titleNorm: schema.blogGeneratedPosts.titleNorm })
    .from(schema.blogGeneratedPosts).where(eq(schema.blogGeneratedPosts.channelId, channelId)).orderBy(desc(schema.blogGeneratedPosts.createdAt)).limit(limit));
}
export async function isGeneratedTitleUsed(tenantId: string, channelId: string, title: string): Promise<boolean> {
  const norm = normalizeBlogTitle(title);
  if (!norm) return false;
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select({ id: schema.blogGeneratedPosts.id }).from(schema.blogGeneratedPosts)
      .where(and(eq(schema.blogGeneratedPosts.channelId, channelId), eq(schema.blogGeneratedPosts.titleNorm, norm))).limit(1);
    return !!r;
  });
}
export async function logGeneratedPost(tenantId: string, channelId: string, data: { planId?: string | null; title: string; topic?: string; wpPostId?: number | null }): Promise<void> {
  await withTenant(tenantId, (tx) => tx.insert(schema.blogGeneratedPosts).values({
    tenantId, channelId, planId: data.planId ?? null, title: data.title, titleNorm: normalizeBlogTitle(data.title), topic: data.topic ?? "", wpPostId: data.wpPostId ?? null,
  }));
}
