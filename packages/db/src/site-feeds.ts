// Site XML feedleri: ayna (site_products) + ayna senkron durumu (site_feeds) + platform feedleri (platform_feeds).
// Tenant erişimi withTenant (RLS); public feed servisi ve worker cron listesi tenant-dışı okur (getDb) — yalnız
// token/zamanlama alanları.
import { randomBytes } from "node:crypto";
import { and, eq, lt, sql } from "drizzle-orm";
import { getDb, withTenant } from "./client";
import * as schema from "./schema";

export interface SiteFeedSettings {
  /** Woo vergi sınıfı → oran (%), tam senkronda siteden okunur. */
  taxRates?: Record<string, number>;
  /** Anlık güncelleme webhook'larının son kurulduğu zaman (ISO). */
  webhooksAt?: string;
}
export interface SiteFeedRow {
  channelId: string; enabled: boolean; settings: SiteFeedSettings;
  fullSyncedAt: Date | null; incrementalSyncedAt: Date | null; syncError: string | null;
  dirtyAt: Date | null; generatedAt: Date | null; stats: Record<string, unknown>;
  productCount: number;
}
const t = () => schema.siteFeeds;

/** Ayna kaydı (yoksa kapalı oluşturur). Ayna, sitede açık bir platform feed'i varken senkronlanır. */
export async function ensureSiteFeed(tenantId: string, channelId: string): Promise<SiteFeedRow> {
  return withTenant(tenantId, async (tx) => {
    await tx.insert(t()).values({ channelId, tenantId }).onConflictDoNothing();
    const [r] = await tx.select({
      channelId: t().channelId, enabled: t().enabled, settings: t().settings,
      fullSyncedAt: t().fullSyncedAt, incrementalSyncedAt: t().incrementalSyncedAt, syncError: t().syncError,
      dirtyAt: t().dirtyAt, generatedAt: t().generatedAt, stats: t().stats,
      productCount: sql<number>`(select count(*)::int from site_products sp where sp.channel_id=${t().channelId})`,
    }).from(t()).where(eq(t().channelId, channelId)).limit(1);
    return { ...r, settings: (r.settings ?? {}) as SiteFeedSettings } as SiteFeedRow;
  });
}
export async function updateSiteFeed(tenantId: string, channelId: string, patch: { enabled?: boolean; settings?: SiteFeedSettings }): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.enabled !== undefined) set.enabled = patch.enabled;
    if (patch.settings) set.settings = sql`coalesce(${t().settings}, '{}'::jsonb) || ${JSON.stringify(patch.settings)}::jsonb`;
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
/** Üretim turu bitti (dirty karşılaştırması için). */
export async function markSiteFeedGenerated(tenantId: string, channelId: string, at: Date): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(t()).set({ generatedAt: at, updatedAt: new Date() }).where(eq(t().channelId, channelId)));
}
/** Worker cron: açık feedler + zamanlama alanları (tenant-dışı). */
/** refreshMinutes = sitenin açık feedlerinden EN SIK okuma aralığı (ayna ortak; boş = varsayılan). */
export async function listEnabledSiteFeeds(): Promise<{ tenantId: string; channelId: string; fullSyncedAt: Date | null; incrementalSyncedAt: Date | null; dirtyAt: Date | null; generatedAt: Date | null; refreshMinutes: number | null }[]> {
  const rows = await getDb().select({ tenantId: t().tenantId, channelId: t().channelId, fullSyncedAt: t().fullSyncedAt, incrementalSyncedAt: t().incrementalSyncedAt, dirtyAt: t().dirtyAt, generatedAt: t().generatedAt,
    refreshMinutes: sql<number | null>`(select min(case when pf.settings->>'refreshMinutes' ~ '^[0-9]{1,5}$' then (pf.settings->>'refreshMinutes')::int end) from platform_feeds pf where pf.channel_id = ${t().channelId} and pf.enabled)` })
    .from(t()).where(eq(t().enabled, true));
  return rows.map((r) => ({ ...r, refreshMinutes: r.refreshMinutes == null ? null : Number(r.refreshMinutes) }));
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
/** pivoxml kartından tamamlama: bu sitedeki Woo id → kart markası + barkod + adet artışı + ağırlık + ücretsiz kargo. */
export async function listSiteFeedEnrichment(tenantId: string, channelId: string): Promise<{ wooId: number; brand: string | null; barcode: string | null; orderIncrement: number | null; weight: number | null; freeShipping: boolean; askPrice: boolean }[]> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications, m = schema.masterStockCards;
    const rows = await tx.select({ wooId: p.wooProductId, brand: m.brand, barcode: m.barcode, orderIncrement: m.orderIncrement, weight: m.weight, freeShipping: m.freeShipping, askPrice: m.askPriceWhenOutOfStock }).from(p).innerJoin(m, eq(m.id, p.mscId))
      .where(and(eq(p.channelId, channelId), sql`${p.wooProductId} is not null`, sql`${m.deletedAt} is null`));
    return rows.filter((r) => r.wooId != null).map((r) => ({ wooId: Number(r.wooId), brand: r.brand, barcode: r.barcode, orderIncrement: r.orderIncrement ?? null, weight: r.weight == null ? null : Number(r.weight), freeShipping: !!r.freeShipping, askPrice: !!r.askPrice }));
  });
}

/** Bildirim katmanı için hafif kontrol: bu sitede feed açık mı? */
export async function isSiteFeedEnabled(tenantId: string, channelId: string): Promise<boolean> {
  return withTenant(tenantId, async (tx) => !!(await tx.select({ e: t().enabled }).from(t()).where(eq(t().channelId, channelId)).limit(1))[0]?.e);
}

// ── Platform feedleri ──────────────────────────────────────────────────────────
const pf = () => schema.platformFeeds;
export interface PlatformFeedRow {
  id: string; channelId: string; channelName: string; name: string; platform: string; token: string; enabled: boolean;
  settings: Record<string, unknown>; filters: Record<string, unknown>; rules: unknown[];
  generatedAt: Date | null; error: string | null; stats: Record<string, unknown>; bytes: number; createdAt: Date; updatedAt: Date;
}
const pfCols = () => ({
  id: pf().id, channelId: pf().channelId, channelName: schema.channels.name, name: pf().name, platform: pf().platform, token: pf().token,
  enabled: pf().enabled, settings: pf().settings, filters: pf().filters, rules: pf().rules, generatedAt: pf().generatedAt, error: pf().error,
  stats: pf().stats, bytes: sql<number>`coalesce(octet_length(${pf().outputGz}),0)::int`, createdAt: pf().createdAt, updatedAt: pf().updatedAt,
});
export async function listPlatformFeeds(tenantId: string, channelId?: string): Promise<PlatformFeedRow[]> {
  return withTenant(tenantId, async (tx) => (await tx.select(pfCols()).from(pf()).innerJoin(schema.channels, eq(schema.channels.id, pf().channelId))
    .where(channelId ? eq(pf().channelId, channelId) : sql`true`).orderBy(schema.channels.name, pf().name)) as PlatformFeedRow[]);
}
export async function getPlatformFeed(tenantId: string, id: string): Promise<PlatformFeedRow | null> {
  return withTenant(tenantId, async (tx) => ((await tx.select(pfCols()).from(pf()).innerJoin(schema.channels, eq(schema.channels.id, pf().channelId)).where(eq(pf().id, id)).limit(1))[0] as PlatformFeedRow) ?? null);
}
/** Kanal aynası, sitede en az bir açık platform feed'i varken açık tutulur (yoksa senkron durur). */
export async function syncSiteMirrorEnabled(tenantId: string, channelId: string): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    await tx.insert(t()).values({ channelId, tenantId }).onConflictDoNothing();
    const on = !!(await tx.select({ id: pf().id }).from(pf()).where(and(eq(pf().channelId, channelId), eq(pf().enabled, true))).limit(1))[0];
    await tx.update(t()).set({ enabled: on, updatedAt: new Date() }).where(eq(t().channelId, channelId));
    return on;
  });
}
export async function createPlatformFeed(tenantId: string, v: { channelId: string; name: string; platform: string; settings: object; filters: object; rules: unknown[] }): Promise<string> {
  const id = await withTenant(tenantId, async (tx) => (await tx.insert(pf()).values({ tenantId, channelId: v.channelId, name: v.name, platform: v.platform,
    token: randomBytes(24).toString("base64url"), settings: v.settings as Record<string, unknown>, filters: v.filters as Record<string, unknown>, rules: v.rules }).returning({ id: pf().id }))[0].id);
  await syncSiteMirrorEnabled(tenantId, v.channelId);
  return id;
}
export async function updatePlatformFeed(tenantId: string, id: string, patch: { name?: string; enabled?: boolean; settings?: object; filters?: object; rules?: unknown[]; regenerateToken?: boolean }): Promise<void> {
  const channelId = await withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.name !== undefined) set.name = patch.name;
    if (patch.enabled !== undefined) set.enabled = patch.enabled;
    if (patch.settings) set.settings = patch.settings;
    if (patch.filters) set.filters = patch.filters;
    if (patch.rules) set.rules = patch.rules;
    if (patch.regenerateToken) set.token = randomBytes(24).toString("base64url");
    return (await tx.update(pf()).set(set).where(eq(pf().id, id)).returning({ c: pf().channelId }))[0]?.c;
  });
  if (channelId && patch.enabled !== undefined) await syncSiteMirrorEnabled(tenantId, channelId);
}
export async function deletePlatformFeed(tenantId: string, id: string): Promise<void> {
  const channelId = await withTenant(tenantId, async (tx) => (await tx.delete(pf()).where(eq(pf().id, id)).returning({ c: pf().channelId }))[0]?.c);
  if (channelId) await syncSiteMirrorEnabled(tenantId, channelId);
}
/** Üretim: kanalın açık feedleri (ayar/filtre/kural ile). */
export async function listPlatformFeedsForBuild(tenantId: string, channelId: string): Promise<{ id: string; platform: string; settings: Record<string, unknown>; filters: Record<string, unknown>; rules: unknown[] }[]> {
  return withTenant(tenantId, (tx) => tx.select({ id: pf().id, platform: pf().platform, settings: pf().settings, filters: pf().filters, rules: pf().rules })
    .from(pf()).where(and(eq(pf().channelId, channelId), eq(pf().enabled, true))));
}
export async function savePlatformFeedOutput(tenantId: string, id: string, o: { gz: Buffer | null; snapshotGz?: Buffer | null; stats: Record<string, unknown>; generatedAt: Date; error: string | null }): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(pf()).set({ ...(o.gz ? { outputGz: o.gz } : {}), ...(o.snapshotGz ? { snapshotGz: o.snapshotGz } : {}), stats: o.stats, generatedAt: o.generatedAt, error: o.error }).where(eq(pf().id, id)));
}
/** Son üretimin özeti (değişiklik günlüğü farkı için). */
export async function getPlatformFeedSnapshot(tenantId: string, id: string): Promise<Buffer | null> {
  return withTenant(tenantId, async (tx) => (await tx.select({ s: pf().snapshotGz }).from(pf()).where(eq(pf().id, id)).limit(1))[0]?.s ?? null);
}

// ── Değişiklik günlüğü ──
const pc = () => schema.platformFeedChanges;
export interface FeedChangeInput {
  itemId: string; wooId: number | null; title: string; kinds: string[];
  oldPrice: number | null; newPrice: number | null; oldQty: number | null; newQty: number | null; oldAvail: string | null; newAvail: string | null; reason: string | null;
}
/** Üretim farkını yazar (1000'erli) + 90 günden eski kayıtları temizler. */
export async function insertPlatformFeedChanges(tenantId: string, feedId: string, rows: FeedChangeInput[], at: Date): Promise<void> {
  const money = (v: number | null) => (v == null ? null : v.toFixed(2));
  await withTenant(tenantId, async (tx) => {
    for (let i = 0; i < rows.length; i += 1000) {
      await tx.insert(pc()).values(rows.slice(i, i + 1000).map((r) => ({ tenantId, feedId, itemId: r.itemId.slice(0, 200), wooId: r.wooId, title: r.title.slice(0, 300), kinds: r.kinds,
        oldPrice: money(r.oldPrice), newPrice: money(r.newPrice), oldQty: r.oldQty, newQty: r.newQty, oldAvail: r.oldAvail, newAvail: r.newAvail, reason: r.reason, createdAt: at })));
    }
    await tx.delete(pc()).where(and(eq(pc().feedId, feedId), lt(pc().createdAt, new Date(Date.now() - 90 * 86_400_000))));
  });
}
export type FeedChangeKind = "added" | "removed" | "price" | "price_up" | "price_down" | "stock" | "stock_out" | "availability";
export interface FeedChangeRow {
  id: string; itemId: string; wooId: number | null; title: string; kinds: string[];
  oldPrice: number | null; newPrice: number | null; oldQty: number | null; newQty: number | null; oldAvail: string | null; newAvail: string | null; reason: string | null; createdAt: string;
  /** Sitedeki ürünün bağlı olduğu kart (varsa) ve sitedeki ürün sayfası — günlükte ürün adı bağlantısı için. */
  mscId: string | null; siteUrl: string | null;
}
function changeConds(feedId: string, q: { kind?: string; search?: string; since?: Date | null }) {
  const c = [eq(pc().feedId, feedId)];
  if (q.since) c.push(sql`${pc().createdAt} >= ${q.since.toISOString()}`);
  const k = q.kind;
  if (k === "added" || k === "removed" || k === "price" || k === "stock" || k === "availability") c.push(sql`${k} = any(${pc().kinds})`);
  else if (k === "price_up") c.push(sql`'price' = any(${pc().kinds}) and ${pc().newPrice} > ${pc().oldPrice}`);
  else if (k === "price_down") c.push(sql`'price' = any(${pc().kinds}) and ${pc().newPrice} < ${pc().oldPrice}`);
  else if (k === "stock_out") c.push(sql`(('stock' = any(${pc().kinds}) and ${pc().newQty} = 0) or ${pc().newAvail} = 'out_of_stock' and ${pc().oldAvail} is distinct from 'out_of_stock')`);
  const s = q.search?.trim();
  if (s) c.push(sql`(${pc().itemId} ilike ${"%" + s + "%"} or ${pc().title} ilike ${"%" + s + "%"} or ${pc().wooId}::text = ${s})`);
  return and(...c)!;
}
export async function listPlatformFeedChanges(tenantId: string, feedId: string, q: { pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean }; kind?: string; search?: string; since?: Date | null }): Promise<{ rows: FeedChangeRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const where = changeConds(feedId, q);
    const dir = q.sort?.desc === false ? sql`asc` : sql`desc`;
    const order = q.sort?.id === "itemId" ? sql`${pc().itemId} ${dir}` : q.sort?.id === "title" ? sql`${pc().title} ${dir}`
      : q.sort?.id === "price" ? sql`(${pc().newPrice} - ${pc().oldPrice}) ${dir} nulls last` : q.sort?.id === "qty" ? sql`(${pc().newQty} - ${pc().oldQty}) ${dir} nulls last`
      : sql`${pc().createdAt} ${dir}`;
    const [rows, [{ n }]] = await Promise.all([
      tx.select({
        row: pc(),
        // Sitedeki ürün (woo_id) → bu feed'in sitesindeki yayın kaydı → kart.
        mscId: sql<string | null>`(select p.msc_id::text from msc_publications p join platform_feeds f on f.channel_id = p.channel_id
          where f.id = ${pc().feedId} and p.woo_product_id = ${pc().wooId} limit 1)`,
        storeUrl: sql<string | null>`(select c.store_url from channels c join platform_feeds f on f.channel_id = c.id where f.id = ${pc().feedId})`,
      }).from(pc()).where(where).orderBy(order, pc().itemId).limit(Math.min(1000, q.pageSize)).offset(q.pageIndex * q.pageSize),
      tx.select({ n: sql<number>`count(*)::int` }).from(pc()).where(where),
    ]);
    return { total: Number(n), rows: rows.map(({ row: r, mscId, storeUrl }) => ({ id: r.id, itemId: r.itemId, wooId: r.wooId, title: r.title, kinds: r.kinds,
      oldPrice: r.oldPrice == null ? null : Number(r.oldPrice), newPrice: r.newPrice == null ? null : Number(r.newPrice), oldQty: r.oldQty, newQty: r.newQty,
      oldAvail: r.oldAvail, newAvail: r.newAvail, reason: r.reason, createdAt: r.createdAt.toISOString(),
      mscId: mscId ?? null, siteUrl: storeUrl && r.wooId ? `${storeUrl.replace(/\/+$/, "")}/?p=${r.wooId}` : null })) };
  });
}
/** Özet sayılar (seçili zaman aralığında). */
export async function summarizePlatformFeedChanges(tenantId: string, feedId: string, since: Date | null): Promise<Record<FeedChangeKind, number> & { runs: number; last: string | null }> {
  return withTenant(tenantId, async (tx) => {
    const w = changeConds(feedId, { since });
    const [r] = await tx.select({
      added: sql<number>`count(*) filter (where 'added' = any(${pc().kinds}))::int`,
      removed: sql<number>`count(*) filter (where 'removed' = any(${pc().kinds}))::int`,
      price: sql<number>`count(*) filter (where 'price' = any(${pc().kinds}))::int`,
      price_up: sql<number>`count(*) filter (where 'price' = any(${pc().kinds}) and ${pc().newPrice} > ${pc().oldPrice})::int`,
      price_down: sql<number>`count(*) filter (where 'price' = any(${pc().kinds}) and ${pc().newPrice} < ${pc().oldPrice})::int`,
      stock: sql<number>`count(*) filter (where 'stock' = any(${pc().kinds}))::int`,
      stock_out: sql<number>`count(*) filter (where ('stock' = any(${pc().kinds}) and ${pc().newQty} = 0) or ${pc().newAvail} = 'out_of_stock' and ${pc().oldAvail} is distinct from 'out_of_stock')::int`,
      availability: sql<number>`count(*) filter (where 'availability' = any(${pc().kinds}))::int`,
      runs: sql<number>`count(distinct ${pc().createdAt})::int`,
      last: sql<string | null>`max(${pc().createdAt})::text`,
    }).from(pc()).where(w);
    return { ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, k === "last" ? v : Number(v ?? 0)])) } as Record<FeedChangeKind, number> & { runs: number; last: string | null };
  });
}
/** Public servis: token → feed kimliği + gzip'li son çıktı. Kapalı/üretilmemiş feed de döner (enabled/gz ile; erişim
 *  günlüğü 404'leri de kaydetsin). Tenant-dışı okuma. */
export async function getPlatformFeedFile(token: string): Promise<{ id: string; tenantId: string; enabled: boolean; gz: Buffer | null; generatedAt: Date | null; platform: string } | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [r] = await getDb().select({ id: pf().id, tenantId: pf().tenantId, enabled: pf().enabled, gz: pf().outputGz, generatedAt: pf().generatedAt, platform: pf().platform }).from(pf()).where(eq(pf().token, token)).limit(1);
  return r ?? null;
}
/** Filtre seçenekleri: aynadaki marka + kategori yolları (sayılarıyla). */
export async function listSiteFacets(tenantId: string, channelId: string): Promise<{ brands: { v: string; n: number }[]; categories: { v: string; n: number }[] }> {
  return withTenant(tenantId, async (tx) => {
    const brands = await tx.execute(sql`select brand as v, count(*)::int as n from site_products where channel_id=${channelId} and brand is not null and brand<>'' group by brand order by n desc limit 2000`);
    const cats = await tx.execute(sql`select c as v, count(*)::int as n from site_products, jsonb_array_elements_text(category_paths) c where channel_id=${channelId} group by c order by c limit 5000`);
    const rows = (x: unknown) => ((Array.isArray(x) ? x : (x as { rows?: unknown[] })?.rows ?? []) as { v: string; n: number }[]).map((r) => ({ v: String(r.v), n: Number(r.n) }));
    return { brands: rows(brands), categories: rows(cats) };
  });
}
/** Feed oluşturma seçimi: tenant'ın WooCommerce siteleri. */
export async function listWooChannelOptions(tenantId: string): Promise<{ id: string; name: string; storeUrl: string }[]> {
  return withTenant(tenantId, (tx) => tx.select({ id: schema.channels.id, name: schema.channels.name, storeUrl: schema.channels.storeUrl })
    .from(schema.channels).where(and(eq(schema.channels.type, "woocommerce"), eq(schema.channels.purpose, "store"))).orderBy(schema.channels.name));
}

// ── Erişim günlüğü ──
const ph = () => schema.platformFeedHits;
export async function logPlatformFeedHit(tenantId: string, feedId: string, h: { bot: string; userAgent: string; ip: string | null; status: number; bytes: number; gzip: boolean; ms: number }): Promise<void> {
  await withTenant(tenantId, (tx) => tx.insert(ph()).values({ tenantId, feedId, bot: h.bot.slice(0, 40), userAgent: h.userAgent.slice(0, 500), ip: h.ip?.slice(0, 64) ?? null, status: h.status, bytes: h.bytes, gzip: h.gzip, ms: h.ms }));
}
export async function prunePlatformFeedHits(tenantId: string, feedId: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(ph()).where(and(eq(ph().feedId, feedId), lt(ph().createdAt, new Date(Date.now() - 90 * 86_400_000)))));
}
export interface FeedHitRow { id: string; bot: string; userAgent: string; ip: string | null; status: number; bytes: number; gzip: boolean; ms: number | null; createdAt: string }
function hitConds(feedId: string, q: { bot?: string; search?: string; since?: Date | null; status?: string }) {
  const c = [eq(ph().feedId, feedId)];
  if (q.since) c.push(sql`${ph().createdAt} >= ${q.since.toISOString()}`);
  if (q.bot) c.push(eq(ph().bot, q.bot));
  if (q.status && /^\d{3}$/.test(q.status)) c.push(eq(ph().status, Number(q.status)));
  const s = q.search?.trim();
  if (s) c.push(sql`(${ph().userAgent} ilike ${"%" + s + "%"} or ${ph().ip} ilike ${"%" + s + "%"})`);
  return and(...c)!;
}
export async function listPlatformFeedHits(tenantId: string, feedId: string, q: { pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean }; bot?: string; search?: string; since?: Date | null; status?: string }): Promise<{ rows: FeedHitRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const where = hitConds(feedId, q);
    const dir = q.sort?.desc === false ? sql`asc` : sql`desc`;
    const col = q.sort?.id === "bot" ? ph().bot : q.sort?.id === "bytes" ? ph().bytes : q.sort?.id === "ms" ? ph().ms : q.sort?.id === "status" ? ph().status : q.sort?.id === "ip" ? ph().ip : q.sort?.id === "userAgent" ? ph().userAgent : ph().createdAt;
    const [rows, [{ n }]] = await Promise.all([
      tx.select().from(ph()).where(where).orderBy(sql`${col} ${dir} nulls last`, sql`${ph().createdAt} desc`).limit(Math.min(1000, q.pageSize)).offset(q.pageIndex * q.pageSize),
      tx.select({ n: sql<number>`count(*)::int` }).from(ph()).where(where),
    ]);
    return { total: Number(n), rows: rows.map((r) => ({ id: r.id, bot: r.bot, userAgent: r.userAgent, ip: r.ip, status: r.status, bytes: r.bytes, gzip: r.gzip, ms: r.ms, createdAt: r.createdAt.toISOString() })) };
  });
}
/** Bot başına özet: okuma sayısı, son okuma, toplam veri, 304/404 sayıları, son user-agent. */
export async function summarizePlatformFeedHits(tenantId: string, feedId: string, since: Date | null): Promise<{ bot: string; hits: number; last: string; first: string; bytes: number; notModified: number; notFound: number; lastUa: string; ips: number }[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({
      bot: ph().bot, hits: sql<number>`count(*)::int`, last: sql<string>`max(${ph().createdAt})::text`, first: sql<string>`min(${ph().createdAt})::text`,
      bytes: sql<number>`coalesce(sum(${ph().bytes}),0)::bigint`, notModified: sql<number>`count(*) filter (where ${ph().status} = 304)::int`,
      notFound: sql<number>`count(*) filter (where ${ph().status} >= 400)::int`, lastUa: sql<string>`(array_agg(${ph().userAgent} order by ${ph().createdAt} desc))[1]`,
      ips: sql<number>`count(distinct ${ph().ip})::int`,
    }).from(ph()).where(hitConds(feedId, { since })).groupBy(ph().bot).orderBy(sql`max(${ph().createdAt}) desc`);
    return rows.map((r) => ({ ...r, hits: Number(r.hits), bytes: Number(r.bytes), notModified: Number(r.notModified), notFound: Number(r.notFound), ips: Number(r.ips) }));
  });
}
