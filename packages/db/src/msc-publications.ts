import { and, asc, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface MscPublishTarget {
  id: string; name: string; sku: string | null; barcode: string | null; image: string | null;
  brand: string | null; category: string | null; stock: number; locations: string[];
}
export interface PublishTargetFilter {
  q?: string; brand?: string; category?: string; feedId?: string; supplierId?: string;
  siteChannelId?: string; currency?: string; vat?: string; minOrder?: number;
  minStock?: number; maxStock?: number; minPrice?: number; maxPrice?: number;
}
export interface PublishFilterFacets {
  brands: string[]; categories: string[]; currencies: string[]; vats: string[];
  suppliers: { id: string; name: string }[]; feeds: { id: string; name: string; supplierId: string | null }[];
  sites: { id: string; name: string }[]; priceBounds: { min: number; max: number };
}

/** Pazaryerine gönderilmek üzere MSC ürün seçici. Bu kanalda ZATEN yayında olanlar hariç tutulur.
 *  Filtre (marka/kategori/feed/tedarikçi/stok) + sonsuz kaydırma (offset). locations = yayında olduğu diğer kanallar. */
export async function listMscPublishTargets(tenantId: string, channelId: string, filter: PublishTargetFilter, offset = 0, limit = 30): Promise<MscPublishTarget[]> {
  return withTenant(tenantId, async (tx) => {
    const conds = [sql`m.deleted_at is null`];
    if (filter.q?.trim()) { const like = `%${filter.q.trim()}%`; conds.push(sql`(m.name ilike ${like} or m.sku ilike ${like} or m.barcode ilike ${like})`); }
    if (filter.brand) conds.push(sql`m.brand = ${filter.brand}`);
    if (filter.category) conds.push(sql`m.category = ${filter.category}`);
    if (filter.feedId) conds.push(sql`m.feed_id = ${filter.feedId}::uuid`);
    if (filter.supplierId) conds.push(sql`m.supplier_id = ${filter.supplierId}::uuid`);
    if (filter.currency) conds.push(sql`m.cost_currency = ${filter.currency}`);
    if (filter.vat) conds.push(sql`m.vat_rate = ${filter.vat}::numeric`);
    if (filter.minOrder != null) conds.push(sql`coalesce(m.order_increment,1) >= ${filter.minOrder}`);
    if (filter.minStock != null) conds.push(sql`coalesce(m.stock,0) >= ${filter.minStock}`);
    if (filter.maxStock != null) conds.push(sql`coalesce(m.stock,0) <= ${filter.maxStock}`);
    if (filter.minPrice != null) conds.push(sql`coalesce(m.list_price,0) >= ${filter.minPrice}`);
    if (filter.maxPrice != null) conds.push(sql`coalesce(m.list_price,0) <= ${filter.maxPrice}`);
    if (filter.siteChannelId) conds.push(sql`exists (select 1 from msc_publications p2 where p2.msc_id = m.id and p2.channel_id = ${filter.siteChannelId}::uuid and p2.status = 'published')`);
    const where = sql.join(conds, sql` and `);
    const res = await tx.execute(sql`
      select m.id, m.name, m.sku, m.barcode, m.brand, m.category, m.images->>0 as image, coalesce(m.stock,0)::int as stock,
        coalesce(array_agg(distinct ch.name) filter (where p.status = 'published' and ch.id <> ${channelId}::uuid), '{}') as locations
      from master_stock_cards m
      left join msc_publications p on p.msc_id = m.id
      left join channels ch on ch.id = p.channel_id
      where ${where}
      group by m.id
      having not bool_or(p.channel_id = ${channelId}::uuid)
      order by m.updated_at desc
      limit ${limit} offset ${offset}
    `);
    const rows = ((res as unknown as { rows?: unknown[] }).rows ?? (res as unknown[])) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: r.id as string, name: r.name as string, sku: (r.sku as string) ?? null, barcode: (r.barcode as string) ?? null,
      brand: (r.brand as string) ?? null, category: (r.category as string) ?? null,
      image: (r.image as string) ?? null, stock: Number(r.stock) || 0, locations: (r.locations as string[]) ?? [],
    }));
  });
}

/** Ürün seçici filtreleri için seçenek listeleri: marka, kategori, para birimi, KDV, tedarikçi, feed, site, fiyat sınırı. */
export async function getPublishFilterFacets(tenantId: string): Promise<PublishFilterFacets> {
  return withTenant(tenantId, async (tx) => {
    const distinctCol = async (col: string): Promise<string[]> => {
      const res = await tx.execute(sql`select distinct ${sql.raw(col)} as v from master_stock_cards where deleted_at is null and ${sql.raw(col)} is not null and ${sql.raw(col)}::text <> '' order by 1`);
      const rows = ((res as unknown as { rows?: unknown[] }).rows ?? (res as unknown[])) as Record<string, unknown>[];
      return rows.map((r) => String(r.v));
    };
    const [brands, categories, currencies, vats, suppliers, feeds, sites, bounds] = await Promise.all([
      distinctCol("brand"), distinctCol("category"), distinctCol("cost_currency"), distinctCol("vat_rate"),
      tx.selectDistinct({ id: schema.suppliers.id, name: schema.suppliers.name }).from(schema.masterStockCards).innerJoin(schema.suppliers, eq(schema.suppliers.id, schema.masterStockCards.supplierId)).orderBy(asc(schema.suppliers.name)),
      tx.select({ id: schema.supplierFeeds.id, name: schema.supplierFeeds.name, supplierId: schema.supplierFeeds.supplierId }).from(schema.supplierFeeds).orderBy(asc(schema.supplierFeeds.name)),
      tx.select({ id: schema.channels.id, name: schema.channels.name }).from(schema.channels).where(sql`${schema.channels.type} in ('woocommerce','smartstore')`).orderBy(asc(schema.channels.name)),
      tx.execute(sql`select coalesce(min(list_price),0) as lo, coalesce(max(list_price),0) as hi from master_stock_cards where deleted_at is null and list_price is not null`),
    ]);
    const bRows = ((bounds as unknown as { rows?: unknown[] }).rows ?? (bounds as unknown[])) as Record<string, unknown>[];
    const b = bRows[0] ?? {};
    return { brands, categories, currencies, vats, suppliers, feeds, sites, priceBounds: { min: Math.floor(Number(b.lo ?? 0)), max: Math.ceil(Number(b.hi ?? 0)) } };
  });
}

// ————————————————————————— Kanalda YAYINLANAN ürünler (yerel veri, zengin filtre/sıralama) —————————————————————————
export interface ChannelPublicationRow {
  mscId: string; externalSku: string | null; name: string; sku: string | null; barcode: string | null;
  image: string | null; brand: string | null; category: string | null;
  stock: number; listPrice: number; vatRate: string | null; markupPct: number | null;
  status: string; lastPublishedAt: Date | null;
}
export interface ChannelPubFilter {
  q?: string; brand?: string; category?: string; status?: string;
  minPrice?: number; maxPrice?: number; minStock?: number; maxStock?: number;
}
export interface ChannelPubFacets { brands: string[]; categories: string[]; priceBounds: { min: number; max: number } }

const CHANNEL_PUB_SORT: Record<string, string> = {
  lastPublished: "coalesce(p.last_published_at, p.created_at) desc",
  name: "m.name asc",
  price: "coalesce(m.list_price,0) desc",
  stock: "coalesce(m.stock,0) desc",
};

function channelPubConds(channelId: string, filter: ChannelPubFilter) {
  const conds = [sql`p.channel_id = ${channelId}::uuid`, sql`m.deleted_at is null`];
  if (filter.q?.trim()) { const like = `%${filter.q.trim()}%`; conds.push(sql`(m.name ilike ${like} or m.sku ilike ${like} or m.barcode ilike ${like} or p.external_sku ilike ${like})`); }
  if (filter.brand) conds.push(sql`m.brand = ${filter.brand}`);
  if (filter.category) conds.push(sql`m.category = ${filter.category}`);
  if (filter.status) conds.push(sql`p.status = ${filter.status}`);
  if (filter.minPrice != null) conds.push(sql`coalesce(m.list_price,0) >= ${filter.minPrice}`);
  if (filter.maxPrice != null) conds.push(sql`coalesce(m.list_price,0) <= ${filter.maxPrice}`);
  if (filter.minStock != null) conds.push(sql`coalesce(m.stock,0) >= ${filter.minStock}`);
  if (filter.maxStock != null) conds.push(sql`coalesce(m.stock,0) <= ${filter.maxStock}`);
  return sql.join(conds, sql` and `);
}

/** Bir kanalda YAYINLANAN ürünler (yerel publications + MSC) — zengin filtre + sıralama + sayfalama. */
export async function listChannelPublications(tenantId: string, channelId: string, filter: ChannelPubFilter, page: number, pageSize: number, sort?: string): Promise<{ rows: ChannelPublicationRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const where = channelPubConds(channelId, filter);
    const orderBy = CHANNEL_PUB_SORT[sort ?? "lastPublished"] ?? CHANNEL_PUB_SORT.lastPublished;
    const cRes = await tx.execute(sql`select count(*)::int as c from msc_publications p join master_stock_cards m on m.id = p.msc_id where ${where}`);
    const cRows = ((cRes as unknown as { rows?: unknown[] }).rows ?? (cRes as unknown[])) as Record<string, unknown>[];
    const total = Number(cRows[0]?.c ?? 0);
    const res = await tx.execute(sql`
      select m.id as msc_id, p.external_sku, coalesce(nullif(p.category_name,''), m.category) as category,
        coalesce(nullif(p.brand_name,''), m.brand) as brand, m.name, m.sku, m.barcode, m.images->>0 as image,
        coalesce(m.stock,0)::int as stock, coalesce(m.list_price,0) as list_price, m.vat_rate, p.mp_markup_pct, p.status, p.last_published_at
      from msc_publications p join master_stock_cards m on m.id = p.msc_id
      where ${where}
      order by ${sql.raw(orderBy)}
      limit ${pageSize} offset ${page * pageSize}
    `);
    const rows = ((res as unknown as { rows?: unknown[] }).rows ?? (res as unknown[])) as Record<string, unknown>[];
    return {
      total,
      rows: rows.map((r) => ({
        mscId: r.msc_id as string, externalSku: (r.external_sku as string) ?? null,
        name: r.name as string, sku: (r.sku as string) ?? null, barcode: (r.barcode as string) ?? null,
        image: (r.image as string) ?? null, brand: (r.brand as string) ?? null, category: (r.category as string) ?? null,
        stock: Number(r.stock) || 0, listPrice: Number(r.list_price) || 0, vatRate: (r.vat_rate as string) ?? null,
        markupPct: r.mp_markup_pct != null ? Number(r.mp_markup_pct) : null,
        status: (r.status as string) ?? "published", lastPublishedAt: r.last_published_at ? new Date(r.last_published_at as string) : null,
      })),
    };
  });
}

/** Kanalda yayınlanan ürünler için filtre seçenekleri (marka/kategori/fiyat sınırı). */
export async function getChannelPublicationFacets(tenantId: string, channelId: string): Promise<ChannelPubFacets> {
  return withTenant(tenantId, async (tx) => {
    const res = await tx.execute(sql`
      select coalesce(array_agg(distinct m.brand) filter (where m.brand is not null and m.brand <> ''), '{}') as brands,
        coalesce(array_agg(distinct m.category) filter (where m.category is not null and m.category <> ''), '{}') as categories,
        coalesce(min(m.list_price),0) as lo, coalesce(max(m.list_price),0) as hi
      from msc_publications p join master_stock_cards m on m.id = p.msc_id
      where p.channel_id = ${channelId}::uuid and m.deleted_at is null
    `);
    const rows = ((res as unknown as { rows?: unknown[] }).rows ?? (res as unknown[])) as Record<string, unknown>[];
    const r = rows[0] ?? {};
    return {
      brands: ((r.brands as string[]) ?? []).sort((a, b) => a.localeCompare(b, "tr")),
      categories: ((r.categories as string[]) ?? []).sort((a, b) => a.localeCompare(b, "tr")),
      priceBounds: { min: Math.floor(Number(r.lo ?? 0)), max: Math.ceil(Number(r.hi ?? 0)) },
    };
  });
}

export type PublicationStatus = "draft" | "published" | "removed";

/** En az bir kanalda yayında (woo_product_id dolu) olan benzersiz MSC id'leri. */
export async function listPublishedMscIds(tenantId: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications, m = schema.masterStockCards;
    const rows = await tx.selectDistinct({ mscId: p.mscId })
      .from(p).innerJoin(m, eq(m.id, p.mscId))
      .where(and(isNotNull(p.wooProductId), isNull(m.deletedAt)));
    return rows.map((r) => r.mscId);
  });
}

/** FEED'SİZ (manuel + site-only devralınan) yayınlı MSC id'leri: kaynağı olmayan kartlar (feed_id ve
 *  source_feed_product_id NULL) + en az bir kanalda yayında (site woo_product_id VEYA pazaryeri external_sku).
 *  Feed senkronu bu kartlara dokunmadığından, periyodik push bunları hedefler. */
export async function listFeedlessPublishedMscIds(tenantId: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications, m = schema.masterStockCards;
    const rows = await tx.selectDistinct({ mscId: p.mscId })
      .from(p).innerJoin(m, eq(m.id, p.mscId))
      .where(and(
        isNull(m.feedId), isNull(m.sourceFeedProductId), isNull(m.deletedAt),
        eq(p.status, "published"),
        or(isNotNull(p.wooProductId), isNotNull(p.externalSku)),
      ));
    return rows.map((r) => r.mscId);
  });
}

/** Bir kanala (site) bizim yayınladığımız harici ürün id'leri (SmartStore/Woo product id). */
export async function listChannelPublishedProductIds(tenantId: string, channelId: string): Promise<number[]> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications;
    const rows = await tx.select({ pid: p.wooProductId })
      .from(p)
      .where(and(eq(p.channelId, channelId), isNotNull(p.wooProductId)))
      .orderBy(asc(p.updatedAt));
    return rows.map((r) => r.pid!).filter((v) => v != null);
  });
}

/** Kaynak feed ürünü XML'den kaldırılmış (removedAt dolu) ve hâlâ bir sitede yayında (status≠removed) olan MSC'ler. */
export async function listPublishedMscsRemovedFromFeed(tenantId: string, feedId: string): Promise<{ id: string; name: string }[]> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications, m = schema.masterStockCards, fp = schema.feedProducts;
    const rows = await tx.selectDistinct({ id: m.id, name: m.name })
      .from(p)
      .innerJoin(m, eq(m.id, p.mscId))
      .innerJoin(fp, eq(fp.id, m.sourceFeedProductId))
      .where(and(
        eq(m.feedId, feedId),
        isNotNull(fp.removedAt),
        isNotNull(p.wooProductId),
        ne(p.status, "removed"),
      ));
    return rows as { id: string; name: string }[];
  });
}

/** Belirli bir feed'e ait, en az bir kanalda yayında olan benzersiz MSC id'leri (feed sonrası canlı senkron için). */
export async function listPublishedMscIdsByFeed(tenantId: string, feedId: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    // Woo yayınları wooProductId ile; SmartStore yayınları externalSku ile bağlıdır (wooProductId boş olabilir)
    // → ikisini de dahil et, yoksa XML sonrası SmartStore ürünleri senkron dışı kalır.
    const rows = await tx.selectDistinct({ mscId: schema.mscPublications.mscId })
      .from(schema.mscPublications)
      .innerJoin(schema.masterStockCards, eq(schema.masterStockCards.id, schema.mscPublications.mscId))
      .where(and(
        or(isNotNull(schema.mscPublications.wooProductId), ne(schema.mscPublications.externalSku, "")),
        eq(schema.masterStockCards.feedId, feedId),
        ne(schema.mscPublications.status, "removed"),
        isNull(schema.masterStockCards.deletedAt),
      ));
    return rows.map((r) => r.mscId);
  });
}

/**
 * Bu feed'in yayında olan AMA henüz hiç siteye YAZILMAMIŞ (last_synced_price/stock NULL) ürünleri.
 * Hedefli site senkronunda "priming" için: fiyatı bu turda değişmese bile ilk kez yayınlanan
 * ürün siteye gitmeli. Değişen ürünler ayrıca propagateFeedToMscs'ten gelir. */
export async function listUnsyncedPublishedMscIdsByFeed(tenantId: string, feedId: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.selectDistinct({ mscId: schema.mscPublications.mscId })
      .from(schema.mscPublications)
      .innerJoin(schema.masterStockCards, eq(schema.masterStockCards.id, schema.mscPublications.mscId))
      .where(and(
        or(isNotNull(schema.mscPublications.wooProductId), ne(schema.mscPublications.externalSku, "")),
        eq(schema.masterStockCards.feedId, feedId),
        ne(schema.mscPublications.status, "removed"),
        isNull(schema.masterStockCards.deletedAt),
        or(isNull(schema.mscPublications.lastSyncedPrice), isNull(schema.mscPublications.lastSyncedStock)),
      ));
    return rows.map((r) => r.mscId);
  });
}

export interface PublicationRow {
  id: string; tenantId: string; mscId: string; channelId: string;
  wooProductId: number | null; taxClass: string | null;
  brandId: number | null; brandName: string | null; categoryId: number | null; categoryName: string | null;
  externalSku: string | null; quantityUnitId: number | null; taxCategoryId: number | null; updateFields: string[] | null;
  mpAttributes: { attributeId: number; attributeValueId?: number; customAttributeValue?: string }[] | null;
  mpBatchId: string | null; cargoCompanyId: number | null; mpShipmentTemplate: string | null; mpMaxStock: number | null; mpMarkupPct: string | null;
  manualStock: number; featured: boolean; saleEnabled: boolean; salePercent: string | null;
  saleFrom: Date | null; saleTo: Date | null; status: PublicationStatus; mediaIds: number[];
  lastSyncedPrice: string | null; lastSyncedStock: number | null;
  lastPublishedAt: Date | null; createdAt: Date; updatedAt: Date;
}

export interface PublicationInput {
  mscId: string; channelId: string;
  taxClass?: string | null; brandId?: number | null; brandName?: string | null;
  categoryId?: number | null; categoryName?: string | null;
  externalSku?: string | null; quantityUnitId?: number | null; taxCategoryId?: number | null; updateFields?: string[] | null;
  mpAttributes?: { attributeId: number; attributeValueId?: number; customAttributeValue?: string }[] | null;
  mpBatchId?: string | null; cargoCompanyId?: number | null; mpShipmentTemplate?: string | null; mpMaxStock?: number | null; mpMarkupPct?: string | null;
  manualStock?: number; featured?: boolean;
  saleEnabled?: boolean; salePercent?: string | null; saleFrom?: Date | null; saleTo?: Date | null;
}

const SETTINGS = ["taxClass", "brandId", "brandName", "categoryId", "categoryName", "externalSku", "quantityUnitId", "taxCategoryId", "updateFields", "mpAttributes", "mpBatchId", "cargoCompanyId", "mpShipmentTemplate", "mpMaxStock", "mpMarkupPct", "manualStock", "featured", "saleEnabled", "salePercent", "saleFrom", "saleTo"] as const;

/** (mscId, channelId) yayın ayarlarını oluşturur/günceller. */
export async function upsertPublication(tenantId: string, input: PublicationInput): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications;
    const set: Record<string, unknown> = {};
    for (const k of SETTINGS) if (input[k] !== undefined) set[k] = input[k];
    const [row] = await tx.insert(p)
      .values({ tenantId, mscId: input.mscId, channelId: input.channelId, ...set } as typeof p.$inferInsert)
      .onConflictDoUpdate({ target: [p.mscId, p.channelId], set: { ...set, updatedAt: new Date() } })
      .returning({ id: p.id });
    return { id: row.id };
  });
}

export async function getPublication(tenantId: string, mscId: string, channelId: string): Promise<PublicationRow | null> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications;
    const [row] = await tx.select().from(p).where(and(eq(p.mscId, mscId), eq(p.channelId, channelId))).limit(1);
    return (row as PublicationRow) ?? null;
  });
}

/** Bir kanalda barkoda (externalSku) göre yayın kaydını bulur — pazaryeri ürününü yerel MSC'ye eşlemek için. */
export async function findPublicationByExternalSku(tenantId: string, channelId: string, externalSku: string): Promise<PublicationRow | null> {
  const sku = externalSku.trim();
  if (!sku) return null;
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications;
    const [row] = await tx.select().from(p).where(and(eq(p.channelId, channelId), eq(p.externalSku, sku))).limit(1);
    return (row as PublicationRow) ?? null;
  });
}

export async function listPublicationsForMsc(tenantId: string, mscId: string): Promise<PublicationRow[]> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications;
    const rows = await tx.select().from(p).where(eq(p.mscId, mscId)).orderBy(asc(p.createdAt));
    return rows as PublicationRow[];
  });
}

export async function setPublicationResult(tenantId: string, id: string, r: { wooProductId?: number | null; mediaIds?: number[]; status?: PublicationStatus; lastPublishedAt?: Date | null }): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    await tx.update(schema.mscPublications).set({ ...r, updatedAt: new Date() }).where(eq(schema.mscPublications.id, id));
  });
}

/** Siteye başarıyla gönderilen fiyat/stoğu kaydeder (sonraki senkronda değişmediyse atlamak için).
 *  Yalnız gönderilen alanı günceller (price/stock null ise o alana dokunmaz). */
export async function setPublicationSynced(tenantId: string, id: string, price: number | null, stock: number | null): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = {};
    if (price != null) set.lastSyncedPrice = price.toFixed(2);
    if (stock != null) set.lastSyncedStock = stock;
    if (Object.keys(set).length === 0) return;
    await tx.update(schema.mscPublications).set(set).where(eq(schema.mscPublications.id, id));
  });
}

export async function deletePublication(tenantId: string, id: string): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    await tx.delete(schema.mscPublications).where(eq(schema.mscPublications.id, id));
  });
}
