import { sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";
import type {
  AssistantQuery,
  AssistantSource,
  AssistantToolResult,
} from "./assistant-tool-types";
export type {
  AssistantQuery,
  AssistantSource,
  AssistantToolResult,
} from "./assistant-tool-types";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tools = [
  "overview",
  "products",
  "product_detail",
  "feeds",
  "sites",
  "pricing_rules",
  "sync_status",
  "catalog_insights",
  "growth_status",
  "export_products",
];
/** Excel dışa aktarımında en fazla satır. */
export const ASSISTANT_EXPORT_MAX = 20000;
const allowed = new Set([
  "tool",
  "search",
  "productId",
  "siteId",
  "feedId",
  "brand",
  "category",
  "stockBelow",
  "stockAtLeast",
  "createdAfter",
  "createdBefore",
  "sort",
  "groupBy",
  "missingMeta",
  "missingDescription",
  "publicationStatus",
  "searchAny",
  "excludeAny",
  "salePriceBelow",
  "salePriceAtLeast",
  "weightAtLeast",
  "weightBelow",
  "orWeightAtLeast",
  "limit",
]);
export function validateAssistantQuery(input: unknown): AssistantQuery {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Geçersiz asistan sorgusu");
  const q = input as Record<string, unknown>;
  if (
    Object.keys(q).some((k) => !allowed.has(k)) ||
    !tools.includes(q.tool as string)
  )
    throw new Error("Desteklenmeyen asistan sorgusu");
  for (const key of ["productId", "siteId", "feedId"])
    if (
      q[key] !== undefined &&
      (typeof q[key] !== "string" || !uuid.test(q[key] as string))
    )
      throw new Error("Geçersiz kayıt kimliği");
  for (const key of ["search", "brand", "category"])
    if (
      q[key] !== undefined &&
      (typeof q[key] !== "string" ||
        !(q[key] as string).trim() ||
        (q[key] as string).length > 200)
    )
      throw new Error("Arama 1–200 karakter olmalıdır");
  // Kategori/marka keşfi için grup listesi 100'e kadar; diğer araçlarda örnek satır en fazla 30.
  const maxLimit = q.tool === "catalog_insights" ? 100 : 30;
  if (
    q.limit !== undefined &&
    (!Number.isInteger(q.limit) || Number(q.limit) < 1 || Number(q.limit) > maxLimit)
  )
    throw new Error(`En fazla ${maxLimit} kayıt istenebilir`);
  for (const key of ["searchAny", "excludeAny"]) {
    const v = q[key];
    if (
      v !== undefined &&
      (!Array.isArray(v) ||
        v.length < 1 ||
        v.length > 40 ||
        v.some((t) => typeof t !== "string" || t.trim().length < 2 || t.length > 80))
    )
      throw new Error("Terim listesi 1–40 adet, her biri 2–80 karakter olmalıdır");
  }
  for (const key of ["salePriceBelow", "salePriceAtLeast", "weightAtLeast", "weightBelow", "orWeightAtLeast"]) {
    const v = q[key];
    if (v !== undefined && (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 10_000_000))
      throw new Error("Geçersiz fiyat/ağırlık eşiği");
  }
  if (
    q.stockBelow !== undefined &&
    (typeof q.stockBelow !== "number" ||
      !Number.isFinite(q.stockBelow) ||
      !Number.isInteger(q.stockBelow) ||
      Math.abs(q.stockBelow) > 2147483647)
  )
    throw new Error("Geçersiz stok eşiği");
  if (
    q.missingDescription !== undefined &&
    typeof q.missingDescription !== "boolean"
  )
    throw new Error("Geçersiz açıklama filtresi");
  if (
    q.publicationStatus !== undefined &&
    !["published", "pending", "removed", "unpublished"].includes(
      q.publicationStatus as string,
    )
  )
    throw new Error("Geçersiz yayın durumu");
  if (q.tool === "sync_status" && q.publicationStatus === "unpublished")
    throw new Error("Yayını olmayan ürünler için products aracını kullanın");
  if (q.tool === "product_detail" && !q.productId)
    throw new Error("Ürün kimliği gerekli");
  for (const key of ["createdAfter", "createdBefore"]) {
    const value = q[key];
    if (
      value !== undefined &&
      (typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        value < "0001-01-01" ||
        !Number.isFinite(Date.parse(value + "T00:00:00Z")) ||
        new Date(value + "T00:00:00Z").toISOString().slice(0, 10) !== value)
    )
      throw new Error("Geçersiz takvim tarihi; YYYY-MM-DD kullanın");
  }
  if (q.createdAfter && q.createdBefore && q.createdAfter > q.createdBefore)
    throw new Error("Başlangıç tarihi bitişten sonra olamaz");
  if (
    q.stockAtLeast !== undefined &&
    (typeof q.stockAtLeast !== "number" ||
      !Number.isInteger(q.stockAtLeast) ||
      Math.abs(q.stockAtLeast) > 2147483647)
  )
    throw new Error("Geçersiz stok eşiği");
  if (q.missingMeta !== undefined && typeof q.missingMeta !== "boolean")
    throw new Error("Geçersiz meta filtresi");
  if (
    q.sort !== undefined &&
    !["newest", "name", "stock_asc", "stock_desc"].includes(q.sort as string)
  )
    throw new Error("Geçersiz sıralama");
  if (
    q.groupBy !== undefined &&
    !["brand", "category"].includes(q.groupBy as string)
  )
    throw new Error("Geçersiz gruplama");
  const productFilters = [...allowed].filter(
    (key) => key !== "sort" && key !== "groupBy",
  );
  const filtersByTool: Record<string, string[]> = {
    overview: [],
    growth_status: ["siteId", "limit"],
    feeds: ["feedId", "search", "limit"],
    sites: ["siteId", "search", "limit"],
    pricing_rules: ["siteId", "search", "limit"],
    products: [...productFilters, "sort"],
    product_detail: productFilters,
    sync_status: productFilters,
    catalog_insights: [...productFilters, "groupBy"],
    export_products: [...productFilters, "sort"],
  };
  if (
    Object.keys(q).some(
      (key) => key !== "tool" && !filtersByTool[q.tool as string].includes(key),
    )
  )
    throw new Error("Bu araç seçilen filtreyi desteklemiyor");
  return { ...q } as unknown as AssistantQuery;
}
const like = (value: string) => `%${value.replace(/[\\%_]/g, "\\$&")}%`;
const priceSemantics =
  "list_price tedarikçi liste maliyetidir. sale_price ürünün yayında olduğu sitelere SON GÖNDERİLEN satış fiyatlarının en düşüğüdür (site KDV ayarına göre; siteId varsa yalnız o site) — canlı site doğrulaması değildir; yayında değilse null. salePriceBelow/salePriceAtLeast bu değere göre süzer. weight kart ağırlığıdır (kg; boşsa null); ölçü (en/boy/yükseklik) çoğu üründe boştur, desi ancak ağırlık ve ürün türünden TAHMİN edilebilir. last_synced_price/stock son gönderim kaydıdır.";
/** Ürünün yayında olduğu sitelere son gönderilen en düşük satış fiyatı (siteId varsa yalnız o site). */
const salePriceExpr = (tenantId: string, siteId?: string) =>
  sql`(select min(sp.last_synced_price) from msc_publications sp where sp.msc_id=m.id and sp.tenant_id=${tenantId}::uuid and sp.status='published' ${siteId ? sql`and sp.channel_id=${siteId}::uuid` : sql``})`;
const filterSemantics =
  "published: en az bir yayımlanmış kayıt; pending: yayımlanmış ve pending_at dolu; removed: en az bir kaldırılmış kayıt; unpublished: yayımlanmış kaydı olmayan ürün (siteId varsa yalnız o site). search/brand/category büyük-küçük harften bağımsız alt metin eşleşmesi; NULL metin eşleşmez. createdAfter/createdBefore Türkiye takvim günleridir ve sınır günler dahildir. stockAtLeast büyük veya eşittir; missingMeta başlık veya meta açıklamadan en az biri boş/NULL demektir. Stok ana kartın temel stoğudur, site manuel stok ekleri/kanal limitleri dahil değildir. stockBelow kesin küçüktür; missingDescription yalnız uzun açıklamanın boş/NULL durumudur. total tüm eşleşmelerin kesin sayısı, rows sınırlı örnektir. searchAny: ad/kategori/marka terimlerden EN AZ BİRİNİ içerir; excludeAny: hiçbirini içermez (alt metin eşleşmesi — kısa/genel terimler istenmeyen ürünleri de yakalar). orWeightAtLeast searchAny ile VEYA bağlanır (terim eşleşen YA DA ağırlığı ≥ değer); excludeAny yine uygulanır.";
const syncSemantics =
  "stock kartın temel stoğudur; manual_stock kanal için ek manuel stoktur, kanal stok tavanı ayrıca uygulanabilir. pending_at veritabanında bekleyen değişiklik işaretidir; kuyruktaki aktif iş sayısı veya canlı site durumu değildir. sync_attempts ardışık başarısız denemelerdir.";
/** Serbest log mesajı yerine yalnız bilinen hata kodunu aktarır: URL, yanıt gövdesi ve sırlar çıkmaz. */
function safeNote(note: unknown): string | null {
  if (typeof note !== "string" || !note) return null;
  const categories: string[] = [];
  if (/Woo uygulamadı|price.?mismatch|stock.?mismatch/i.test(note)) {
    if (/fiyat gönderilen|price.?mismatch/i.test(note))
      categories.push("Woo fiyat doğrulama uyuşmazlığı");
    if (/stok gönderilen|stock.?mismatch/i.test(note))
      categories.push("Woo stok doğrulama uyuşmazlığı");
  }
  if (/yanıt ürün JSON.u değil|non.?json|unexpected token.*json/i.test(note))
    categories.push("Yanıt geçerli ürün JSON verisi değil");
  if (/timeout|timed.?out|zaman aşımı|ETIMEDOUT/i.test(note))
    categories.push("Zaman aşımı");
  if (categories.length) return categories.join("; ");
  const known = note.match(
    /\b(woocommerce_rest_product_invalid_id|rest_cannot_edit|woocommerce_rest_cannot_edit|ETIMEDOUT|ECONNREFUSED|ECONNRESET|ENOTFOUND)\b/,
  );
  return known
    ? known[0]
    : "Ayrıntılı mesaj güvenlik nedeniyle gizlendi; kayıt panelden incelenebilir.";
}

/** Ürün araçlarının ortak kapsamı (filtreler → WHERE). Excel dışa aktarımı da aynı kapsamı kullanır. */
function productScope(tenantId: string, q: AssistantQuery) {
  const productWhere = [
    sql`m.tenant_id = ${tenantId}::uuid`,
    sql`m.deleted_at is null`,
  ];
  if (q.productId) productWhere.push(sql`m.id = ${q.productId}::uuid`);
  if (q.feedId) productWhere.push(sql`m.feed_id = ${q.feedId}::uuid`);
  if (q.search)
    productWhere.push(
      sql`(m.name ilike ${like(q.search)} or m.sku ilike ${like(q.search)} or m.brand ilike ${like(q.search)} or m.category ilike ${like(q.search)})`,
    );
  if (q.brand) productWhere.push(sql`m.brand ilike ${like(q.brand)}`);
  if (q.category)
    productWhere.push(sql`m.category ilike ${like(q.category)}`);
  if (q.stockBelow !== undefined)
    productWhere.push(sql`m.stock < ${q.stockBelow}`);
  if (q.stockAtLeast !== undefined)
    productWhere.push(sql`m.stock >= ${q.stockAtLeast}`);
  if (q.createdAfter)
    productWhere.push(
      sql`m.created_at >= (${q.createdAfter}::date::timestamp at time zone 'Europe/Istanbul')`,
    );
  if (q.createdBefore)
    productWhere.push(
      sql`m.created_at < ((${q.createdBefore}::date + 1)::timestamp at time zone 'Europe/Istanbul')`,
    );
  const missingMeta = sql`(btrim(coalesce(m.meta_title,'')) = '' or btrim(coalesce(m.meta_description,'')) = '')`;
  if (q.missingMeta !== undefined)
    productWhere.push(q.missingMeta ? missingMeta : sql`not ${missingMeta}`);
  if (q.missingDescription !== undefined)
    productWhere.push(
      q.missingDescription
        ? sql`btrim(coalesce(m.long_description,'')) = ''`
        : sql`btrim(coalesce(m.long_description,'')) <> ''`,
    );
  const pubWhere = [sql`p.tenant_id = ${tenantId}::uuid`];
  if (q.siteId) pubWhere.push(sql`p.channel_id = ${q.siteId}::uuid`);
  if (q.publicationStatus === "pending")
    pubWhere.push(sql`p.pending_at is not null and p.status = 'published'`);
  else if (q.publicationStatus && q.publicationStatus !== "unpublished")
    pubWhere.push(sql`p.status = ${q.publicationStatus}`);
  if (q.publicationStatus === "unpublished")
    productWhere.push(
      sql`not exists(select 1 from msc_publications p where p.msc_id=m.id and p.status='published' and ${sql.join(pubWhere, sql` and `)})`,
    );
  else if (q.siteId || q.publicationStatus)
    productWhere.push(
      sql`exists(select 1 from msc_publications p where p.msc_id=m.id and ${sql.join(pubWhere, sql` and `)})`,
    );
  // Çoklu terim: ad/kategori/marka en az birini içersin (searchAny) / hiçbirini içermesin (excludeAny).
  const anyOf = (terms: string[]) =>
    sql.join(terms.map((t) => { const v = like(t.trim()); return sql`coalesce(m.name,'') ilike ${v} or coalesce(m.category,'') ilike ${v} or coalesce(m.brand,'') ilike ${v}`; }), sql` or `);
  if (q.searchAny?.length)
    productWhere.push(q.orWeightAtLeast !== undefined
      ? sql`((${anyOf(q.searchAny)}) or m.weight >= ${q.orWeightAtLeast})`
      : sql`(${anyOf(q.searchAny)})`);
  else if (q.orWeightAtLeast !== undefined) productWhere.push(sql`m.weight >= ${q.orWeightAtLeast}`);
  if (q.excludeAny?.length) productWhere.push(sql`not (${anyOf(q.excludeAny)})`);
  // Satış fiyatı = yayında olduğu sitelere SON GÖNDERİLEN fiyat (siteId varsa yalnız o site).
  if (q.salePriceBelow !== undefined || q.salePriceAtLeast !== undefined)
    productWhere.push(sql`exists(select 1 from msc_publications sp where sp.msc_id=m.id and sp.tenant_id=${tenantId}::uuid and sp.status='published' and sp.last_synced_price is not null
      ${q.siteId ? sql`and sp.channel_id=${q.siteId}::uuid` : sql``}
      ${q.salePriceBelow !== undefined ? sql`and sp.last_synced_price < ${q.salePriceBelow}` : sql``}
      ${q.salePriceAtLeast !== undefined ? sql`and sp.last_synced_price >= ${q.salePriceAtLeast}` : sql``})`);
  if (q.weightAtLeast !== undefined) productWhere.push(sql`m.weight >= ${q.weightAtLeast}`);
  if (q.weightBelow !== undefined) productWhere.push(sql`m.weight < ${q.weightBelow}`);
  const mw = sql.join(productWhere, sql` and `);
  return { mw, pubWhere, missingMeta };
}

export async function executeAssistantQuery(
  tenantId: string,
  input: AssistantQuery,
): Promise<AssistantToolResult> {
  const q = validateAssistantQuery(input);
  if (!uuid.test(tenantId)) throw new Error("Geçersiz tenant");
  return withTenant(tenantId, async (tx) => {
    await tx.execute(sql`set transaction read only`);
    await tx.execute(sql`set local statement_timeout = '8s'`);
    const read = async (query: SQL): Promise<Record<string, any>[]> => {
      const result = await tx.execute(query);
      return Array.from(result) as Record<string, any>[];
    };
    const limit = q.limit ?? 15;
    const sources: AssistantSource[] = [];
    const source = (
      label: string,
      path:
        | "msc"
        | "feeds"
        | "channels"
        | "pricing-rules"
        | "dashboard/synchronization",
      id?: string,
    ) => {
      if (id && !uuid.test(id)) return;
      sources.push({
        label: label.slice(0, 120),
        href: `/${path}${id ? `/${id}` : ""}`,
      });
    };
    const count = async (table: SQL, where: SQL) =>
      Number(
        (
          await read(
            sql`select count(*)::int as total from ${table} where ${where}`,
          )
        )[0].total,
      );
    let data: unknown;
    const { mw, pubWhere, missingMeta } = productScope(tenantId, q);
    const projection = sql`m.id, left(m.name,300) as name, left(m.sku,200) as sku, left(m.brand,200) as brand, left(m.category,300) as category, m.stock, m.list_price, m.cost_currency, m.sale_currency, m.weight, ${salePriceExpr(tenantId, q.siteId)} as sale_price, m.feed_id, m.source_feed_product_id, m.created_at, m.updated_at`;
    const ordering =
      q.sort === "newest"
        ? sql`m.created_at desc,m.id`
        : q.sort === "stock_asc"
          ? sql`m.stock asc,m.id`
          : q.sort === "stock_desc"
            ? sql`m.stock desc,m.id`
            : sql`m.name,m.id`;
    if (q.tool === "products" || q.tool === "product_detail") {
      const rows = await read(
        sql`select ${projection} from master_stock_cards m where ${mw} order by ${ordering} limit ${limit}`,
      );
      source("Ürünler", "msc");
      rows.forEach((r) => source(r.name, "msc", r.id));
      if (q.tool === "products")
        data = {
          total: await count(sql`master_stock_cards m`, mw),
          rows,
          priceSemantics,
          filterSemantics,
        };
      else if (!rows.length) data = null;
      else {
        const product = rows[0];
        const details = await read(
          sql`select left(m.meta_title,300) as meta_title,left(m.meta_description,1000) as meta_description,left(m.long_description,2000) as long_description, left(m.short_description,1000) as short_description, m.stock_strategy,left(m.locked_fields::text,600) as locked_fields,m.fx_rate, m.discount1,m.discount2,m.discount3,m.discount4,m.discount5,m.supplier_margin,m.margin_type,m.margin_value,m.vat_rate,m.extra_shipping from master_stock_cards m where ${mw} limit 1`,
        );
        const original = await read(
          sql`select f.id,left(f.name,300) as name,left(f.sku,200) as sku,f.price,f.price_converted,left(f.price_raw,80) as price_raw,f.currency,f.stock,f.status,f.removed_at,f.updated_at from feed_products f where f.id=${product.source_feed_product_id}::uuid and f.tenant_id=${tenantId}::uuid limit 1`,
        );
        const publications = await read(
          sql`select p.id,p.channel_id,left(c.name,200) as channel_name,p.status,p.pending_at,p.sync_attempts,p.last_sync_attempt_at,p.last_synced_price,p.last_synced_stock,p.last_published_at,p.manual_stock,p.manual_stock_started_at,p.manual_stock_exhausted_at,p.mp_max_stock from msc_publications p join channels c on c.id=p.channel_id and c.tenant_id=p.tenant_id where p.msc_id=${product.id}::uuid and ${sql.join(pubWhere, sql` and `)} order by p.updated_at desc,p.id limit ${limit}`,
        );
        const logs = await read(
          sql`select l.id,l.channel_id,l.action,l.sale_price,l.quantity,l.created_at,left(l.note,2000) as note from channel_sync_logs l where l.tenant_id=${tenantId}::uuid and l.msc_id=${product.id}::uuid ${q.siteId ? sql`and l.channel_id=${q.siteId}::uuid` : sql``} order by l.created_at desc,l.id limit 10`,
        );
        publications.forEach((p) =>
          source(p.channel_name, "channels", p.channel_id),
        );
        if (product.feed_id) source("Kaynak XML", "feeds", product.feed_id);
        const publicationTotal = await count(
          sql`msc_publications p`,
          sql`p.msc_id=${product.id}::uuid and ${sql.join(pubWhere, sql` and `)}`,
        );
        data = {
          publicationTotal,
          recentLogsLimit: 10,
          product: { ...product, ...details[0] },
          sourceProduct: original[0] ?? null,
          publications,
          recentLogs: logs.map((l) => ({ ...l, note: safeNote(l.note) })),
          priceSemantics,
          syncSemantics,
          filterSemantics,
        };
      }
    } else if (q.tool === "export_products") {
      const total = await count(sql`master_stock_cards m`, mw);
      const sample = await read(
        sql`select ${projection} from master_stock_cards m where ${mw} order by ${ordering} limit ${Math.min(limit, 10)}`,
      );
      source("Ürünler", "msc");
      data = {
        total,
        sample,
        exportable: Math.min(total, ASSISTANT_EXPORT_MAX),
        exportSemantics: `Eşleşen ürünlerin TAMAMI (en fazla ${ASSISTANT_EXPORT_MAX}) Excel olarak indirilebilir; indirme bağlantısı arayüzde ayrıca gösterilir, URL yazma. sample yalnız ilk ${Math.min(limit, 10)} örnektir; toplam için total kullan.`,
        priceSemantics,
        filterSemantics,
      };
    } else if (q.tool === "catalog_insights") {
      const published = sql`exists(select 1 from msc_publications p where p.tenant_id=${tenantId}::uuid and p.msc_id=m.id and p.status='published' ${q.siteId ? sql`and p.channel_id=${q.siteId}::uuid` : sql``})`;
      const groupColumn =
        q.groupBy === "category"
          ? sql`nullif(btrim(m.category),'')`
          : sql`nullif(btrim(m.brand),'')`;
      const aggregates = (
        await read(sql`select count(*)::int as total,
        count(*) filter(where m.stock>0)::int as base_in_stock,
        count(*) filter(where m.stock<=0)::int as base_out_of_stock,
        count(*) filter(where btrim(coalesce(m.long_description,''))='')::int as missing_description,
        count(*) filter(where ${missingMeta})::int as missing_meta,
        count(*) filter(where ${published})::int as published_products,
        count(*) filter(where not ${published})::int as unpublished_products,
        count(*) filter(where m.created_at>=now()-interval '7 days' and m.created_at<=now())::int as added_last_7_days
        from master_stock_cards m where ${mw}`)
      )[0];
      const groups =
        await read(sql`select left(${groupColumn},300) as label,count(*)::int as total,
        count(*) filter(where m.stock>0)::int as base_in_stock,
        count(*) filter(where btrim(coalesce(m.long_description,''))='')::int as missing_description,
        count(*) filter(where ${missingMeta})::int as missing_meta,
        count(*) filter(where m.created_at>=now()-interval '7 days' and m.created_at<=now())::int as added_last_7_days
        from master_stock_cards m where ${mw} group by ${groupColumn} order by count(*) desc,${groupColumn} asc nulls last limit ${limit}`);
      const totalGroups = (
        await read(
          sql`select count(*)::int as total from (select ${groupColumn} from master_stock_cards m where ${mw} group by ${groupColumn}) grouped`,
        )
      )[0].total;
      data = {
        ...aggregates,
        total_groups: totalGroups,
        groupBy: q.groupBy ?? "brand",
        groups,
        filterSemantics,
        groupingSemantics:
          "Gruplar aynı filtrelenmiş MSC kümesini kapsar; adet azalan sıralanır. NULL/boş değer tek adsız gruptur; etiket en fazla 300 karakterdir. total_groups örnek sınırından bağımsızdır.",
        advisorySemantics:
          "Stok ana kartın temel stoğudur; site manuel stok ekleri ve kanal limitleri dahil değildir. Yayın sayıları siteId varsa o siteye göredir. Satış, trafik, dönüşüm, reklam harcaması veya ROAS verisi içermez; öneriler katalog hazırlığına dayanır. Son 7 gün kayan zaman aralığıdır; tarih filtreleri Türkiye takvim günleridir.",
      };
      source("Ürünler", "msc");
    } else if (q.tool === "overview") {
      data = (
        await read(
          sql`select (select count(*)::int from master_stock_cards where tenant_id=${tenantId}::uuid and deleted_at is null) as products,(select count(*)::int from feed_products where tenant_id=${tenantId}::uuid and removed_at is null) as pool_products,(select count(*)::int from supplier_feeds where tenant_id=${tenantId}::uuid) as feeds,(select count(*)::int from channels where tenant_id=${tenantId}::uuid) as sites,(select count(*)::int from msc_publications where tenant_id=${tenantId}::uuid and status='published') as publications,(select count(*)::int from msc_publications where tenant_id=${tenantId}::uuid and status='published' and pending_at is not null) as pending_publications`,
        )
      )[0];
      source("Ürünler", "msc");
      source("XML kaynakları", "feeds");
      source("Siteler", "channels");
    } else if (q.tool === "feeds") {
      const where = sql`f.tenant_id=${tenantId}::uuid ${q.feedId ? sql`and f.id=${q.feedId}::uuid` : sql``} ${q.search ? sql`and f.name ilike ${like(q.search)}` : sql``}`;
      const rows = await read(
        sql`select f.id,left(f.name,200) as name,f.status,f.schedule_status,left(f.cron_expr,100) as cron_expr,f.last_run_at,(select count(*)::int from feed_products p where p.feed_id=f.id and p.tenant_id=f.tenant_id and p.removed_at is null) as products, r.status as last_run_status,r.started_at,r.finished_at,r.read_count,r.inserted_count,r.updated_count,r.error_count from supplier_feeds f left join lateral (select status,started_at,finished_at,read_count,inserted_count,updated_count,error_count from feed_runs where feed_id=f.id and tenant_id=f.tenant_id order by started_at desc,id limit 1) r on true where ${where} order by f.name,f.id limit ${limit}`,
      );
      data = { total: await count(sql`supplier_feeds f`, where), rows };
      source("XML kaynakları", "feeds");
      rows.forEach((r) => source(r.name, "feeds", r.id));
    } else if (q.tool === "sites") {
      const where = sql`c.tenant_id=${tenantId}::uuid and c.purpose='store' ${q.siteId ? sql`and c.id=${q.siteId}::uuid` : sql``} ${q.search ? sql`and c.name ilike ${like(q.search)}` : sql``}`;
      const rows = await read(
        sql`select c.id,left(c.name,200) as name,c.type,c.status,c.last_connected_at,(select count(*)::int from msc_publications p where p.channel_id=c.id and p.tenant_id=c.tenant_id and p.status='published') as published,(select count(*)::int from msc_publications p where p.channel_id=c.id and p.tenant_id=c.tenant_id and p.status='published' and p.pending_at is not null) as pending from channels c where ${where} order by c.name,c.id limit ${limit}`,
      );
      data = {
        total: await count(sql`channels c`, where),
        rows,
        syncSemantics,
      };
      source("Siteler", "channels");
      rows.forEach((r) => source(r.name, "channels", r.id));
    } else if (q.tool === "growth_status") {
      const scope = sql`r.tenant_id=${tenantId}::uuid ${q.siteId ? sql`and r.channel_id=${q.siteId}::uuid` : sql``}`;
      const runs = await read(sql`select r.id,r.channel_id,left(c.name,120) as site_name,r.status,r.created_at,r.updated_at,left(r.report,2000) as report,
        jsonb_build_object('from',left(r.snapshot#>>'{totals,from}',10),'to',left(r.snapshot#>>'{totals,to}',10),'currency',left(r.snapshot#>>'{totals,currency}',10),'observedAt',left(r.snapshot#>>'{totals,observedAt}',40),
        'views',case when jsonb_typeof(r.snapshot#>'{totals,products,views}')='number' and length((r.snapshot#>'{totals,products,views}')::text)<32 then r.snapshot#>'{totals,products,views}' else null end,'visitors',case when jsonb_typeof(r.snapshot#>'{totals,products,visitors}')='number' and length((r.snapshot#>'{totals,products,visitors}')::text)<32 then r.snapshot#>'{totals,products,visitors}' else null end,'carts',case when jsonb_typeof(r.snapshot#>'{totals,products,carts}')='number' and length((r.snapshot#>'{totals,products,carts}')::text)<32 then r.snapshot#>'{totals,products,carts}' else null end,'orders',case when jsonb_typeof(r.snapshot#>'{totals,products,orders}')='number' and length((r.snapshot#>'{totals,products,orders}')::text)<32 then r.snapshot#>'{totals,products,orders}' else null end,
        'signalCount',case when jsonb_typeof(r.snapshot->'signals')='array' then jsonb_array_length(r.snapshot->'signals') else 0 end) as evidence
        from growth_runs r join channels c on c.id=r.channel_id and c.tenant_id=r.tenant_id where ${scope} and r.purpose='analysis' order by r.created_at desc,r.id desc limit ${limit}`);
      const campaigns = await read(sql`select p.id,p.channel_id,left(c.name,120) as site_name,left(p.title,160) as title,p.status,p.created_at,p.updated_at,p.applied_at,
        left(p.spec->>'kind',20) as kind,left(p.spec->>'endsAt',40) as ends_at,
        jsonb_build_object('views',case when jsonb_typeof(p.stats->'views')='number' and length((p.stats->'views')::text)<32 then p.stats->'views' else null end,'clicks',case when jsonb_typeof(p.stats->'clicks')='number' and length((p.stats->'clicks')::text)<32 then p.stats->'clicks' else null end) as stats
        from growth_proposals p join channels c on c.id=p.channel_id and c.tenant_id=p.tenant_id where p.tenant_id=${tenantId}::uuid ${q.siteId ? sql`and p.channel_id=${q.siteId}::uuid` : sql``} order by p.updated_at desc,p.id desc limit ${limit}`);
      data = { runs, campaigns, semantics: "Bunlar kayıtlı pazarlama analizleri ve son ölçüm kayıtlarıdır; canlı site sorgusu değildir. Tarih aralığı ve observedAt ölçüm zamanını belirtir; günlük tekil oturum toplamı kişi sayısı değildir. Para birimleri birleştirilmez. Kampanya durumu/stats son kayıt zamanına aittir; artış kampanyanın neden olduğu satış kanıtı değildir. Reklam harcaması, ROAS ve net kâr ölçülmez. Boş kayıt veri yok demektir; sıfır trafik veya satış anlamına gelmez." };
      const ids = new Set<string>([...(q.siteId ? [q.siteId] : []), ...runs.map(r=>String(r.channel_id)), ...campaigns.map(r=>String(r.channel_id))]);
      sources.push({label:"Pazarlama Asistanı",href:"/dashboard/assistant/marketing"});
      for(const id of ids) if(uuid.test(id)) sources.push({label:"Site pazarlama raporları",href:`/dashboard/assistant/marketing?siteId=${id}`});
    } else if (q.tool === "pricing_rules") {
      const where = sql`r.tenant_id=${tenantId}::uuid ${q.siteId ? sql`and (cardinality(r.channel_ids)=0 or ${q.siteId}::uuid=any(r.channel_ids))` : sql``} ${q.search ? sql`and r.name ilike ${like(q.search)}` : sql``}`;
      const rows = await read(
        sql`select r.id,left(r.name,200) as name,r.channel_ids[1:30] as channel_ids,cardinality(r.channel_ids) as site_scope_count,r.condition_logic,r.effect_type,r.effect_value,r.priority,r.is_active from pricing_rules r where ${where} order by r.priority,r.id limit ${limit}`,
      );
      for (const row of rows)
        row.conditions = await read(
          sql`select field,operator,left(value,300) as value from pricing_rule_conditions where rule_id=${row.id}::uuid and tenant_id=${tenantId}::uuid order by id limit 30`,
        );
      data = {
        total: await count(sql`pricing_rules r`, where),
        rows,
        scopeSemantics:
          "channel_ids boş ise tüm siteler; koşullar ürünlerle eşleştirilmeden nihai fiyat çıkarılamaz.",
      };
      source("Fiyat kuralları", "pricing-rules");
    } else {
      const where = sql`${sql.join(pubWhere, sql` and `)} and exists(select 1 from master_stock_cards m where m.id=p.msc_id and ${mw})`;
      const counts = (
        await read(
          sql`select count(*)::int as total,count(*) filter(where p.status='published' and p.pending_at is not null)::int as pending,count(*) filter(where p.status='published' and p.pending_at is not null and p.sync_attempts>0)::int as retrying from msc_publications p where ${where}`,
        )
      )[0];
      const rows = await read(
        sql`select p.id,p.msc_id,p.channel_id,left(m.name,300) as product_name,left(c.name,200) as site_name,p.status,p.pending_at,p.sync_attempts,p.last_sync_attempt_at,p.last_synced_price,p.last_synced_stock from msc_publications p join master_stock_cards m on m.id=p.msc_id and m.tenant_id=p.tenant_id join channels c on c.id=p.channel_id and c.tenant_id=p.tenant_id where ${where} order by p.pending_at asc nulls last,p.id limit ${limit}`,
      );
      data = {
        ...counts,
        rows,
        syncSemantics,
        priceSemantics,
        filterSemantics,
        countSemantics:
          "total/pending/retrying yayın kaydı sayılarıdır; farklı sitelerdeki aynı ürün birden fazla sayılır.",
      };
      source("Senkron izleme", "dashboard/synchronization");
    }
    return {
      tool: q.tool,
      observedAt: new Date().toISOString(),
      data,
      sources: Array.from(
        new Map(sources.map((s) => [s.href, s])).values(),
      ).slice(0, 40),
    };
  });
}

/** Asistan Excel dışa aktarımı: aynı ürün kapsamıyla EN FAZLA ASSISTANT_EXPORT_MAX satır (salt okunur). */
export async function exportAssistantProducts(tenantId: string, input: AssistantQuery): Promise<Record<string, unknown>[]> {
  const q = validateAssistantQuery({ ...input, tool: "export_products", limit: undefined });
  if (!uuid.test(tenantId)) throw new Error("Geçersiz tenant");
  return withTenant(tenantId, async (tx) => {
    await tx.execute(sql`set transaction read only`);
    await tx.execute(sql`set local statement_timeout = '30s'`);
    const { mw } = productScope(tenantId, q);
    const ordering = q.sort === "newest" ? sql`m.created_at desc,m.id` : q.sort === "stock_asc" ? sql`m.stock asc,m.id` : q.sort === "stock_desc" ? sql`m.stock desc,m.id` : sql`m.category nulls last,m.name,m.id`;
    const rows = await tx.execute(sql`select m.id, left(m.name,300) as name, left(m.sku,200) as sku, left(m.barcode,200) as barcode, left(m.brand,200) as brand,
      left(m.category,300) as category, m.stock, m.weight, m.en, m.boy, m.yukseklik, m.list_price, m.margin_type, m.margin_value,
      ${salePriceExpr(tenantId, q.siteId)} as sale_price,
      (select string_agg(distinct left(c.name,80), ', ') from msc_publications sp join channels c on c.id=sp.channel_id and c.tenant_id=sp.tenant_id
        where sp.msc_id=m.id and sp.tenant_id=${tenantId}::uuid and sp.status='published' ${q.siteId ? sql`and sp.channel_id=${q.siteId}::uuid` : sql``}) as sites
      from master_stock_cards m where ${mw} order by ${ordering} limit ${ASSISTANT_EXPORT_MAX}`);
    return Array.from(rows) as Record<string, unknown>[];
  });
}
