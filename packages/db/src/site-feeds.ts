// Site XML feedleri: ayna (site_products) + feed ayar/çıktı (site_feeds). Tenant erişimi withTenant (RLS);
// public feed servisi ve worker cron listesi tenant-dışı okur (getDb) — yalnız token/zamanlama alanları.
import { randomBytes } from "node:crypto";
import { and, eq, lt, sql } from "drizzle-orm";
import { getDb, withTenant } from "./client";
import * as schema from "./schema";

export interface SiteFeedSettings {
  brandFallback?: string; googleCategory?: string;
  akakceFreeMin?: number | null; akakceFlatCost?: number | null;
  /** Woo vergi sınıfı → oran (%), tam senkronda siteden okunur. */
  taxRates?: Record<string, number>;
  /** Anlık güncelleme webhook'larının son kurulduğu zaman (ISO). */
  webhooksAt?: string;
}
export interface SiteFeedRow {
  channelId: string; enabled: boolean; token: string; settings: SiteFeedSettings;
  fullSyncedAt: Date | null; incrementalSyncedAt: Date | null; syncError: string | null;
  dirtyAt: Date | null; generatedAt: Date | null; stats: Record<string, unknown>;
  googleBytes: number; akakceBytes: number; productCount: number;
}
const t = () => schema.siteFeeds;

/** Feed kaydı (yoksa kapalı + yeni token ile oluşturur). Gzip içerik DÖNMEZ (yalnız boyut). */
export async function ensureSiteFeed(tenantId: string, channelId: string): Promise<SiteFeedRow> {
  return withTenant(tenantId, async (tx) => {
    await tx.insert(t()).values({ channelId, tenantId, token: randomBytes(24).toString("base64url") }).onConflictDoNothing();
    const [r] = await tx.select({
      channelId: t().channelId, enabled: t().enabled, token: t().token, settings: t().settings,
      fullSyncedAt: t().fullSyncedAt, incrementalSyncedAt: t().incrementalSyncedAt, syncError: t().syncError,
      dirtyAt: t().dirtyAt, generatedAt: t().generatedAt, stats: t().stats,
      googleBytes: sql<number>`coalesce(octet_length(${t().googleGz}),0)::int`, akakceBytes: sql<number>`coalesce(octet_length(${t().akakceGz}),0)::int`,
      productCount: sql<number>`(select count(*)::int from site_products sp where sp.channel_id=${t().channelId})`,
    }).from(t()).where(eq(t().channelId, channelId)).limit(1);
    return { ...r, settings: (r.settings ?? {}) as SiteFeedSettings } as SiteFeedRow;
  });
}
export async function updateSiteFeed(tenantId: string, channelId: string, patch: { enabled?: boolean; settings?: SiteFeedSettings; regenerateToken?: boolean }): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.enabled !== undefined) set.enabled = patch.enabled;
    if (patch.settings) set.settings = sql`coalesce(${t().settings}, '{}'::jsonb) || ${JSON.stringify(patch.settings)}::jsonb`;
    if (patch.regenerateToken) set.token = randomBytes(24).toString("base64url");
    if (patch.settings) set.dirtyAt = new Date(); // ayar değişti → yeniden üret
    await tx.update(t()).set(set).where(eq(t().channelId, channelId));
  });
}
export async function setSiteFeedSync(tenantId: string, channelId: string, patch: { fullSyncedAt?: Date; incrementalSyncedAt?: Date; syncError?: string | null; taxRates?: Record<string, number> }): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.fullSyncedAt) set.fullSyncedAt = patch.fullSyncedAt;
    if (patch.incrementalSyncedAt) set.incrementalSyncedAt = patch.incrementalSyncedAt;
    if (patch.syncError !== undefined) set.syncError = patch.syncError;
    if (patch.taxRates) set.settings = sql`coalesce(${t().settings}, '{}'::jsonb) || ${JSON.stringify({ taxRates: patch.taxRates })}::jsonb`;
    await tx.update(t()).set(set).where(eq(t().channelId, channelId));
  });
}
/** Ayna değişti → feed yeniden üretilecek (worker 1-2 dk içinde toplar). */
export async function markSiteFeedDirty(tenantId: string, channelId: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(t()).set({ dirtyAt: new Date() }).where(and(eq(t().channelId, channelId), eq(t().enabled, true))));
}
export async function saveSiteFeedOutput(tenantId: string, channelId: string, o: { googleGz: Buffer; akakceGz: Buffer; stats: Record<string, unknown>; generatedAt: Date }): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(t()).set({ googleGz: o.googleGz, akakceGz: o.akakceGz, stats: o.stats, generatedAt: o.generatedAt, updatedAt: new Date() }).where(eq(t().channelId, channelId)));
}
/** Public servis: token → gzip'li feed (yalnız açık feed). Tenant-dışı okuma. */
export async function getSiteFeedFile(token: string, which: "google" | "akakce"): Promise<{ gz: Buffer; generatedAt: Date | null } | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [r] = await getDb().select({ enabled: t().enabled, gz: which === "google" ? t().googleGz : t().akakceGz, generatedAt: t().generatedAt })
    .from(t()).where(eq(t().token, token)).limit(1);
  if (!r || !r.enabled || !r.gz) return null;
  return { gz: r.gz, generatedAt: r.generatedAt };
}
/** Worker cron: açık feedler + zamanlama alanları (tenant-dışı). */
export async function listEnabledSiteFeeds(): Promise<{ tenantId: string; channelId: string; fullSyncedAt: Date | null; incrementalSyncedAt: Date | null; dirtyAt: Date | null; generatedAt: Date | null }[]> {
  return getDb().select({ tenantId: t().tenantId, channelId: t().channelId, fullSyncedAt: t().fullSyncedAt, incrementalSyncedAt: t().incrementalSyncedAt, dirtyAt: t().dirtyAt, generatedAt: t().generatedAt })
    .from(t()).where(eq(t().enabled, true));
}

export interface SiteProductInput {
  wooId: number; parentId: number | null; kind: string; status: string; visible: boolean; purchasable: boolean;
  sku: string | null; gtin: string | null; mpn: string | null; brand: string | null; name: string; variantSuffix: string | null;
  description: string | null; shortDescription: string | null; link: string | null; image: string | null; gallery: string[];
  regularPrice: number | null; salePrice: number | null; onSale: boolean; taxClass: string; stockStatus: string | null; stockQuantity: number | null;
  categoryPaths: string[]; firstCategory: string | null; deliveryDays: number | null; preorder: boolean; condition: string | null; modifiedAt: string | null;
}
const s = () => schema.siteProducts;
export async function upsertSiteProducts(tenantId: string, channelId: string, rows: SiteProductInput[]): Promise<void> {
  if (!rows.length) return;
  const now = new Date();
  const num = (v: number | null) => (v == null ? null : String(v));
  await withTenant(tenantId, async (tx) => {
    for (let i = 0; i < rows.length; i += 200) {
      const values = rows.slice(i, i + 200).map((r) => ({ tenantId, channelId, wooId: r.wooId, parentId: r.parentId, kind: r.kind, status: r.status, visible: r.visible, purchasable: r.purchasable,
        sku: r.sku, gtin: r.gtin, mpn: r.mpn, brand: r.brand, name: r.name, variantSuffix: r.variantSuffix, description: r.description, shortDescription: r.shortDescription,
        link: r.link, image: r.image, gallery: r.gallery, regularPrice: num(r.regularPrice), salePrice: num(r.salePrice), onSale: r.onSale, taxClass: r.taxClass,
        stockStatus: r.stockStatus, stockQuantity: r.stockQuantity, categoryPaths: r.categoryPaths, firstCategory: r.firstCategory, deliveryDays: r.deliveryDays,
        preorder: r.preorder, condition: r.condition, modifiedAt: r.modifiedAt ? new Date(r.modifiedAt) : null, syncedAt: now }));
      const cols = Object.keys(values[0]).filter((k) => !["tenantId", "channelId", "wooId"].includes(k));
      const set = Object.fromEntries(cols.map((k) => [k, sql.raw(`excluded.${k.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase())}`)]));
      await tx.insert(s()).values(values).onConflictDoUpdate({ target: [s().channelId, s().wooId], set });
    }
  });
}
/** Yalnız fiyat/stok (pivoxml senkronu siteye yazınca; ayna satırı varsa). */
export async function patchSiteProductPriceStock(tenantId: string, channelId: string, wooId: number, p: { regularPrice?: number | null; salePrice?: number | null; onSale?: boolean; stockQuantity?: number | null; stockStatus?: string | null }): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { syncedAt: new Date() };
    if (p.regularPrice !== undefined) set.regularPrice = p.regularPrice == null ? null : String(p.regularPrice);
    if (p.salePrice !== undefined) set.salePrice = p.salePrice == null ? null : String(p.salePrice);
    if (p.onSale !== undefined) set.onSale = p.onSale;
    if (p.stockQuantity !== undefined) set.stockQuantity = p.stockQuantity;
    if (p.stockStatus !== undefined) set.stockStatus = p.stockStatus;
    const r = await tx.update(s()).set(set).where(and(eq(s().channelId, channelId), eq(s().wooId, wooId))).returning({ id: s().wooId });
    return r.length > 0;
  });
}
export async function deleteSiteProducts(tenantId: string, channelId: string, wooIds: number[]): Promise<number> {
  if (!wooIds.length) return 0;
  return withTenant(tenantId, async (tx) => {
    const r = await tx.delete(s()).where(and(eq(s().channelId, channelId), sql`(${s().wooId} = any(${`{${wooIds.join(",")}}`}::bigint[]) or ${s().parentId} = any(${`{${wooIds.join(",")}}`}::bigint[]))`)).returning({ id: s().wooId });
    return r.length;
  });
}
/** Tam senkron sonrası: bu turda görülmeyen (sitede artık olmayan) satırları siler. */
export async function pruneSiteProducts(tenantId: string, channelId: string, syncedBefore: Date): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const r = await tx.delete(s()).where(and(eq(s().channelId, channelId), lt(s().syncedAt, syncedBefore))).returning({ id: s().wooId });
    return r.length;
  });
}
export async function countSiteProducts(tenantId: string, channelId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => Number((await tx.select({ n: sql<number>`count(*)::int` }).from(s()).where(eq(s().channelId, channelId)))[0]?.n ?? 0));
}
/** Feed üretimi: tüm ayna (ana ürün + varyasyon sırası korunur). */
export async function listSiteProducts(tenantId: string, channelId: string): Promise<SiteProductInput[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(s()).where(eq(s().channelId, channelId)).orderBy(sql`coalesce(${s().parentId}, ${s().wooId})`, sql`${s().parentId} nulls first`, s().wooId);
    return rows.map((r) => ({ ...r, kind: r.kind, regularPrice: r.regularPrice == null ? null : Number(r.regularPrice), salePrice: r.salePrice == null ? null : Number(r.salePrice),
      modifiedAt: r.modifiedAt ? r.modifiedAt.toISOString() : null, gallery: r.gallery ?? [], categoryPaths: r.categoryPaths ?? [] }));
  });
}
/** pivoxml kartından tamamlama: bu sitedeki Woo id → kart markası + barkod. */
export async function listSiteFeedEnrichment(tenantId: string, channelId: string): Promise<{ wooId: number; brand: string | null; barcode: string | null }[]> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications, m = schema.masterStockCards;
    const rows = await tx.select({ wooId: p.wooProductId, brand: m.brand, barcode: m.barcode }).from(p).innerJoin(m, eq(m.id, p.mscId))
      .where(and(eq(p.channelId, channelId), sql`${p.wooProductId} is not null`, sql`${m.deletedAt} is null`));
    return rows.filter((r) => r.wooId != null).map((r) => ({ wooId: Number(r.wooId), brand: r.brand, barcode: r.barcode }));
  });
}

/** Bildirim katmanı için hafif kontrol: bu sitede feed açık mı? */
export async function isSiteFeedEnabled(tenantId: string, channelId: string): Promise<boolean> {
  return withTenant(tenantId, async (tx) => !!(await tx.select({ e: t().enabled }).from(t()).where(eq(t().channelId, channelId)).limit(1))[0]?.e);
}
