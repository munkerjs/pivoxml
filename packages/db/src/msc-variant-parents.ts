// Varyasyonlu ürün (0209): elle renk grubunun bir sitedeki ANA ürünü (WooCommerce type=variable). Üye kartların yayınları
// msc_publications'ta varyasyona bağlıdır (woo_product_id = varyasyon id, woo_parent_id = ana ürün id).
// Yayın mantığı web lib/variants/publishVariable.ts.
import { and, eq, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface VariantParentRow {
  groupKey: string; channelId: string; wooProductId: number | null; title: string; attributeId: number | null; mediaIds: number[];
  createdAt: Date; updatedAt: Date;
}

export async function getVariantParent(tenantId: string, groupKey: string, channelId: string): Promise<VariantParentRow | null> {
  return withTenant(tenantId, async (tx) => {
    const t = schema.mscVariantParents;
    const [r] = await tx.select({
      groupKey: t.groupKey, channelId: t.channelId, wooProductId: t.wooProductId, title: t.title, attributeId: t.attributeId,
      mediaIds: t.mediaIds, createdAt: t.createdAt, updatedAt: t.updatedAt,
    }).from(t).where(and(eq(t.tenantId, tenantId), eq(t.groupKey, groupKey), eq(t.channelId, channelId))).limit(1);
    return r ? { ...r, mediaIds: r.mediaIds ?? [] } : null;
  });
}

/** Grubun varyasyonlu yayınları (site başına bir ana ürün). */
export async function listVariantParents(tenantId: string, groupKey: string): Promise<(VariantParentRow & { channelName: string; storeUrl: string | null })[]> {
  return withTenant(tenantId, async (tx) => {
    const t = schema.mscVariantParents, c = schema.channels;
    const rows = await tx.select({
      groupKey: t.groupKey, channelId: t.channelId, wooProductId: t.wooProductId, title: t.title, attributeId: t.attributeId,
      mediaIds: t.mediaIds, createdAt: t.createdAt, updatedAt: t.updatedAt, channelName: c.name, storeUrl: c.storeUrl,
    }).from(t).innerJoin(c, eq(c.id, t.channelId)).where(and(eq(t.tenantId, tenantId), eq(t.groupKey, groupKey)));
    return rows.map((r) => ({ ...r, mediaIds: r.mediaIds ?? [] }));
  });
}

export async function upsertVariantParent(tenantId: string, v: { groupKey: string; channelId: string; wooProductId: number | null; title: string; attributeId: number | null; mediaIds?: number[] }): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    const t = schema.mscVariantParents;
    const set = { wooProductId: v.wooProductId, title: v.title.slice(0, 250), attributeId: v.attributeId, ...(v.mediaIds ? { mediaIds: v.mediaIds } : {}), updatedAt: new Date() };
    await tx.insert(t).values({ tenantId, groupKey: v.groupKey, channelId: v.channelId, ...set })
      .onConflictDoUpdate({ target: [t.groupKey, t.channelId], set });
  });
}

/** Kartın bu sitedeki varyasyonlu grup ana ürünü (kart bir elle renk grubunda ve grup bu sitede varyasyonlu yayındaysa). */
export async function findVariantParentForMsc(tenantId: string, mscId: string, channelId: string): Promise<{ groupKey: string; wooProductId: number | null } | null> {
  return withTenant(tenantId, async (tx) => {
    const r = await tx.execute(sql`
      select vp.group_key, vp.woo_product_id from msc_color_variants cv
      join msc_variant_parents vp on vp.group_key = cv.group_key and vp.tenant_id = cv.tenant_id
      where cv.msc_id = ${mscId}::uuid and vp.channel_id = ${channelId}::uuid limit 1`);
    const row = ((r as unknown as { rows?: Record<string, unknown>[] }).rows ?? (r as unknown as Record<string, unknown>[]))[0];
    return row ? { groupKey: String(row.group_key), wooProductId: row.woo_product_id == null ? null : Number(row.woo_product_id) } : null;
  });
}

/** Dönüştürmede taslağa alınıp yeni ürüne yönlenen eski (basit) ürün id'lerini ekler (0210). */
export async function addVariantRetired(tenantId: string, groupKey: string, channelId: string, ids: number[]): Promise<void> {
  const clean = [...new Set(ids.filter((n) => Number.isInteger(n) && n > 0))];
  if (!clean.length) return;
  return withTenant(tenantId, async (tx) => {
    await tx.execute(sql`update msc_variant_parents set retired_ids = (select array(select distinct unnest(retired_ids || ${sql.raw(`'{${clean.join(",")}}'`)}::integer[]))), updated_at = now()
      where group_key = ${groupKey} and channel_id = ${channelId}::uuid`);
  });
}

/** Yayın kaydını varyasyona bağlar (ana ürün + varyasyon id) ve yayında işaretler. */
export async function linkPublicationToVariation(tenantId: string, pubId: string, parentId: number, variationId: number, mediaIds: number[]): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    await tx.update(schema.mscPublications).set({
      wooProductId: variationId, wooParentId: parentId, mediaIds, status: "published", lastPublishedAt: new Date(), updatedAt: new Date(),
    }).where(eq(schema.mscPublications.id, pubId));
  });
}
