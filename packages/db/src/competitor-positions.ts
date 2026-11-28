// Rakip platformları (Akakçe) ve "rakip öne geçti" konum takibi (0200).
import { and, eq, inArray, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type CompetitorPositionRow = typeof schema.competitorPositions.$inferSelect;
export type PlatformOffer = NonNullable<typeof schema.competitorLinks.$inferSelect["offers"]>[number];

/** Platform okumasının ek alanları (recordObservation'dan SONRA çağrılır; last_price orada = en ucuz rakip). */
export async function recordPlatformSnapshot(tenantId: string, linkId: string, s: {
  offers: PlatformOffer[]; ourRank: number | null; sellerCount: number; ourPlatformPrice: number | null; leaderName: string | null;
}): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.competitorLinks).set({
    offers: s.offers.slice(0, 60), ourRank: s.ourRank, sellerCount: s.sellerCount,
    ourPlatformPrice: s.ourPlatformPrice != null ? String(s.ourPlatformPrice) : null, leaderName: s.leaderName,
  }).where(eq(schema.competitorLinks.id, linkId)));
}

/** Bizim mağaza adı ipuçları: mağaza sitelerimizin adresleri + adları (platformda kendimizi tanımak için). */
export async function listOurStoreHints(tenantId: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ url: schema.channels.storeUrl, name: schema.channels.name })
      .from(schema.channels).where(eq(schema.channels.purpose, "store"));
    return rows.flatMap((r) => [r.url, r.name]).filter((x): x is string => !!x && x.trim().length > 0);
  });
}

export async function listCompetitorPositions(tenantId: string, mscIds?: string[]): Promise<CompetitorPositionRow[]> {
  if (mscIds && !mscIds.length) return [];
  return withTenant(tenantId, (tx) => tx.select().from(schema.competitorPositions)
    .where(mscIds ? inArray(schema.competitorPositions.mscId, mscIds) : sql`true`));
}

export interface PositionInput { mscId: string; scope: string; isFirst: boolean; rank: number | null; leaderName: string | null; leaderPrice: number | null; ourPrice: number | null }

/** Konumları yazar; changed_at yalnız birincilik durumu değişince yenilenir. */
export async function upsertCompetitorPositions(tenantId: string, rows: PositionInput[]): Promise<void> {
  if (!rows.length) return;
  await withTenant(tenantId, async (tx) => {
    for (const r of rows) {
      const v = {
        tenantId, mscId: r.mscId, scope: r.scope, isFirst: r.isFirst, rank: r.rank, leaderName: r.leaderName,
        leaderPrice: r.leaderPrice != null ? String(r.leaderPrice) : null, ourPrice: r.ourPrice != null ? String(r.ourPrice) : null,
        updatedAt: new Date(),
      };
      await tx.insert(schema.competitorPositions).values(v).onConflictDoUpdate({
        target: [schema.competitorPositions.tenantId, schema.competitorPositions.mscId, schema.competitorPositions.scope],
        set: {
          isFirst: v.isFirst, rank: v.rank, leaderName: v.leaderName, leaderPrice: v.leaderPrice, ourPrice: v.ourPrice, updatedAt: v.updatedAt,
          changedAt: sql`case when ${schema.competitorPositions.isFirst} is distinct from excluded.is_first then now() else ${schema.competitorPositions.changedAt} end`,
        },
      });
    }
  });
}

/** Artık var olmayan kapsamları sil (link silindi / kartın rakibi kalmadı). */
export async function pruneCompetitorPositions(tenantId: string, mscId: string, keepScopes: string[]): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.competitorPositions).where(and(
    eq(schema.competitorPositions.mscId, mscId),
    keepScopes.length ? sql`${schema.competitorPositions.scope} not in (${sql.join(keepScopes.map((s) => sql`${s}`), sql`, `)})` : sql`true`,
  )));
}
