// Banner Yönetimi: site bazlı şablonlar (tasarım dili) + şablondan üretilen banner galerisi.
import { and, desc, eq, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface BannerTemplateRow {
  id: string; channelId: string | null; channelName: string | null; name: string; width: number; height: number;
  settings: Record<string, unknown>; bannerCount: number; lastBannerUrl: string | null; createdAt: string; updatedAt: string;
}
export interface BannerRow {
  id: string; templateId: string; mscIds: string[]; copy: Record<string, unknown>; direction: string | null; prompt: string | null;
  url: string; width: number | null; height: number | null; model: string | null; costUsd: string | null; createdAt: string;
}

const bt = () => schema.bannerTemplates;
const bn = () => schema.banners;
const bannerView = (r: typeof schema.banners.$inferSelect): BannerRow => ({
  id: r.id, templateId: r.templateId, mscIds: r.mscIds ?? [], copy: r.copy ?? {}, direction: r.direction, prompt: r.prompt,
  url: r.url, width: r.width, height: r.height, model: r.model, costUsd: r.costUsd, createdAt: r.createdAt.toISOString(),
});

export async function listBannerTemplates(tenantId: string): Promise<BannerTemplateRow[]> {
  return withTenant(tenantId, async (tx) => {
    const t = bt(), ch = schema.channels;
    const rows = await tx.select({
      id: t.id, channelId: t.channelId, channelName: ch.name, name: t.name, width: t.width, height: t.height, settings: t.settings,
      createdAt: t.createdAt, updatedAt: t.updatedAt,
      bannerCount: sql<number>`(select count(*)::int from banners b where b.template_id = ${t.id})`,
      lastBannerUrl: sql<string | null>`(select b.url from banners b where b.template_id = ${t.id} order by b.created_at desc limit 1)`,
    }).from(t).leftJoin(ch, eq(ch.id, t.channelId)).orderBy(desc(t.updatedAt));
    return rows.map((r) => ({ ...r, settings: r.settings ?? {}, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() }));
  });
}

export async function getBannerTemplate(tenantId: string, id: string): Promise<BannerTemplateRow | null> {
  return (await listBannerTemplates(tenantId)).find((t) => t.id === id) ?? null;
}

export async function createBannerTemplate(tenantId: string, v: { name: string; channelId: string | null; width: number; height: number; settings?: Record<string, unknown> }): Promise<string> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.insert(bt()).values({ tenantId, name: v.name, channelId: v.channelId, width: v.width, height: v.height, settings: v.settings ?? {} }).returning({ id: bt().id });
    return r.id;
  });
}

export async function updateBannerTemplate(tenantId: string, id: string, patch: { name?: string; channelId?: string | null; width?: number; height?: number; settings?: Record<string, unknown> }): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    const r = await tx.update(bt()).set({ ...patch, updatedAt: new Date() }).where(eq(bt().id, id)).returning({ id: bt().id });
    return r.length > 0;
  });
}

export async function deleteBannerTemplate(tenantId: string, id: string): Promise<boolean> {
  return withTenant(tenantId, async (tx) => (await tx.delete(bt()).where(eq(bt().id, id)).returning({ id: bt().id })).length > 0);
}

export async function insertBanner(tenantId: string, v: { templateId: string; mscIds: string[]; copy: Record<string, unknown>; direction?: string | null; prompt?: string | null; url: string; width: number; height: number; model: string; costUsd: number }): Promise<BannerRow> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.insert(bn()).values({ tenantId, templateId: v.templateId, mscIds: v.mscIds, copy: v.copy, direction: v.direction ?? null, prompt: v.prompt ?? null,
      url: v.url, width: v.width, height: v.height, model: v.model, costUsd: String(v.costUsd) }).returning();
    await tx.update(bt()).set({ updatedAt: new Date() }).where(eq(bt().id, v.templateId));
    return bannerView(r);
  });
}

export async function listBanners(tenantId: string, templateId: string, limit = 120): Promise<BannerRow[]> {
  return withTenant(tenantId, async (tx) => (await tx.select().from(bn()).where(eq(bn().templateId, templateId)).orderBy(desc(bn().createdAt)).limit(limit)).map(bannerView));
}

export async function deleteBanner(tenantId: string, templateId: string, id: string): Promise<boolean> {
  return withTenant(tenantId, async (tx) => (await tx.delete(bn()).where(and(eq(bn().id, id), eq(bn().templateId, templateId))).returning({ id: bn().id })).length > 0);
}
