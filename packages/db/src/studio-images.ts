// Görsel Stüdyosu: ürün başına üretilen görsel geçmişi + hesap düzeyi stüdyo varsayılanları.
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface StudioImageRow {
  id: string; mscId: string; kind: string; sourceUrl: string | null; url: string;
  width: number | null; height: number | null; bytes: number | null; settings: Record<string, unknown>;
  provider: string | null; model: string | null; costUsd: string | null; appliedAt: string | null; createdAt: string;
}
const t = () => schema.mscStudioImages;
const view = (r: typeof schema.mscStudioImages.$inferSelect): StudioImageRow => ({
  id: r.id, mscId: r.mscId, kind: r.kind, sourceUrl: r.sourceUrl, url: r.url, width: r.width, height: r.height, bytes: r.bytes,
  settings: r.settings ?? {}, provider: r.provider, model: r.model, costUsd: r.costUsd,
  appliedAt: r.appliedAt ? r.appliedAt.toISOString() : null, createdAt: r.createdAt.toISOString(),
});

export async function insertStudioImage(tenantId: string, row: {
  mscId: string; kind?: string; sourceUrl?: string | null; url: string; width?: number; height?: number; bytes?: number;
  settings?: Record<string, unknown>; provider?: string | null; model?: string | null; costUsd?: number | null; applied?: boolean;
}): Promise<StudioImageRow> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.insert(t()).values({
      tenantId, mscId: row.mscId, kind: row.kind ?? "standard", sourceUrl: row.sourceUrl ?? null, url: row.url,
      width: row.width ?? null, height: row.height ?? null, bytes: row.bytes ?? null, settings: row.settings ?? {},
      provider: row.provider ?? null, model: row.model ?? null, costUsd: row.costUsd == null ? null : String(row.costUsd),
      appliedAt: row.applied ? new Date() : null,
    }).returning();
    return view(r);
  });
}

export async function listStudioImages(tenantId: string, mscId: string, limit = 60): Promise<StudioImageRow[]> {
  return withTenant(tenantId, async (tx) =>
    (await tx.select().from(t()).where(eq(t().mscId, mscId)).orderBy(desc(t().createdAt)).limit(Math.min(200, limit))).map(view));
}

export async function markStudioImagesApplied(tenantId: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await withTenant(tenantId, (tx) => tx.update(t()).set({ appliedAt: new Date() }).where(inArray(t().id, ids)));
}

export async function deleteStudioImage(tenantId: string, id: string): Promise<{ url: string } | null> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.delete(t()).where(and(eq(t().id, id))).returning({ url: t().url });
    return r ?? null;
  });
}

/** Hesap düzeyi stüdyo varsayılanları (ham jsonb — doğrulama uygulama katmanında). */
export async function getStudioDefaults(tenantId: string): Promise<Record<string, unknown>> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select({ v: schema.tenantAiSettings.imageStudio }).from(schema.tenantAiSettings).where(eq(schema.tenantAiSettings.tenantId, tenantId)).limit(1);
    return r?.v ?? {};
  });
}
export async function setStudioDefaults(tenantId: string, value: Record<string, unknown>): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const up = await tx.update(schema.tenantAiSettings).set({ imageStudio: value, updatedAt: new Date() }).where(eq(schema.tenantAiSettings.tenantId, tenantId)).returning({ id: schema.tenantAiSettings.tenantId });
    if (!up.length) await tx.insert(schema.tenantAiSettings).values({ tenantId, imageStudio: value });
  });
}

/** Orantılı mod için: kategorideki kartların en büyük ölçüsü (cm; en/boy/yükseklik). Yoksa 0. */
export async function categoryMaxDimension(tenantId: string, category: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards;
    const rows = await tx.select({ en: m.en, boy: m.boy, y: m.yukseklik }).from(m).where(and(eq(m.category, category))).limit(5000);
    return rows.reduce((mx, r) => Math.max(mx, Number(r.en) || 0, Number(r.boy) || 0, Number(r.y) || 0), 0);
  });
}

/** Kategori karşılaştırması: aynı kategoriden (kendisi hariç) görselli birkaç kart — önce yayında olanlar. */
export async function listCategoryPeers(tenantId: string, category: string, excludeId: string, limit = 4): Promise<{ id: string; name: string; image: string }[]> {
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards;
    const rows = await tx.select({ id: m.id, name: m.name, image: sql<string | null>`${m.images}->>0` }).from(m)
      .where(and(eq(m.category, category), sql`${m.id} <> ${excludeId}::uuid`, isNull(m.deletedAt), sql`jsonb_array_length(${m.images}) > 0`))
      .orderBy(desc(m.published), desc(m.updatedAt)).limit(Math.min(8, Math.max(1, limit)));
    return rows.filter((r) => r.image).map((r) => ({ id: r.id, name: r.name ?? "", image: r.image! }));
  });
}
