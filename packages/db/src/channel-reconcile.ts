import { and, asc, desc, eq, gt, gte, ilike, isNotNull, lt, lte, or, sql, count } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

// Eşik değerleri: "düşük/kârsız" = marj [0,5) ; "şüpheli" = marj >%500 veya net maliyet ≈ 0 (bozuk eşleşme).
export const RECONCILE_LOW_MARGIN = 5;
export const RECONCILE_SUSPICIOUS_MARGIN = 500;
// İsim benzerliği (site adı ↔ havuz adı) bu eşiğin altındaysa "muhtemel yanlış eşleşme" say.
export const RECONCILE_NAME_SIM_MIN = 0.30;

const rowsOf = (r: unknown): Record<string, unknown>[] =>
  ((r as { rows?: unknown[] }).rows ?? (r as unknown[])) as Record<string, unknown>[];

export interface ReconcileItemInput {
  wooId: number; wooName: string; sku: string; wooPrice: number | null; wooStock: number | null;
  wooVat?: number | null; wooCategory?: string | null;
  matched: boolean; feedName: string | null; feedSku: string | null; costTry: number | null; listTry: number | null;
  marginPct: number | null; feedMarginPct: number | null; proposedPrice: number | null; supplierCount: number;
}
export interface ReconcileItemRow {
  id: string; channelId: string; channelName?: string; wooId: number; wooName: string; sku: string;
  wooPrice: string | null; wooStock: number | null; matched: boolean; feedName: string | null;
  costTry: string | null; listTry: string | null; marginPct: string | null;
  feedMarginPct: string | null; proposedPrice: string | null;
  adoptedMscId: string | null; supplierCount: number;
  nameSim: string | null; matchStatus: string; chosenFeedProductId: string | null;
}
export interface ReconcileQuery { pageIndex: number; pageSize: number; search?: string; sort?: { id: string; desc: boolean } }
export interface ReconcileFilter { onlyMatched?: boolean; onlySiteOnly?: boolean; onlyLoss?: boolean; onlyLowMargin?: boolean; onlySuspicious?: boolean; onlyAdopted?: boolean; onlyNameMismatch?: boolean; onlyMultiSource?: boolean; onlyNeedsReview?: boolean; onlyRejected?: boolean; onlyAdoptable?: boolean; channelId?: string;
  /** Raporlar: henüz manuel karta çevrilmemiş satırlar · yalnız aktif SİTE kanalları (pazaryeri taraması hariç). */
  notAdopted?: boolean; siteChannelsOnly?: boolean }

/** Bir kanalın eski tarama satırlarını sil (yeni taramadan önce). */
export async function clearReconcileItems(tenantId: string, channelId: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.channelReconcileItems).where(eq(schema.channelReconcileItems.channelId, channelId)));
}

export interface ReconcileAgg { total: number; matched: number; siteOnly: number; profitable: number; breakeven: number; loss: number; suspicious: number; nameMismatch: number; multiSource: number; rejected: number; avgMarginPct: number | null; medianMarginPct: number | null }
/** Saklanmış tarama satırlarından özet (medyan dahil) — tarama bitince finalize için.
 * profitable = marj ≥%5 (sağlıklı) · breakeven = [0,5) kârsız/düşük · loss = marj <0 zararına · suspicious = >%500 veya maliyet≈0.
 * avg, şüpheli aşırı-değerler (>%500) hariç hesaplanır → temsili kalır (medyan zaten dayanıklı). */
export async function getReconcileAgg(tenantId: string, channelId: string): Promise<ReconcileAgg> {
  const LOW = RECONCILE_LOW_MARGIN, SUS = RECONCILE_SUSPICIOUS_MARGIN;
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(sql`
      select
        count(*)::int as total,
        count(*) filter (where matched)::int as matched,
        count(*) filter (where ${SITE_ONLY_PENDING})::int as site_only,
        count(*) filter (where margin_pct >= ${LOW})::int as profitable,
        count(*) filter (where matched and margin_pct >= 0 and margin_pct < ${LOW})::int as breakeven,
        count(*) filter (where margin_pct < 0)::int as loss,
        count(*) filter (where matched and (margin_pct > ${SUS} or coalesce(cost_try,0) <= 0.01))::int as suspicious,
        count(*) filter (where matched and match_status <> 'rejected' and coalesce(name_sim, 1) < ${RECONCILE_NAME_SIM_MIN})::int as name_mismatch,
        count(*) filter (where matched and supplier_count > 1 and match_status = 'auto')::int as multi_source,
        count(*) filter (where match_status = 'rejected')::int as rejected,
        avg(margin_pct) filter (where margin_pct is not null and margin_pct <= ${SUS}) as avg_margin,
        percentile_cont(0.5) within group (order by margin_pct) filter (where margin_pct is not null) as median_margin
      from channel_reconcile_items where channel_id = ${channelId}
    `);
    const list = (rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown[]);
    const r = (list as Record<string, unknown>[])[0] ?? {};
    return {
      total: Number(r.total ?? 0), matched: Number(r.matched ?? 0), siteOnly: Number(r.site_only ?? 0),
      profitable: Number(r.profitable ?? 0), breakeven: Number(r.breakeven ?? 0), loss: Number(r.loss ?? 0),
      suspicious: Number(r.suspicious ?? 0),
      nameMismatch: Number(r.name_mismatch ?? 0), multiSource: Number(r.multi_source ?? 0), rejected: Number(r.rejected ?? 0),
      avgMarginPct: r.avg_margin != null ? Number(r.avg_margin) : null,
      medianMarginPct: r.median_margin != null ? Number(r.median_margin) : null,
    };
  });
}

/**
 * Son taramayı SİTEYE DOKUNMADAN havuzdan yeniden hesaplar: saklanan Woo satırlarının (sku, woo_price)
 * üzerine feed_products'tan güncel net maliyet / marj / önerilen fiyatı yazar. Woo isteği YOK —
 * geliştirme/iyileştirmeler son tarama üzerinden yapılabilir, site yorulmaz.
 * targetMargin: feed/tedarikçide varsayılan kâr marjı yoksa önerilen fiyat için yedek marj (%).
 */
export async function recomputeReconcileFromPool(tenantId: string, channelId: string, targetMargin?: number | null): Promise<void> {
  const tm = targetMargin != null && Number.isFinite(targetMargin) ? targetMargin : null;
  await withTenant(tenantId, async (tx) => {
    // KDV dahil site fiyatı ise gerçek kâr/marj KDV'siz satıştan hesaplanır (yoksa KDV kâr sanılır).
    // KDV'siz satış = woo_price / (1 + oran/100); oran eşleşen ürünün KDV oranıdır (bilinmezse ayrılmaz).
    const chRow = rowsOf(await tx.execute(sql`select prices_tax_inclusive from channels where id = ${channelId}`))[0];
    const taxInc = !!chRow?.prices_tax_inclusive;
    const netWoo = taxInc ? sql`(c.woo_price / (1 + coalesce(fm.vat, 0) / 100))` : sql`c.woo_price`;
    // 1) Havuzda eşleşenler: en ucuz kaynağın net maliyeti + feed/tedarikçi marjı (bulkCreateMscFromProducts önceliği).
    await tx.execute(sql`
      with fm as (
        select p.match_value as key,
               min(nc.net_cost) as cost,
               min(p.price_converted) as list,
               count(distinct p.supplier_id)::int as sup_count,
               (array_agg(p.name order by nc.net_cost nulls last))[1] as feed_name,
               (array_agg(p.sku order by nc.net_cost nulls last))[1] as feed_sku,
               (array_agg(coalesce(sf.default_profit_margin, sup.default_profit_margin) order by nc.net_cost nulls last))[1] as fmargin,
               (array_agg(p.vat order by nc.net_cost nulls last))[1] as vat
        from feed_products p
        left join supplier_feeds sf on sf.id = p.feed_id
        left join suppliers sup on sup.id = p.supplier_id
        cross join lateral (select p.price_converted
          * (1 - coalesce(p.discount1,0)/100) * (1 - coalesce(p.discount2,0)/100)
          * (1 - coalesce(p.discount3,0)/100) * (1 - coalesce(p.discount4,0)/100)
          * (1 - coalesce(p.discount5,0)/100) as net_cost) nc
        where p.status = true
          and p.match_value in (select distinct sku from channel_reconcile_items where channel_id = ${channelId} and sku <> '')
        group by p.match_value
      )
      update channel_reconcile_items c set
        matched = true,
        feed_name = fm.feed_name,
        feed_sku = fm.feed_sku,
        cost_try = fm.cost,
        list_try = fm.list,
        supplier_count = fm.sup_count,
        margin_pct = case when fm.cost > 0 and c.woo_price is not null then round(((${netWoo} - fm.cost) / fm.cost) * 100, 2) end,
        feed_margin_pct = coalesce(fm.fmargin, ${tm}::numeric),
        proposed_price = case when fm.cost is not null and coalesce(fm.fmargin, ${tm}::numeric) is not null
                              then fm.cost * (1 + coalesce(fm.fmargin, ${tm}::numeric) / 100) end,
        name_sim = round(similarity(c.woo_name, coalesce(fm.feed_name, ''))::numeric, 4)
      from fm
      where c.channel_id = ${channelId} and c.sku = fm.key
        and c.match_status = 'auto' and c.chosen_feed_product_id is null
    `);
    // 2) Havuzda (artık) olmayanlar: eşleşme alanlarını temizle.
    await tx.execute(sql`
      update channel_reconcile_items c set
        matched = false, feed_name = null, feed_sku = null, cost_try = null, list_try = null,
        margin_pct = null, feed_margin_pct = null, proposed_price = null, supplier_count = 0, name_sim = null
      where c.channel_id = ${channelId} and c.match_status = 'auto' and c.chosen_feed_product_id is null
        and (c.sku = '' or not exists (
          select 1 from feed_products p where p.status = true and p.match_value = c.sku
        ))
    `);
  });
}

/** Eşleşmiş satırlar için name_sim (site adı ↔ havuz adı trigram benzerliği) hesaplar — tarama sonunda çağrılır. */
export async function applyNameSimilarity(tenantId: string, channelId: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.execute(sql`
    update channel_reconcile_items
    set name_sim = round(similarity(woo_name, coalesce(feed_name, ''))::numeric, 4)
    where channel_id = ${channelId} and matched and match_status = 'auto'
  `));
}

/** Yeniden taramada devralma kaybolmasın diye: bu kanalda ZATEN YAYINLANMIŞ (msc_publications) ürünlerin
 *  devralma bağını (adopted_msc_id) reconcile satırlarına geri doldurur — woo_product_id (Woo) veya
 *  external_sku (pazaryeri) eşleşmesiyle. Böylece zaten devralınanlar tekrar "aday" görünmez / duplice olmaz.
 *  Döner: bağlanan satır sayısı. */
export async function linkExistingAdoptions(tenantId: string, channelId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const r = rowsOf(await tx.execute(sql`
      update channel_reconcile_items c set adopted_msc_id = p.msc_id
      from msc_publications p
      join master_stock_cards m on m.id = p.msc_id and m.deleted_at is null
      where p.channel_id = ${channelId} and c.channel_id = ${channelId} and c.adopted_msc_id is null
        and ((p.woo_product_id is not null and (p.woo_product_id = c.woo_id or p.woo_parent_id = c.woo_id))
             or (p.external_sku is not null and p.external_sku <> '' and c.sku <> '' and p.external_sku = c.sku))
      returning c.id
    `));
    return r.length;
  });
}

/** Tarama satırlarını topluca ekle (worker parça parça çağırır). */
export async function insertReconcileItems(tenantId: string, channelId: string, rows: ReconcileItemInput[]): Promise<void> {
  if (rows.length === 0) return;
  await withTenant(tenantId, (tx) => tx.insert(schema.channelReconcileItems).values(rows.map((r) => ({
    tenantId, channelId, wooId: r.wooId, wooName: r.wooName, sku: r.sku,
    wooPrice: r.wooPrice != null ? String(r.wooPrice) : null, wooStock: r.wooStock,
    wooVat: r.wooVat != null ? String(r.wooVat) : null, wooCategory: r.wooCategory ?? null,
    matched: r.matched, feedName: r.feedName, feedSku: r.feedSku,
    costTry: r.costTry != null ? String(r.costTry) : null, listTry: r.listTry != null ? String(r.listTry) : null,
    marginPct: r.marginPct != null ? r.marginPct.toFixed(2) : null,
    feedMarginPct: r.feedMarginPct != null ? r.feedMarginPct.toFixed(2) : null,
    proposedPrice: r.proposedPrice != null ? String(r.proposedPrice) : null,
    supplierCount: r.supplierCount,
  }))));
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const SORT_COL: Record<string, any> = {
  marginPct: schema.channelReconcileItems.marginPct,
  wooPrice: schema.channelReconcileItems.wooPrice,
  costTry: schema.channelReconcileItems.costTry,
  proposedPrice: schema.channelReconcileItems.proposedPrice,
  wooName: schema.channelReconcileItems.wooName,
  // Net kâr = maliyet × marj% (marj KDV-düzeltilmiş olduğu için KDV dahil değil).
  profit: sql`(${schema.channelReconcileItems.costTry} * ${schema.channelReconcileItems.marginPct} / 100)`,
};
/* eslint-enable @typescript-eslint/no-explicit-any */

// Devralma kümeleri (channel_reconcile_items kolonlarıyla, tek tablo). channel-adopt sayıları ve grid filtresi ORTAK kullanır.
export const ADOPT_SUSP = sql`(margin_pct > ${RECONCILE_SUSPICIOUS_MARGIN} or coalesce(cost_try, 0) <= 0.01)`;
// İnceleme gerektiren (otomatik devralınmaz): düşük isim benzerliği VEYA çoklu-kaynak SKU (çözülmemiş).
export const ADOPT_NEEDS_REVIEW = sql`(coalesce(name_sim, 1) < ${RECONCILE_NAME_SIM_MIN} or supplier_count > 1)`;
// Reddedilmemiş + (kullanıcı doğruladı VEYA temiz otomatik).
export const ADOPT_ADOPTABLE = sql`match_status <> 'rejected' and (match_status = 'confirmed' or (not ${ADOPT_SUSP} and not ${ADOPT_NEEDS_REVIEW}))`;
/** "Devralınabilir" = "Tümünü Devral"ın alacağı satırlar: eşleşmiş, devralınmamış, SKU'lu, güvenli. */
/** Havuzda karşılığı OLMAYAN ve henüz hiçbir karta BAĞLI OLMAYAN site ürünü ("Havuzda Yok" sayısı/süzgeci).
 *  Zaten bir karta (manuel ya da feed) bağlı olanlar burada SAYILMAZ; varyasyonlu ürüne dönüştürmede taslağa alınan eski
 *  ürünler (msc_variant_parents.retired_ids) de sayılmaz — onlar yönlendirme için duruyor, karta çevrilmemeli. */
export const SITE_ONLY_PENDING = sql`(not channel_reconcile_items.matched and channel_reconcile_items.adopted_msc_id is null
  and not exists (select 1 from msc_variant_parents vp where vp.channel_id = channel_reconcile_items.channel_id and channel_reconcile_items.woo_id = any(vp.retired_ids)))`;
/** Manuel'e alınabilir: SITE_ONLY_PENDING + aynı stok kodlu kart bu sitede ZATEN yayında değil (sitede çift ürün;
 *  yeni kart açmak ikinci bir kart üretirdi → kullanıcıya bırakılır). */
export const SITE_ONLY_ADOPTABLE = sql`(${SITE_ONLY_PENDING} and not (channel_reconcile_items.sku <> '' and exists (
  select 1 from master_stock_cards m join msc_publications p on p.msc_id = m.id and p.channel_id = channel_reconcile_items.channel_id
  where m.sku = channel_reconcile_items.sku and m.deleted_at is null)))`;
export const ADOPT_CANDIDATE = sql`matched and adopted_msc_id is null and sku <> '' and ${ADOPT_ADOPTABLE}`;

function buildWhere(base: ReturnType<typeof and>, search?: string, filter?: ReconcileFilter) {
  const c = schema.channelReconcileItems;
  const conds = base ? [base] : [];
  if (search) conds.push(or(ilike(c.wooName, `%${search}%`), ilike(c.sku, `%${search}%`))!);
  if (filter?.channelId) conds.push(eq(c.channelId, filter.channelId));
  if (filter?.onlyMatched) conds.push(eq(c.matched, true));
  if (filter?.onlySiteOnly) conds.push(SITE_ONLY_PENDING);
  if (filter?.onlyLoss) conds.push(lt(c.marginPct, "0"));
  if (filter?.onlyLowMargin) conds.push(and(eq(c.matched, true), gte(c.marginPct, "0"), lt(c.marginPct, String(RECONCILE_LOW_MARGIN)))!);
  if (filter?.onlySuspicious) conds.push(and(eq(c.matched, true), or(gt(c.marginPct, String(RECONCILE_SUSPICIOUS_MARGIN)), lte(c.costTry, "0.01")))!);
  if (filter?.onlyAdopted) conds.push(isNotNull(c.adoptedMscId));
  if (filter?.onlyNameMismatch) conds.push(sql`${c.matched} = true and ${c.matchStatus} <> 'rejected' and coalesce(${c.nameSim}, 1) < ${RECONCILE_NAME_SIM_MIN}`);
  if (filter?.onlyMultiSource) conds.push(sql`${c.matched} = true and ${c.supplierCount} > 1 and ${c.matchStatus} = 'auto'`);
  // İnceleme gerekli = otomatik-devralınabilir değil (düşük isim benzerliği veya çok tedarikçi), şüpheli değil,
  // henüz devralınmamış — devralma kartındaki "İnceleme gerekli" sayısıyla aynı küme.
  if (filter?.onlyNeedsReview) conds.push(sql`${c.matched} = true and ${c.matchStatus} = 'auto' and ${c.adoptedMscId} is null
    and not (coalesce(${c.marginPct},0) > ${RECONCILE_SUSPICIOUS_MARGIN} or coalesce(${c.costTry},0) <= 0.01)
    and (coalesce(${c.nameSim}, 1) < ${RECONCILE_NAME_SIM_MIN} or ${c.supplierCount} > 1)`);
  if (filter?.onlyRejected) conds.push(eq(c.matchStatus, "rejected"));
  if (filter?.onlyAdoptable) conds.push(ADOPT_CANDIDATE);
  if (filter?.notAdopted) conds.push(sql`${c.adoptedMscId} is null`);
  if (filter?.siteChannelsOnly) conds.push(sql`exists (select 1 from channels ch where ch.id = ${c.channelId} and ch.status and ch.type::text in ('woocommerce','smartstore'))`);
  return conds.length ? and(...conds) : undefined;
}

/** Bir kanalın tarama satırları — sayfalı grid. */
export async function listReconcileItemsPage(tenantId: string, channelId: string, q: ReconcileQuery, filter?: ReconcileFilter): Promise<{ rows: ReconcileItemRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const where = buildWhere(eq(schema.channelReconcileItems.channelId, channelId), q.search, filter);
    const [{ value: total }] = await tx.select({ value: count() }).from(schema.channelReconcileItems).where(where);
    const sortCol = q.sort ? SORT_COL[q.sort.id] : undefined;
    const order = sortCol ? (q.sort!.desc ? desc(sortCol) : asc(sortCol)) : asc(schema.channelReconcileItems.marginPct);
    const rows = await tx.select({
      id: schema.channelReconcileItems.id, channelId: schema.channelReconcileItems.channelId,
      wooId: schema.channelReconcileItems.wooId, wooName: schema.channelReconcileItems.wooName, sku: schema.channelReconcileItems.sku,
      wooPrice: schema.channelReconcileItems.wooPrice, wooStock: schema.channelReconcileItems.wooStock, matched: schema.channelReconcileItems.matched,
      feedName: schema.channelReconcileItems.feedName, costTry: schema.channelReconcileItems.costTry, listTry: schema.channelReconcileItems.listTry,
      marginPct: schema.channelReconcileItems.marginPct,
      feedMarginPct: schema.channelReconcileItems.feedMarginPct, proposedPrice: schema.channelReconcileItems.proposedPrice,
      adoptedMscId: schema.channelReconcileItems.adoptedMscId,
      supplierCount: schema.channelReconcileItems.supplierCount,
      nameSim: schema.channelReconcileItems.nameSim, matchStatus: schema.channelReconcileItems.matchStatus, chosenFeedProductId: schema.channelReconcileItems.chosenFeedProductId,
    }).from(schema.channelReconcileItems).where(where).orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as ReconcileItemRow[], total: Number(total) };
  });
}

/** Tüm kanalların tarama satırları (rapor: sitede-var-havuzda-yok / zararına-satılan) — kanal adıyla. */
export async function listReconcileItemsForTenant(tenantId: string, q: ReconcileQuery, filter: ReconcileFilter): Promise<{ rows: ReconcileItemRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const where = buildWhere(undefined, q.search, filter);
    const [{ value: total }] = await tx.select({ value: count() }).from(schema.channelReconcileItems).where(where);
    const sortCol = q.sort ? SORT_COL[q.sort.id] : undefined;
    const order = sortCol ? (q.sort!.desc ? desc(sortCol) : asc(sortCol)) : asc(schema.channelReconcileItems.marginPct);
    const rows = await tx.select({
      id: schema.channelReconcileItems.id, channelId: schema.channelReconcileItems.channelId, channelName: schema.channels.name,
      wooId: schema.channelReconcileItems.wooId, wooName: schema.channelReconcileItems.wooName, sku: schema.channelReconcileItems.sku,
      wooPrice: schema.channelReconcileItems.wooPrice, wooStock: schema.channelReconcileItems.wooStock, matched: schema.channelReconcileItems.matched,
      feedName: schema.channelReconcileItems.feedName, costTry: schema.channelReconcileItems.costTry, listTry: schema.channelReconcileItems.listTry,
      marginPct: schema.channelReconcileItems.marginPct,
      feedMarginPct: schema.channelReconcileItems.feedMarginPct, proposedPrice: schema.channelReconcileItems.proposedPrice,
      adoptedMscId: schema.channelReconcileItems.adoptedMscId,
      supplierCount: schema.channelReconcileItems.supplierCount,
      nameSim: schema.channelReconcileItems.nameSim, matchStatus: schema.channelReconcileItems.matchStatus, chosenFeedProductId: schema.channelReconcileItems.chosenFeedProductId,
    }).from(schema.channelReconcileItems)
      .leftJoin(schema.channels, eq(schema.channels.id, schema.channelReconcileItems.channelId))
      .where(where).orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as ReconcileItemRow[], total: Number(total) };
  });
}

/** Seçili tarama satırlarının kanal/devralınmış-MSC bilgisi (toplu rapor işlemleri için). */
export async function getReconcileItemsMeta(tenantId: string, ids: string[]): Promise<{ id: string; channelId: string; adoptedMscId: string | null }[]> {
  if (ids.length === 0) return [];
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({
      id: schema.channelReconcileItems.id,
      channelId: schema.channelReconcileItems.channelId,
      adoptedMscId: schema.channelReconcileItems.adoptedMscId,
    }).from(schema.channelReconcileItems).where(sql`${schema.channelReconcileItems.id} in (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)})`);
    return rows as { id: string; channelId: string; adoptedMscId: string | null }[];
  });
}

// ————————————————————————— Eşleşme Çözümü (SKU çakışması / yanlış eşleşme yönetimi) —————————————————————————

export interface MatchCandidate {
  feedProductId: string; name: string; sku: string | null; supplierName: string | null; feedName: string | null;
  netCost: number | null; listPrice: number | null; marginPct: number | null; nameSim: number;
  isChosen: boolean; isCheapest: boolean;
}
export interface MatchResolveView {
  itemId: string; wooName: string; sku: string; wooPrice: string | null;
  matchStatus: string; chosenFeedProductId: string | null; candidates: MatchCandidate[];
}

/** Bir tarama satırının SKU'suna ait TÜM havuz adaylarını, site adına benzerlikleriyle döndürür (çakışma/yanlış eşleşme incelemesi). */
export async function listMatchCandidates(tenantId: string, itemId: string): Promise<MatchResolveView | null> {
  return withTenant(tenantId, async (tx) => {
    const [item] = await tx.select({
      id: schema.channelReconcileItems.id, wooName: schema.channelReconcileItems.wooName, sku: schema.channelReconcileItems.sku,
      wooPrice: schema.channelReconcileItems.wooPrice, matchStatus: schema.channelReconcileItems.matchStatus,
      chosenFeedProductId: schema.channelReconcileItems.chosenFeedProductId,
    }).from(schema.channelReconcileItems).where(eq(schema.channelReconcileItems.id, itemId)).limit(1);
    if (!item || !item.sku) return null;
    // KDV dahil site fiyatında aday marjı KDV'siz satıştan hesaplanır (adayın KDV oranıyla ayrılır).
    const chRow = rowsOf(await tx.execute(sql`select ch.prices_tax_inclusive from channels ch join channel_reconcile_items ci on ci.channel_id = ch.id where ci.id = ${itemId}`))[0];
    const taxInc = !!chRow?.prices_tax_inclusive;
    const rows = rowsOf(await tx.execute(sql`
      select p.id, p.name, p.sku, p.vat as vat, sup.name as supplier_name, sf.name as feed_name,
        (p.price_converted
          * (1-coalesce(p.discount1,0)/100)*(1-coalesce(p.discount2,0)/100)*(1-coalesce(p.discount3,0)/100)
          * (1-coalesce(p.discount4,0)/100)*(1-coalesce(p.discount5,0)/100)) as net_cost,
        p.price_converted as list_price,
        coalesce(sf.default_profit_margin, sup.default_profit_margin) as fmargin,
        round(similarity(${item.wooName}, coalesce(p.name,''))::numeric, 4) as name_sim
      from feed_products p
      left join supplier_feeds sf on sf.id = p.feed_id
      left join suppliers sup on sup.id = p.supplier_id
      where p.status = true and p.match_value = ${item.sku}
      order by net_cost asc nulls last
    `));
    const cheapestId = rows.length ? String(rows[0].id) : null;
    const wooPrice = item.wooPrice != null ? Number(item.wooPrice) : null;
    const candidates: MatchCandidate[] = rows.map((r) => {
      const netCost = r.net_cost != null ? Number(r.net_cost) : null;
      const vat = r.vat != null ? Number(r.vat) : 0;
      const netWoo = wooPrice == null ? null : (taxInc ? wooPrice / (1 + vat / 100) : wooPrice);
      const marginPct = netCost != null && netCost > 0 && netWoo != null ? ((netWoo - netCost) / netCost) * 100 : null;
      return {
        feedProductId: String(r.id), name: String(r.name ?? ""), sku: r.sku != null ? String(r.sku) : null,
        supplierName: r.supplier_name != null ? String(r.supplier_name) : null, feedName: r.feed_name != null ? String(r.feed_name) : null,
        netCost, listPrice: r.list_price != null ? Number(r.list_price) : null, marginPct,
        nameSim: r.name_sim != null ? Number(r.name_sim) : 0,
        isChosen: item.chosenFeedProductId != null ? String(r.id) === item.chosenFeedProductId : String(r.id) === cheapestId,
        isCheapest: String(r.id) === cheapestId,
      };
    });
    return { itemId: item.id, wooName: item.wooName, sku: item.sku, wooPrice: item.wooPrice, matchStatus: item.matchStatus, chosenFeedProductId: item.chosenFeedProductId, candidates };
  });
}

export type MatchResolveAction = { kind: "confirm" } | { kind: "reject" } | { kind: "reset" } | { kind: "choose"; feedProductId: string };

/** Bir tarama satırının eşleşme durumunu çözer: onayla / reddet / sıfırla(otomatik) / belirli adayı seç. */
export async function resolveReconcileMatch(tenantId: string, itemId: string, action: MatchResolveAction): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const c = schema.channelReconcileItems;
    if (action.kind === "confirm") {
      await tx.update(c).set({ matchStatus: "confirmed" }).where(eq(c.id, itemId));
      return;
    }
    // KDV dahil site fiyatında marj KDV'siz satıştan hesaplanır (eşleşen ürünün KDV oranıyla ayrılır).
    const chRow = rowsOf(await tx.execute(sql`
      select ch.prices_tax_inclusive from channel_reconcile_items ci join channels ch on ch.id = ci.channel_id where ci.id = ${itemId}
    `))[0];
    const taxInc = !!chRow?.prices_tax_inclusive;
    const netWooP = taxInc ? sql`(c.woo_price / (1 + coalesce(p.vat, 0) / 100))` : sql`c.woo_price`;
    const netWooFm = taxInc ? sql`(c.woo_price / (1 + coalesce(fm.vat, 0) / 100))` : sql`c.woo_price`;
    if (action.kind === "reject") {
      await tx.update(c).set({ matchStatus: "rejected" }).where(eq(c.id, itemId));
      return;
    }
    if (action.kind === "choose") {
      // Seçilen havuz ürününden maliyet/marj/isim benzerliğini yeniden yaz.
      await tx.execute(sql`
        update channel_reconcile_items c set
          chosen_feed_product_id = ${action.feedProductId}::uuid,
          match_status = 'confirmed',
          matched = true,
          feed_name = p.name, feed_sku = p.sku,
          cost_try = nc.net_cost, list_try = p.price_converted,
          supplier_count = (select count(distinct supplier_id) from feed_products where status = true and match_value = c.sku),
          margin_pct = case when nc.net_cost > 0 and c.woo_price is not null then round(((${netWooP} - nc.net_cost)/nc.net_cost)*100, 2) end,
          feed_margin_pct = coalesce(sf.default_profit_margin, sup.default_profit_margin, c.feed_margin_pct),
          proposed_price = case when coalesce(sf.default_profit_margin, sup.default_profit_margin) is not null
                                then nc.net_cost * (1 + coalesce(sf.default_profit_margin, sup.default_profit_margin)/100) end,
          name_sim = round(similarity(c.woo_name, coalesce(p.name,''))::numeric, 4)
        from feed_products p
        left join supplier_feeds sf on sf.id = p.feed_id
        left join suppliers sup on sup.id = p.supplier_id
        cross join lateral (select p.price_converted
          * (1-coalesce(p.discount1,0)/100)*(1-coalesce(p.discount2,0)/100)*(1-coalesce(p.discount3,0)/100)
          * (1-coalesce(p.discount4,0)/100)*(1-coalesce(p.discount5,0)/100) as net_cost) nc
        where c.id = ${itemId} and p.id = ${action.feedProductId}::uuid
      `);
      return;
    }
    // reset → otomatik (en ucuz) eşleşmeye dön.
    await tx.execute(sql`
      update channel_reconcile_items c set
        chosen_feed_product_id = null, match_status = 'auto', matched = true,
        feed_name = fm.feed_name, feed_sku = fm.feed_sku, cost_try = fm.cost, list_try = fm.list, supplier_count = fm.sup_count,
        margin_pct = case when fm.cost > 0 and c.woo_price is not null then round(((${netWooFm} - fm.cost)/fm.cost)*100, 2) end,
        feed_margin_pct = fm.fmargin,
        proposed_price = case when fm.cost is not null and fm.fmargin is not null then fm.cost*(1+fm.fmargin/100) end,
        name_sim = round(similarity(c.woo_name, coalesce(fm.feed_name,''))::numeric, 4)
      from (
        select p.match_value as key, min(nc.net_cost) as cost, min(p.price_converted) as list,
          count(distinct p.supplier_id)::int as sup_count,
          (array_agg(p.name order by nc.net_cost nulls last))[1] as feed_name,
          (array_agg(p.sku order by nc.net_cost nulls last))[1] as feed_sku,
          (array_agg(coalesce(sf.default_profit_margin, sup.default_profit_margin) order by nc.net_cost nulls last))[1] as fmargin,
          (array_agg(p.vat order by nc.net_cost nulls last))[1] as vat
        from feed_products p
        left join supplier_feeds sf on sf.id = p.feed_id
        left join suppliers sup on sup.id = p.supplier_id
        cross join lateral (select p.price_converted
          * (1-coalesce(p.discount1,0)/100)*(1-coalesce(p.discount2,0)/100)*(1-coalesce(p.discount3,0)/100)
          * (1-coalesce(p.discount4,0)/100)*(1-coalesce(p.discount5,0)/100) as net_cost) nc
        where p.status = true and p.match_value = (select sku from channel_reconcile_items where id = ${itemId})
        group by p.match_value
      ) fm
      where c.id = ${itemId}
    `);
  });
}

/** Raporlar için kanal başına son devralma taraması zamanı (yalnız aktif site kanalları). */
export async function getReconcileScanDates(tenantId: string): Promise<{ channelName: string; scannedAt: Date }[]> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.channelReconcileItems, ch = schema.channels;
    const rows = await tx.select({ channelName: ch.name, scannedAt: sql<Date>`max(${c.createdAt})` }).from(c)
      .innerJoin(ch, eq(ch.id, c.channelId))
      .where(sql`${ch.status} and ${ch.type}::text in ('woocommerce','smartstore')`)
      .groupBy(ch.name).orderBy(asc(ch.name));
    return rows.map((r) => ({ channelName: r.channelName, scannedAt: new Date(r.scannedAt) }));
  });
}
