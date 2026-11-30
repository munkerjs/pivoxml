import { and, asc, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { getDb, withTenant } from "./client";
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
      tx.select({ id: schema.channels.id, name: schema.channels.name }).from(schema.channels).where(sql`${schema.channels.type} in ('woocommerce','smartstore') and ${schema.channels.purpose} = 'store'`).orderBy(asc(schema.channels.name)),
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

/** Bir KANALA yayınlanmış MSC id'leri — o siteye ait ürünleri toplu zorla senkronlamak için. */
export async function listChannelPublishedMscIds(tenantId: string, channelId: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications, m = schema.masterStockCards;
    const rows = await tx.selectDistinct({ mscId: p.mscId })
      .from(p).innerJoin(m, eq(m.id, p.mscId))
      .where(and(
        eq(p.channelId, channelId),
        or(isNotNull(p.wooProductId), ne(p.externalSku, "")),
        ne(p.status, "removed"),
        isNull(m.deletedAt),
      ));
    return rows.map((r) => r.mscId);
  });
}

/** Yayındaki (Woo) ürünlerin kural-eşleştirmesi için gereken alanları — fiyat kuralı değişince YALNIZ
 *  eşleşen ürünleri "bekliyor" işaretlemek için. channelId verilirse yalnız o kanalın yayınları. */
export async function listPublishedMscMatchFields(tenantId: string, channelIds: string[] | null): Promise<{ mscId: string; sku: string; category: string; brand: string; name: string }[]> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications, m = schema.masterStockCards;
    const conds = [isNotNull(p.wooProductId), isNull(m.deletedAt), ne(p.status, "removed")];
    // Boş/null = tüm siteler; dolu = yalnız verilen kanallarda yayında olanlar.
    if (channelIds && channelIds.length) conds.push(inArray(p.channelId, channelIds));
    const rows = await tx.selectDistinct({ mscId: p.mscId, sku: m.sku, category: m.category, brand: m.brand, name: m.name })
      .from(p).innerJoin(m, eq(m.id, p.mscId))
      .where(and(...conds));
    return rows.map((r) => ({ mscId: r.mscId, sku: r.sku ?? "", category: r.category ?? "", brand: r.brand ?? "", name: r.name ?? "" }));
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
    const rows = await tx.select({ pid: p.wooProductId, parent: p.wooParentId })
      .from(p)
      .where(and(eq(p.channelId, channelId), isNotNull(p.wooProductId)))
      .orderBy(asc(p.updatedAt));
    // Varyasyon yayınlarında ana ürün (0209) de bizimdir; dönüştürmede taslağa alınıp yeni ürüne yönlenen eski ürünler (0210) de
    // bağlantısız sayılmasın (silinirse yönlendirme kaybolur).
    const vp = schema.mscVariantParents;
    const retired = await tx.select({ ids: vp.retiredIds }).from(vp).where(eq(vp.channelId, channelId));
    return [...new Set([...rows.flatMap((r) => [r.pid, r.parent]), ...retired.flatMap((r) => r.ids ?? [])].filter((v): v is number => v != null))];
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
        // Woo/SmartStore (wooProductId) VE pazaryeri (externalSku) yayınlarını KAPSA — yalnız-pazaryeri ürün
        // feed'den kalkınca markRemovedOnSites çağrılmıyordu (stok sitede kalıp aşırı satış). Kardeş sorgularla
        // (listUnsyncedPublishedMscIdsByFeed / listPublishedMscIdsByFeed) simetrik. markRemovedOnSites zaten
        // externalSku ile pazaryeri stoğunu 0'lar.
        or(isNotNull(p.wooProductId), ne(p.externalSku, "")),
        ne(p.status, "removed"),
      ));
    return rows as { id: string; name: string }[];
  });
}

/**
 * SİMETRİK GERİ-AÇMA — listPublishedMscsRemovedFromFeed'in tersi. Bir ürün feed'den düşünce markRemovedOnSites
 * yayını 'removed' yapıp sitede stoğu 0'lar; ürün feed'e GERİ GELİNCE (removed_at temizlenir) hiçbir şey yayını
 * geri açmıyordu — çünkü senkron (listUnsyncedPublishedMscIdsByFeed + markPublicationsPendingSync) 'removed'
 * yayınları DIŞLAR. Sonuç: "stok tükendi → tekrar geldi" ürünü sitede kalıcı ölü kalıyordu. Bu fonksiyon:
 * kaynağı AKTİF (removed_at NULL) + MSC yayında olan 'removed' yayınları 'published'a çevirir + senkron
 * kuyruğuna alır (pending_at + last_synced NULL → tam yeniden gönderim). Etkilenen MSC id'lerini döner; çağıran
 * (runEngine tail) sonraki senkronda gerçek stok/fiyatı siteye yeniden yazar. Yalnız FEED-kaynaklı 'removed'
 * dokunulur; kullanıcının elle taslağa aldığı ('draft') yayınlar etkilenmez.
 */
export async function reactivateReturnedPublications(tenantId: string, feedId: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications, m = schema.masterStockCards, fp = schema.feedProducts;
    const targets = await tx.selectDistinct({ id: p.id })
      .from(p)
      .innerJoin(m, eq(m.id, p.mscId))
      .innerJoin(fp, eq(fp.id, m.sourceFeedProductId))
      .where(and(
        eq(m.feedId, feedId),
        eq(p.status, "removed"),
        isNull(fp.removedAt),         // kaynak ürün feed'e GERİ DÖNDÜ
        eq(m.published, true),
        isNull(m.deletedAt),
      ));
    const pubIds = targets.map((r) => r.id);
    if (pubIds.length === 0) return [];
    const res = await tx.update(p)
      .set({ status: "published", pendingAt: new Date(), lastSyncedPrice: null, lastSyncedStock: null, syncAttempts: 0, lastSyncAttemptAt: null, updatedAt: new Date() })
      .where(inArray(p.id, pubIds))
      .returning({ mscId: p.mscId });
    return [...new Set(res.map((r) => r.mscId))];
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
 * "Site senkronu bekliyor" koşulu. İki bekleme sebebi:
 * 1. pending_at dolu — verisi değişti (markPublicationsPendingSync). last_synced'e DOKUNULMAZ,
 *    böylece alreadySynced değer-değişmedi kontrolü (dedup) korunur: kanala giden fiyat aynıysa
 *    (ör. repricing sabit fiyatı) HTTP isteği hiç atılmadan işaret temizlenir.
 * 2. İlk yayın / onarım (priming): gönderilecek alanın last_synced'i NULL. update_fields'e DUYARLI —
 *    yalnız 'stock' gönderen yayında fiyat hiç gönderilmediği için last_synced_price hep NULL'dur,
 *    o yayını sonsuza dek "bekleyen" saymamak gerekir. (update_fields NULL = ikisi de gönderilir.)
 * Üstel geri çekilme: ardışık başarısız denemeler 5dk × 2^attempts (tavan ~5,3 sa) süreyle yeniden
 * seçilmez — kalıcı bozuk hedefe (WAF/kapalı site) her 5 dk'da sonsuza dek istek atılmasın.
 */
const PENDING_SYNC = sql`(
  ${schema.mscPublications.pendingAt} is not null
  or ((${schema.mscPublications.updateFields} is null or ${schema.mscPublications.updateFields} @> '["price"]'::jsonb) and ${schema.mscPublications.lastSyncedPrice} is null)
  or ((${schema.mscPublications.updateFields} is null or ${schema.mscPublications.updateFields} @> '["stock"]'::jsonb) and ${schema.mscPublications.lastSyncedStock} is null)
) and (
  ${schema.mscPublications.lastSyncAttemptAt} is null
  or ${schema.mscPublications.lastSyncAttemptAt} < now() - (interval '5 minutes' * power(2, least(${schema.mscPublications.syncAttempts}, 6)))
)`;

/**
 * Bu feed'in yayında olup site senkronu BEKLEYEN ürünleri: ilk kez yayınlananlar (priming) +
 * markPublicationsPendingSync ile işaretlenenler (bu turda verisi değişenler). Bekleyen işler
 * DB'de yaşar → site yazımı kesilse (süre sınırı/çökme/deploy) bile kaybolmaz, sonraki tur devam eder. */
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
        PENDING_SYNC,
      ));
    return rows.map((r) => r.mscId);
  });
}

/**
 * Verisi değişen MSC'lerin yayınlarını "site senkronu bekliyor" işaretler (pending_at damgası).
 * Kuyruk RAM'de değil DB'de: 15 dk site-yazma sınırı bir turu kesse, worker çökse ya da deploy
 * gelse bile bekleyen işler kaybolmaz — sonraki feed turu VE worker'daki bağımsız boşaltma
 * döngüsü (site-drain) kaldığı yerden gönderir. "Değişen ürün, sonraki senkron başlamadan
 * siteye kesin yazılmış olmalı" garantisinin temeli budur.
 * last_synced'e DOKUNMAZ (dedup korunur). Yeni veri geldiği için backoff sayaçları sıfırlanır:
 * taze değişiklik eski başarısızlıkların cezasını beklemeden hemen denenir. */
export async function markPublicationsPendingSync(tenantId: string, mscIds: string[]): Promise<number> {
  if (mscIds.length === 0) return 0;
  return withTenant(tenantId, async (tx) => {
    const res = await tx.update(schema.mscPublications)
      .set({ pendingAt: new Date(), syncAttempts: 0, lastSyncAttemptAt: null })
      .where(and(
        inArray(schema.mscPublications.mscId, mscIds),
        ne(schema.mscPublications.status, "removed"),
        // Yalnız drain'in gönderebileceği (hedefi olan) yayınları işaretle. Hedefsiz draft'a pending_at
        // basmak drain'de karşılığı olmayan HAYALET bekleyen üretir (backlog sayacını takılı gösterirdi).
        or(isNotNull(schema.mscPublications.wooProductId), ne(schema.mscPublications.externalSku, "")),
      ))
      .returning({ id: schema.mscPublications.id });
    return res.length;
  });
}

/**
 * Bekleyen işaretini CAS ile temizler: yalnız pending_at hâlâ OKUNAN değerse siler.
 * Yarış senaryosu (bu yüzden şart): drain fiyat P1'i hesaplayıp siteye yazarken feed senkronu
 * P2'yi işleyip YENİ pending_at basar; drain koşulsuz temizleseydi P2'nin işareti silinir ve
 * yeni fiyat ürün bir daha değişene dek siteye HİÇ gitmezdi. CAS'te eski damga uyuşmaz →
 * işaret kalır → P2 sonraki turda gider. Başarılı temizlikte backoff sayaçları da sıfırlanır. */
export async function clearPublicationPending(tenantId: string, id: string, expectedPendingAt: Date | null, opts: { keepAttempts?: boolean } = {}): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    // keepAttempts: pazaryeri OPTİMİSTİK-kabul yolunda kullanılır — batch KABUL edildi (uygulandığı henüz
    // doğrulanmadı) → pending temizlenir ama syncAttempts KORUNUR. Aksi halde her kabul sayacı 0'a çekip
    // reconcile-fail'in +1'ini sürekli ezer, üstel backoff hiç büyümez (kalıcı-hatalı üründe sonsuz resend).
    const set = opts.keepAttempts
      ? { pendingAt: null, pendingFields: null }
      : { pendingAt: null, pendingFields: null, syncAttempts: 0, lastSyncAttemptAt: null };
    await tx.update(schema.mscPublications)
      .set(set)
      .where(and(
        eq(schema.mscPublications.id, id),
        expectedPendingAt == null
          ? isNull(schema.mscPublications.pendingAt)
          // ms hassasiyetli kıyas: JS Date ms tutar, Postgres µs tutabilir — birebir eq
          // mikrosaniye farkı yüzünden meşru temizliği de reddederdi.
          : sql`date_trunc('milliseconds', ${schema.mscPublications.pendingAt}) = date_trunc('milliseconds', ${expectedPendingAt.toISOString()}::timestamptz)`,
      ));
  });
}

/**
 * İçerik alanı değişen MSC'lerin yayınlarını işaretler: pending_at + değişen alan adları
 * pending_fields'e BİRLEŞTİRİLİR (önceki bekleyen alanlar kaybolmaz — iki ayrı senkronda ayrı
 * alanlar değiştiyse ikisi de gider). Aynı kalıcı-kuyruk/CAS/backoff mekanizmasını paylaşır. */
export async function markPublicationsPendingContent(tenantId: string, entries: { id: string; fields: string[] }[]): Promise<void> {
  if (entries.length === 0) return;
  // Aynı alan kümesine sahip MSC'leri grupla → grup başına tek UPDATE.
  const groups = new Map<string, string[]>();
  for (const e of entries) {
    const key = JSON.stringify([...e.fields].sort());
    groups.set(key, [...(groups.get(key) ?? []), e.id]);
  }
  await withTenant(tenantId, async (tx) => {
    for (const [key, ids] of groups) {
      const fields = JSON.parse(key) as string[];
      // DİKKAT: now() DEĞİL — Postgres now() mikrosaniye tutar, JS Date milisaniye okur; CAS
      // karşılaştırması (clearPublicationPending) hiç uyuşmaz ve işaret ASLA temizlenemezdi
      // (her turda aynı içerik yeniden gönderilirdi). Test yakaladı; ms-hassasiyetli değer yazılır.
      await tx.execute(sql`
        update msc_publications set
          pending_at = ${new Date().toISOString()}::timestamptz, sync_attempts = 0, last_sync_attempt_at = null,
          pending_fields = (
            select coalesce(jsonb_agg(distinct e), '[]'::jsonb)
            from jsonb_array_elements_text(coalesce(pending_fields, '[]'::jsonb) || ${JSON.stringify(fields)}::jsonb) as t(e)
          )
        where msc_id = any(${sql`array[${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)}]`})
          and status <> 'removed'
      `);
    }
  });
}

export interface PendingSyncQueueRow {
  pubId: string; mscId: string; name: string; sku: string | null;
  channelName: string; channelType: string;
  pendingAt: Date | null; pendingFields: string[] | null;
  syncAttempts: number; lastSyncAttemptAt: Date | null;
  /** Son başarısız denemenin nedeni (channel_sync_logs'tan; yalnız syncAttempts>0 ise) → UI "neden bekliyor" gösterir. */
  lastError: string | null;
}

/**
 * "Güncelleme Sırası" ekranı: bu müşterinin site senkronu BEKLEYEN yayınları.
 * Backoff süzgeci BİLEREK yok — geri çekilmede bekleyenler de görünmeli ("kayboldu" sanılmasın);
 * UI kalan süreyi lastSyncAttemptAt + 5dk×2^min(attempts,6) ile tahmin eder. */
export async function listPendingSyncQueue(tenantId: string, opts: { limit?: number; feedId?: string; channelId?: string } = {}): Promise<PendingSyncQueueRow[]> {
  const limit = opts.limit ?? 200;
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications;
    const rows = await tx.select({
      pubId: p.id, mscId: p.mscId, name: schema.masterStockCards.name, sku: schema.masterStockCards.sku,
      channelName: schema.channels.name, channelType: schema.channels.type,
      pendingAt: p.pendingAt, pendingFields: p.pendingFields,
      syncAttempts: p.syncAttempts, lastSyncAttemptAt: p.lastSyncAttemptAt,
      // Denemesi olan yayınlar için son hata notu (channel_sync_logs). RLS + channel_id/msc_id ile scoped.
      lastError: sql<string | null>`case when ${p.syncAttempts} > 0 then (
        select l.note from channel_sync_logs l
        where l.channel_id = ${p.channelId} and l.msc_id = ${p.mscId} and l.action = 'error'
        order by l.created_at desc limit 1
      ) else null end`,
    })
      .from(p)
      .innerJoin(schema.masterStockCards, eq(schema.masterStockCards.id, p.mscId))
      .innerJoin(schema.channels, eq(schema.channels.id, p.channelId))
      .where(and(
        or(isNotNull(p.wooProductId), ne(p.externalSku, "")),
        ne(p.status, "removed"),
        eq(schema.channels.status, true),
        isNull(schema.masterStockCards.deletedAt),
        ...(opts.feedId ? [eq(schema.masterStockCards.feedId, opts.feedId)] : []),
        ...(opts.channelId ? [eq(p.channelId, opts.channelId)] : []),
        sql`(
          ${p.pendingAt} is not null
          or ((${p.updateFields} is null or ${p.updateFields} @> '["price"]'::jsonb) and ${p.lastSyncedPrice} is null)
          or ((${p.updateFields} is null or ${p.updateFields} @> '["stock"]'::jsonb) and ${p.lastSyncedStock} is null)
        )`,
      ))
      .orderBy(sql`${p.lastSyncAttemptAt} asc nulls first`, sql`${p.pendingAt} asc nulls last`)
      .limit(limit);
    return rows as PendingSyncQueueRow[];
  });
}

/** Başarısız yazım denemesini kaydeder → üstel geri çekilme büyür (PENDING_SYNC seçimi seyrekleşir).
 *  İşaret SİLİNMEZ: iş kaybolmaz, yalnız bir sonraki deneme ötelenir.
 *  ensurePending: yaz-doğrula SAPMASINDA şart — last_synced o dalda Woo'nun gerçek değeriyle
 *  DOLDURULUR (priming koşulu düşer); pending_at da boşsa ürün kuyruktan tamamen çıkar ve
 *  "uygulanana kadar yeniden dene" vaadi bir denemede biterdi. coalesce mevcut damgayı korur. */
export async function bumpPublicationSyncAttempt(tenantId: string, id: string, opts: { ensurePending?: boolean; pendingField?: string } = {}): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    await tx.update(schema.mscPublications)
      .set({
        syncAttempts: sql`${schema.mscPublications.syncAttempts} + 1`,
        lastSyncAttemptAt: new Date(),
        ...(opts.ensurePending ? { pendingAt: sql`coalesce(${schema.mscPublications.pendingAt}, ${new Date().toISOString()}::timestamptz)` } : {}),
        // Sayısal değerler doğrulansa da uygulanmayan meta alanı dedup tarafından düşürülmesin.
        ...(opts.pendingField ? { pendingFields: sql`(
          select coalesce(jsonb_agg(distinct e), '[]'::jsonb)
          from jsonb_array_elements_text(coalesce(${schema.mscPublications.pendingFields}, '[]'::jsonb) || ${JSON.stringify([opts.pendingField])}::jsonb) as t(e)
        )` } : {}),
      })
      .where(eq(schema.mscPublications.id, id));
  });
}

/**
 * TÜM müşterilerde site senkronu bekleyen yayınlar — worker'ın bağımsız boşaltma (drain) döngüsü
 * için. Admin erişimi (getDb): worker tenant bağlamı olmadan tarar. limit: tur başına üst sınır;
 * kalanlar sonraki drain turunda alınır (5 dk'da bir), hiçbir iş kaybolmaz. */
export async function listPendingSitePublications(limit = 400): Promise<{ tenantId: string; mscId: string }[]> {
  const db = getDb();
  const rows = await db.selectDistinct({ tenantId: schema.mscPublications.tenantId, mscId: schema.mscPublications.mscId, lastSyncAttemptAt: schema.mscPublications.lastSyncAttemptAt, pendingAt: schema.mscPublications.pendingAt })
    .from(schema.mscPublications)
    .innerJoin(schema.masterStockCards, eq(schema.masterStockCards.id, schema.mscPublications.mscId))
    .innerJoin(schema.channels, eq(schema.channels.id, schema.mscPublications.channelId))
    .where(and(
      or(isNotNull(schema.mscPublications.wooProductId), ne(schema.mscPublications.externalSku, "")),
      ne(schema.mscPublications.status, "removed"),
      // Pasif kanaldaki yayınlar drain'e HİÇ girmesin: last_synced NULL (priming) olduğundan clearDead
      // pending_at'i temizlese de her turda yeniden seçilip sonsuz dönüyorlardı (M8/M31).
      eq(schema.channels.status, true),
      isNull(schema.masterStockCards.deletedAt),
      PENDING_SYNC,
      // Gönderimi zamanlanmış pazaryeri kanalları drain'e girmez (bekleyenleri listenin başını tıkayıp diğer siteleri
      // aç bırakırdı); onları worker'ın zamanlama turu kendi saatinde gönderir (listPendingMscIdsForChannel).
      sql`coalesce(${schema.channels.settings}->'mpSchedule'->>'mode', 'instant') = 'instant'`,
    ))
    // Hiç denenmemişler önce (starvation önleme): sıralama olmasaydı LIMIT hep aynı "ölü" kümeyi
    // döndürüp taze bekleyenleri sonsuza dek aç bırakabilirdi. selectDistinct + orderBy uyumu için
    // sıralama kolonları da seçiliyor (Postgres şartı); dönüşte kullanılmıyorlar.
    .orderBy(sql`${schema.mscPublications.lastSyncAttemptAt} asc nulls first`, sql`${schema.mscPublications.pendingAt} asc nulls last`)
    .limit(limit);
  // selectDistinct sıralama kolonlarını (lastSyncAttemptAt/pendingAt) da içerdiğinden distinct anahtarı
  // (tenant, msc, sync-zamanları) oluyor → aynı mscId farklı zaman damgalarıyla birden çok satır dönebilir.
  // Drain aynı MSC için syncPublishedPricesFor'u tekrar tekrar çağırıp slotları bölmesin diye tenant+msc
  // bazında tekilleştir (ilk görüleni tut → orderBy sıralaması korunur) (L84/L27).
  const seen = new Set<string>();
  const out: { tenantId: string; mscId: string }[] = [];
  for (const r of rows) {
    const key = `${r.tenantId}:${r.mscId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ tenantId: r.tenantId, mscId: r.mscId });
  }
  return out;
}

/** Zamanlanmış pazaryeri turu: bu kanalda gönderim bekleyen kartlar (RLS-bypass, worker). */
export async function listPendingMscIdsForChannel(channelId: string, limit = 2000): Promise<string[]> {
  const rows = await getDb().selectDistinct({ mscId: schema.mscPublications.mscId }).from(schema.mscPublications)
    .innerJoin(schema.masterStockCards, eq(schema.masterStockCards.id, schema.mscPublications.mscId))
    .where(and(eq(schema.mscPublications.channelId, channelId), eq(schema.mscPublications.status, "published"),
      ne(schema.mscPublications.externalSku, ""), isNull(schema.masterStockCards.deletedAt), PENDING_SYNC))
    .limit(limit);
  return rows.map((r) => r.mscId);
}

export interface PublicationRow {
  id: string; tenantId: string; mscId: string; channelId: string;
  wooProductId: number | null; taxClass: string | null;
  /** 0209: varyasyon yayını ise ana ürün id (woo_product_id = varyasyon). */
  wooParentId: number | null;
  brandId: number | null; brandName: string | null; categoryId: number | null; categoryName: string | null;
  externalSku: string | null; quantityUnitId: number | null; taxCategoryId: number | null; updateFields: string[] | null;
  mpAttributes: { attributeId: number; attributeValueId?: number; customAttributeValue?: string }[] | null;
  mpBatchId: string | null; cargoCompanyId: number | null; mpShipmentTemplate: string | null; mpMaxStock: number | null; mpMarkupPct: string | null;
  /** 0204: buybox'a göre otomatik fiyat (KDV dahil); null = normal fiyat. */
  mpAutoPrice: string | null; mpAutoPriceAt: Date | null; mpAutoNote: string | null;
  manualStock: number; featured: boolean; saleEnabled: boolean; salePercent: string | null;
  saleFrom: Date | null; saleTo: Date | null; status: PublicationStatus; mediaIds: number[]; videosHash: string | null;
  lastSyncedPrice: string | null; lastSyncedStock: number | null;
  pendingAt: Date | null; pendingFields: string[] | null; syncAttempts: number; lastSyncAttemptAt: Date | null;
  lastPublishedAt: Date | null; createdAt: Date; updatedAt: Date;
}

export interface PublicationInput {
  mscId: string; channelId: string;
  taxClass?: string | null; brandId?: number | null; brandName?: string | null;
  categoryId?: number | null; categoryName?: string | null;
  externalSku?: string | null; quantityUnitId?: number | null; taxCategoryId?: number | null; updateFields?: string[] | null;
  mpAttributes?: { attributeId: number; attributeValueId?: number; customAttributeValue?: string }[] | null;
  mpBatchId?: string | null; cargoCompanyId?: number | null; mpShipmentTemplate?: string | null; mpMaxStock?: number | null; mpMarkupPct?: string | null;
  manualStock?: number; expectedManualStock?: number; featured?: boolean;
  /** Manuel stok değişikliği Değişiklik Geçmişi'ne bu kullanıcı adına yazılır (yoksa "sistem"). */
  auditUserId?: string | null;
  saleEnabled?: boolean; salePercent?: string | null; saleFrom?: Date | null; saleTo?: Date | null;
}

const SETTINGS = ["taxClass", "brandId", "brandName", "categoryId", "categoryName", "externalSku", "quantityUnitId", "taxCategoryId", "updateFields", "mpAttributes", "mpBatchId", "cargoCompanyId", "mpShipmentTemplate", "mpMaxStock", "mpMarkupPct", "manualStock", "featured", "saleEnabled", "salePercent", "saleFrom", "saleTo"] as const;

/** Manuel (ek) stok değişikliğini ürünün Değişiklik Geçmişi'ne yazar (audit_logs; entity=msc). Çağıranın işleminde. */
export async function logManualStockChange(tx: Parameters<Parameters<typeof withTenant>[1]>[0], tenantId: string,
  e: { mscId: string; channelId: string; from: number; to: number; userId: string | null; action: string; note?: string }): Promise<void> {
  const [info] = await tx.select({ name: schema.masterStockCards.name, channel: schema.channels.name })
    .from(schema.masterStockCards).innerJoin(schema.channels, eq(schema.channels.id, e.channelId))
    .where(eq(schema.masterStockCards.id, e.mscId)).limit(1);
  await tx.insert(schema.auditLogs).values({ tenantId, userId: e.userId, action: e.action, entity: "msc", entityId: e.mscId,
    meta: { name: info?.name ?? null, note: e.note ?? null,
      changes: [{ field: `manualStock:${e.channelId}`, label: `Manuel ek stok (${info?.channel ?? "site"})`, from: String(e.from), to: String(e.to) }] } });
}

/** Toplu alan düzenleme > Manuel Stok: hedef kartların seçili site(ler)deki yayın kayıtlarına aynı manuel ek
 *  stoğu yazar. Kayıt OLUŞTURMAZ (yalnız var olan yayınlar). Değişen her kayıt Değişiklik Geçmişi'ne yazılır;
 *  yayındakiler senkron kuyruğuna işaretlenir (site stoğu = kart stoğu + ek stok, drain ≤5 dk'da gönderir).
 *  Sipariş-düşüm dönemi (manual_stock_started_at) DB tetikleyicisiyle yeniden başlar — elle düzenlemeyle aynı. */
export async function bulkSetPublicationManualStock(tenantId: string, mscIds: string[], qty: number,
  opts: { channelId?: string | null; userId?: string | null } = {}): Promise<{ updated: number }> {
  if (!Number.isInteger(qty) || qty < 0) throw new Error("Manuel stok sıfır veya pozitif tam sayı olmalıdır.");
  const ids = [...new Set(mscIds)].filter(Boolean);
  if (!ids.length) return { updated: 0 };
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications, m = schema.masterStockCards, ch = schema.channels;
    const rows = await tx.select({ id: p.id, mscId: p.mscId, channelId: p.channelId, prev: p.manualStock, mscName: m.name, channel: ch.name })
      .from(p).innerJoin(m, eq(m.id, p.mscId)).innerJoin(ch, eq(ch.id, p.channelId))
      .where(and(inArray(p.mscId, ids), sql`${p.manualStock} <> ${qty}`, opts.channelId ? eq(p.channelId, opts.channelId) : undefined))
      .for("update", { of: p });
    if (!rows.length) return { updated: 0 };
    const pubIds = rows.map((r) => r.id);
    await tx.update(p).set({ manualStock: qty, manualStockExhaustedAt: null, updatedAt: new Date() }).where(inArray(p.id, pubIds));
    await tx.update(p).set({ pendingAt: sql`greatest(clock_timestamp(), ${p.pendingAt} + interval '1 millisecond')`, syncAttempts: 0, lastSyncAttemptAt: null })
      .where(and(inArray(p.id, pubIds), eq(p.status, "published")));
    for (let i = 0; i < rows.length; i += 500) {
      await tx.insert(schema.auditLogs).values(rows.slice(i, i + 500).map((r) => ({
        tenantId, userId: opts.userId ?? null, action: "msc.manual-stock", entity: "msc", entityId: r.mscId,
        meta: { name: r.mscName, bulk: true, changes: [{ field: `manualStock:${r.channelId}`, label: `Manuel ek stok (${r.channel})`, from: String(r.prev), to: String(qty) }] },
      })));
    }
    return { updated: rows.length };
  });
}

/** Toplu manuel stok hedef seçimi: seçili kartların yayın kaydı olan siteler (kayıt sayısı + ek stoğu olan sayısı). */
export async function listManualStockTargets(tenantId: string, mscIds: string[]): Promise<{ id: string; name: string; pubs: number; withStock: number }[]> {
  const ids = [...new Set(mscIds)].filter(Boolean);
  if (!ids.length) return [];
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications, ch = schema.channels;
    const rows = await tx.select({ id: ch.id, name: ch.name, pubs: sql<number>`count(*)::int`, withStock: sql<number>`count(*) filter (where ${p.manualStock} > 0)::int` })
      .from(p).innerJoin(ch, eq(ch.id, p.channelId)).where(inArray(p.mscId, ids)).groupBy(ch.id, ch.name).orderBy(asc(ch.name));
    return rows;
  });
}

/** (mscId, channelId) yayın ayarlarını oluşturur/günceller. */
export async function upsertPublication(tenantId: string, input: PublicationInput): Promise<{ id: string }> {
  if (input.manualStock !== undefined && (!Number.isInteger(input.manualStock) || input.manualStock < 0)) {
    throw new Error("Manuel stok sıfır veya pozitif tam sayı olmalıdır.");
  }
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications;
    const set: Record<string, unknown> = {};
    for (const k of SETTINGS) if (input[k] !== undefined) set[k] = input[k];
    // Manuel (ek) stok sitede görünen stoğu doğrudan değiştirir → önceki değer okunup değişiklik geçmişe yazılır.
    const [prevManual] = input.manualStock === undefined ? [] : await tx.select({ manualStock: p.manualStock })
      .from(p).where(and(eq(p.mscId, input.mscId), eq(p.channelId, input.channelId))).limit(1);
    const [row] = await tx.insert(p)
      .values({ tenantId, mscId: input.mscId, channelId: input.channelId, ...set } as typeof p.$inferInsert)
      .onConflictDoUpdate({
        target: [p.mscId, p.channelId], set: { ...set, updatedAt: new Date() },
        ...(input.manualStock !== undefined && input.expectedManualStock !== undefined
          ? { setWhere: eq(p.manualStock, input.expectedManualStock) } : {}),
      })
      .returning({ id: p.id });
    if (!row) throw new Error("Manuel stok bu sırada değişti. Sayfayı yenileyip tekrar deneyin.");
    const before = prevManual?.manualStock ?? 0;
    if (input.manualStock !== undefined && input.manualStock !== before) {
      await logManualStockChange(tx, tenantId, { mscId: input.mscId, channelId: input.channelId, from: before, to: input.manualStock,
        userId: input.auditUserId ?? null, action: "msc.manual-stock" });
    }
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

export async function setPublicationResult(tenantId: string, id: string, r: { wooProductId?: number | null; wooParentId?: number | null; mediaIds?: number[]; videosHash?: string | null; status?: PublicationStatus; lastPublishedAt?: Date | null; mpBatchId?: string | null; mpBatchAt?: Date | null }): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    await tx.update(schema.mscPublications).set({ ...r, updatedAt: new Date() }).where(eq(schema.mscPublications.id, id));
  });
}

/** Pazaryeri batch'i BAŞARISIZ döndü (kabul edildi ama uygulanmadı): last_synced'i sıfırla → alreadySynced
 *  "değişti" desin, pending işaretle → drain backoff'la YENİDEN gönderir; izlenen batch id'yi temizle. */
export async function markPublicationBatchFailed(tenantId: string, id: string, expectedBatchId: string): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    await tx.update(schema.mscPublications).set({
      lastSyncedPrice: null, lastSyncedStock: null, mpBatchId: null, mpBatchAt: null,
      pendingAt: sql`coalesce(${schema.mscPublications.pendingAt}, now())`,
      syncAttempts: sql`${schema.mscPublications.syncAttempts} + 1`,
      lastSyncAttemptAt: new Date(), updatedAt: new Date(),
    // CAS: yalnız DOĞRULANAN batch hâlâ açıksa yaz. Reconcile getBatchStatus beklerken drain yeni bir batch
    // (B2) basıp mpBatchId'yi değiştirdiyse eski (B1) sonucuna göre last_synced'i sıfırlamak B2'nin optimistik
    // durumunu bozardı → eşleşmezse hiçbir şey yapma (B2 korunur, kendi turunda reconcile edilir).
    }).where(and(eq(schema.mscPublications.id, id), eq(schema.mscPublications.mpBatchId, expectedBatchId)));
  });
}

/** Pazaryeri batch'i TEYİT edildi (done&failed=0) YA DA yaş sınırıyla izlemeden düşürüldü: batch id'yi temizle
 *  + syncAttempts'i sıfırla (temiz başarı). CAS'li — yalnız doğrulanan batch hâlâ açıksa (daha yeni B2 gelmemişse). */
export async function markPublicationBatchDone(tenantId: string, id: string, expectedBatchId: string): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    await tx.update(schema.mscPublications)
      .set({ mpBatchId: null, mpBatchAt: null, syncAttempts: 0, updatedAt: new Date() })
      .where(and(eq(schema.mscPublications.id, id), eq(schema.mscPublications.mpBatchId, expectedBatchId)));
  });
}

/** TÜM müşterilerde açık (henüz teyit edilmemiş) pazaryeri batch'i olan yayınlar — worker'ın bağımsız
 *  reconciliation döngüsü için. Batch id'si dolu = gönderim kabul edildi ama sonucu (done/failed) sorgulanmadı. */
export async function listOpenMpBatchPublications(limit = 400): Promise<{ tenantId: string; pubId: string; mscId: string; channelId: string; mpBatchId: string; externalSku: string | null; mpBatchAt: Date | null }[]> {
  const db = getDb();
  const rows = await db.select({
    tenantId: schema.mscPublications.tenantId, pubId: schema.mscPublications.id, mscId: schema.mscPublications.mscId,
    channelId: schema.mscPublications.channelId, mpBatchId: schema.mscPublications.mpBatchId, externalSku: schema.mscPublications.externalSku,
    mpBatchAt: schema.mscPublications.mpBatchAt,
  })
    .from(schema.mscPublications)
    .innerJoin(schema.channels, eq(schema.channels.id, schema.mscPublications.channelId))
    .where(and(
      isNotNull(schema.mscPublications.mpBatchId),
      ne(schema.mscPublications.mpBatchId, ""),
      // mpBatchAt YALNIZ fiyat/stok senkron accept yolunda set edilir → reconcile SADECE onları alır. Ürün
      // OLUŞTURMA batch'i (publishToMarketplace, upsertPublication ile mpBatchId yazar ama mpBatchAt yazmaz)
      // ve migration öncesi eski satırlar HARİÇ tutulur (yanlış endpoint/semantikle uzlaştırma yapılmasın).
      isNotNull(schema.mscPublications.mpBatchAt),
      ne(schema.mscPublications.status, "removed"),
      eq(schema.channels.status, true),
    ))
    .orderBy(schema.mscPublications.lastSyncAttemptAt)
    .limit(limit);
  return rows.map((r) => ({ ...r, mpBatchId: r.mpBatchId as string }));
}

/** Uzak yazımı pending damgasıyla aynı kilit altında tamamlar. Daha yeni senkron bitmiş
 * olsa bile eski yanıt yeniden kuyruk açar; eski stok son yazan olarak kanalda kalamaz.
 * NULL damga ayırt edilemez (NULL→yeni iş→NULL): güvenli olarak bir doğrulama turu ister. */
export async function completePublicationSync(
  tenantId: string, id: string, expectedPendingAt: Date | null,
  price: number | null, stock: number | null,
  opts: { keepAttempts?: boolean; keepPending?: boolean } = {},
): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications;
    const [current] = await tx.select({ pendingAt: p.pendingAt }).from(p).where(eq(p.id, id)).for("update");
    if (!current) return;
    const matches = expectedPendingAt != null && current.pendingAt != null
      && current.pendingAt.getTime() === expectedPendingAt.getTime();
    const set: Record<string, unknown> = {};
    if (price != null) set.lastSyncedPrice = matches ? price.toFixed(2) : null;
    if (stock != null) set.lastSyncedStock = matches ? stock : null;
    if (matches && !opts.keepPending) {
      set.pendingAt = null;
      set.pendingFields = null;
    } else if (!matches) {
      // Doğrulanmamış uzak yazımda hangi değer uygulandı bilinmez; iki dedup alanını da yenilet.
      set.lastSyncedPrice = null;
      set.lastSyncedStock = null;
      set.pendingAt = new Date(Math.max(Date.now(), (current.pendingAt?.getTime() ?? 0) + 1, (expectedPendingAt?.getTime() ?? 0) + 1));
    }
    if (!opts.keepAttempts && !opts.keepPending) {
      set.syncAttempts = 0;
      set.lastSyncAttemptAt = null;
    }
    if (Object.keys(set).length) await tx.update(p).set(set).where(eq(p.id, id));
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

/** Site detayı backlog kartı: bu kanalda drain'in GERÇEKTEN göndereceği senkron-bekleyen ÜRÜN sayısı.
 *  listPendingSitePublications ile BİREBİR aynı üyelik koşulu (yalnız backoff-zamanlama kapısı hariç, o
 *  "ne zaman"ı belirler, "kaç tane"yi değil): hedefi olan (woo_product_id VEYA external_sku), kaldırılmamış,
 *  kartı silinmemiş, AKTİF kanaldaki, pending_at damgalı VEYA hiç senkronlanmamış (priming) yayınlar.
 *  Not: hedefi olmayan draft yayınlar (woo_product_id de external_sku de yok) drain'e HİÇ girmez —
 *  onları saymak sayacı sonsuza dek takılı gösterirdi (5540 hayalet draft vakası). */
export async function countChannelPendingSync(tenantId: string, channelId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ n: sql<number>`count(distinct ${schema.mscPublications.mscId})::int` })
      .from(schema.mscPublications)
      .innerJoin(schema.masterStockCards, eq(schema.masterStockCards.id, schema.mscPublications.mscId))
      .innerJoin(schema.channels, eq(schema.channels.id, schema.mscPublications.channelId))
      .where(and(
        eq(schema.mscPublications.channelId, channelId),
        ne(schema.mscPublications.status, "removed"),
        or(isNotNull(schema.mscPublications.wooProductId), ne(schema.mscPublications.externalSku, "")),
        isNull(schema.masterStockCards.deletedAt),
        eq(schema.channels.status, true),
        sql`(
          ${schema.mscPublications.pendingAt} is not null
          or ((${schema.mscPublications.updateFields} is null or ${schema.mscPublications.updateFields} @> '["price"]'::jsonb) and ${schema.mscPublications.lastSyncedPrice} is null)
          or ((${schema.mscPublications.updateFields} is null or ${schema.mscPublications.updateFields} @> '["stock"]'::jsonb) and ${schema.mscPublications.lastSyncedStock} is null)
        )`,
      ));
    return Number(rows[0]?.n ?? 0);
  });
}

export async function deletePublication(tenantId: string, id: string): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    await tx.delete(schema.mscPublications).where(eq(schema.mscPublications.id, id));
  });
}

/**
 * Sitede ARTIK OLMAYAN (kullanıcı siteden manuel silmiş) ürünlerin bu kanaldaki yayın kayıtlarını topluca düşürür
 * (handleSiteNotFound'un toplu, Woo-çağrısız hâli): woo_product_id=null + status='draft' → ürün İşlem Bekleyenler'e
 * döner. keepWooIds = sitede HÂLÂ DURAN ürün id'leri; SADECE bunların DIŞINDAKİ woo-id'li yayınlar düşürülür
 * (gerçekten duran ürünler öksüz kalmaz). GÜVENLİK: keepWooIds'i çağıran, siteden SAĞLIKLI okuduğunda verir
 * (0-okuma katalog-silme guard'ı çağıran tarafta — [[feed-zero-read-catalog-wipe]]). Woo çağrısı YOK (hızlı).
 */
export async function cleanupChannelDeletedPublications(tenantId: string, channelId: string, keepWooIds: number[]): Promise<{ dropped: number }> {
  return withTenant(tenantId, async (tx) => {
    const keep = [...new Set(keepWooIds.filter((n) => Number.isFinite(n) && n > 0))];
    const notInKeep = keep.length
      ? sql`and woo_product_id <> all(array[${sql.join(keep.map((i) => sql`${i}::int`), sql`, `)}])`
      : sql``;
    const res = await tx.execute(sql`
      update msc_publications
      set woo_product_id = null, media_ids = '[]'::jsonb, status = 'draft', last_published_at = null, pending_at = null, updated_at = now()
      where channel_id = ${channelId} and woo_product_id is not null ${notInKeep}
      returning id
    `);
    const list = (res as unknown as { rows?: unknown[] }).rows ?? (res as unknown as unknown[]);
    return { dropped: (list as unknown[]).length };
  });
}

/** Seçili kartların kaldırılabilir Woo yayınları; tek tenant kapsamlı sorgu. */
export async function listSelectedWooPublications(tenantId: string, mscIds: string[]) {
  if (!mscIds.length) return [];
  return withTenant(tenantId, tx => tx.select({
    mscId: schema.mscPublications.mscId,
    channelId: schema.channels.id,
    channelName: schema.channels.name,
  }).from(schema.mscPublications)
    .innerJoin(schema.channels, eq(schema.channels.id, schema.mscPublications.channelId))
    .where(and(
      inArray(schema.mscPublications.mscId, mscIds),
      // "removed" = ürün XML'den düşünce sitede SİLİNMEDEN stoğu 0'a çekilmiş yayın (Woo ID korunur): ürün sitede durur,
      // toplu siteden silmede de seçilebilmeli (aksi hâlde "23 ürün var ama 15'i silinebiliyor").
      inArray(schema.mscPublications.status, ["published", "removed"]),
      isNotNull(schema.mscPublications.wooProductId),
      eq(schema.channels.type, "woocommerce"),
    )));
}

/** Yayınları senkron kuyruğuna al + bekleyen alan(lar)ı ekle (ör. "orderIncrement" → _vst_min_qty, "weight" → Woo
 *  ağırlık). Fiyat/stok aynı kalsa bile drain bu alanları gönderir. Yalnız Woo (bağlı) yayınlar. */
export async function markPublicationsPendingFields(tenantId: string, mscIds: string[], fields: string[]): Promise<number> {
  if (!mscIds.length || !fields.length) return 0;
  return withTenant(tenantId, async (tx) => {
    const r = await tx.execute(sql`UPDATE msc_publications p SET pending_at = now(), sync_attempts = 0, last_sync_attempt_at = null, updated_at = now(),
        pending_fields = (select coalesce(jsonb_agg(distinct e), '[]'::jsonb) from jsonb_array_elements(coalesce(p.pending_fields, '[]'::jsonb) || ${JSON.stringify(fields)}::jsonb) e)
      WHERE p.status = 'published' AND p.woo_product_id IS NOT NULL AND p.msc_id IN (${sql.join(mscIds.map((i) => sql`${i}::uuid`), sql`, `)})
      RETURNING p.id`);
    return ((r as { rows?: unknown[] }).rows ?? (r as unknown as unknown[])).length;
  });
}

/** Bir kanalda Woo ürün id'sine bağlı yayın (hangi karta bağlı?) — "sitedeki ürünle eşleştir" çakışma kontrolü. */
/** Bir yayın kaydını (sitedeki ürün bağı) başka karta taşır. Çöpteki karta bağlı kalmış canlı yayını, aynı ürünün
 *  canlı kartına almak için (aksi halde yayın çöpteki kartta kalır → ürün hiçbir listede görünmez). Hedef kartın aynı
 *  sitedeki CANLI OLMAYAN kaydı (ör. "mükerrer SKU" ile başarısız yeni ürün denemesi) düşürülür; hedefte canlı kayıt varsa
 *  taşınmaz. Fiyat/stok hemen senkron kuyruğuna işaretlenir. */
export async function movePublicationToMsc(tenantId: string, publicationId: string, toMscId: string): Promise<{ ok: boolean; error?: string }> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications;
    const [pub] = await tx.select({ id: p.id, channelId: p.channelId, mscId: p.mscId }).from(p).where(eq(p.id, publicationId)).limit(1).for("update");
    if (!pub) return { ok: false, error: "Yayın kaydı bulunamadı." };
    if (pub.mscId === toMscId) return { ok: true };
    const live = sql`(${p.wooProductId} is not null or (coalesce(${p.externalSku}, '') <> '' and ${p.status} = 'published'))`;
    const [clash] = await tx.select({ id: p.id }).from(p).where(and(eq(p.mscId, toMscId), eq(p.channelId, pub.channelId), live)).limit(1);
    if (clash) return { ok: false, error: "Hedef kartın bu sitede zaten canlı bir yayını var." };
    await tx.delete(p).where(and(eq(p.mscId, toMscId), eq(p.channelId, pub.channelId), sql`not ${live}`));
    await tx.update(p).set({ mscId: toMscId, status: "published", pendingAt: new Date(), syncAttempts: 0, lastSyncAttemptAt: null, updatedAt: new Date() })
      .where(eq(p.id, pub.id));
    return { ok: true };
  });
}

export async function findPublicationByWooId(tenantId: string, channelId: string, wooProductId: number): Promise<{ id: string; mscId: string; mscName: string | null } | null> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.mscPublications, m = schema.masterStockCards;
    const [row] = await tx.select({ id: p.id, mscId: p.mscId, mscName: m.name }).from(p).leftJoin(m, eq(m.id, p.mscId))
      .where(and(eq(p.channelId, channelId), eq(p.wooProductId, wooProductId))).limit(1);
    return row ?? null;
  });
}
