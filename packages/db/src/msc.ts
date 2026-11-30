import { and, asc, count, desc, eq, getTableColumns, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { withTenant, getDb, type Database } from "./client";
import * as schema from "./schema";
import type { MscVideo, MscPersonalizationConfig, MscBulkOrderConfig } from "./schema";
import { mscSalePriceExpression, mscPriceSql, type MscPriceFilterRule } from "./msc-sale-price-filter";
import { categoryPathCond, CATEGORY_COUNT_LIMIT, type CategoryCount } from "./category-path";
import { foldTR } from "./feeds-name-case";

/**
 * Başarılı senkron sonrası: bu feed'in MSC'lerini kaynak feed ürününden günceller.
 * KİLİTLİ alanlara (locked_fields) DOKUNMAZ. Fiyat/stok/iskonto her zaman kaynağı takip eder (kural bazlı).
 * name/sku/barkod/model/marka/kategori/açıklamalar/meta/sef/ağırlık/birim: kilitli DEĞİLSE XML'den güncellenir.
 */
/** İç link verilebilecek yayınlanmış ürünler: aktif Woo yayını olanlar. URL = mağaza/?p=<wooId> (404-güvenli). */
export async function listPublishedProductLinks(tenantId: string): Promise<{ id: string; name: string; url: string }[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(sql`
      select distinct on (m.id) m.id, m.name, ch.store_url as store_url, mp.woo_product_id as woo_id
      from msc_publications mp
      join channels ch on ch.id = mp.channel_id
      join master_stock_cards m on m.id = mp.msc_id
      where mp.woo_product_id is not null and ch.status = true and coalesce(ch.store_url, '') <> ''
      order by m.id, m.name
    `);
    const list = (rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown as unknown[]);
    return (list as { id: string; name: string; store_url: string; woo_id: string | number }[])
      .map((r) => ({ id: r.id, name: r.name, url: `${String(r.store_url).replace(/\/$/, "")}/?p=${r.woo_id}` }));
  });
}

/** Belirli bir kanala (siteye) yayınlanmış ürünler + o sitedeki canlı linkleri + ilk görsel (blog ürün seçici + AI görsel referansı için). */
export async function listPublishedProductLinksForChannel(tenantId: string, channelId: string): Promise<{ id: string; name: string; url: string; image: string | null }[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(sql`
      select m.id, m.name, m.images as images, ch.store_url as store_url, mp.woo_product_id as woo_id
      from msc_publications mp
      join channels ch on ch.id = mp.channel_id
      join master_stock_cards m on m.id = mp.msc_id
      where mp.channel_id = ${channelId} and mp.woo_product_id is not null and coalesce(ch.store_url, '') <> ''
      order by m.name
    `);
    const list = (rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown as unknown[]);
    return (list as { id: string; name: string; images: string[] | null; store_url: string; woo_id: string | number }[])
      .map((r) => ({ id: r.id, name: r.name, url: `${String(r.store_url).replace(/\/$/, "")}/?p=${r.woo_id}`, image: Array.isArray(r.images) && r.images.length ? String(r.images[0]) : null }));
  });
}

/** Kanaldaki wooProductId → mscId eşlemesi (bizden yayınlanan ürünleri MSC detayına yönlendirmek için). */
export async function listChannelWooToMsc(tenantId: string, channelId: string): Promise<{ wooId: number; mscId: string }[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(sql`
      select mp.woo_product_id as woo_id, mp.msc_id as msc_id
      from msc_publications mp
      where mp.channel_id = ${channelId} and mp.woo_product_id is not null
    `);
    const list = (rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown as unknown[]);
    return (list as { woo_id: string | number; msc_id: string }[]).map((r) => ({ wooId: Number(r.woo_id), mscId: String(r.msc_id) }));
  });
}

/** Küçük bir woo_product_id kümesi → {name, sku} (Site>REST API paneli: hangi ürün güncelleniyor). Kanal-kapsamlı. */
export async function getChannelProductLabels(tenantId: string, channelId: string, wooIds: number[]): Promise<Record<number, { name: string; sku: string | null }>> {
  const ids = Array.from(new Set(wooIds.filter((n) => Number.isFinite(n) && n > 0)));
  if (!ids.length) return {};
  return withTenant(tenantId, async (tx) => {
    const arr = sql`array[${sql.join(ids.map((i) => sql`${i}::int`), sql`, `)}]`;
    const rows = await tx.execute(sql`
      select mp.woo_product_id as woo_id, m.name as name, m.sku as sku
      from msc_publications mp
      join master_stock_cards m on m.id = mp.msc_id
      where mp.channel_id = ${channelId} and mp.woo_product_id = any(${arr})
    `);
    const list = (rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown as unknown[]);
    const out: Record<number, { name: string; sku: string | null }> = {};
    for (const r of (list as { woo_id: string | number; name: string | null; sku: string | null }[])) out[Number(r.woo_id)] = { name: r.name ?? "", sku: r.sku ?? null };
    return out;
  });
}

export interface MscFinanceSummary {
  publishedCount: number;
  potentialProfitTRY: number;   // Σ birim net kâr (ürün başına 1 adet satış) — yayınlanan kartlar
  stockCostTRY: number;         // Σ (net maliyet TRY × stok) — envantere bağlı sermaye
  stockSaleValueTRY: number;    // Σ (satış KDV hariç TRY × stok)
  avgMarginPct: number;         // birim bazlı: Σ kâr / Σ maliyet
  totalStockUnits: number;
  lowStockCount: number;        // min_stock altına düşen yayınlanan kart sayısı
}

/** Yayınlanan MSC kartları üzerinden finansal özet — kâr motoru (computeMscPricing) SQL'de birebir. */
export async function mscFinanceSummary(tenantId: string): Promise<MscFinanceSummary> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(sql`
      with p as (
        select
          coalesce(list_price,0)
            * (1 - coalesce(discount1,0)/100) * (1 - coalesce(discount2,0)/100)
            * (1 - coalesce(discount3,0)/100) * (1 - coalesce(discount4,0)/100)
            * (1 - coalesce(discount5,0)/100)                                  as cost_foreign,
          coalesce(fx_rate,1) as fx, coalesce(supplier_margin,0) as sup,
          coalesce(margin_value,0) as mv, margin_type,
          coalesce(extra_shipping,0) as extra, coalesce(stock,0) as stock, min_stock
        from master_stock_cards where published = true and deleted_at is null
      ), c as (
        select
          cost_foreign * fx as net_cost_try,
          -- Sabit (fixed) marj TL cinsindendir → ×fx yapılMAZ (yoksa dövizli üründe +100₺ → +100×kur şişerdi).
          -- percent/multiplier birimsizdir, dövize uygulanıp ×fx ile TL'ye çevrilir; fixed dövize eklenmez, TL'de eklenir.
          (case margin_type
            when 'percent'    then (cost_foreign*(1+sup/100)) * (1 + mv/100) * fx
            when 'fixed'      then (cost_foreign*(1+sup/100)) * fx + mv
            when 'multiplier' then (case when mv=0 then cost_foreign*(1+sup/100) else (cost_foreign*(1+sup/100))*mv end) * fx
            else (cost_foreign*(1+sup/100)) * fx
          end) as sale_exvat_try,
          extra, stock, min_stock
        from p
      )
      select
        count(*)                                                              as published_count,
        coalesce(sum(sale_exvat_try - net_cost_try - extra),0)                as potential_profit,
        coalesce(sum(net_cost_try),0)                                         as unit_cost,
        coalesce(sum(net_cost_try * stock),0)                                 as stock_cost,
        coalesce(sum(sale_exvat_try * stock),0)                               as stock_sale_value,
        coalesce(sum(stock),0)                                                as stock_units,
        count(*) filter (where min_stock is not null and stock < min_stock)   as low_stock
      from c
    `);
    const list = (rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown as unknown[]);
    const r = (list as Record<string, unknown>[])[0] ?? {};
    const profit = Number(r.potential_profit ?? 0);
    const unitCost = Number(r.unit_cost ?? 0);
    return {
      publishedCount: Number(r.published_count ?? 0),
      potentialProfitTRY: profit,
      stockCostTRY: Number(r.stock_cost ?? 0),
      stockSaleValueTRY: Number(r.stock_sale_value ?? 0),
      avgMarginPct: unitCost > 0 ? (profit / unitCost) * 100 : 0,
      totalStockUnits: Number(r.stock_units ?? 0),
      lowStockCount: Number(r.low_stock ?? 0),
    };
  });
}

/** Sitede YAYINDA olan (bir kanala woo ürün olarak yayınlanmış) ürünlerin tedarikçi bazlı dağılımı (kontrol paneli donut). */
export async function mscCountBySupplier(tenantId: string, limit = 6): Promise<{ name: string; count: number }[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(sql`
      select coalesce(s.name, 'Tedarikçisiz') as name, count(distinct m.id)::int as count
      from master_stock_cards m
      join msc_publications mp on mp.msc_id = m.id and mp.woo_product_id is not null
      left join suppliers s on s.id = m.supplier_id
      group by coalesce(s.name, 'Tedarikçisiz')
      order by count desc
    `);
    const list = (rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown as unknown[]);
    const all = (list as { name: string; count: number | string }[]).map((r) => ({ name: r.name, count: Number(r.count) }));
    if (all.length <= limit) return all;
    const top = all.slice(0, limit - 1);
    const other = all.slice(limit - 1).reduce((s, x) => s + x.count, 0);
    return [...top, { name: "Diğer", count: other }];
  });
}

/** Kanaldaki yayınlanmış ürünlerin (wooProductId) kâr marjı ayarları — Ürünler gridinde göstermek için. */
export async function listMscMarginsForChannel(tenantId: string, channelId: string): Promise<{ wooId: number; marginType: string; marginValue: string | null }[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(sql`
      select mp.woo_product_id as woo_id, m.margin_type as margin_type, m.margin_value as margin_value
      from msc_publications mp
      join master_stock_cards m on m.id = mp.msc_id
      where mp.channel_id = ${channelId} and mp.woo_product_id is not null
    `);
    const list = (rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown as unknown[]);
    return (list as { woo_id: string | number; margin_type: string | null; margin_value: string | null }[])
      .map((r) => ({ wooId: Number(r.woo_id), marginType: String(r.margin_type ?? "percent"), marginValue: r.margin_value != null ? String(r.margin_value) : null }));
  });
}

export interface RemovedPublicationRow { pubId: string; mscId: string; productName: string; sku: string | null; siteName: string; removedAt: Date }
/** 404 Monitörü: XML'den kaldırıldığı için yayını "removed" işaretlenen (stoğu 0'a çekilen) ürünler. */
export async function listRemovedPublications(tenantId: string): Promise<RemovedPublicationRow[]> {
  return withTenant(tenantId, async (tx) => {
    const res = await tx.execute(sql`
      select mp.id as pub_id, m.id as msc_id, m.name as product_name, m.sku as sku,
             ch.name as site_name,
             -- Gerçek kaldırılma anı: feed ürününün XML'den düştüğü zaman (yayın satırının updated_at'i sonradan başka
             -- işlemlerle de değişebiliyor); feed bağı yoksa yayın güncellemesi.
             coalesce(fp.removed_at, mp.updated_at) as removed_at
      from msc_publications mp
      join channels ch on ch.id = mp.channel_id
      join master_stock_cards m on m.id = mp.msc_id
      left join feed_products fp on fp.id = m.source_feed_product_id
      where mp.status = 'removed' and m.deleted_at is null -- çöpe atılan kartlar bilinçli kaldırılmıştır, izlenecek bir şey yok
      order by coalesce(fp.removed_at, mp.updated_at) desc
    `);
    const list = ((res as unknown as { rows?: unknown[] }).rows ?? (res as unknown as unknown[])) as { pub_id: string; msc_id: string; product_name: string; sku: string | null; site_name: string; removed_at: string | Date }[];
    return list.map((r) => ({ pubId: r.pub_id, mscId: r.msc_id, productName: r.product_name, sku: r.sku, siteName: r.site_name, removedAt: new Date(r.removed_at) }));
  });
}

export interface PropagateResult {
  /** Fiyat/stok senkronunu tetikleyenler: list_price, stock, discount1..5, fx_rate, cost_currency değişti. */
  volatile: string[];
  /** İçerik senkronunu tetikleyenler + hangi alanların değiştiği (updateFields/LOCKABLE anahtarlarıyla).
   *  Yalnız siteye OTOMATİK basılabilir alanlar izlenir: name, shortDescription, longDescription,
   *  metaTitle, metaDescription, weight, images. Kilitli alan MSC'ye zaten yazılmadığı için diff'e
   *  düşmez → kilit otomatik olarak saygı görür. sefUrl (URL kırar), marka/kategori (site taksonomi
   *  ID-eşlemeli), sku (eşleştirme anahtarı) bilinçli olarak izlenmez — onlar MSC'de güncellenir
   *  ama siteye yalnız bilinçli aksiyonla gider. */
  content: { id: string; fields: string[] }[];
  /** Adı yalnız yazım farkıyla (ı/i, büyük/küçük) değişen kartlar — Değişiklik Geçmişi kaydı için. */
  renamed: { id: string; from: string; to: string }[];
}

/** SQL'de normalizeCurrency (feeds-pipeline) karşılığı — `p.currency` (feed ürünü) için. Boş/NULL = TRY. */
const NORM_P_CURRENCY = sql.raw(`(CASE
  WHEN upper(btrim(coalesce(p.currency, ''))) IN ('', 'TRY', 'TL', 'TRL', '₺', 'TL.', 'TRY.', 'TÜRK LİRASI', 'TURK LIRASI') THEN 'TRY'
  WHEN upper(btrim(p.currency)) IN ('USD', '$', 'US$', 'USD$', 'DOLAR') THEN 'USD'
  WHEN upper(btrim(p.currency)) IN ('EUR', '€', 'EURO', 'AVRO') THEN 'EUR'
  WHEN upper(btrim(p.currency)) IN ('GBP', '£', 'STERLIN', 'STERLİN') THEN 'GBP'
  ELSE upper(btrim(p.currency)) END)`);

/**
 * XML senkronu sonrası MSC'leri kaynak feed ürününden günceller ve NEYİN değiştiğini raporlar.
 * runEngine dönüşle yayınları "senkron bekliyor" işaretler → site yazma yalnız değişenlere gider
 * (80K okunur, ~değişen kadar gönderilir) ve kalıcı kuyruk + drain sonraki senkrondan önce bitirir.
 */
export async function propagateFeedToMscs(tenantId: string, feedId: string, onlyMscId?: string, selectedFields?: readonly string[]): Promise<PropagateResult> {
  return withTenant(tenantId, async (tx) => {
    // Tek ürün tazeleme ("Tedarikçiden Anında Güncelle"): filtreyi HER İKİ CTE'ye ekle. onlyMscId
    // yoksa boş sql (mevcut toplu davranış birebir korunur).
    const beforeFilter = onlyMscId ? sql`AND id = ${onlyMscId}` : sql``;
    const updFilter = onlyMscId ? sql`AND m.id = ${onlyMscId}` : sql``;
    const selected = selectedFields ? new Set(selectedFields) : null;
    const use = (field: string) => selected === null || selected.has(field);
    const [feed] = await tx.select({ d: schema.supplierFeeds.discountsEnabled }).from(schema.supplierFeeds).where(eq(schema.supplierFeeds.id, feedId)).limit(1);
    // İskonto kapalıysa MSC iskonto alanları temizlenir (fiyat hesabına girmesin).
    const discountSet = use("discounts")
      ? (feed?.d ?? true)
        ? sql`discount1 = p.discount1, discount2 = p.discount2, discount3 = p.discount3, discount4 = p.discount4, discount5 = p.discount5,`
        : sql`discount1 = NULL, discount2 = NULL, discount3 = NULL, discount4 = NULL, discount5 = NULL,`
      : sql``;
    // before: güncelleme öncesi fiyat/stok değerleri (RETURNING yalnız YENİ satırı verir; değişimi
    // tespit için eski değerleri ayrı CTE'de tutuyoruz). upd: asıl UPDATE. Son SELECT ikisini
    // karşılaştırıp yalnız fiyat/stok/iskonto/kur değişen id'leri döndürür.
    const res = await tx.execute(sql`
      WITH before AS (
        SELECT id, list_price, stock, discount1, discount2, discount3, discount4, discount5, fx_rate, cost_currency,
               name, short_description, long_description, meta_title, meta_description, weight, images, brand, en, boy, yukseklik
        FROM master_stock_cards WHERE feed_id = ${feedId} ${beforeFilter}
      ), upd AS (
        UPDATE master_stock_cards m SET
          -- list_price KORUMASI (fx_rate/stok/görsel gibi): tedarikçi geçici 0/boş/sayısal-olmayan fiyat
          -- gönderirse (numStrOrNull null=0'a düşer; "Arayınız"/"Tükendi") canlı ürünü ₺0 yapmasın → son
          -- geçerli fiyatı KORU. Hiçbir gerçek ürünün liste fiyatı 0/negatif değildir.
          list_price = CASE WHEN ${use("price")} AND p.price IS NOT NULL AND p.price::numeric > 0 THEN p.price ELSE m.list_price END,
          -- Feed para birimi serbest metin ("TL", "₺", "$") → normalizeCurrency ile aynı kanonik kod (TL kartlar TRY sayılsın).
          cost_currency = CASE WHEN ${use("price")} THEN ${NORM_P_CURRENCY} ELSE m.cost_currency END,
          -- Kur bulunamazsa (price_converted boş/0) fx_rate'i 1'e DÜŞÜRME: dövizli ürünü TRY sanıp
          -- satış fiyatını ~kur katı düşürürdü. Son geçerli kuru KORU (m.fx_rate). TRY ürünlerde 1.
          fx_rate = CASE WHEN NOT ${use("price")} THEN m.fx_rate ELSE CASE
                      WHEN ${NORM_P_CURRENCY} = 'TRY' THEN 1
                      WHEN p.price::numeric > 0 AND COALESCE(p.price_converted,'0')::numeric > 0
                        THEN round((p.price_converted::numeric / p.price::numeric), 6)
                      ELSE COALESCE(m.fx_rate, 1) END END,
          stock = CASE WHEN NOT ${use("stock")} OR m.locked_fields ? 'stock' THEN m.stock ELSE COALESCE(p.stock, 0) END,
          -- Maks. stok seviyesi XML stoğunu izler (kart açılırken de "stok kadar" doldurulur); elle girilip kilitlenirse korunur.
          max_stock = CASE WHEN NOT ${use("stock")} OR m.locked_fields ? 'maxStock' OR p.stock IS NULL THEN m.max_stock ELSE p.stock END,
          ${discountSet}
          name             = CASE WHEN NOT ${use("name")} OR m.locked_fields ? 'name'             THEN m.name             ELSE COALESCE(p.name, m.name) END,
          sku              = CASE WHEN NOT ${use("sku")} OR m.locked_fields ? 'sku'              THEN m.sku              ELSE COALESCE(p.sku, m.sku) END,
          barcode          = CASE WHEN NOT ${use("barcode")} OR m.locked_fields ? 'barcode'          THEN m.barcode          ELSE COALESCE(p.gtin, m.barcode) END,
          model_no         = CASE WHEN NOT ${use("modelNo")} OR m.locked_fields ? 'modelNo'          THEN m.model_no         ELSE COALESCE(p.mpn, m.model_no) END,
          brand            = CASE WHEN NOT ${use("brand")} OR m.locked_fields ? 'brand'            THEN m.brand            ELSE COALESCE(p.brand, m.brand) END,
          category         = CASE WHEN NOT ${use("category")} OR m.locked_fields ? 'category'         THEN m.category         ELSE COALESCE(p.category, m.category) END,
          short_description= CASE WHEN NOT ${use("shortDescription")} OR m.locked_fields ? 'shortDescription' THEN m.short_description ELSE COALESCE(p.short_description, m.short_description) END,
          long_description = CASE WHEN NOT ${use("longDescription")} OR m.locked_fields ? 'longDescription'  THEN m.long_description  ELSE COALESCE(p.description, m.long_description) END,
          meta_title       = CASE WHEN NOT ${use("metaTitle")} OR m.locked_fields ? 'metaTitle'        THEN m.meta_title       ELSE COALESCE(p.meta_title, m.meta_title) END,
          meta_description = CASE WHEN NOT ${use("metaDescription")} OR m.locked_fields ? 'metaDescription'  THEN m.meta_description ELSE COALESCE(p.meta_description, m.meta_description) END,
          sef_url          = CASE WHEN NOT ${use("sefUrl")} OR m.locked_fields ? 'sefUrl'           THEN m.sef_url          ELSE COALESCE(p.sef_url, m.sef_url) END,
          weight           = CASE WHEN NOT ${use("weight")} OR m.locked_fields ? 'weight'           THEN m.weight           ELSE COALESCE(p.weight, m.weight) END,
          -- Ölçüler (desi/kargo + ürün sayfası): eskiden yalnız kart açılırken kopyalanıyordu, tedarikçi güncellese de kalıyordu.
          en               = CASE WHEN NOT ${use("dimensions")} OR m.locked_fields ? 'dimensions'   THEN m.en               ELSE COALESCE(p.en, m.en) END,
          boy              = CASE WHEN NOT ${use("dimensions")} OR m.locked_fields ? 'dimensions'   THEN m.boy              ELSE COALESCE(p.boy, m.boy) END,
          yukseklik        = CASE WHEN NOT ${use("dimensions")} OR m.locked_fields ? 'dimensions'   THEN m.yukseklik        ELSE COALESCE(p.yukseklik, m.yukseklik) END,
          unit             = CASE WHEN NOT ${use("unit")} OR m.locked_fields ? 'unit'             THEN m.unit             ELSE COALESCE(p.stock_unit, m.unit) END,
          -- Feed BOŞ görsel verirse (geçici XML hiccup / kısmi ingest) MSC görselini KORU. Aksi halde
          -- p.images = '[]' mevcut görselleri silerdi (feed_products.images NOT NULL DEFAULT '[]').
          images           = CASE WHEN NOT ${use("images")} OR m.locked_fields ? 'images'           THEN m.images
                                  WHEN jsonb_array_length(COALESCE(p.images,'[]'::jsonb)) = 0 THEN m.images
                                  ELSE p.images END,
          custom_values = CASE WHEN ${use("customValues")} THEN COALESCE(m.custom_values, '{}'::jsonb) || COALESCE(p.custom_values, '{}'::jsonb) ELSE m.custom_values END,
          updated_at = now()
        FROM feed_products p
        WHERE m.source_feed_product_id = p.id AND m.feed_id = ${feedId} ${updFilter}
        RETURNING m.id, m.list_price, m.stock, m.discount1, m.discount2, m.discount3, m.discount4, m.discount5, m.fx_rate, m.cost_currency,
                  m.name, m.short_description, m.long_description, m.meta_title, m.meta_description, m.weight, m.images, m.brand, m.en, m.boy, m.yukseklik
      )
      SELECT upd.id,
        (upd.list_price IS DISTINCT FROM b.list_price
         OR upd.stock      IS DISTINCT FROM b.stock
         OR upd.discount1  IS DISTINCT FROM b.discount1
         OR upd.discount2  IS DISTINCT FROM b.discount2
         OR upd.discount3  IS DISTINCT FROM b.discount3
         OR upd.discount4  IS DISTINCT FROM b.discount4
         OR upd.discount5  IS DISTINCT FROM b.discount5
         OR upd.fx_rate    IS DISTINCT FROM b.fx_rate
         OR upd.cost_currency IS DISTINCT FROM b.cost_currency) AS volatile_chg,
        upd.name              IS DISTINCT FROM b.name              AS f_name,
        upd.short_description IS DISTINCT FROM b.short_description AS f_short,
        upd.long_description  IS DISTINCT FROM b.long_description  AS f_long,
        upd.meta_title        IS DISTINCT FROM b.meta_title        AS f_mtitle,
        upd.meta_description  IS DISTINCT FROM b.meta_description  AS f_mdesc,
        upd.weight            IS DISTINCT FROM b.weight            AS f_weight,
        upd.images            IS DISTINCT FROM b.images            AS f_images,
        upd.brand             IS DISTINCT FROM b.brand             AS f_brand,
        (upd.en, upd.boy, upd.yukseklik) IS DISTINCT FROM (b.en, b.boy, b.yukseklik) AS f_dims,
        b.name AS old_name, upd.name AS new_name
      FROM upd JOIN before b ON b.id = upd.id
      WHERE upd.list_price IS DISTINCT FROM b.list_price
         OR upd.stock      IS DISTINCT FROM b.stock
         OR upd.discount1  IS DISTINCT FROM b.discount1
         OR upd.discount2  IS DISTINCT FROM b.discount2
         OR upd.discount3  IS DISTINCT FROM b.discount3
         OR upd.discount4  IS DISTINCT FROM b.discount4
         OR upd.discount5  IS DISTINCT FROM b.discount5
         OR upd.fx_rate    IS DISTINCT FROM b.fx_rate
         OR upd.cost_currency IS DISTINCT FROM b.cost_currency
         OR upd.name              IS DISTINCT FROM b.name
         OR upd.short_description IS DISTINCT FROM b.short_description
         OR upd.long_description  IS DISTINCT FROM b.long_description
         OR upd.meta_title        IS DISTINCT FROM b.meta_title
         OR upd.meta_description  IS DISTINCT FROM b.meta_description
         OR upd.weight            IS DISTINCT FROM b.weight
         OR upd.images            IS DISTINCT FROM b.images
         OR upd.brand             IS DISTINCT FROM b.brand
         OR (upd.en, upd.boy, upd.yukseklik) IS DISTINCT FROM (b.en, b.boy, b.yukseklik)
    `);
    const list = (res as unknown as { rows?: unknown[] }).rows ?? (res as unknown as unknown[]);
    const rows = list as { id: string; old_name: string | null; new_name: string | null; volatile_chg: boolean; f_name: boolean; f_short: boolean; f_long: boolean; f_mtitle: boolean; f_mdesc: boolean; f_weight: boolean; f_images: boolean; f_brand: boolean; f_dims: boolean }[];
    const volatile: string[] = [];
    const content: { id: string; fields: string[] }[] = [];
    const renamed: { id: string; from: string; to: string }[] = [];
    for (const r of rows) {
      if (r.volatile_chg) volatile.push(r.id);
      // Yalnız yazım (büyük/küçük, ı/i) farkıyla değişen ad → Değişiklik Geçmişi'ne (ad yazımı kuralı/sözlüğü).
      if (r.f_name && r.old_name && r.new_name && foldTR(r.old_name) === foldTR(r.new_name)) renamed.push({ id: r.id, from: r.old_name, to: r.new_name });
      const fields: string[] = [];
      if (r.f_name) fields.push("name");
      if (r.f_short) fields.push("shortDescription");
      if (r.f_long) fields.push("longDescription");
      if (r.f_mtitle) fields.push("metaTitle");
      if (r.f_mdesc) fields.push("metaDescription");
      if (r.f_weight) fields.push("weight");
      if (r.f_images) fields.push("images");
      // Marka da sitelere gider (önceden gitmiyordu → yayındaki ürünlerde ilk yayındaki marka kalıyordu; ör. Aksel
      // XML'indeki yazıcı markası, kart PRINTPEN olduktan sonra da Woo'da OEM kalıp Merchant yanlış beyan riski).
      if (r.f_brand) fields.push("brand");
      if (r.f_dims) fields.push("dimensions");
      if (fields.length) content.push({ id: r.id, fields });
    }
    return { volatile, content, renamed };
  });
}

/** Feed'in "İskonto Kullan" ayarını mevcut MSC'lere uygular: kapalı→temizle, açık→kaynaktan geri getir. */
export async function applyFeedDiscountSetting(tenantId: string, feedId: string, enabled: boolean): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const res = enabled
      // Fiyatı değişen kartların yayınları aynı statement'ta senkron kuyruğuna (applyFeedDefaultMarginToMscs ile aynı):
      // eskiden işaretlenmiyordu → iskonto aç/kapa kart fiyatını değiştirir ama siteye tedarikçi fiyatı değişene dek gitmezdi.
      ? await tx.execute(sql`
          with changed as (
            UPDATE master_stock_cards m SET
              discount1 = p.discount1, discount2 = p.discount2, discount3 = p.discount3, discount4 = p.discount4, discount5 = p.discount5, updated_at = now()
            FROM feed_products p
            WHERE m.source_feed_product_id = p.id AND m.feed_id = ${feedId}
              AND (m.discount1, m.discount2, m.discount3, m.discount4, m.discount5) IS DISTINCT FROM (p.discount1, p.discount2, p.discount3, p.discount4, p.discount5)
            RETURNING m.id
      ), pend as (
        update msc_publications p set pending_at = now(), sync_attempts = 0, last_sync_attempt_at = null, updated_at = now()
        from changed c
        where p.msc_id = c.id and p.status <> 'removed'
          and (p.woo_product_id is not null or coalesce(p.external_sku, '') <> '')
        returning p.id
      )
      select (select count(*) from changed)::int as cards`)
      : await tx.execute(sql`
          with changed as (
            UPDATE master_stock_cards SET
              discount1 = NULL, discount2 = NULL, discount3 = NULL, discount4 = NULL, discount5 = NULL, updated_at = now()
            WHERE feed_id = ${feedId}
              AND (discount1 IS NOT NULL OR discount2 IS NOT NULL OR discount3 IS NOT NULL OR discount4 IS NOT NULL OR discount5 IS NOT NULL)
            RETURNING id
      ), pend as (
        update msc_publications p set pending_at = now(), sync_attempts = 0, last_sync_attempt_at = null, updated_at = now()
        from changed c
        where p.msc_id = c.id and p.status <> 'removed'
          and (p.woo_product_id is not null or coalesce(p.external_sku, '') <> '')
        returning p.id
      )
      select (select count(*) from changed)::int as cards`);
    const rows = (res as unknown as { rows?: { cards: number }[] }).rows ?? (res as unknown as { cards: number }[]);
    return Number((rows as { cards: number }[])[0]?.cards ?? 0);
  });
}

/** Yardımcı: feed'in etkin kâr marjı (kendi marjı, yoksa tedarikçinin). Yoksa null. */
async function resolveFeedMargin(tenantId: string, feedId: string): Promise<string | null> {
  return withTenant(tenantId, async (tx) => {
    const [feed] = await tx.select({ margin: schema.supplierFeeds.defaultProfitMargin, supplierId: schema.supplierFeeds.supplierId })
      .from(schema.supplierFeeds).where(eq(schema.supplierFeeds.id, feedId)).limit(1);
    if (!feed) return null;
    if (feed.margin != null) return feed.margin;
    if (feed.supplierId) {
      const [s] = await tx.select({ m: schema.suppliers.defaultProfitMargin }).from(schema.suppliers).where(eq(schema.suppliers.id, feed.supplierId)).limit(1);
      return s?.m ?? null;
    }
    return null;
  });
}

/** Feed'in "Varsayılan Kâr Marjı"nı bu feed'in MEVCUT ürünlerine uygular — YALNIZ margin_type='percent'
 *  (yüzde marjlı) ürünlere. SABİT (fixed) marjlı ürünlere DOKUNMAZ; onlar korunur. Feed'e sonradan
 *  marj girildiğinde önceden oluşmuş yüzde-marjlı ürünler de marjı alır. (Sabit→yüzde çevirmek için
 *  ayrı, açık bir işlem gerekir: convertFeedFixedZeroToPercent.) */
export async function applyFeedDefaultMarginToMscs(tenantId: string, feedId: string): Promise<number> {
  const margin = await resolveFeedMargin(tenantId, feedId);
  if (margin == null) return 0;
  return withTenant(tenantId, async (tx) => {
    // Marjı DEĞİŞEN kartları güncelle VE aynı atomik statement'ta yayınlarını senkron kuyruğuna işaretle
    // (pending_at + attempts sıfır) → yeni fiyat drain'de otomatik siteye gider. Eskiden pending işaretlenmiyordu
    // → kart fiyatı değişir ama siteye HİÇ gitmezdi (markPublicationsPendingSync ile aynı davranış). Veri-değiştiren
    // CTE: dev id listesi taşımadan, yalnız GERÇEKTEN değişen kartların yayınlarını işaretler.
    const res = await tx.execute(sql`
      with changed as (
        update master_stock_cards set supplier_margin = ${margin}, updated_at = now()
        where feed_id = ${feedId} and source_feed_product_id is not null and margin_type = 'percent'
          and coalesce(supplier_margin, '-999999')::numeric <> ${margin}::numeric
        returning id
      ), pend as (
        update msc_publications p set pending_at = now(), sync_attempts = 0, last_sync_attempt_at = null, updated_at = now()
        from changed c
        where p.msc_id = c.id and p.status <> 'removed'
          -- yalnız drain'in gönderebileceği (hedefi olan) yayınlar: hedefsiz draft'a pending_at basmak
          -- backlog sayacında hayalet "bekleyen" üretir (drain onları hiç işlemez)
          and (p.woo_product_id is not null or coalesce(p.external_sku, '') <> '')
        returning p.id
      )
      select (select count(*) from changed)::int as cards
    `);
    const rows = (res as unknown as { rows?: { cards: number }[] }).rows ?? (res as unknown as { cards: number }[]);
    return Number((rows as { cards: number }[])[0]?.cards ?? 0);
  });
}

/** AÇIK işlem: bu feed'in "maliyet fiyatına devralınmış" (margin_type='fixed', margin_value=0)
 *  ürünlerini YÜZDE marja çevirir ve feed varsayılan marjını uygular. Gerçekten fiyatı-korunan
 *  (margin_value≠0) sabit ürünlere DOKUNMAZ. Kullanıcının açık isteğiyle çalıştırılır. */
export async function convertFeedFixedZeroToPercent(tenantId: string, feedId: string): Promise<number> {
  const margin = await resolveFeedMargin(tenantId, feedId);
  if (margin == null) return 0;
  return withTenant(tenantId, async (tx) => {
    // Yüzde marja geçen kartların fiyatı değişir → yayınları senkron kuyruğuna (aynı statement).
    const res = await tx.execute(sql`
      with changed as (
        UPDATE master_stock_cards SET margin_type = 'percent', supplier_margin = ${margin}, updated_at = now()
        WHERE feed_id = ${feedId} AND source_feed_product_id IS NOT NULL
          AND margin_type = 'fixed' AND coalesce(margin_value, '0')::numeric = 0
        RETURNING id
      ), pend as (
        update msc_publications p set pending_at = now(), sync_attempts = 0, last_sync_attempt_at = null, updated_at = now()
        from changed c
        where p.msc_id = c.id and p.status <> 'removed'
          and (p.woo_product_id is not null or coalesce(p.external_sku, '') <> '')
        returning p.id
      )
      select (select count(*) from changed)::int as cards`);
    const rows = (res as unknown as { rows?: { cards: number }[] }).rows ?? (res as unknown as { cards: number }[]);
    return Number((rows as { cards: number }[])[0]?.cards ?? 0);
  });
}

export type MscMarginType = "percent" | "fixed" | "multiplier";

export interface MscInput {
  feedId?: string | null; supplierId?: string | null; sourceFeedProductId?: string | null;
  name: string; sku?: string | null; barcode?: string | null; modelNo?: string | null; brand?: string | null; category?: string | null;
  shortDescription?: string | null; longDescription?: string | null; published?: boolean;
  listPrice?: string | null; costCurrency?: string; fxRate?: string;
  discount1?: string | null; discount2?: string | null; discount3?: string | null; discount4?: string | null; discount5?: string | null;
  supplierMargin?: string | null; marginValue?: string | null; marginType?: MscMarginType; vatRate?: string | null; saleCurrency?: string;
  askPriceWhenOutOfStock?: boolean;
  freeShipping?: boolean;
  /** İçerik sahibi: null = site ayarı (varsayılan pivoxml), 'pivoxml' | 'pivoseo'. */
  contentOwner?: "pivoxml" | "pivoseo" | null;
  stock?: number; minStock?: number | null; maxStock?: number | null; orderIncrement?: number; unit?: string | null;
  weight?: string | null; en?: string | null; boy?: string | null; yukseklik?: string | null; extraShipping?: string | null;
  deliveryDays?: number | null;
  images?: string[];
  videos?: MscVideo[];
  metaTitle?: string | null; metaDescription?: string | null; metaKeywords?: string[]; sefUrl?: string | null;
  lockedFields?: string[];
  customValues?: Record<string, string>;
  /** Son "AI ile Doldur" zamanı (liste SEO sütunundaki AI rozeti için). */
  aiFilledAt?: Date | null;
}

export interface MscRow extends Required<Omit<MscInput, "metaKeywords" | "lockedFields" | "images" | "videos">> {
  videos: MscVideo[];
  excelManaged?: boolean;
  personalization?: MscPersonalizationConfig | null;
  bulkOrder?: MscBulkOrderConfig | null;
  id: string; tenantId: string; images: string[]; metaKeywords: string[]; lockedFields: string[]; createdAt: Date; updatedAt: Date;
  publishedCount?: number; // kaç sitede yayında (liste sorgusu doldurur)
  supplierName?: string | null; // tedarikçi adı (liste sorgusu doldurur)
  exhaustedManualStock?: { shared: boolean; channels: { id: string; name: string }[] };
  /** Sitelere atanmış manuel (ek) stok — sitede görünen stok = kart stoğu + bu miktar (liste sorgusu doldurur). */
  manualStocks?: { id: string; name: string; qty: number }[];
  prevListPrice?: string | null; // kaynak feed ürününün bir önceki okunan fiyatı (fiyat düştü/arttı göstergesi için)
  priceStrategy: "cheapest" | "primary" | "manual"; stockStrategy: "sum" | "price_source" | "max"; // çoklu tedarikçi kaynak stratejisi
  repricePrice: string | null; // scraper motorunun hesapladığı repriced KDV-hariç satış fiyatı (min marj ile taban sınırlı)
  repriceRuleId?: string | null; // otomatik fiyatı yazan kural
  repriceMode?: string | null;   // 'ceiling' (altına in: tavan) | 'exact'/null (doğrudan fiyat) — 0180
  repriceByChannel?: Record<string, { price: number; mode: "ceiling" | "exact" }> | null; // 0203 site başına otomatik fiyat (null = eski tek fiyat)
  deletedAt?: Date | null;       // çöp kutusu
}

const ASSIGNABLE = [
  "feedId", "supplierId", "sourceFeedProductId", "name", "sku", "barcode", "modelNo", "brand", "category",
  "shortDescription", "longDescription", "published",
  "listPrice", "costCurrency", "fxRate", "discount1", "discount2", "discount3", "discount4", "discount5",
  "supplierMargin", "marginValue", "marginType", "vatRate", "saleCurrency",
  "askPriceWhenOutOfStock", "freeShipping", "contentOwner", "stock", "minStock", "maxStock", "orderIncrement", "unit", "aiFilledAt",
  "weight", "en", "boy", "yukseklik", "extraShipping", "deliveryDays", "images", "videos",
  "metaTitle", "metaDescription", "metaKeywords", "sefUrl", "lockedFields", "customValues",
] as const;

export async function createMasterStockCard(tenantId: string, input: MscInput): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    if (input.askPriceWhenOutOfStock !== undefined && typeof input.askPriceWhenOutOfStock !== "boolean") throw new Error("Geçersiz fiyat görünürlüğü ayarı.");
    if (input.freeShipping !== undefined && typeof input.freeShipping !== "boolean") throw new Error("Geçersiz ücretsiz kargo ayarı.");
    if (input.contentOwner !== undefined && input.contentOwner !== null && input.contentOwner !== "pivoxml" && input.contentOwner !== "pivoseo") throw new Error("Geçersiz içerik sahibi.");
    const set: Record<string, unknown> = { tenantId };
    for (const k of ASSIGNABLE) if (input[k] !== undefined) set[k] = input[k];
    const [row] = await tx.insert(schema.masterStockCards).values(set as typeof schema.masterStockCards.$inferInsert)
      .returning({ id: schema.masterStockCards.id });
    return { id: row.id };
  });
}

/** MSC'leri siler — yayını (msc_publications) olanlar korunur (önce yayından kaldırılmalı). */
export async function deleteMasterStockCards(tenantId: string, ids: string[]): Promise<{ deleted: number; blocked: number }> {
  if (ids.length === 0) return { deleted: 0, blocked: 0 };
  return withTenant(tenantId, async (tx) => {
    const msc = schema.masterStockCards;
    const del = await tx.delete(msc)
      .where(and(inArray(msc.id, ids), sql`not exists (select 1 from msc_publications p where p.msc_id = ${msc.id})`))
      .returning({ id: msc.id });
    return { deleted: del.length, blocked: ids.length - del.length };
  });
}

/** Aktif satış kartı sayısı — paket limiti (maxMscCards) için. Çöptekiler (deletedAt) sayılmaz. */
export async function countMscCards(tenantId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select({ n: count() }).from(schema.masterStockCards)
      .where(sql`${schema.masterStockCards.deletedAt} is null`);
    return Number(r?.n ?? 0);
  });
}

/** Çöp kutusuna taşı (soft delete). Yayını olsa bile taşınır; listelerden/senkrondan düşer, 30 gün sonra kalıcı silinir. */
export async function softDeleteMscs(tenantId: string, ids: string[]): Promise<{ deleted: number }> {
  if (ids.length === 0) return { deleted: 0 };
  return withTenant(tenantId, async (tx) => {
    const r = await tx.update(schema.masterStockCards).set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(and(inArray(schema.masterStockCards.id, ids), sql`${schema.masterStockCards.deletedAt} is null`))
      .returning({ id: schema.masterStockCards.id });
    return { deleted: r.length };
  });
}

/** "Siteden Direkt Sil": çöpe at + deletedFromSite işaretle (geri alınca sitede yeniden yayınlanır). */
export async function siteDeleteMscs(tenantId: string, ids: string[]): Promise<{ deleted: number }> {
  if (ids.length === 0) return { deleted: 0 };
  return withTenant(tenantId, async (tx) => {
    const r = await tx.update(schema.masterStockCards).set({ deletedAt: new Date(), deletedFromSite: true, updatedAt: new Date() })
      .where(and(inArray(schema.masterStockCards.id, ids), sql`${schema.masterStockCards.deletedAt} is null`))
      .returning({ id: schema.masterStockCards.id });
    return { deleted: r.length };
  });
}

/** Verilen id'ler içinden "Siteden Direkt Sil" ile çöpe atılmış (deletedFromSite) olanlar — geri alırken sitede yeniden yayınlamak için. */
export async function listSiteDeletedMscIds(tenantId: string, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  return withTenant(tenantId, async (tx) => {
    const r = await tx.select({ id: schema.masterStockCards.id }).from(schema.masterStockCards)
      .where(and(inArray(schema.masterStockCards.id, ids), sql`${schema.masterStockCards.deletedFromSite} = true`));
    return r.map((x) => x.id);
  });
}

/** Çöp kutusundan geri al (deletedFromSite bayrağı da temizlenir). */
export async function restoreMscs(tenantId: string, ids: string[]): Promise<{ restored: number }> {
  if (ids.length === 0) return { restored: 0 };
  return withTenant(tenantId, async (tx) => {
    const r = await tx.update(schema.masterStockCards).set({ deletedAt: null, deletedFromSite: false, updatedAt: new Date() })
      .where(and(inArray(schema.masterStockCards.id, ids), sql`${schema.masterStockCards.deletedAt} is not null`))
      .returning({ id: schema.masterStockCards.id });
    return { restored: r.length };
  });
}

/** Çöp kutusundaki ürünü KALICI sil (yayın kayıtları FK cascade ile gider). */
export async function purgeMscs(tenantId: string, ids: string[]): Promise<{ purged: number }> {
  if (ids.length === 0) return { purged: 0 };
  return withTenant(tenantId, async (tx) => {
    const r = await tx.delete(schema.masterStockCards)
      .where(and(inArray(schema.masterStockCards.id, ids), sql`${schema.masterStockCards.deletedAt} is not null`))
      .returning({ id: schema.masterStockCards.id });
    return { purged: r.length };
  });
}

/** İşlem Bekleyenler'den "İşleme Al"ı geri alır: feed-kaynaklı + CANLI YAYINI OLMAYAN + çöpte-olmayan kartı
 *  KALICI kaldırır → kaynak feed ürünü Bekleme Havuzu'nda yeniden görünür (havuz join'i source_feed_product_id
 *  üzerinden, silinen kart unique slot'u da boşaltır → yeniden çevrilebilir).
 *
 *  NOT: Yayından kaldırılan (unpublish) kartların msc_publications kaydı DRAFT olarak KALIR (status='draft',
 *  Woo'da woo_product_id=null). Eski koşul "hiç yayın kaydı yok" olduğu için bu kartlar havuza dönemiyor,
 *  İşlem Bekleyenler'de kilitli kalıyordu. Artık yalnız CANLI yayın (PUB_LIVE) engeller; draft kayıtlar
 *  MSC silinince FK cascade ile (msc_publications.msc_id ON DELETE CASCADE) temizlenir. */
export async function revertMscsToPool(tenantId: string, ids: string[]): Promise<{ reverted: number }> {
  if (ids.length === 0) return { reverted: 0 };
  return withTenant(tenantId, async (tx) => {
    const r = await tx.delete(schema.masterStockCards)
      .where(and(
        inArray(schema.masterStockCards.id, ids),
        sql`${schema.masterStockCards.deletedAt} is null`,
        sql`${schema.masterStockCards.sourceFeedProductId} is not null`,
        // Engel: yalnız AKTİF kanalda yayında olanlar (sold predikatıyla hizalı). Pasif/silinmiş kanaldaki
        // bayat yayın kaydı "İşlem Bekleyenler"de görünüp revert'i bloke ediyordu (çelişki) → artık dönebilir.
        sql`not exists (select 1 from msc_publications p join channels ch on ch.id = p.channel_id where p.msc_id = ${schema.masterStockCards.id} and (p.woo_product_id is not null or (p.external_sku is not null and p.status = 'published')) and ch.status = true)`,
      ))
      .returning({ id: schema.masterStockCards.id });
    return { reverted: r.length };
  });
}

/** Çöp kutusundaki TÜM ürünleri kalıcı sil (geri alınamaz). Bağlı yayınlar cascade silinir; devralma
 *  bağı (reconcile.adopted_msc_id) FK ile null olur → o ürünler devralma sekmesinde yeniden aday olur. */
export async function purgeAllTrash(tenantId: string): Promise<{ purged: number }> {
  return withTenant(tenantId, async (tx) => {
    const r = await tx.delete(schema.masterStockCards)
      .where(sql`${schema.masterStockCards.deletedAt} is not null`)
      .returning({ id: schema.masterStockCards.id });
    return { purged: r.length };
  });
}

/** Toplu yayın ÖN-KONTROL (kuru çalıştırma): seçili MSC'lerin veri kalitesi + bu kanalda zaten-yayında
 *  sayısını AGGREGATE olarak döner. WooCommerce'e HİÇBİR ŞEY yazmaz — "Test" özeti için. */
export interface PublishPreflight { total: number; noPrice: number; noImage: number; noStock: number; alreadyPublished: number }
export async function mscPublishPreflight(tenantId: string, mscIds: string[], channelId: string): Promise<PublishPreflight> {
  const empty: PublishPreflight = { total: 0, noPrice: 0, noImage: 0, noStock: 0, alreadyPublished: 0 };
  if (!mscIds.length) return empty;
  return withTenant(tenantId, async (tx) => {
    const idArr = sql`array[${sql.join(mscIds.map((i) => sql`${i}::uuid`), sql`, `)}]`;
    const rowsOf = (r: unknown): Record<string, unknown>[] => ((r as { rows?: unknown[] }).rows ?? (r as unknown[])) as Record<string, unknown>[];
    const q1 = await tx.execute(sql`
      select
        count(*)::int as total,
        count(*) filter (where coalesce(list_price, 0) <= 0)::int as no_price,
        count(*) filter (where jsonb_array_length(coalesce(images, '[]'::jsonb)) = 0)::int as no_image,
        count(*) filter (where coalesce(stock, 0) <= 0)::int as no_stock
      from master_stock_cards
      where id = any(${idArr}) and deleted_at is null
    `);
    const q2 = await tx.execute(sql`
      select count(distinct p.msc_id)::int as cnt
      from msc_publications p
      where p.msc_id = any(${idArr}) and p.channel_id = ${channelId}::uuid
        and (p.woo_product_id is not null or (p.external_sku is not null and p.status = 'published'))
    `);
    const row = rowsOf(q1)[0] ?? {}; const pub = rowsOf(q2)[0] ?? {};
    return {
      total: Number(row.total ?? 0), noPrice: Number(row.no_price ?? 0),
      noImage: Number(row.no_image ?? 0), noStock: Number(row.no_stock ?? 0),
      alreadyPublished: Number(pub.cnt ?? 0),
    };
  });
}

/** Seçili MSC'lerin kâr marjını topluca YÜZDE-tipe çevirip mevcut yüzdeye addPct ekler (zararı toparlamak için).
 *  Örn. marj %5 iken addPct=10 → %15. Uygulanan satış fiyatı bir sonraki senkronda kanallara gider. */
export async function bulkBumpMscMargin(tenantId: string, ids: string[], addPct: number): Promise<{ updated: number }> {
  if (ids.length === 0 || !isFinite(addPct)) return { updated: 0 };
  return withTenant(tenantId, async (tx) => {
    const r = await tx.execute(sql`
      update master_stock_cards
      set margin_type = 'percent',
          margin_value = round(coalesce(case when margin_type = 'percent' then margin_value else 0 end, 0) + ${addPct}, 2),
          updated_at = now()
      where id in (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)}) and deleted_at is null
      returning id
    `);
    const list = (r as unknown as { rows?: unknown[] }).rows ?? (r as unknown as unknown[]);
    return { updated: (list as unknown[]).length };
  });
}

/** 30 günden eski çöp kayıtlarını TÜM tenant'larda kalıcı siler (worker günlük çağırır). */
export async function purgeExpiredMscTrash(days = 30): Promise<number> {
  const rows = await getDb().execute(sql`
    delete from master_stock_cards where deleted_at is not null and deleted_at < now() - make_interval(days => ${days}) returning id
  `);
  const list = (rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown as unknown[]);
  return (list as unknown[]).length;
}

export async function updateMasterStockCard(tenantId: string, id: string, patch: Partial<MscInput>, expectedStock?: number): Promise<void> {
  return withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    for (const k of ASSIGNABLE) if (patch[k] !== undefined) set[k] = patch[k];
    if (patch.askPriceWhenOutOfStock !== undefined && typeof patch.askPriceWhenOutOfStock !== "boolean") throw new Error("Geçersiz fiyat görünürlüğü ayarı.");
    if (patch.freeShipping !== undefined && typeof patch.freeShipping !== "boolean") throw new Error("Geçersiz ücretsiz kargo ayarı.");
    // Satır kilidi, eşzamanlı kayıtların eski bayrağa bakıp bir değişimi kaçırmasını önler.
    const [previous] = patch.askPriceWhenOutOfStock === undefined && patch.freeShipping === undefined && patch.contentOwner === undefined && expectedStock === undefined ? [] : await tx
      .select({ askPriceWhenOutOfStock: schema.masterStockCards.askPriceWhenOutOfStock, freeShipping: schema.masterStockCards.freeShipping, stock: schema.masterStockCards.stock, contentOwner: schema.masterStockCards.contentOwner })
      .from(schema.masterStockCards).where(eq(schema.masterStockCards.id, id)).for("update");
    if (patch.stock !== undefined && expectedStock !== undefined && (!previous || (previous.stock ?? 0) !== expectedStock)) {
      throw new Error("Stok siz düzenlerken değişti. Sayfayı yenileyip güncel stok üzerinden tekrar kaydedin.");
    }
    await tx.update(schema.masterStockCards).set(set).where(eq(schema.masterStockCards.id, id));
    if (previous && patch.askPriceWhenOutOfStock !== undefined && patch.askPriceWhenOutOfStock !== previous.askPriceWhenOutOfStock) {
      // CAS temizleme JS Date kullanır; PostgreSQL now() mikrosaniyelerini saklama.
      await tx.execute(sql`UPDATE msc_publications SET pending_at = ${new Date().toISOString()}::timestamptz, sync_attempts = 0,
        last_sync_attempt_at = null, updated_at = now(),
        pending_fields = CASE WHEN pending_fields ? 'askPriceWhenOutOfStock' THEN pending_fields ELSE COALESCE(pending_fields, '[]'::jsonb) || '["askPriceWhenOutOfStock"]'::jsonb END
        WHERE msc_id = ${id} AND status = 'published' AND woo_product_id IS NOT NULL`);
    }
    if (previous && patch.freeShipping !== undefined && patch.freeShipping !== previous.freeShipping) {
      // Fiyat/stok aynı kalsa da drain _vst_free_shipping meta'sını göndersin.
      await tx.execute(sql`UPDATE msc_publications SET pending_at = ${new Date().toISOString()}::timestamptz, sync_attempts = 0,
        last_sync_attempt_at = null, updated_at = now(),
        pending_fields = CASE WHEN pending_fields ? 'freeShipping' THEN pending_fields ELSE COALESCE(pending_fields, '[]'::jsonb) || '["freeShipping"]'::jsonb END
        WHERE msc_id = ${id} AND status = 'published' AND woo_product_id IS NOT NULL`);
    }
    if (previous && patch.contentOwner !== undefined && (patch.contentOwner ?? null) !== (previous.contentOwner ?? null))
      await markContentOwnerPending(tx, [id]);
  });
}

/** İçerik sahibi değişti → yayınlar senkron kuyruğuna 'contentOwner' alanıyla girer; per-ürün senkron sitedeki
 *  _pivoseo_skip işaretini yeni sahibe göre yazar/kaldırır (PivoSEO kurulu sitelerde). */
async function markContentOwnerPending(tx: Parameters<Parameters<typeof withTenant>[1]>[0], ids: string[]): Promise<void> {
  if (!ids.length) return;
  await tx.execute(sql`UPDATE msc_publications SET pending_at = ${new Date().toISOString()}::timestamptz, sync_attempts = 0,
    last_sync_attempt_at = null, updated_at = now(),
    pending_fields = CASE WHEN pending_fields ? 'contentOwner' THEN pending_fields ELSE COALESCE(pending_fields, '[]'::jsonb) || '["contentOwner"]'::jsonb END
    WHERE msc_id IN (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)}) AND status = 'published' AND woo_product_id IS NOT NULL`);
}

/** Bu kaynak feed ürününden zaten MSC üretilmiş mi? (1:1 kontrol) */
export async function getMscBySourceProduct(tenantId: string, feedProductId: string): Promise<{ id: string } | null> {
  return withTenant(tenantId, async (tx) => {
    const row = await tx.query.masterStockCards.findFirst({ where: eq(schema.masterStockCards.sourceFeedProductId, feedProductId) });
    return row ? { id: row.id } : null;
  });
}

export async function getMasterStockCard(tenantId: string, id: string): Promise<MscRow | null> {
  return withTenant(tenantId, async (tx) => {
    const row = await tx.query.masterStockCards.findFirst({ where: eq(schema.masterStockCards.id, id) });
    if (!row) return null;
    const managed = await tx.select({id:schema.excelOffers.id}).from(schema.excelOffers).where(and(eq(schema.excelOffers.mscId,id),inArray(schema.excelOffers.state,["active","confirmation"]))).limit(1);
    // Ürün başlığında tedarikçi adı gösterilir (liste sorgusu zaten dolduruyor).
    const [sup] = row.supplierId ? await tx.select({ name: schema.suppliers.name }).from(schema.suppliers).where(eq(schema.suppliers.id, row.supplierId)).limit(1) : [];
    return {...row, excelManaged:managed.length>0, supplierName: sup?.name ?? null} as MscRow;
  });
}

export async function listMasterStockCards(tenantId: string): Promise<MscRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.masterStockCards).orderBy(desc(schema.masterStockCards.createdAt));
    return rows as MscRow[];
  });
}

/** Toplu yayın "akıllı eşleştirme" planı için seçili ürünlerin taksonomisi (kategori YOLU + marka). */
export async function getMscTaxonomyByIds(tenantId: string, ids: string[]): Promise<{ id: string; name: string; category: string | null; brand: string | null }[]> {
  if (!ids.length) return [];
  return withTenant(tenantId, async (tx) => {
    const c = schema.masterStockCards;
    const rows = await tx.select({ id: c.id, name: c.name, category: c.category, brand: c.brand }).from(c).where(inArray(c.id, ids));
    return rows.map((r) => ({ id: r.id, name: r.name ?? "", category: r.category, brand: r.brand }));
  });
}

export interface MscSkuHit { id: string; name: string; sku: string }
/** SKU/ad ile ürün arama (Fiyat Kuralı SKU seçimi için). */
export async function searchMscBySku(tenantId: string, query: string, limit = 20): Promise<MscSkuHit[]> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.masterStockCards;
    const q = `%${query}%`;
    const rows = await tx.select({ id: c.id, name: c.name, sku: c.sku }).from(c)
      .where(and(sql`${c.sku} is not null and ${c.sku} <> ''`, sql`(${c.sku} ilike ${q} or ${c.name} ilike ${q})`))
      .orderBy(asc(c.sku)).limit(limit);
    return rows.map((r) => ({ id: r.id, name: r.name, sku: r.sku ?? "" }));
  });
}

export interface MscDiscoverHit { id: string; name: string; sku: string | null; barcode: string | null; brand: string | null; image: string | null }
/** Keşfet'e yayınlama seçici için zengin arama/gezinme: boş sorgu = tüm ürünler (ada göre), offset ile sayfalanır. Görsel + marka döner. */
export async function searchMscForDiscover(tenantId: string, query: string, limit = 20, offset = 0): Promise<MscDiscoverHit[]> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.masterStockCards;
    const term = query.trim();
    const base = tx.select({ id: c.id, name: c.name, sku: c.sku, barcode: c.barcode, brand: c.brand, images: c.images }).from(c);
    const filtered = term
      ? base.where(sql`(${c.sku} ilike ${`%${term}%`} or ${c.name} ilike ${`%${term}%`} or ${c.barcode} ilike ${`%${term}%`})`)
      : base;
    const rows = await filtered.orderBy(asc(c.name)).limit(limit).offset(offset);
    return rows.map((r) => ({ id: r.id, name: r.name, sku: r.sku, barcode: r.barcode, brand: r.brand, image: (r.images as string[] | null)?.[0] ?? null }));
  });
}

export interface MscDupHit { id: string; name: string; sku: string | null; barcode: string | null }
/** Aynı tenant'ta verilen SKU VEYA barkoda sahip İLK MSC (mükerrer kontrolü). Boş değerler yok sayılır. */
export async function findMscBySkuOrBarcode(tenantId: string, sku?: string | null, barcode?: string | null): Promise<MscDupHit | null> {
  const s = (sku ?? "").trim();
  const b = (barcode ?? "").trim();
  if (!s && !b) return null;
  return withTenant(tenantId, async (tx) => {
    const c = schema.masterStockCards;
    const conds: SQL[] = [];
    if (s) conds.push(sql`${c.sku} = ${s}`);
    if (b) conds.push(sql`${c.barcode} = ${b}`);
    const [row] = await tx.select({ id: c.id, name: c.name, sku: c.sku, barcode: c.barcode }).from(c)
      .where(sql`(${sql.join(conds, sql` or `)})`).limit(1);
    return row ? { id: row.id, name: row.name, sku: row.sku, barcode: row.barcode } : null;
  });
}

/** Verilen MSC id'leri VEYA SKU'lara sahip kartlar — sipariş kâr hesabında maliyet tabanı için. */
export async function listMscsByIdsOrSkus(tenantId: string, ids: string[], skus: string[]): Promise<MscRow[]> {
  const idList = [...new Set(ids.filter(Boolean))];
  const skuList = [...new Set(skus.filter(Boolean))];
  if (idList.length === 0 && skuList.length === 0) return [];
  return withTenant(tenantId, async (tx) => {
    const c = schema.masterStockCards;
    const conds: SQL[] = [];
    if (idList.length) conds.push(inArray(c.id, idList));
    if (skuList.length) conds.push(inArray(c.sku, skuList));
    const rows = await tx.select().from(c).where(conds.length === 1 ? conds[0] : sql`(${sql.join(conds, sql` or `)})`);
    return rows as MscRow[];
  });
}

export interface BrandCategoryFacets {
  brands: string[]; categories: string[];
  /** Marka başına: listede gösterilen yazımla BİRLEŞTİRİLEN tüm yazımlar (ör. PARKER + Parker) ve toplam kart sayısı. */
  brandInfo?: Record<string, { variants: string[]; count: number }>;
}
/** Tüm ürünlerin markaları + kategorileri (kural tanımlamak için — yayınlamadan önce de). Kategoriler ayraçlardan bölünür, tekilleştirilir. */
export async function getBrandCategoryFacets(tenantId: string): Promise<BrandCategoryFacets> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.masterStockCards;
    const rows = await tx.select({ brand: c.brand, category: c.category }).from(c);
    // küçük harf → yazım başına kart sayısı; listede EN ÇOK kullanılan yazım çıkar ("Dymo" 163 / "DYMO" 110 → "Dymo").
    const brandSet = new Map<string, Map<string, number>>();
    const catSet = new Map<string, string>();
    for (const r of rows) {
      if (r.brand && r.brand.trim()) {
        const v = r.brand.trim(), k = v.toLocaleLowerCase("tr");
        const m = brandSet.get(k) ?? new Map<string, number>();
        m.set(v, (m.get(v) ?? 0) + 1);
        brandSet.set(k, m);
      }
      if (r.category) {
        for (const part of r.category.split(/[>/|,»→]+/)) {
          const v = part.trim();
          if (v) catSet.set(v.toLocaleLowerCase("tr"), v);
        }
      }
    }
    const sortTr = (a: string, b: string) => a.localeCompare(b, "tr");
    const brandInfo: Record<string, { variants: string[]; count: number }> = {};
    const brands = [...brandSet.values()].map((m) => {
      const sorted = [...m].sort((a, b) => b[1] - a[1]);
      brandInfo[sorted[0][0]] = { variants: sorted.map(([v]) => v), count: sorted.reduce((n, [, k]) => n + k, 0) };
      return sorted[0][0];
    });
    return { brands: brands.sort(sortTr), categories: [...catSet.values()].sort(sortTr), brandInfo };
  });
}

export interface MscFilters {
  name?: string; brand?: string; sku?: string; barcode?: string; modelNo?: string; category?: string;
  /** Kategori ağacından seçilen düğüm ("A>B"): o dal ve altı (ayraçlar , > | » normalize edilerek). */
  categoryPath?: string;
  /** Yalnız "Ücretsiz Kargo" açık kartlar. */
  freeShipping?: boolean;
  currency?: string; unit?: string; vat?: string; supplierId?: string;
  priceMin?: number; priceMax?: number; stockMin?: number; stockMax?: number; noImages?: boolean;
  /** Şüpheli ürünler raporu: KDV oranı yok/0 · kategori boş · barkod boş. */
  noVat?: boolean; noCategory?: boolean; noBarcode?: boolean;
  /** Hazır Filtreler (eksik/boş veri): marka · birim · stok kodu · liste fiyatı 0 · stok 0. */
  noBrand?: boolean; noUnit?: boolean; noSku?: boolean; noPrice?: boolean; noStock?: boolean;
  /** Ortak manuel stoğu veya daha önce tüketilmiş site ek stoğu biten kartlar. */
  exhaustedManualStock?: boolean;
  /** En az bir sitede (ya da channelId verilmişse o sitede) manuel ek stok atanmış (manual_stock > 0) kartlar. */
  hasManualStock?: boolean;
  /** Siteye özel fiyatı olan kartlar (ürün detayı > Fiyat Kuralı Etkisi > Düzenle ile açılan "Ürüne özel · SKU · Site"
   *  kuralı): "any" = herhangi bir sitede, kanal id = yalnız o sitede. */
  siteAdjust?: string;
  /** Yalnız son okumada tedarikçi fiyatı DÜŞEN ürünler (feed geçmişine göre). @deprecated priceChange kullan */
  priceDrop?: boolean;
  /** Tedarikçi fiyat değişim yönü (feed geçmişine göre): drop=düşen, rise=artan, any=değişen. */
  priceChange?: "drop" | "rise" | "any";
  /** Fiyat değişiminin en son kaydedildiği tarih aralığı (YYYY-MM-DD). Değişmiş ürünlerle sınırlar. */
  priceChangedFrom?: string;
  priceChangedTo?: string;
  published?: "yes" | "no"; sold?: "yes" | "no";
  /** Belirli bir kanalda (site/pazaryeri) canlı yayında olanlar. */
  channelId?: string;
  /** Belirli bir kanalda (site) canlı yayında OLMAYANLAR — "Yayında" ürünleri o siteye toplu eklemek için
   *  (başka sitede yayında olabilirler). channelId'nin tam tersi. */
  notOnChannelId?: string;
  /** manual = feed'siz (elle açılmış) kartlar; feed = XML kaynaklı kartlar. */
  source?: "manual" | "feed";
  /** Belirli bir feed'den (XML) gelen kartlar (tedarikçi seçilince feed'i de daraltmak için). */
  feedId?: string;
  /** Tedarikçi kaynağı BELLİ OLMAYAN kartlar (supplier_id boş) — manuel/kaynağı kopmuş ürünleri ayırmak için. */
  noSupplier?: boolean;
  /** XML kaynağı veya tedarikçi kataloğu bağlantısı olmayan MSC kartları. */
  noSupplierSource?: boolean;
  /** "yes" → yalnız çöp kutusundakiler; verilmezse çöptekiler HARİÇ (varsayılan). */
  trashed?: "yes";
  /**
   * İskonto TANIMLI ürünler (discount1..5'ten en az biri > 0).
   * NOT: "iskonto oranı DEĞİŞENLER" değildir — feed_product_history yalnız fiyat ve stok
   * tutuyor, iskonto geçmişi yok; değişim bugünkü veriyle hesaplanamaz.
   */
  hasDiscount?: boolean;
  /** Kilitli alanlar (locked_fields): seçilen alanlardan biri (any, varsayılan) ya da hepsi (all) kilitli kartlar. */
  lockedFields?: string[]; lockedMatch?: "any" | "all";
  /** Hazır filtreler: en az bir alanı kilitli / hiç kilidi olmayan kartlar. */
  anyLocked?: boolean; noLocks?: boolean;
  /** Seçilen alanların HİÇBİRİ kilitli olmayan kartlar (ör. İçerik Dışa Aktar: adı henüz düzenlenmemiş ürünler). */
  unlockedFields?: string[];
}
export interface MscFacets { brands: string[]; currencies: string[]; units: string[]; vats: string[]; suppliers: { id: string; name: string }[]; feeds: { id: string; name: string; supplierId: string }[]; channels: { id: string; name: string; type: string }[]; priceBounds: { min: number; max: number } }

async function globalSalePriceRules(tx: Database): Promise<MscPriceFilterRule[]> {
  const ruleTable = schema.pricingRules;
  const rows = await tx.select().from(ruleTable)
    .where(and(eq(ruleTable.isActive, true), sql`cardinality(${ruleTable.channelIds}) = 0`))
    .orderBy(asc(ruleTable.priority), asc(ruleTable.createdAt));
  if (!rows.length) return [];
  const conditions = await tx.select().from(schema.pricingRuleConditions)
    .where(inArray(schema.pricingRuleConditions.ruleId, rows.map((row) => row.id)));
  const grouped = new Map<string, MscPriceFilterRule["conditions"]>();
  for (const condition of conditions) {
    const list = grouped.get(condition.ruleId) ?? [];
    list.push({ field: condition.field, operator: condition.operator, value: condition.value });
    grouped.set(condition.ruleId, list);
  }
  return rows.map((row) => ({ priority: row.priority, conditionLogic: row.conditionLogic, effectType: row.effectType, effectValue: row.effectValue, conditions: grouped.get(row.id) ?? [] }));
}

export interface SuspiciousMscCounts { noVat: number; noImages: number; noCategory: number; noBarcode: number }
/** Şüpheli Ürünler raporu sekme sayaçları — çöptekiler hariç, tek sorgu. */
export async function suspiciousMscCounts(tenantId: string): Promise<SuspiciousMscCounts> {
  const c = schema.masterStockCards;
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({
      noVat: sql<number>`count(*) filter (where coalesce(nullif(trim(${c.vatRate}::text), ''), '0')::numeric = 0)::int`,
      noImages: sql<number>`count(*) filter (where jsonb_array_length(${c.images}) = 0)::int`,
      noCategory: sql<number>`count(*) filter (where coalesce(trim(${c.category}), '') = '')::int`,
      noBarcode: sql<number>`count(*) filter (where coalesce(trim(${c.barcode}), '') = '')::int`,
    }).from(c).where(sql`${c.deletedAt} is null`);
    return { noVat: Number(row?.noVat ?? 0), noImages: Number(row?.noImages ?? 0), noCategory: Number(row?.noCategory ?? 0), noBarcode: Number(row?.noBarcode ?? 0) };
  });
}

/** İşlem Bekleyenler / Yayınlanan liste filtreleri için seçenek listeleri (bu tenant'ın MSC'lerinden).
 *  TEK tablo taraması: marka/para birimi/birim/KDV/tedarikçi/feed kimlikleri + fiyat aralığı aynı geçişte toplanır
 *  (eskiden 7 ayrı tam tarama aynı bağlantıda SIRAYLA koşuyordu: ~50 bin kartta ~1 sn). Adlar küçük tablolardan. */
export async function getMscFacets(tenantId: string): Promise<MscFacets> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.masterStockCards, sup = schema.suppliers, sf = schema.supplierFeeds;
    const salePrice = mscSalePriceExpression(c, await globalSalePriceRules(tx));
    const agg = await tx.execute(sql`
      select
        array_agg(distinct brand) filter (where brand is not null) as brands,
        array_agg(distinct cost_currency) filter (where cost_currency is not null) as currencies,
        array_agg(distinct unit) filter (where unit is not null) as units,
        array_agg(distinct vat_rate::text) filter (where vat_rate is not null) as vats,
        array_agg(distinct supplier_id) filter (where supplier_id is not null) as supplier_ids,
        array_agg(distinct feed_id) filter (where feed_id is not null) as feed_ids,
        coalesce(min(${salePrice}) filter (where deleted_at is null), 0) as lo,
        coalesce(max(${salePrice}) filter (where deleted_at is null), 0) as hi
      from master_stock_cards`);
    const a = (((agg as unknown as { rows?: unknown[] }).rows ?? (agg as unknown as unknown[])) as Record<string, unknown>[])[0] ?? {};
    // NOT: boş metinler JS'te elenir (numeric vat_rate'te SQL'de `<> ''` hata verir).
    const list = (v: unknown): string[] => ((v as (string | number | null)[] | null) ?? [])
      .map((x) => (x == null ? "" : String(x))).filter((x) => x !== "").sort((x, y) => x.localeCompare(y, "tr", { numeric: true }));
    const supplierIds = list(a.supplier_ids), feedIds = list(a.feed_ids);
    const [suppliers, feeds, channels] = await Promise.all([
      supplierIds.length ? tx.select({ id: sup.id, name: sup.name }).from(sup).where(inArray(sup.id, supplierIds)).orderBy(asc(sup.name)) : Promise.resolve([]),
      // Ürünü olan feed'ler (tedarikçiye göre filtrelemek için supplierId da gelir).
      feedIds.length ? tx.select({ id: sf.id, name: sf.name, supplierId: sf.supplierId }).from(sf).where(inArray(sf.id, feedIds)).orderBy(asc(sf.name)) : Promise.resolve([]),
      tx.select({ id: schema.channels.id, name: schema.channels.name, type: schema.channels.type }).from(schema.channels).where(and(eq(schema.channels.status, true), eq(schema.channels.purpose, "store"))).orderBy(asc(schema.channels.name)),
    ]);
    return {
      brands: list(a.brands), currencies: list(a.currencies), units: list(a.units), vats: list(a.vats),
      suppliers, feeds: feeds as { id: string; name: string; supplierId: string }[], channels: channels as { id: string; name: string; type: string }[],
      priceBounds: { min: Math.floor(Number(a.lo ?? 0)), max: Math.ceil(Number(a.hi ?? 0)) },
    };
  });
}
export interface MscPageQuery {
  pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean };
  /** Çoklu sıralama (öncelik sırasıyla); verilirse `sort` yerine kullanılır. */
  sorts?: { id: string; desc: boolean }[];
  search?: string; filters?: MscFilters;
  /**
   * Doluysa "vitrin sıralaması" devreye girer (Yayınlanan Ürünler): stoksuzlar hep sonda,
   * stok+marka+makul fiyatlı olanlar en üstte ve KENDİ İÇLERİNDE karışık.
   * Değer bir seed'dir: karışıklık ona bağlı olduğu için sayfalar arası TUTARLI kalır.
   * `ORDER BY random()` olsaydı her sayfa isteği yeniden karılır, 2. sayfada bazı ürünler
   * tekrarlanır bazıları hiç görünmezdi (LIMIT/OFFSET ile klasik tuzak).
   * Kullanıcı bir sütuna tıklayıp sıralarsa (q.sort) o kazanır — vitrin yalnız VARSAYILANDIR.
   */
  shuffleSeed?: string;
}
/** İşlem Bekleyenler/Yayınlanan liste WHERE koşulları — sayfalı liste + "tümünü seç" (id) sorgusu
 *  AYNI filtre mantığını paylaşsın diye TEK yer. ($c = master_stock_cards). */
function mscWhereConds(c: typeof schema.masterStockCards, f: MscFilters, search?: string, priceRules: MscPriceFilterRule[] = []): SQL[] {
  // "Satışta" = aktif bir kanalda yayında: site (woo_product_id dolu) VEYA pazaryeri/smartstore
  // (external_sku dolu + status=published — taslaklar sayılmaz). Korelasyon referansı açıkça
  // master_stock_cards.id (alt-sorguda niteliksiz "id" ambiguous olur).
  const PUB_LIVE = sql`(mp.woo_product_id is not null or (mp.external_sku is not null and mp.status = 'published'))`;
  const soldExists = sql`exists (select 1 from msc_publications mp join channels ch on ch.id = mp.channel_id where mp.msc_id = master_stock_cards.id and ${PUB_LIVE} and ch.status = true)`;
  // Tedarikçi fiyat değişimi: kaynak feed ürününün mevcut fiyatı (list_price) ile geçmişteki EN SON FARKLI
  // fiyatı karşılaştırılır (`is distinct from list_price` → fiyatı gerçekten değişmiş ürünü yakalar).
  const prevPrice = sql`(select h.price from feed_product_history h where h.product_id = master_stock_cards.source_feed_product_id and h.price is distinct from ${c.listPrice} order by h.recorded_at desc limit 1)`;
  const lastChangeAt = sql`(select max(h.recorded_at) from feed_product_history h where h.product_id = master_stock_cards.source_feed_product_id)`;
  const conds: SQL[] = [];
  if (search) conds.push(ilike(c.name, `%${search}%`));
  if (f.name) conds.push(ilike(c.name, `%${f.name}%`));
  if (f.brand) conds.push(eq(c.brand, f.brand));
  if (f.sku) conds.push(ilike(c.sku, `%${f.sku}%`));
  if (f.barcode) conds.push(ilike(c.barcode, `%${f.barcode}%`));
  if (f.modelNo) conds.push(ilike(c.modelNo, `%${f.modelNo}%`));
  if (f.category) conds.push(ilike(c.category, `%${f.category}%`));
  if (f.categoryPath) { const cp = categoryPathCond(c.category, f.categoryPath); if (cp) conds.push(cp); }
  if (f.freeShipping) conds.push(eq(c.freeShipping, true));
  if (f.currency) conds.push(eq(c.costCurrency, f.currency));
  if (f.unit) conds.push(eq(c.unit, f.unit));
  if (f.vat) conds.push(eq(c.vatRate, f.vat));
  if (f.supplierId) conds.push(eq(c.supplierId, f.supplierId));
  if (f.priceMin != null || f.priceMax != null) {
    const salePrice = mscSalePriceExpression(c, priceRules);
    if (f.priceMin != null) conds.push(sql`${salePrice} >= ${f.priceMin}`);
    if (f.priceMax != null) conds.push(sql`${salePrice} <= ${f.priceMax}`);
  }
  if (f.stockMin != null) conds.push(sql`${c.stock} >= ${f.stockMin}`);
  if (f.stockMax != null) conds.push(sql`${c.stock} <= ${f.stockMax}`);
  if (f.noImages) conds.push(sql`jsonb_array_length(${c.images}) = 0`);
  if (f.hasDiscount) conds.push(sql`(coalesce(${c.discount1},0) > 0 or coalesce(${c.discount2},0) > 0 or coalesce(${c.discount3},0) > 0 or coalesce(${c.discount4},0) > 0 or coalesce(${c.discount5},0) > 0)`);
  if (f.noVat) conds.push(sql`coalesce(nullif(trim(${c.vatRate}::text), ''), '0')::numeric = 0`);
  if (f.noCategory) conds.push(sql`coalesce(trim(${c.category}), '') = ''`);
  if (f.noBarcode) conds.push(sql`coalesce(trim(${c.barcode}), '') = ''`);
  if (f.noBrand) conds.push(sql`coalesce(trim(${c.brand}), '') = ''`);
  if (f.noUnit) conds.push(sql`coalesce(trim(${c.unit}), '') = ''`);
  if (f.noSku) conds.push(sql`coalesce(trim(${c.sku}), '') = ''`);
  if (f.noPrice) conds.push(sql`coalesce(nullif(trim(${c.listPrice}::text), ''), '0')::numeric = 0`);
  if (f.noStock) conds.push(sql`coalesce(${c.stock}, 0) <= 0`);
  if (f.lockedFields?.length) {
    const arr = sql`array[${sql.join(f.lockedFields.map((x) => sql`${x}`), sql`, `)}]::text[]`;
    conds.push(f.lockedMatch === "all" ? sql`${c.lockedFields} ?& ${arr}` : sql`${c.lockedFields} ?| ${arr}`);
  }
  if (f.anyLocked) conds.push(sql`jsonb_array_length(${c.lockedFields}) > 0`);
  if (f.noLocks) conds.push(sql`jsonb_array_length(${c.lockedFields}) = 0`);
  if (f.unlockedFields?.length) conds.push(sql`not (${c.lockedFields} ?| array[${sql.join(f.unlockedFields.map((x) => sql`${x}`), sql`, `)}]::text[])`);
  if (f.exhaustedManualStock) {
    const channel = f.channelId ? sql`and ep.channel_id = ${f.channelId}::uuid` : sql``;
    conds.push(sql`(((${c.feedId} is null or ${c.lockedFields} @> '["stock"]'::jsonb) and ${c.stock} <= 0)
      or exists (select 1 from msc_publications ep where ep.msc_id = ${c.id}
        and ep.manual_stock <= 0 and ep.manual_stock_exhausted_at is not null ${channel}))`);
  }
  if (f.hasManualStock) {
    const channel = f.channelId ? sql`and mp2.channel_id = ${f.channelId}::uuid` : sql``;
    conds.push(sql`exists (select 1 from msc_publications mp2 where mp2.msc_id = ${c.id} and mp2.manual_stock > 0 ${channel})`);
  }
  if (f.siteAdjust && (f.siteAdjust === "any" || /^[0-9a-f-]{36}$/i.test(f.siteAdjust))) {
    // Ad öneki apps/web/src/lib/msc/siteAdjust.ts SITE_ADJUST_PREFIX ile AYNI olmalı (tek site + tek "sku eq" koşulu).
    const channel = f.siteAdjust === "any" ? sql`` : sql`and pr.channel_ids[1] = ${f.siteAdjust}::uuid`;
    conds.push(sql`exists (select 1 from pricing_rules pr join pricing_rule_conditions prc on prc.rule_id = pr.id
      where pr.is_active and pr.name like ${"Ürüne özel · %"} and cardinality(pr.channel_ids) = 1 ${channel}
        and prc.field = 'sku' and prc.operator = 'eq' and lower(trim(prc.value)) = lower(trim(${c.sku}))
        and (select count(*) from pricing_rule_conditions x where x.rule_id = pr.id) = 1)`);
  }
  if (f.priceDrop) conds.push(sql`${c.listPrice} < ${prevPrice}`);
  if (f.priceChange === "drop") conds.push(sql`${c.listPrice} < ${prevPrice}`);
  if (f.priceChange === "rise") conds.push(sql`${c.listPrice} > ${prevPrice}`);
  if (f.priceChange === "any") conds.push(sql`${prevPrice} is not null and ${c.listPrice} <> ${prevPrice}`);
  // Fiyat değişim tarihi: değişim yalnız son okumada gerçekleştiyse anlamlı → değişmiş olma koşuluyla birlikte.
  if (f.priceChangedFrom) conds.push(sql`${prevPrice} is not null and ${c.listPrice} <> ${prevPrice} and ${lastChangeAt} >= ${f.priceChangedFrom}::date`);
  if (f.priceChangedTo) conds.push(sql`${prevPrice} is not null and ${c.listPrice} <> ${prevPrice} and ${lastChangeAt} < (${f.priceChangedTo}::date + 1)`);
  if (f.published === "yes") conds.push(eq(c.published, true));
  if (f.published === "no") conds.push(eq(c.published, false));
  if (f.sold === "yes") conds.push(soldExists);
  if (f.sold === "no") conds.push(sql`not ${soldExists}`);
  // Belirli bir aktif kanalda (site/pazaryeri) yayında olanlar.
  if (f.channelId) conds.push(sql`exists (select 1 from msc_publications mp where mp.msc_id = master_stock_cards.id and mp.channel_id = ${f.channelId}::uuid and ${PUB_LIVE})`);
  // O kanalda YAYINDA OLMAYANLAR (tam tersi) — başka siteye toplu eklemek için.
  if (f.notOnChannelId) conds.push(sql`not exists (select 1 from msc_publications mp where mp.msc_id = master_stock_cards.id and mp.channel_id = ${f.notOnChannelId}::uuid and ${PUB_LIVE})`);
  if (f.source === "manual") conds.push(sql`${c.sourceFeedProductId} is null and ${c.feedId} is null`);
  if (f.source === "feed") conds.push(sql`(${c.sourceFeedProductId} is not null or ${c.feedId} is not null)`);
  if (f.feedId) conds.push(eq(c.feedId, f.feedId));
  if (f.noSupplier) conds.push(sql`${c.supplierId} is null`);
  if (f.noSupplierSource) conds.push(sql`${c.sourceFeedProductId} is null and not exists (select 1 from supplier_products sp where sp.msc_id = master_stock_cards.id and sp.status = 'linked')`);
  // Çöp kutusu: varsayılan olarak silinmişler HARİÇ; trashed="yes" ise yalnız silinmişler.
  conds.push(f.trashed === "yes" ? sql`${c.deletedAt} is not null` : sql`${c.deletedAt} is null`);
  return conds;
}

/** Filtreye uyan TÜM MSC id'leri (sayfalama yok) — "tümünü seç (eşleşen N)" + arka-plan toplu yayın için.
 *  excludeIds ile ayıklama (kullanıcının seçimden çıkardıkları); limit ile güvenlik tavanı. */
export async function listAllMscIds(tenantId: string, filters?: MscFilters, search?: string, opts?: { excludeIds?: string[]; limit?: number }): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.masterStockCards;
    const needsSalePrice = filters?.priceMin != null || filters?.priceMax != null;
    const conds = mscWhereConds(c, filters ?? {}, search, needsSalePrice ? await globalSalePriceRules(tx) : []);
    if (opts?.excludeIds?.length) conds.push(sql`${c.id} not in (${sql.join(opts.excludeIds.map((i) => sql`${i}::uuid`), sql`, `)})`);
    const rows = await tx.select({ id: c.id }).from(c).where(and(...conds)).limit(opts?.limit ?? 100_000);
    return rows.map((r) => r.id);
  });
}

/** Filtreye uyan MSC sayısı (sayfalama yok) — "tümünü seç" onayında toplam göstermek için. */
export async function countAllMscIds(tenantId: string, filters?: MscFilters, search?: string, excludeIds?: string[]): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.masterStockCards;
    const needsSalePrice = filters?.priceMin != null || filters?.priceMax != null;
    const conds = mscWhereConds(c, filters ?? {}, search, needsSalePrice ? await globalSalePriceRules(tx) : []);
    if (excludeIds?.length) conds.push(sql`${c.id} not in (${sql.join(excludeIds.map((i) => sql`${i}::uuid`), sql`, `)})`);
    const [{ value }] = await tx.select({ value: count() }).from(c).where(and(...conds));
    return Number(value);
  });
}

/** Kategori ağacı: süzgece uyan kartların ham kategori metinleri + adetleri (kategori süzgeçleri hariç → ağaç tüm dalları gösterir). */
export async function listMscCategoryCounts(tenantId: string, filters: MscFilters, search?: string): Promise<CategoryCount[]> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.masterStockCards;
    const f: MscFilters = { ...filters, category: undefined, categoryPath: undefined, noCategory: undefined };
    const needsSalePrice = f.priceMin != null || f.priceMax != null;
    const conds = mscWhereConds(c, f, search, needsSalePrice ? await globalSalePriceRules(tx) : []);
    conds.push(sql`coalesce(trim(${c.category}), '') <> ''`);
    const rows = await tx.select({ category: c.category, n: count() }).from(c).where(and(...conds))
      .groupBy(c.category).orderBy(desc(count())).limit(CATEGORY_COUNT_LIMIT);
    return rows.map((r) => ({ category: r.category ?? "", count: Number(r.n) }));
  });
}

export async function listMasterStockCardsPage(tenantId: string, q: MscPageQuery): Promise<{ rows: MscRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.masterStockCards;
    const PUB_LIVE = sql`(mp.woo_product_id is not null or (mp.external_sku is not null and mp.status = 'published'))`;
    const needsSalePrice = q.filters?.priceMin != null || q.filters?.priceMax != null;
    const conds = mscWhereConds(c, q.filters ?? {}, q.search, needsSalePrice ? await globalSalePriceRules(tx) : []);
    const where = conds.length ? and(...conds) : undefined;
    const [{ value: total }] = await tx.select({ value: count() }).from(c).where(where);
    // Sıralanabilir sütunlar (grid sütun id'si → SQL). Kâr/Satış Fiyatı grid'in fiyat motoruyla aynı SQL ifadesinden
    // (mscPriceSql: iskonto × kur × tedarikçi marjı × kâr marjı + global fiyat kuralları) → ekranla tutarlı sıra.
    const publishedCountSql = sql`(select count(*)::int from msc_publications mp join channels ch on ch.id = mp.channel_id where mp.msc_id = master_stock_cards.id and ${PUB_LIVE} and ch.status = true)`;
    const sorts = (q.sorts?.length ? q.sorts : q.sort ? [q.sort] : []).slice(0, 3);
    const priceSort = sorts.some((x) => ["salePrice", "profit", "profitPct", "netCost"].includes(x.id)) ? mscPriceSql(c, await globalSalePriceRules(tx)) : null;
    const SORT: Record<string, SQL | AnyPgColumn> = {
      name: c.name, sku: c.sku, brand: c.brand, category: c.category, listPrice: c.listPrice, stock: c.stock, createdAt: c.createdAt, updatedAt: c.updatedAt,
      vat: c.vatRate, barcode: c.barcode, modelNo: c.modelNo, unit: c.unit, weight: c.weight, orderIncrement: c.orderIncrement,
      minStock: c.minStock, maxStock: c.maxStock, deliveryDays: c.deliveryDays, extraShipping: c.extraShipping, supplierMargin: c.supplierMargin,
      marginValue: c.marginValue, fxRate: c.fxRate, costCurrency: c.costCurrency, published: c.published,
      supplier: sql`(select s.name from suppliers s where s.id = ${c.supplierId})`, channels: publishedCountSql,
      // SEO puanı: ürün detayındaki seoAnalyze ile aynı 4 kontrol (25'er puan).
      seoScore: sql`((case when char_length(coalesce(${c.metaTitle}, '')) between 30 and 60 then 25 else 0 end)
        + (case when char_length(coalesce(${c.metaDescription}, '')) between 70 and 160 then 25 else 0 end)
        + (case when jsonb_array_length(coalesce(${c.metaKeywords}, '[]'::jsonb)) >= 3 then 25 else 0 end)
        + (case when coalesce(${c.sefUrl}, '') ~ '^[a-z0-9-]+$' then 25 else 0 end))`,
      ...(priceSort ? { salePrice: priceSort.saleIncVat, profit: priceSort.profit, profitPct: priceSort.profitPct, netCost: priceSort.netCost } : {}),
    };
    const validSorts = sorts.filter((x) => x.id in SORT);
    const explicitSort = validSorts.length > 0;
    let order: SQL;
    if (q.shuffleSeed && !explicitSort) {
      // "Kabul edilebilir fiyat" istatistikten türetilir: en ucuz %10 ile en pahalı %10 dışarıda,
      // ortadaki %80 makul sayılır. Bant, EKRANDAKİ süzgeçlerle aynı kümeden hesaplanır — yani
      // "şu an baktığın listeye göre makul". Sayılar burada bir kez okunup ORDER BY'a gömülüyor;
      // alt sorgu olarak yazılsa tablo her sorguda bir kez daha taranırdı.
      const [band] = await tx.select({
        lo: sql<string | null>`percentile_cont(0.10) within group (order by ${c.listPrice})`,
        hi: sql<string | null>`percentile_cont(0.90) within group (order by ${c.listPrice})`,
      }).from(c).where(and(where, sql`${c.listPrice} > 0`));
      const lo = band?.lo != null ? Number(band.lo) : null;
      const hi = band?.hi != null ? Number(band.hi) : null;
      // Fiyatı hiç olmayan katalogda bant kurulamaz → fiyat şartını düşür, marka+stok yine işler.
      const priceOk = lo != null && hi != null
        ? sql`(${c.listPrice} >= ${String(lo)} and ${c.listPrice} <= ${String(hi)})`
        : sql`(${c.listPrice} > 0)`;
      const inStock = sql`(coalesce(${c.stock}, 0) > 0)`;
      const brandOk = sql`(coalesce(trim(${c.brand}), '') <> '')`;
      // 3 kademe: (1) stoklu+marka+makul fiyat → karışık, (2) stoklu ama eksik, (3) stoksuz.
      // Stoklu bir ürün hiçbir zaman stoksuzun altına düşmez.
      order = sql`${inStock} desc, (${brandOk} and ${priceOk}) desc, md5(${c.id}::text || ${q.shuffleSeed})`;
    } else {
      // Boş değerler her iki yönde de sona (ör. ağırlığı olmayanlar en ağırların önüne geçmesin); eşitlikte kararlı sıra.
      // Çoklu sıralama: öncelik sırasıyla (ör. satış fiyatı artan, eşitlerde stok azalan).
      const parts = explicitSort
        ? validSorts.map((x) => sql`${SORT[x.id]} ${x.desc ? sql`desc` : sql`asc`} nulls last`)
        : [sql`${c.createdAt} desc nulls last`];
      order = sql`${sql.join(parts, sql`, `)}, ${c.id}`;
    }
    const rows = await tx.select({
      ...getTableColumns(c),
      excelManaged: sql<boolean>`exists(select 1 from excel_offers eo where eo.msc_id = ${c.id} and eo.state in ('active','confirmation'))`,
      publishedCount: sql<number>`${publishedCountSql}`,
      supplierName: sql<string | null>`(select s.name from suppliers s where s.id = ${c.supplierId})`,
      // Kaynak feed ürününün EN SON FARKLI fiyatı (mevcut list_price'tan farklı en yeni kayıt) → grid'de düştü/arttı göstergesi. Filtreyle aynı mantık.
      prevListPrice: sql<string | null>`(select h.price::text from feed_product_history h where h.product_id = master_stock_cards.source_feed_product_id and h.price is distinct from ${c.listPrice} order by h.recorded_at desc limit 1)`,
    }).from(c).where(where).orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    const result = rows as unknown as MscRow[];
    if (q.filters?.exhaustedManualStock && result.length) {
      const p = schema.mscPublications, ch = schema.channels;
      // Yalnız görünen sayfa için tek toplu sorgu; tenant kapsamı aynı işlemde korunur.
      const exhausted = await tx.select({ mscId: p.mscId, id: ch.id, name: ch.name })
        .from(p).innerJoin(ch, eq(ch.id, p.channelId))
        .where(and(inArray(p.mscId, result.map((row) => row.id)),
          sql`${p.manualStock} <= 0`, sql`${p.manualStockExhaustedAt} is not null`,
          q.filters.channelId ? eq(p.channelId, q.filters.channelId) : undefined))
        .orderBy(asc(ch.name), asc(ch.id));
      const channelsByMsc = new Map<string, { id: string; name: string }[]>();
      for (const { mscId, id, name } of exhausted) {
        const channels = channelsByMsc.get(mscId) ?? [];
        channels.push({ id, name });
        channelsByMsc.set(mscId, channels);
      }
      for (const row of result) row.exhaustedManualStock = {
        shared: (row.feedId == null || row.lockedFields.includes("stock")) && row.stock <= 0,
        channels: channelsByMsc.get(row.id) ?? [],
      };
    }
    if (result.length) {
      // Site ek stokları (yalnız görünen sayfa, tek sorgu): grid Stok hücresinde "+N" rozeti — sitedeki stok neden
      // kart stoğundan farklı, buradan görülür.
      const p = schema.mscPublications, ch = schema.channels;
      const extra = await tx.select({ mscId: p.mscId, id: ch.id, name: ch.name, qty: p.manualStock })
        .from(p).innerJoin(ch, eq(ch.id, p.channelId))
        .where(and(inArray(p.mscId, result.map((row) => row.id)), sql`${p.manualStock} > 0`))
        .orderBy(asc(ch.name), asc(ch.id));
      const byMsc = new Map<string, { id: string; name: string; qty: number }[]>();
      for (const e of extra) byMsc.set(e.mscId, [...(byMsc.get(e.mscId) ?? []), { id: e.id, name: e.name, qty: e.qty }]);
      for (const row of result) row.manualStocks = byMsc.get(row.id) ?? [];
    }
    return { rows: result, total };
  });
}

/** Türk Lirası'nın feed'lerdeki yaygın gösterimlerini ("TL", "TRL", "₺", boş) "TRY"ye normalize eder;
 *  başka döviz kodlarını (USD/EUR…) uppercase'leyip aynen döndürür. Amaç: "TL" para birimli feed ürünleri
 *  YERLİ sayılsın (fxRate=1) — "yabancı ama kuru yok" diye kart açımında atlanmasın (skippedNoRate). */
export function normalizeCurrency(cur?: string | null): string {
  const c = (cur ?? "").trim().toUpperCase();
  if (!c || c === "TL" || c === "TRY" || c === "TRL" || c === "TL." || c === "₺") return "TRY";
  return c;
}

/**
 * Seçili havuz ürünlerini toplu MSC'ye çevirir (soru sormadan, mirasla).
 * Zaten MSC'si olanlar atlanır. Fiyat/stok kural bazlı canlı güncellenecek; taslak olarak published=true.
 */
export async function bulkCreateMscFromProducts(tenantId: string, productIds: string[], targetMargin?: { type: MscMarginType; value: number }, opts?: { autoStock?: boolean; skipManualTwins?: boolean }): Promise<{ created: number; skipped: number; skippedNoRate: number; skippedManualTwin: number; mscIds: string[] }> {
  if (productIds.length === 0) return { created: 0, skipped: 0, skippedNoRate: 0, skippedManualTwin: 0, mscIds: [] };
  return withTenant(tenantId, async (tx) => {
    const fp = schema.feedProducts, sf = schema.supplierFeeds, sup = schema.suppliers, msc = schema.masterStockCards;
    const products = await tx.select().from(fp).where(inArray(fp.id, productIds));
    if (products.length === 0) return { created: 0, skipped: 0, skippedNoRate: 0, skippedManualTwin: 0, mscIds: [] };
    const existing = await tx.select({ src: msc.sourceFeedProductId }).from(msc).where(inArray(msc.sourceFeedProductId, productIds));
    const done = new Set(existing.map((e) => e.src));
    // MANUEL İKİZ: aynı SKU ya da barkodlu, kaynağı olmayan (siteden devralınmış / elle açılmış) kart zaten varsa ikinci
    // kart AÇILMAZ. Açılırsa XML kartı sitedeki aynı ürünü yeniden yayınlamaya çalışıp "mükerrer stok kodu" alıyordu
    // (Otomatik İşleme Alma 2026-08'de 140+ böyle kopya üretti). Doğru yol: manuel karta tedarikçi kaynağı bağlamak.
    const twinSkipped = new Set<string>();
    if (opts?.skipManualTwins) {
      const norm = (v: string | null | undefined) => (v ?? "").trim().toLocaleLowerCase("tr");
      const gt = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, "").replace(/^0+/, "");
      const skus = [...new Set(products.map((p) => norm(p.sku)).filter(Boolean))];
      const gtins = [...new Set(products.map((p) => gt(p.gtin)).filter(Boolean))];
      if (skus.length || gtins.length) {
        const twins = await tx.select({ sku: msc.sku, barcode: msc.barcode }).from(msc).where(and(
          eq(msc.tenantId, tenantId), isNull(msc.deletedAt), isNull(msc.sourceFeedProductId), isNull(msc.feedId),
          or(
            skus.length ? sql`lower(trim(${msc.sku})) in (${sql.join(skus.map((s) => sql`${s}`), sql`, `)})` : sql`false`,
            gtins.length ? sql`ltrim(regexp_replace(coalesce(${msc.barcode}, ''), '[[:space:]]', '', 'g'), '0') in (${sql.join(gtins.map((g) => sql`${g}`), sql`, `)})` : sql`false`,
          )));
        const tSku = new Set(twins.map((t) => norm(t.sku)).filter(Boolean)), tGtin = new Set(twins.map((t) => gt(t.barcode)).filter(Boolean));
        for (const p of products) if ((norm(p.sku) && tSku.has(norm(p.sku))) || (gt(p.gtin) && tGtin.has(gt(p.gtin)))) twinSkipped.add(p.id);
      }
    }
    // Feed → supplier eşlemesi + feed/tedarikçi varsayılan marjı + iskonto ayarı
    const feedIds = [...new Set(products.map((p) => p.feedId))];
    const feeds = await tx.select({ id: sf.id, supplierId: sf.supplierId, margin: sf.defaultProfitMargin, discountsEnabled: sf.discountsEnabled }).from(sf).where(inArray(sf.id, feedIds));
    const supIds = [...new Set(feeds.map((f) => f.supplierId).filter(Boolean) as string[])];
    const sups = supIds.length ? await tx.select({ id: sup.id, margin: sup.defaultProfitMargin }).from(sup).where(inArray(sup.id, supIds)) : [];
    const feedSupplier = new Map(feeds.map((f) => [f.id, f.supplierId]));
    const feedMargin = new Map(feeds.map((f) => [f.id, f.margin]));
    const feedDiscounts = new Map(feeds.map((f) => [f.id, f.discountsEnabled]));
    const supMargin = new Map(sups.map((s) => [s.id, s.margin]));

    // FX GUARD: dövizli (currency != TRY) ama dönüşümü (price_converted) boş/0 olan ürün için fx_rate="1"
    // yazılırsa costCurrency=USD/EUR + list_price=döviz tutarı kalır → computeMscPricing döviz tutarını TL
    // sanıp satış fiyatını ~1/kur'a düşürür (zararına satış). Böyle ürünün kartını AÇMA; kur gelince (feed
    // yeniden çalışıp priceConverted dolunca) yeniden denenir. (propagate'teki 'son geçerli kuru koru'
    // düzeltmesi yalnız MEVCUT kartı korur; ilk oluşturmada simetrik koruma buydu.)
    const skippedNoRate: string[] = [];
    const values = products.filter((p) => {
      if (done.has(p.id) || twinSkipped.has(p.id)) return false;
      const foreign = normalizeCurrency(p.currency) !== "TRY"; // "TL"/"TRL"/₺ = yerli → yabancı sayılıp atlanmasın
      const conv = parseFloat(p.priceConverted ?? "");
      if (foreign && !(conv > 0)) { skippedNoRate.push(p.id); return false; }
      return true;
    }).map((p) => {
      const supplierId = feedSupplier.get(p.feedId) ?? p.supplierId ?? null;
      // Marj: önce feed'in kendi marjı, yoksa tedarikçi marjı.
      const margin = feedMargin.get(p.feedId) ?? (supplierId ? supMargin.get(supplierId) ?? null : null) ?? null;
      const useDiscounts = feedDiscounts.get(p.feedId) ?? true;
      const price = parseFloat(p.price ?? ""), conv = parseFloat(p.priceConverted ?? "");
      const cur = normalizeCurrency(p.currency);
      const foreign = cur !== "TRY";
      const fxRate = foreign && price > 0 && conv > 0 ? (conv / price).toFixed(6) : "1";
      return {
        tenantId, feedId: p.feedId, supplierId, sourceFeedProductId: p.id,
        name: p.name || p.matchValue, sku: p.sku, barcode: p.gtin, modelNo: p.mpn, brand: p.brand, category: p.category,
        shortDescription: p.shortDescription, longDescription: p.description, published: true,
        listPrice: p.price, costCurrency: cur, fxRate,
        discount1: useDiscounts ? p.discount1 : null, discount2: useDiscounts ? p.discount2 : null, discount3: useDiscounts ? p.discount3 : null, discount4: useDiscounts ? p.discount4 : null, discount5: useDiscounts ? p.discount5 : null,
        supplierMargin: margin,
        // Hedef marj verildiyse kullanıcının kendi kâr değeri (marginValue) olarak set edilir; verilmezse boş kalır.
        marginType: (targetMargin?.type ?? "percent") as MscMarginType, marginValue: targetMargin ? String(targetMargin.value) : null,
        vatRate: p.vat, saleCurrency: "TRY",
        // Min. Sipariş Adedi → Adet Artış Miktarı (orderIncrement); min stok her zaman 1; max stok = stok kadar.
        stock: p.stock ?? 0, minStock: 1, maxStock: p.stock ?? 1, orderIncrement: p.minOrder ?? 1, unit: p.stockUnit,
        weight: p.weight, en: p.en, boy: p.boy, yukseklik: p.yukseklik, extraShipping: p.extraShipping,
        images: (p.images ?? []) as string[],
        metaTitle: p.metaTitle, metaDescription: p.metaDescription, metaKeywords: [] as string[], sefUrl: p.sefUrl,
        lockedFields: [] as string[],
        autoStock: opts?.autoStock ?? false,
      };
    });
    let mscIds: string[] = [];
    if (values.length) {
      // Yarış koruması: aynı source_feed_product_id iki eşzamanlı çağrıda (ör. iki feed aynı anda bitip
      // otomatik-stok tetiklenirse) çevrilmeye çalışılırsa unique index (source_uniq) ihlali TÜM batch'i
      // düşürürdü → onConflictDoNothing ile atlanan yalnız çakışan satır olur. created = gerçekten eklenen.
      const inserted = await tx.insert(msc).values(values as (typeof schema.masterStockCards.$inferInsert)[])
        .onConflictDoNothing({ target: [msc.tenantId, msc.sourceFeedProductId] })
        .returning({ id: msc.id });
      mscIds = inserted.map((r) => r.id);
    }
    const created = mscIds.length;
    return { created, skipped: products.length - created, skippedNoRate: skippedNoRate.length, skippedManualTwin: twinSkipped.size, mscIds };
  });
}

/** Adet-paketi teklifi (ürün seviyesinde, İNDİRİM-TABANLI şablon). Mutlak fiyat saklanmaz;
 *  siteye push'ta o kanalın birim fiyatından hesaplanır (bkz. lib/msc/bundle resolveBundle). */
export interface MscBundle {
  enabled: boolean;
  heading: string;
  tiers: { qty: number; discType: "pct" | "fixed"; discVal: number; badge: string; gift: number }[];
}

export async function getMscBundle(tenantId: string, mscId: string): Promise<MscBundle | null> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ bundle: schema.masterStockCards.bundle })
      .from(schema.masterStockCards)
      .where(eq(schema.masterStockCards.id, mscId)).limit(1);
    return (row?.bundle as MscBundle | null) ?? null;
  });
}

export async function setMscBundle(tenantId: string, mscId: string, bundle: MscBundle | null): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.masterStockCards)
    .set({ bundle, updatedAt: new Date() })
    .where(eq(schema.masterStockCards.id, mscId)));
}

/** Toplu alan düzenleme: seçili MSC'lere tek bir alanı ata (boş = temizle). Opsiyonel kilitle
 *  (senkron o alanı ezmesin). field yalnız izinli sütunlardan olabilir. */
export type MscBulkField =
  | "name" | "sku" | "barcode" | "modelNo" | "brand" | "category" | "shortDescription" | "longDescription" | "published"
  | "listPrice" | "listPriceTry" | "costCurrency" | "fxRate" | "discount1" | "discount2" | "discount3" | "discount4" | "discount5"
  | "supplierMargin" | "marginType" | "marginValue" | "vatRate" | "saleCurrency" | "askPriceWhenOutOfStock" | "freeShipping"
  | "stock" | "minStock" | "maxStock" | "orderIncrement" | "unit"
  | "weight" | "en" | "boy" | "yukseklik" | "extraShipping" | "deliveryDays"
  | "metaTitle" | "metaDescription" | "metaKeywords" | "sefUrl" | "contentOwner";
type BulkType = "text" | "int" | "numeric" | "owner" | "bool" | "choice" | "keywords";
const MSC_BULK_FIELD_TYPE: Record<MscBulkField, BulkType> = {
  name: "text", sku: "text", barcode: "text", modelNo: "text", brand: "text", category: "text", shortDescription: "text", longDescription: "text",
  published: "bool", listPrice: "numeric", listPriceTry: "numeric", costCurrency: "choice", fxRate: "numeric",
  discount1: "numeric", discount2: "numeric", discount3: "numeric", discount4: "numeric", discount5: "numeric",
  supplierMargin: "numeric", marginType: "choice", marginValue: "numeric", vatRate: "numeric", saleCurrency: "choice", askPriceWhenOutOfStock: "bool", freeShipping: "bool",
  stock: "int", minStock: "int", maxStock: "int", orderIncrement: "int", unit: "text",
  weight: "numeric", en: "numeric", boy: "numeric", yukseklik: "numeric", extraShipping: "numeric", deliveryDays: "int",
  metaTitle: "text", metaDescription: "text", metaKeywords: "keywords", sefUrl: "text", contentOwner: "owner",
};
/** Seçmeli alanların izinli değerleri (ilk = boş/geçersizde varsayılan; kolonlar NOT NULL). */
const MSC_BULK_CHOICES: Partial<Record<MscBulkField, string[]>> = {
  costCurrency: ["TRY", "USD", "EUR", "GBP"], saleCurrency: ["TRY", "USD", "EUR", "GBP"], marginType: ["percent", "fixed", "multiplier"],
};
/** NOT NULL int alanlar: boş/geçersiz değerde null yerine güvenli varsayılana sabitlenir. */
const MSC_BULK_INT_FLOOR: Partial<Record<MscBulkField, number>> = { orderIncrement: 1, stock: 0 };
/** NOT NULL metin/sayı alanların boş değerdeki varsayılanı (ad boş olamaz → ""; kur → 1). */
const MSC_BULK_NOTNULL_DEFAULT: Partial<Record<MscBulkField, string>> = { name: "", fxRate: "1" };
const INT32_MAX = 2147483647; // integer kolonların üst sınırı
/** numeric kolonların üst sınırı (kolon precision/scale'ine göre) — taşma tek batch'i düşürmesin. */
const MSC_BULK_NUM_MAX: Partial<Record<MscBulkField, number>> = {
  vatRate: 9999.99, supplierMargin: 9999.99, marginValue: 9999999999.9999, listPrice: 9999999999.9999, listPriceTry: 9999999999.9999, fxRate: 99999999.999999,
  discount1: 9999.99, discount2: 9999.99, discount3: 9999.99, discount4: 9999.99, discount5: 9999.99,
  weight: 999999999.999, en: 999999999.999, boy: 999999999.999, yukseklik: 999999999.999, extraShipping: 9999999999.99,
};
/** Negatif olamayacak sayılar (fiyat, kur, ölçüler, kargo). */
const MSC_BULK_NON_NEGATIVE = new Set<MscBulkField>(["listPrice", "listPriceTry", "fxRate", "weight", "en", "boy", "yukseklik", "extraShipping", "vatRate"]);

/** Bir toplu-alan değerini kolon tipine göre normalize et (boş = null; NOT NULL alanlar varsayılana sabitlenir;
 *  aralık-dışı sayılar kolon sınırına kırpılır ki tek hatalı değer tüm UPDATE'i düşürmesin). */
function coerceMscBulkValue(field: MscBulkField, value: string): string | number | boolean | string[] | null {
  const type = MSC_BULK_FIELD_TYPE[field];
  const raw = (value ?? "").trim();
  if (type === "owner") return raw === "pivoxml" || raw === "pivoseo" ? raw : null; // boş/başka = site ayarı
  if (type === "bool") return /^(1|true|evet|yes|on)$/i.test(raw);
  if (type === "choice") { const opts = MSC_BULK_CHOICES[field] ?? []; return opts.includes(raw) ? raw : opts[0] ?? null; }
  if (type === "keywords") return [...new Set(raw.split(/[,\n]/).map((k) => k.trim()).filter(Boolean))].slice(0, 50);
  if (type === "int") {
    const floor = MSC_BULK_INT_FLOOR[field] ?? 0; // negatif adet anlamsız → taban 0
    const n = Math.trunc(Number(raw));
    if (raw === "" || !Number.isFinite(n)) return MSC_BULK_INT_FLOOR[field] ?? null; // boş/geçersiz: floor varsa NOT NULL, yoksa temizle
    return Math.min(INT32_MAX, Math.max(floor, n));
  }
  if (type === "numeric") {
    const n = Number(raw.replace(",", "."));
    if (raw === "" || !Number.isFinite(n)) return MSC_BULK_NOTNULL_DEFAULT[field] ?? null; // çöp giriş → temizle (Postgres'e ham göndermek batch'i düşürürdü)
    const max = MSC_BULK_NUM_MAX[field];
    const lo = MSC_BULK_NON_NEGATIVE.has(field) ? 0 : max === undefined ? -Infinity : -max;
    let v = Math.max(lo, max === undefined ? n : Math.min(max, n));
    if (field === "fxRate" && v <= 0) v = 1;
    return String(v);
  }
  if (raw === "") return MSC_BULK_NOTNULL_DEFAULT[field] ?? null; // text
  return raw;
}

export interface MscBulkFieldUpdate { field: MscBulkField; value: string; lock: boolean; }

/** Toplu güncellemeyi normalize et: izinli alanların kolon-tipine göre coerce edilmiş değerleri +
 *  kilitlenecek alanlar (tekilleştirilmiş). Saf — DB erişimi yok; audit diff'i için de kullanılır. */
export function normalizeMscBulkUpdates(updates: MscBulkFieldUpdate[]): { values: Partial<Record<MscBulkField, string | number | boolean | string[] | null>>; lockFields: MscBulkField[] } {
  const valid = updates.filter((u) => u.field in MSC_BULK_FIELD_TYPE);
  const values: Partial<Record<MscBulkField, string | number | boolean | string[] | null>> = {};
  for (const u of valid) values[u.field] = coerceMscBulkValue(u.field, u.value); // aynı alan tekrarında son değer geçerli
  // TL girilen liste fiyatı gerçekte listPrice kolonunu yazar → kilit de listPrice'a.
  const lockFields = [...new Set(valid.filter((u) => u.lock).map((u) => (u.field === "listPriceTry" ? "listPrice" : u.field)))];
  return { values, lockFields };
}

/** Toplu çoklu-alan düzenleme: seçili ürünlere birden fazla alanı aynı anda ata (boş değer = temizle).
 *  lock=true olan alanlar lockedFields'a eklenir (feed senkronu ezmez). Hepsi tek UPDATE/tek transaction. */
export async function bulkSetMscFields(tenantId: string, mscIds: string[], updates: MscBulkFieldUpdate[]): Promise<{ updated: number }> {
  const { values, lockFields } = normalizeMscBulkUpdates(updates);
  const fields = Object.keys(values);
  if (!mscIds.length || !fields.length) return { updated: 0 };
  return withTenant(tenantId, async (tx) => {
    const msc = schema.masterStockCards;
    const { listPriceTry, ...cols } = values;
    const patch: Record<string, unknown> = { updatedAt: new Date(), ...cols };
    // Liste fiyatı TL girildi: dövizli kartta o kartın kuruna bölünür (ham fiyat kartın para biriminde kalır).
    // Aynı istekte kur/para birimi de değişiyorsa YENİ değerler kullanılır (SET ifadeleri eski satırı okur).
    if (listPriceTry !== undefined) {
      if (listPriceTry === null) patch.listPrice = null;
      else {
        const cur = "costCurrency" in cols ? sql`${String(cols.costCurrency)}` : sql`${msc.costCurrency}`;
        const fx = "fxRate" in cols ? sql`${String(cols.fxRate)}::numeric` : sql`${msc.fxRate}`;
        patch.listPrice = sql`case when ${cur} <> 'TRY' and ${fx} > 0 then round(${String(listPriceTry)}::numeric / ${fx}, 4) else ${String(listPriceTry)}::numeric end`;
      }
    }
    if (lockFields.length) {
      // Mevcut lockedFields ile birleştir + tekilleştir (jsonb string dizisi).
      patch.lockedFields = sql`(select coalesce(jsonb_agg(distinct e), '[]'::jsonb) from jsonb_array_elements(coalesce(${msc.lockedFields}, '[]'::jsonb) || ${JSON.stringify(lockFields)}::jsonb) as e)`;
    }
    await tx.update(msc).set(patch as Partial<typeof msc.$inferInsert>).where(inArray(msc.id, mscIds));
    if ("contentOwner" in values) await markContentOwnerPending(tx, mscIds);
    return { updated: mscIds.length };
  });
}

/** Elle kaynak bağlama: yetim/yanlış-fiyatlı MSC'yi bir feed ürününe bağlar + fiyat/maliyet/stoğu feed'den
 *  tazeler (bulkCreate ile aynı eşleme). Sonraki feed senkronları da bu kaynağı takip eder.
 *  Kullanıcının kâr marjı (marginValue/Type), adı, açıklamaları, görselleri korunur. */
export interface FeedSourceConflict {
  mscId: string; name: string; sku: string | null; barcode: string | null; listPrice: string | null; stock: number;
  publications: { channelId: string; channelName: string; status: string; live: boolean }[];
  target: { mscId: string; name: string; sku: string | null; barcode: string | null; listPrice: string | null; stock: number; manual: boolean; publications: { channelId: string; channelName: string; status: string; live: boolean }[] };
  merge: { eligible: boolean; reason?: string; overlappingChannels: string[] };
}

/** Barkod eşitliği (GTIN): baştaki sıfırlar yok sayılır — EAN-13 `0196068029999` = UPC-12 `196068029999`. */
export function sameGtin(a: string, b: string): boolean {
  const n = (v: string) => v.replace(/\s+/g, "").replace(/^0+/, "");
  const x = n(a), y = n(b);
  return x.length > 0 && x === y;
}

export async function linkMscToFeedProduct(tenantId: string, mscId: string, feedProductId: string, transferFromMscId?: string, replacementFeedProductId?: string, mergeDuplicate = false): Promise<{ ok: boolean; error?: string; listPrice?: string | null; conflict?: FeedSourceConflict; previousOwnerId?: string | null; mergedMscId?: string }> {
  try {
   return await withTenant(tenantId, async (tx) => {
    const fp = schema.feedProducts, sf = schema.supplierFeeds, sup = schema.suppliers, msc = schema.masterStockCards;
    // Aynı feed ürününü eşzamanlı iki işlem bağlamasın: önce kaynak satırını kilitle, sonra mevcut sahibi bul.
    const [p] = await tx.select().from(fp).where(eq(fp.id, feedProductId)).limit(1).for("update");
    if (!p) return { ok: false, error: "Feed ürünü bulunamadı." };
    const [mcard] = await tx.select({ id: msc.id, name: msc.name, sku: msc.sku, barcode: msc.barcode, feedId: msc.feedId, supplierId: msc.supplierId, sourceFeedProductId: msc.sourceFeedProductId, listPrice: msc.listPrice, stock: msc.stock })
      .from(msc).where(and(eq(msc.id, mscId), eq(msc.tenantId, tenantId))).limit(1).for("update");
    if (!mcard) return { ok: false, error: "Ürün bulunamadı." };
    // Çöpteki karta kaynak bağlamak / birleştirmek ürünü listelerden gizler (yayın çöpte kalır) → reddet.
    const [trashed] = await tx.select({ id: msc.id }).from(msc).where(and(eq(msc.id, mscId), sql`${msc.deletedAt} is not null`)).limit(1);
    if (trashed) return { ok: false, error: "Bu kart çöp kutusunda; önce geri alın." };
    let previousOwnerId: string | null = null;
    const [owner] = await tx.select({ id: msc.id, name: msc.name, sku: msc.sku, barcode: msc.barcode, listPrice: msc.listPrice, stock: msc.stock })
      .from(msc).where(and(eq(msc.tenantId, tenantId), eq(msc.sourceFeedProductId, feedProductId))).limit(1).for("update");
    if (owner && owner.id !== mscId) {
      const pubs = await tx.select({ channelId: schema.mscPublications.channelId, channelName: schema.channels.name, channelActive: schema.channels.status, status: schema.mscPublications.status,
        wooProductId: schema.mscPublications.wooProductId, externalSku: schema.mscPublications.externalSku })
        .from(schema.mscPublications).innerJoin(schema.channels, eq(schema.channels.id, schema.mscPublications.channelId))
        .where(eq(schema.mscPublications.mscId, owner.id));
      const targetPubs = await tx.select({ channelId: schema.mscPublications.channelId, channelName: schema.channels.name, channelActive: schema.channels.status, status: schema.mscPublications.status,
        wooProductId: schema.mscPublications.wooProductId, externalSku: schema.mscPublications.externalSku })
        .from(schema.mscPublications).innerJoin(schema.channels, eq(schema.channels.id, schema.mscPublications.channelId))
        .where(eq(schema.mscPublications.mscId, mscId));
      const [shopSource] = await tx.select({ id: schema.supplierProducts.id }).from(schema.supplierProducts)
        .where(and(eq(schema.supplierProducts.tenantId, tenantId), eq(schema.supplierProducts.mscId, mscId), eq(schema.supplierProducts.status, "linked"))).limit(1);
      const [ownerShopSource] = await tx.select({ id: schema.supplierProducts.id }).from(schema.supplierProducts)
        .where(and(eq(schema.supplierProducts.tenantId, tenantId), eq(schema.supplierProducts.mscId, owner.id), eq(schema.supplierProducts.status, "linked"))).limit(1);
      // Çakışma = iki kartın da AYNI sitede CANLI yayını var (gerçek çift ürün). Birinin o sitedeki kaydı taslak/
      // başarısız yayın denemesiyse (ör. XML kartı sitedeki ürünü yeniden açmaya çalışıp "mükerrer SKU" aldı) çakışma
      // sayılmaz — birleştirmede o canlı olmayan kayıt düşürülür, canlı olan kalır.
      const isLive = (pub: { wooProductId: number | null; externalSku: string | null; status: string }) => pub.wooProductId != null || (!!pub.externalSku && pub.status === "published");
      const targetLiveChannelIds = new Set(targetPubs.filter(isLive).map((pub) => pub.channelId));
      const overlappingChannels = pubs.filter((pub) => isLive(pub) && targetLiveChannelIds.has(pub.channelId)).map((pub) => pub.channelName);
      const sameProduct = Boolean(
        (mcard.sku && owner.sku && mcard.sku.trim().toLocaleLowerCase() === owner.sku.trim().toLocaleLowerCase()) ||
        (mcard.barcode && owner.barcode && sameGtin(mcard.barcode, owner.barcode)),
      );
      const manualTarget = !mcard.feedId && !mcard.sourceFeedProductId && !mcard.supplierId && !shopSource;
      const mergeReason = !manualTarget ? "Bu kart tamamen manuel değil; kaynak birleştirme akışı yalnız manuel yayınlanmış kartlar için kullanılabilir." :
        ownerShopSource ? "Kaynağın mevcut kartında ayrıca bağlı bir dükkân tedarikçisi var; bu ilişkiyi kaybetmemek için otomatik birleştirme durduruldu." :
        !sameProduct ? "SKU veya barkod aynı olmadığı için ürün kartlarının aynı ürüne ait olduğu doğrulanamıyor." :
        !targetPubs.length ? "Manuel kartta aktarılacak bir yayın kaydı bulunamadı." :
        overlappingChannels.length ? "İki kartta da yayın bulunan site(ler) var: " + [...new Set(overlappingChannels)].join(", ") + ". Çift yayını yanlışlıkla ezmemek için otomatik birleştirme durduruldu." : undefined;
      const conflict: FeedSourceConflict = {
        mscId: owner.id, name: owner.name, sku: owner.sku, barcode: owner.barcode, listPrice: owner.listPrice, stock: owner.stock,
        publications: pubs.map((pub) => ({ channelName: pub.channelName, status: pub.status,
          channelId: pub.channelId, live: pub.channelActive && (pub.wooProductId != null || (pub.externalSku != null && pub.status === "published")) })),
        target: { mscId: mcard.id, name: mcard.name, sku: mcard.sku, barcode: mcard.barcode, listPrice: mcard.listPrice, stock: mcard.stock,
          manual: manualTarget,
          publications: targetPubs.map((pub) => ({ channelId: pub.channelId, channelName: pub.channelName, status: pub.status,
            live: pub.channelActive && (pub.wooProductId != null || (pub.externalSku != null && pub.status === "published")) })) },
        merge: { eligible: !mergeReason, reason: mergeReason, overlappingChannels: [...new Set(overlappingChannels)] },
      };
      if (transferFromMscId !== owner.id) return { ok: false, conflict };
      if (mergeDuplicate) {
        if (mergeReason) return { ok: false, error: mergeReason };
        previousOwnerId = owner.id;
      } else {
        if (!replacementFeedProductId) return { ok: false, error: "Eski ürün yetim kalmasın diye önce ona yeni bir tedarikçi kaynağı seçin." };
        previousOwnerId = owner.id;
      }
    } else if (transferFromMscId && transferFromMscId !== mscId) {
      return { ok: false, error: "Kaynağın mevcut sahibi değişmiş. Listeyi yenileyip yeniden deneyin." };
    }
    const replacement = previousOwnerId && !mergeDuplicate ? await (async () => {
      const [row] = await tx.select().from(fp).where(eq(fp.id, replacementFeedProductId!)).limit(1).for("update");
      if (!row || row.removedAt) return null;
      const [linked] = await tx.select({ id: msc.id }).from(msc).where(eq(msc.sourceFeedProductId, row.id)).limit(1);
      return linked ? null : row;
    })() : null;
    if (previousOwnerId && !mergeDuplicate && !replacement) return { ok: false, error: "Seçilen yeni kaynak artık uygun değil (silinmiş veya başka ürüne bağlanmış). Başka bir kaynağı arayın." };
    const sourceFields = async (source: typeof p) => {
      const [sourceFeed] = await tx.select({ supplierId: sf.supplierId, margin: sf.defaultProfitMargin, discountsEnabled: sf.discountsEnabled }).from(sf).where(eq(sf.id, source.feedId)).limit(1);
      const sourceSupplierId = sourceFeed?.supplierId ?? source.supplierId ?? null;
      let sourceMargin = sourceFeed?.margin ?? null;
      if (!sourceMargin && sourceSupplierId) { const [s] = await tx.select({ margin: sup.defaultProfitMargin }).from(sup).where(eq(sup.id, sourceSupplierId)).limit(1); sourceMargin = s?.margin ?? null; }
      const sourcePrice = parseFloat(source.price ?? ""), sourceConverted = parseFloat(source.priceConverted ?? "");
      const sourceCurrency = normalizeCurrency(source.currency);
      if (sourceCurrency !== "TRY" && !(sourceConverted > 0)) return { error: `Bu ürünün ${source.currency} dönüşümü (price_converted) boş — bağlanırsa kart yanlış maliyetle yayınlanabilir. Feed yeniden çalışıp kur dolunca tekrar deneyin.` };
      return { fields: {
        feedId: source.feedId, supplierId: sourceSupplierId, sourceFeedProductId: source.id,
        listPrice: source.price, costCurrency: sourceCurrency,
        fxRate: sourceCurrency !== "TRY" && sourcePrice > 0 ? (sourceConverted / sourcePrice).toFixed(6) : "1",
        supplierMargin: sourceMargin,
        discount1: (sourceFeed?.discountsEnabled ?? true) ? source.discount1 : null,
        discount2: (sourceFeed?.discountsEnabled ?? true) ? source.discount2 : null,
        discount3: (sourceFeed?.discountsEnabled ?? true) ? source.discount3 : null,
        discount4: (sourceFeed?.discountsEnabled ?? true) ? source.discount4 : null,
        discount5: (sourceFeed?.discountsEnabled ?? true) ? source.discount5 : null,
        vatRate: source.vat, stock: source.stock ?? 0, maxStock: source.stock ?? 1,
        // Adet artışı kilitliyse (ör. Geçici Toplu Değişiklik) tedarikçi min. sipariş adedi ezmez.
        orderIncrement: sql`case when coalesce(${msc.lockedFields}, '[]'::jsonb) ? 'orderIncrement' then ${msc.orderIncrement} else ${source.minOrder ?? 1} end`,
        updatedAt: new Date(),
      }, price: source.price };
    };
    // Eski kartın yeni kaynağı ve hedef kartın yeni kaynağı birlikte doğrulanır; hata olursa ikisi de değişmez.
    const targetSource = await sourceFields(p);
    if ("error" in targetSource) return { ok: false, error: targetSource.error };
    const oldSource = replacement ? await sourceFields(replacement) : null;
    if (oldSource && "error" in oldSource) return { ok: false, error: oldSource.error };
    if (previousOwnerId && mergeDuplicate) {
      // Manuel kart hedefte kalır; çakışmayan site yayınları hedef karta taşınır.
      // Eski kaynak kartı kaynak bağları temizlenerek geri alınabilir çöp kutusuna alınır.
      // Aynı sitede iki kayıt kalamaz (msc+kanal tekil): canlı OLMAYAN taraf düşürülür (canlı-canlı çakışma yukarıda reddedildi).
      const mp = schema.mscPublications;
      const live = sql`(${mp.wooProductId} is not null or (coalesce(${mp.externalSku}, '') <> '' and ${mp.status} = 'published'))`;
      await tx.delete(mp).where(and(eq(mp.mscId, previousOwnerId), sql`not ${live}`,
        sql`${mp.channelId} in (select channel_id from msc_publications where msc_id = ${mscId})`));
      await tx.delete(mp).where(and(eq(mp.mscId, mscId), sql`not ${live}`,
        sql`${mp.channelId} in (select channel_id from msc_publications where msc_id = ${previousOwnerId})`));
      await tx.update(schema.mscPublications).set({ mscId }).where(eq(schema.mscPublications.mscId, previousOwnerId));
      await tx.update(msc).set({ feedId: null, supplierId: null, sourceFeedProductId: null, deletedAt: new Date(), deletedFromSite: false, updatedAt: new Date() })
        .where(and(eq(msc.id, previousOwnerId), eq(msc.sourceFeedProductId, feedProductId)));
    } else if (previousOwnerId && oldSource && !("error" in oldSource)) {
      await tx.update(msc).set(oldSource.fields).where(and(eq(msc.id, previousOwnerId), eq(msc.sourceFeedProductId, feedProductId)));
    }
    await tx.update(msc).set({
      ...targetSource.fields,
    }).where(eq(msc.id, mscId));
    // Fiyat/stok değişti → yayınları AYNI transaction'da senkron kuyruğuna işaretle. Çağıran anında resync dener;
    // bağlantı commit ile resync arasında koparsa drain cron'u yine gönderir (site eski fiyatta kalmaz).
    const touched = [mscId, ...(previousOwnerId && !mergeDuplicate && oldSource ? [previousOwnerId] : [])];
    await tx.execute(sql`
      update msc_publications p set pending_at = now(), sync_attempts = 0, last_sync_attempt_at = null, updated_at = now()
      where p.msc_id = any(${`{${touched.join(",")}}`}::uuid[]) and p.status <> 'removed'
        and (p.woo_product_id is not null or coalesce(p.external_sku, '') <> '')
    `);
    return { ok: true, listPrice: p.price, previousOwnerId: mergeDuplicate ? null : previousOwnerId, mergedMscId: mergeDuplicate ? previousOwnerId ?? undefined : undefined };
   });
  } catch (e) {
    // En sık gerçek başarısızlık: bir feed ürünü aynı anda iki MSC'ye kaynak olamaz
    // (uniqueIndex master_stock_cards_source_uniq → Postgres 23505). Ham hatayı yutup net mesaj ver.
    const err = e as { code?: string; constraint_name?: string; message?: string };
    if (err.code === "23505" && (err.constraint_name === "master_stock_cards_source_uniq" || /source_uniq/.test(err.message ?? ""))) {
      return { ok: false, error: "Kaynak başka bir karta bağlanmış ve aktarım tamamlanamadı. Listeyi yenileyip tekrar deneyin." };
    }
    return { ok: false, error: err.message ?? "Bağlama başarısız." };
  }
}

/** Fiyat senkronu için: verilen kartlardan etkin + kademeli adet paketi olanlar (paket fiyatları da gönderilmeli). */
export async function listMscIdsWithActiveBundle(tenantId: string, mscIds: string[]): Promise<Set<string>> {
  if (!mscIds.length) return new Set();
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards;
    const rows = await tx.select({ id: m.id }).from(m).where(and(inArray(m.id, mscIds),
      sql`${m.bundle} is not null and coalesce((${m.bundle}->>'enabled')::boolean, false) and jsonb_typeof(${m.bundle}->'tiers') = 'array' and jsonb_array_length(${m.bundle}->'tiers') > 0`));
    return new Set(rows.map((r) => r.id));
  });
}

// ────────────────────────────── Ürün arama (üst çubuk ⌘K + /search) ──────────────────────────────
export interface ProductSearchHit {
  id: string; name: string; sku: string | null; barcode: string | null; brand: string | null; category: string | null;
  image: string | null; stock: number; publishedCount: number; salePrice: number; manual: boolean;
}
/** Çok alanlı ürün arama: her kelime ad / SKU / barkod / model / marka / kategoriden birinde geçmeli. Sıra: birebir
 *  SKU-barkod → adı aranan metinle başlayan → yayında olan → ad. Satış fiyatı grid'in fiyat motoruyla aynı (KDV dahil). */
export async function searchProducts(tenantId: string, q: string, opts: { limit?: number; offset?: number } = {}): Promise<{ rows: ProductSearchHit[]; total: number }> {
  const query = q.trim().slice(0, 120);
  const tokens = query.split(/\s+/).filter(Boolean).slice(0, 6);
  if (!tokens.length) return { rows: [], total: 0 };
  return withTenant(tenantId, async (tx) => {
    const c = schema.masterStockCards;
    const esc = (t: string) => `%${t.replace(/[\\%_]/g, (x) => "\\" + x)}%`;
    const conds: SQL[] = [isNull(c.deletedAt), ...tokens.map((t) => sql`(${c.name} ilike ${esc(t)} or ${c.sku} ilike ${esc(t)} or ${c.barcode} ilike ${esc(t)} or ${c.modelNo} ilike ${esc(t)} or ${c.brand} ilike ${esc(t)} or ${c.category} ilike ${esc(t)})`)];
    const where = and(...conds);
    const live = sql<number>`(select count(*)::int from msc_publications mp join channels ch on ch.id = mp.channel_id where mp.msc_id = master_stock_cards.id and ch.status = true and mp.status = 'published' and (mp.woo_product_id is not null or mp.external_sku <> ''))`;
    const price = mscPriceSql(c, await globalSalePriceRules(tx));
    const ql = query.toLocaleLowerCase("tr-TR");
    const rank = sql`case when lower(coalesce(${c.sku}, '')) = ${ql} or coalesce(${c.barcode}, '') = ${query} then 0 when lower(${c.name}) like ${ql.replace(/[\\%_]/g, (x) => "\\" + x) + "%"} then 1 else 2 end`;
    const [rows, [{ n }]] = await Promise.all([
      tx.select({ id: c.id, name: c.name, sku: c.sku, barcode: c.barcode, brand: c.brand, category: c.category, image: sql<string | null>`${c.images}->>0`,
        stock: c.stock, publishedCount: live, salePrice: sql<number>`round((${price.saleIncVat})::numeric, 2)::float8`, feedId: c.feedId })
        .from(c).where(where).orderBy(rank, sql`${live} > 0 desc`, c.name).limit(Math.min(100, opts.limit ?? 20)).offset(opts.offset ?? 0),
      tx.select({ n: count() }).from(c).where(where),
    ]);
    return { total: Number(n), rows: rows.map((r) => ({ id: r.id, name: r.name, sku: r.sku, barcode: r.barcode, brand: r.brand, category: r.category, image: r.image,
      stock: Number(r.stock ?? 0), publishedCount: Number(r.publishedCount ?? 0), salePrice: Number(r.salePrice ?? 0), manual: r.feedId == null })) };
  });
}


/**
 * Kaynağı olmayan (feed'siz, dükkân kaynağı bağlanmamış) dövizli kartların kurunu TCMB kuruyla günceller —
 * TÜM tenant'lar (worker cron; RLS-bypass getDb). Ham fiyat döviz olarak sabit kalır, TL satış fiyatı kurla yürür.
 * Feed'li kartların kuru feed turunda gelir (dokunulmaz). Güvenlik: yeni kur eskisinden %25'ten fazla saparsa
 * (bozuk kaynak/ayrıştırma) o kart atlanır; kur 0/geçersizse hiç yazılmaz. Dönen: tenant → değişen kart id'leri.
 */
export async function refreshManualFxRates(rates: Record<string, number>): Promise<{ tenantId: string; ids: string[] }[]> {
  const pairs = Object.entries(rates).filter(([c, r]) => /^[A-Z]{3}$/.test(c) && c !== "TRY" && Number.isFinite(r) && r > 0);
  if (!pairs.length) return [];
  const values = sql.join(pairs.map(([c, r]) => sql`(${c}, ${String(r)}::numeric)`), sql`, `);
  const rows = (await getDb().execute(sql`
    with r(code, rate) as (values ${values})
    update master_stock_cards m set fx_rate = round(r.rate, 6), updated_at = now()
    from r
    where m.cost_currency = r.code and m.feed_id is null and m.source_feed_product_id is null and m.deleted_at is null
      and not exists (select 1 from supplier_products sp where sp.msc_id = m.id and sp.status = 'linked')
      and m.fx_rate is distinct from round(r.rate, 6)
      and (coalesce(m.fx_rate, 0) <= 1 or abs(r.rate - m.fx_rate) / m.fx_rate <= 0.25)
    returning m.id, m.tenant_id`)) as unknown as { id: string; tenant_id: string }[];
  const by = new Map<string, string[]>();
  for (const x of rows) by.set(x.tenant_id, [...(by.get(x.tenant_id) ?? []), x.id]);
  return [...by].map(([tenantId, ids]) => ({ tenantId, ids }));
}
