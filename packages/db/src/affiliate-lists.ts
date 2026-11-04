// Affiliate liste ekranları (2026-11-04): SUNUCU taraflı sayfalama / süzgeç / sıralama (panel standardı DataGrid).
// Desen: 1) süzgeç + sıralama + LIMIT ile yalnız sayfadaki id'ler (ucuz sütunlar), 2) o id'lerin zengin satırları (sayım alt
// sorguları yalnız sayfa için koşar). Hepsi withTenant (RLS). Kategori süzgeci alt kategorileri de kapsar (özyinelemeli).
import { sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";

const rowsOf = <T = Record<string, unknown>>(r: unknown): T[] =>
  ((r as { rows?: unknown[] }).rows ?? (r as unknown[])) as T[];

const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (s: unknown): s is string => typeof s === "string" && uuidRe.test(s);
const dateRe = /^\d{4}-\d{2}-\d{2}$/;
/** ILIKE kalıbı (kullanıcı girdisindeki % _ \ kaçışlı). */
const likePat = (s: string) => `%${s.trim().toLowerCase().replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
const uuidArr = (ids: string[]) => sql`array[${sql.join(ids.filter(isUuid).map((id) => sql`${id}`), sql`, `)}]::uuid[]`;
/** HTML/düz metin kelime sayısı (etiketler atılır) — apps/web articleSettings.countWords ile aynı kural. */
const countWordsPlain = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
/** Alt kategoriler dahil kategori kümesi (alt sorgu). */
const categorySubtree = (id: string) => sql`(with recursive t(id, d) as (
    select ${id}::uuid, 0 union all select c.id, t.d + 1 from affiliate_categories c join t on c.parent_id = t.id where t.d < 12
  ) select id from t)`;
/** İstanbul günü aralığı (YYYY-MM-DD, iki uç dahil). */
function dateRange(col: SQL, from?: string, to?: string): SQL[] {
  const out: SQL[] = [];
  if (from && dateRe.test(from)) out.push(sql`(${col} at time zone 'Europe/Istanbul')::date >= ${from}::date`);
  if (to && dateRe.test(to)) out.push(sql`(${col} at time zone 'Europe/Istanbul')::date <= ${to}::date`);
  return out;
}
const whereOf = (conds: SQL[]) => (conds.length ? sql`where ${sql.join(conds, sql` and `)}` : sql``);
const platformCond = (col: SQL, platform?: string): SQL | null =>
  platform === "etsy" ? sql`${col} ilike 'etsy.%'` : platform === "ebay" ? sql`${col} ilike 'ebay.%'`
    : platform === "amazon" ? sql`(${col} not ilike 'etsy.%' and ${col} not ilike 'ebay.%')` : null;

export interface AffiliateSort { id: string; desc: boolean }
export interface AffiliatePageQuery<F> { pageIndex: number; pageSize: number; sorts?: AffiliateSort[]; search?: string; filters?: F }
const pageOf = (q: { pageIndex: number; pageSize: number }) => {
  const size = Math.max(1, Math.min(1000, Math.floor(q.pageSize) || 25));
  return { size, offset: Math.max(0, Math.floor(q.pageIndex) || 0) * size };
};
/** Sıralama: yalnız izinli sütunlar; en çok 3; sonda kararlı yedek. */
function orderOf(sorts: AffiliateSort[] | undefined, map: Record<string, SQL>, fallback: SQL): SQL {
  const parts = (sorts ?? []).filter((s) => map[s.id]).slice(0, 3).map((s) => sql`${map[s.id]} ${s.desc ? sql`desc` : sql`asc`} nulls last`);
  return sql.join([...parts, fallback], sql`, `);
}
type Tx = Parameters<Parameters<typeof withTenant>[1]>[0];
async function pagedIds(tx: Tx, base: SQL, idCol: SQL, where: SQL, order: SQL, size: number, offset: number): Promise<{ ids: string[]; total: number }> {
  const rows = rowsOf<{ id: string; total: number }>(await tx.execute(sql`select ${idCol} as id, count(*) over()::int as total ${base} ${where} order by ${order} limit ${size} offset ${offset}`));
  if (rows.length || offset === 0) return { ids: rows.map((r) => String(r.id)), total: rows[0] ? Number(rows[0].total) : 0 };
  const [c] = rowsOf<{ n: number }>(await tx.execute(sql`select count(*)::int as n ${base} ${where}`));
  return { ids: [], total: Number(c?.n ?? 0) };
}
const reorder = <T extends { id: string }>(ids: string[], rows: T[]) => {
  const m = new Map(rows.map((r) => [String(r.id), r]));
  return ids.map((id) => m.get(id)).filter((r): r is T => !!r);
};

// ── Ürünler ─────────────────────────────────────────────────────────────────

export interface AffiliateProductFilters {
  platform?: "amazon" | "etsy" | "ebay";
  marketplace?: string;
  /** Alt kategoriler dahil. */
  categoryId?: string; noCategory?: boolean;
  brandId?: string; noBrand?: boolean;
  /** main = teklif olmayan (ana + bağımsız), primary = teklifi olan ana ürün, offer = teklif, standalone = teklifsiz bağımsız. */
  role?: "main" | "primary" | "offer" | "standalone";
  status?: "draft" | "ready" | "archived";
  scrapeStatus?: "pending" | "ok" | "partial" | "blocked" | "error";
  unavailable?: "yes" | "no";
  /** İçerik durumu (contentKind/contentLang ile daraltılır). */
  content?: "has" | "none" | "edited" | "ai";
  contentKind?: "page" | "youtube"; contentLang?: string;
  /** Yayın durumu (channelId verilirse o site). none = yayında değil. */
  publication?: "published" | "none" | "error" | "removed"; channelId?: string;
  hasInsights?: boolean; hasVideos?: boolean; hasTitle?: boolean;
  dateField?: "created" | "updated" | "scraped"; dateFrom?: string; dateTo?: string;
  ids?: string[];
}

export interface AffiliateProductGridRow {
  id: string; title: string; marketplace: string; externalId: string; sourceUrl: string; image: string | null; lang: string | null;
  price: string | null; currency: string | null; rating: string | null; reviewCount: number | null; savedReviews: number; hasInsights: boolean;
  videoCount: number; categoryId: string | null; categoryName: string | null; brandId: string | null; brandName: string | null;
  platformName: string | null; status: string; scrapeStatus: string; scrapeError: string | null;
  /** ISO 8601 metin (ham SQL; istemciye olduğu gibi gider). */
  scrapedAt: string | null; createdAt: string; updatedAt: string; unavailableSince: string | null; primaryId: string | null; primaryTitle: string | null; offerCount: number;
  /** Ürünün içerikleri (dil × tür). */
  contents: { lang: string; kind: string; edited: boolean }[];
  /** Yayında olduğu site sayısı / hatalı yayın sayısı. */
  sitesPublished: number; sitesError: number;
  /** Son 30 gün tıklama (sayfanın ürünü olarak). */
  clicks30: number;
}

function productConds(f: AffiliateProductFilters, search?: string): SQL[] {
  const c: SQL[] = [];
  const pc = platformCond(sql`p.marketplace`, f.platform);
  if (pc) c.push(pc);
  if (f.marketplace) c.push(sql`p.marketplace = ${f.marketplace}`);
  if (isUuid(f.categoryId)) c.push(sql`p.category_id in ${categorySubtree(f.categoryId)}`);
  if (f.noCategory) c.push(sql`p.category_id is null`);
  if (isUuid(f.brandId)) c.push(sql`p.brand_id = ${f.brandId}::uuid`);
  if (f.noBrand) c.push(sql`p.brand_id is null`);
  const hasOffers = sql`exists (select 1 from affiliate_products o where o.primary_id = p.id)`;
  if (f.role === "main") c.push(sql`p.primary_id is null`);
  if (f.role === "offer") c.push(sql`p.primary_id is not null`);
  if (f.role === "primary") c.push(sql`p.primary_id is null and ${hasOffers}`);
  if (f.role === "standalone") c.push(sql`p.primary_id is null and not ${hasOffers}`);
  if (f.status) c.push(sql`p.status = ${f.status}`);
  if (f.scrapeStatus) c.push(sql`p.scrape_status = ${f.scrapeStatus}`);
  if (f.unavailable === "yes") c.push(sql`p.unavailable_since is not null`);
  if (f.unavailable === "no") c.push(sql`p.unavailable_since is null`);
  // Tür/dil seçilip durum boş bırakılırsa "var" sayılır.
  const content = f.content || (f.contentKind || f.contentLang ? "has" : undefined);
  if (content) {
    const sub: SQL[] = [sql`ac.product_id = p.id`];
    if (f.contentKind === "page" || f.contentKind === "youtube") sub.push(sql`ac.kind = ${f.contentKind}`);
    if (f.contentLang) sub.push(sql`ac.lang = ${f.contentLang}`);
    if (content === "edited") sub.push(sql`ac.edited`);
    if (content === "ai") sub.push(sql`not ac.edited`);
    const ex = sql`exists (select 1 from affiliate_contents ac where ${sql.join(sub, sql` and `)})`;
    c.push(content === "none" ? sql`not ${ex}` : ex);
  }
  if (f.publication) {
    const sub: SQL[] = [sql`a.product_id = p.id`];
    if (isUuid(f.channelId)) sub.push(sql`a.channel_id = ${f.channelId}::uuid`);
    const st = f.publication === "none" ? "published" : f.publication;
    sub.push(sql`a.status = ${st}`);
    const ex = sql`exists (select 1 from affiliate_publications a where ${sql.join(sub, sql` and `)})`;
    c.push(f.publication === "none" ? sql`not ${ex}` : ex);
  } else if (isUuid(f.channelId)) {
    c.push(sql`exists (select 1 from affiliate_publications a where a.product_id = p.id and a.channel_id = ${f.channelId}::uuid and a.status <> 'removed')`);
  }
  if (f.hasInsights) c.push(sql`p.review_insights is not null`);
  if (f.hasVideos) c.push(sql`jsonb_array_length(p.videos) > 0`);
  if (f.hasTitle) c.push(sql`p.title <> ''`);
  const dcol = f.dateField === "updated" ? sql`p.updated_at` : f.dateField === "scraped" ? sql`p.scraped_at` : sql`p.created_at`;
  c.push(...dateRange(dcol, f.dateFrom, f.dateTo));
  if (f.ids?.length) c.push(sql`p.id = any(${uuidArr(f.ids)})`);
  if (search?.trim()) {
    const pat = likePat(search);
    c.push(sql`(lower(p.title) like ${pat} or lower(p.external_id) like ${pat} or p.marketplace like ${pat}
      or lower(coalesce(p.raw_brand, '')) like ${pat} or lower(coalesce(b.name, '')) like ${pat} or lower(coalesce(cat.name, '')) like ${pat})`);
  }
  return c;
}

const PRODUCT_SORT: Record<string, SQL> = {
  title: sql`lower(p.title)`, asin: sql`p.external_id`, platform: sql`p.marketplace`, brand: sql`lower(b.name)`, category: sql`lower(cat.name)`,
  price: sql`p.price`, rating: sql`p.rating`, reviewCount: sql`p.review_count`,
  reviews: sql`(select count(*) from affiliate_reviews r where r.product_id = p.id)`,
  insights: sql`(p.review_insights is not null)`, videos: sql`jsonb_array_length(p.videos)`,
  scrape: sql`(case when p.unavailable_since is not null then '0' else p.scrape_status end)`, status: sql`p.status`,
  created: sql`p.created_at`, updated: sql`p.updated_at`, scraped: sql`p.scraped_at`,
  content: sql`(select count(*) from affiliate_contents ac where ac.product_id = p.id)`,
  sites: sql`(select count(*) from affiliate_publications a where a.product_id = p.id and a.status = 'published')`,
  clicks: sql`(select coalesce(sum(k.clicks), 0) from affiliate_clicks k where k.product_id = p.id and k.day >= current_date - 29)`,
};
const PRODUCT_FROM = sql`from affiliate_products p
  left join affiliate_categories cat on cat.id = p.category_id
  left join affiliate_brands b on b.id = p.brand_id`;

export async function listAffiliateProductsPage(tenantId: string, q: AffiliatePageQuery<AffiliateProductFilters>): Promise<{ rows: AffiliateProductGridRow[]; total: number }> {
  const { size, offset } = pageOf(q);
  return withTenant(tenantId, async (tx) => {
    const where = whereOf(productConds(q.filters ?? {}, q.search));
    const { ids, total } = await pagedIds(tx, PRODUCT_FROM, sql`p.id`, where, orderOf(q.sorts, PRODUCT_SORT, sql`p.created_at desc, p.id`), size, offset);
    if (!ids.length) return { rows: [], total };
    const rows = rowsOf<AffiliateProductGridRow>(await tx.execute(sql`
      select p.id, p.title, p.marketplace, p.external_id as "externalId", p.source_url as "sourceUrl", p.images->>0 as image, p.lang,
        p.price::text as price, p.currency, p.rating::text as rating, p.review_count as "reviewCount",
        (select count(*)::int from affiliate_reviews r where r.product_id = p.id) as "savedReviews",
        (p.review_insights is not null) as "hasInsights", jsonb_array_length(p.videos)::int as "videoCount",
        p.category_id as "categoryId", cat.name as "categoryName", p.brand_id as "brandId", b.name as "brandName", pl.name as "platformName",
        p.status, p.scrape_status as "scrapeStatus", p.scrape_error as "scrapeError", to_json(p.scraped_at)#>>'{}' as "scrapedAt",
        to_json(p.created_at)#>>'{}' as "createdAt", to_json(p.updated_at)#>>'{}' as "updatedAt", to_json(p.unavailable_since)#>>'{}' as "unavailableSince",
        p.primary_id as "primaryId", (select pp.title from affiliate_products pp where pp.id = p.primary_id) as "primaryTitle",
        (select count(*)::int from affiliate_products o where o.primary_id = p.id) as "offerCount",
        coalesce((select json_agg(json_build_object('lang', ac.lang, 'kind', ac.kind, 'edited', ac.edited) order by ac.kind, ac.lang)
          from affiliate_contents ac where ac.product_id = p.id), '[]'::json) as contents,
        (select count(*)::int from affiliate_publications a where a.product_id = p.id and a.status = 'published') as "sitesPublished",
        (select count(*)::int from affiliate_publications a where a.product_id = p.id and a.status = 'error') as "sitesError",
        (select coalesce(sum(k.clicks), 0)::int from affiliate_clicks k where k.product_id = p.id and k.day >= current_date - 29) as clicks30
      ${PRODUCT_FROM}
      left join affiliate_platforms pl on pl.id = p.platform_id
      where p.id = any(${uuidArr(ids)})`));
    return { rows: reorder(ids, rows), total };
  });
}

/** "Eşleşen tümünü seç": süzgece + aramaya uyan TÜM ürün id'leri (tavanlı). */
export async function listAffiliateProductIds(tenantId: string, filters: AffiliateProductFilters, search?: string, limit = 5000): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const where = whereOf(productConds(filters, search));
    const rows = rowsOf<{ id: string }>(await tx.execute(sql`select p.id ${PRODUCT_FROM} ${where} order by p.created_at desc limit ${Math.max(1, Math.min(50_000, limit))}`));
    return rows.map((r) => String(r.id));
  });
}

/** Seçim özeti (seçici ve sihirbaz): id → kısa bilgi. */
export interface AffiliateProductBrief { id: string; title: string; image: string | null; marketplace: string; externalId: string; primaryId: string | null; categoryName: string | null; brandName: string | null; lang: string | null }
export async function getAffiliateProductBriefs(tenantId: string, ids: string[]): Promise<AffiliateProductBrief[]> {
  const list = [...new Set(ids.filter(isUuid))].slice(0, 500);
  if (!list.length) return [];
  return withTenant(tenantId, async (tx) => {
    const rows = rowsOf<AffiliateProductBrief>(await tx.execute(sql`
      select p.id, p.title, p.images->>0 as image, p.marketplace, p.external_id as "externalId", p.primary_id as "primaryId",
        cat.name as "categoryName", b.name as "brandName", p.lang
      ${PRODUCT_FROM} where p.id = any(${uuidArr(list)})`));
    return reorder(list, rows);
  });
}

/** Toplu alan değiştirme (durum / kategori / marka). undefined = dokunma, null = boşalt. Kategori/marka RLS altında alt sorguyla
 *  doğrulanır (başka tenant'ın id'si → boş kalır; FK denetimi RLS'i görmez). */
export async function bulkUpdateAffiliateProducts(tenantId: string, ids: string[], patch: { status?: "draft" | "ready" | "archived"; categoryId?: string | null; brandId?: string | null }): Promise<number> {
  const list = ids.filter(isUuid);
  if (!list.length) return 0;
  const sets: SQL[] = [sql`updated_at = now()`];
  if (patch.status) sets.push(sql`status = ${patch.status}`);
  if (patch.categoryId !== undefined) sets.push(patch.categoryId && isUuid(patch.categoryId) ? sql`category_id = (select k.id from affiliate_categories k where k.id = ${patch.categoryId}::uuid)` : sql`category_id = null`);
  if (patch.brandId !== undefined) sets.push(patch.brandId && isUuid(patch.brandId) ? sql`brand_id = (select k.id from affiliate_brands k where k.id = ${patch.brandId}::uuid)` : sql`brand_id = null`);
  if (sets.length === 1) return 0;
  return withTenant(tenantId, async (tx) => {
    const rows = rowsOf(await tx.execute(sql`update affiliate_products set ${sql.join(sets, sql`, `)} where id = any(${uuidArr(list)}) returning id`));
    return rows.length;
  });
}

/** Süzgeç seçenekleri (tek seferde; listeler küçük). */
export interface AffiliateListFacets {
  marketplaces: { value: string; count: number }[];
  categories: { id: string; parentId: string | null; name: string }[];
  brands: { id: string; name: string }[];
  sites: { id: string; name: string; storeUrl: string; lang: string }[];
  contentLangs: string[];
}
export async function getAffiliateListFacets(tenantId: string): Promise<AffiliateListFacets> {
  return withTenant(tenantId, async (tx) => {
    const marketplaces = rowsOf<{ value: string; count: number }>(await tx.execute(sql`select marketplace as value, count(*)::int as count from affiliate_products group by 1 order by 2 desc, 1`));
    const categories = rowsOf<{ id: string; parentId: string | null; name: string }>(await tx.execute(sql`select id, parent_id as "parentId", name from affiliate_categories order by lower(name)`));
    const brands = rowsOf<{ id: string; name: string }>(await tx.execute(sql`select id, name from affiliate_brands order by lower(name)`));
    const sites = rowsOf<{ id: string; name: string; storeUrl: string; lang: string }>(await tx.execute(sql`
      select id, name, store_url as "storeUrl", coalesce(settings->'affiliate'->>'lang', '') as lang from channels
      where purpose = 'affiliate' and type = 'woocommerce' order by lower(name)`));
    const langs = rowsOf<{ lang: string }>(await tx.execute(sql`select distinct lang from affiliate_contents union select distinct lang from affiliate_articles`));
    return { marketplaces: marketplaces.map((m) => ({ value: m.value, count: Number(m.count) })), categories, brands, sites, contentLangs: langs.map((l) => l.lang).sort() };
  });
}

// ── Kategoriler ─────────────────────────────────────────────────────────────

export interface AffiliateCategoryFilters {
  source?: "amazon" | "manual";
  level?: "root" | "child";
  /** Bu kategorinin altındakiler (kendisi hariç, tüm derinlik). */
  underId?: string;
  products?: "has" | "none";
  description?: "has" | "none";
  dateFrom?: string; dateTo?: string;
}
export interface AffiliateCategoryGridRow {
  id: string; parentId: string | null; name: string; slug: string; description: string; source: string; path: string; depth: number;
  productCount: number; totalCount: number; childCount: number; createdAt: string; updatedAt: string;
}
const CAT_TREE = sql`with recursive tree(id, path, depth, chain) as (
    select c.id, c.name::text, 0, array[c.id] from affiliate_categories c where c.parent_id is null
    union all
    select c.id, tree.path || ' › ' || c.name, tree.depth + 1, tree.chain || c.id
    from affiliate_categories c join tree on c.parent_id = tree.id where not (c.id = any(tree.chain)) and tree.depth < 12
  )`;
const CAT_FROM = sql`from tree join affiliate_categories c on c.id = tree.id`;
const CAT_SORT: Record<string, SQL> = {
  path: sql`lower(tree.path)`, name: sql`lower(c.name)`, slug: sql`c.slug`, source: sql`c.source`, depth: sql`tree.depth`,
  count: sql`(select count(*) from affiliate_products ap where ap.category_id = c.id)`,
  children: sql`(select count(*) from affiliate_categories k where k.parent_id = c.id)`,
  created: sql`c.created_at`, updated: sql`c.updated_at`,
};
function categoryConds(f: AffiliateCategoryFilters, search?: string): SQL[] {
  const c: SQL[] = [];
  if (f.source) c.push(sql`c.source = ${f.source}`);
  if (f.level === "root") c.push(sql`c.parent_id is null`);
  if (f.level === "child") c.push(sql`c.parent_id is not null`);
  if (isUuid(f.underId)) c.push(sql`${f.underId}::uuid = any(tree.chain) and c.id <> ${f.underId}::uuid`);
  const has = sql`exists (select 1 from affiliate_products ap where ap.category_id = c.id)`;
  if (f.products === "has") c.push(has);
  if (f.products === "none") c.push(sql`not ${has}`);
  if (f.description === "has") c.push(sql`c.description <> ''`);
  if (f.description === "none") c.push(sql`c.description = ''`);
  c.push(...dateRange(sql`c.updated_at`, f.dateFrom, f.dateTo));
  if (search?.trim()) { const pat = likePat(search); c.push(sql`(lower(tree.path) like ${pat} or lower(c.slug) like ${pat})`); }
  return c;
}
export async function listAffiliateCategoriesPage(tenantId: string, q: AffiliatePageQuery<AffiliateCategoryFilters>): Promise<{ rows: AffiliateCategoryGridRow[]; total: number }> {
  const { size, offset } = pageOf(q);
  return withTenant(tenantId, async (tx) => {
    const where = whereOf(categoryConds(q.filters ?? {}, q.search));
    const order = orderOf(q.sorts, CAT_SORT, sql`lower(tree.path), c.id`);
    const page = rowsOf<{ id: string; total: number }>(await tx.execute(sql`${CAT_TREE} select c.id, count(*) over()::int as total ${CAT_FROM} ${where} order by ${order} limit ${size} offset ${offset}`));
    let total = page[0] ? Number(page[0].total) : 0;
    if (!page.length && offset > 0) total = Number(rowsOf<{ n: number }>(await tx.execute(sql`${CAT_TREE} select count(*)::int as n ${CAT_FROM} ${where}`))[0]?.n ?? 0);
    const ids = page.map((r) => String(r.id));
    if (!ids.length) return { rows: [], total };
    const rows = rowsOf<AffiliateCategoryGridRow>(await tx.execute(sql`${CAT_TREE}
      select c.id, c.parent_id as "parentId", c.name, c.slug, c.description, c.source, tree.path, tree.depth,
        (select count(*)::int from affiliate_products ap where ap.category_id = c.id) as "productCount",
        (select count(*)::int from affiliate_products ap join tree t2 on t2.id = ap.category_id where c.id = any(t2.chain)) as "totalCount",
        (select count(*)::int from affiliate_categories k where k.parent_id = c.id) as "childCount",
        to_json(c.created_at)#>>'{}' as "createdAt", to_json(c.updated_at)#>>'{}' as "updatedAt"
      ${CAT_FROM} where c.id = any(${uuidArr(ids)})`));
    return { rows: reorder(ids, rows), total };
  });
}
export async function listAffiliateCategoryIds(tenantId: string, filters: AffiliateCategoryFilters, search?: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => rowsOf<{ id: string }>(await tx.execute(sql`${CAT_TREE} select c.id ${CAT_FROM} ${whereOf(categoryConds(filters, search))} limit 5000`)).map((r) => String(r.id)));
}

// ── Markalar ────────────────────────────────────────────────────────────────

export interface AffiliateBrandFilters {
  products?: "has" | "none"; logo?: "has" | "none"; website?: "has" | "none"; description?: "has" | "none";
  dateFrom?: string; dateTo?: string;
}
export interface AffiliateBrandGridRow { id: string; name: string; slug: string; logoUrl: string; website: string; description: string; productCount: number; createdAt: string; updatedAt: string }
const BRAND_SORT: Record<string, SQL> = {
  name: sql`lower(b.name)`, slug: sql`b.slug`, website: sql`b.website`,
  count: sql`(select count(*) from affiliate_products ap where ap.brand_id = b.id)`, created: sql`b.created_at`, updated: sql`b.updated_at`,
};
function brandConds(f: AffiliateBrandFilters, search?: string): SQL[] {
  const c: SQL[] = [];
  const has = sql`exists (select 1 from affiliate_products ap where ap.brand_id = b.id)`;
  if (f.products === "has") c.push(has);
  if (f.products === "none") c.push(sql`not ${has}`);
  for (const [k, col] of [["logo", sql`b.logo_url`], ["website", sql`b.website`], ["description", sql`b.description`]] as const) {
    const v = f[k as "logo" | "website" | "description"];
    if (v === "has") c.push(sql`${col} <> ''`);
    if (v === "none") c.push(sql`${col} = ''`);
  }
  c.push(...dateRange(sql`b.updated_at`, f.dateFrom, f.dateTo));
  if (search?.trim()) { const pat = likePat(search); c.push(sql`(lower(b.name) like ${pat} or lower(b.slug) like ${pat} or lower(b.website) like ${pat})`); }
  return c;
}
export async function listAffiliateBrandsPage(tenantId: string, q: AffiliatePageQuery<AffiliateBrandFilters>): Promise<{ rows: AffiliateBrandGridRow[]; total: number }> {
  const { size, offset } = pageOf(q);
  return withTenant(tenantId, async (tx) => {
    const base = sql`from affiliate_brands b`;
    const where = whereOf(brandConds(q.filters ?? {}, q.search));
    const { ids, total } = await pagedIds(tx, base, sql`b.id`, where, orderOf(q.sorts, BRAND_SORT, sql`lower(b.name), b.id`), size, offset);
    if (!ids.length) return { rows: [], total };
    const rows = rowsOf<AffiliateBrandGridRow>(await tx.execute(sql`
      select b.id, b.name, b.slug, b.logo_url as "logoUrl", b.website, b.description,
        (select count(*)::int from affiliate_products ap where ap.brand_id = b.id) as "productCount", to_json(b.created_at)#>>'{}' as "createdAt", to_json(b.updated_at)#>>'{}' as "updatedAt"
      ${base} where b.id = any(${uuidArr(ids)})`));
    return { rows: reorder(ids, rows), total };
  });
}
export async function listAffiliateBrandIds(tenantId: string, filters: AffiliateBrandFilters, search?: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => rowsOf<{ id: string }>(await tx.execute(sql`select b.id from affiliate_brands b ${whereOf(brandConds(filters, search))} limit 5000`)).map((r) => String(r.id)));
}

// ── Yayınlar ────────────────────────────────────────────────────────────────

export interface AffiliatePublicationFilters {
  status?: "published" | "error" | "removed";
  channelId?: string;
  platform?: "amazon" | "etsy" | "ebay"; marketplace?: string;
  categoryId?: string; brandId?: string;
  hasError?: boolean;
  /** Teklif ürününün ayrı yayını (ana ürünün sayfasında düğme olması gerekirken ayrı sayfa). */
  offerSeparate?: boolean;
  dateField?: "published" | "updated"; dateFrom?: string; dateTo?: string;
}
export interface AffiliatePublicationGridRow {
  id: string; productId: string; channelId: string; channelName: string; storeUrl: string; title: string; image: string | null;
  externalId: string; marketplace: string; wooProductId: number | null; status: string; lastError: string | null;
  publishedAt: string | null; updatedAt: string; isOffer: boolean; categoryName: string | null; brandName: string | null;
}
const PUB_FROM = sql`from affiliate_publications a
  join affiliate_products p on p.id = a.product_id
  join channels ch on ch.id = a.channel_id
  left join affiliate_categories cat on cat.id = p.category_id
  left join affiliate_brands b on b.id = p.brand_id`;
const PUB_SORT: Record<string, SQL> = {
  product: sql`lower(p.title)`, site: sql`lower(ch.name)`, status: sql`a.status`, published: sql`a.published_at`, updated: sql`a.updated_at`,
  platform: sql`p.marketplace`, asin: sql`p.external_id`, category: sql`lower(cat.name)`, brand: sql`lower(b.name)`,
};
function publicationConds(f: AffiliatePublicationFilters, search?: string): SQL[] {
  const c: SQL[] = [];
  if (f.status) c.push(sql`a.status = ${f.status}`);
  if (isUuid(f.channelId)) c.push(sql`a.channel_id = ${f.channelId}::uuid`);
  const pc = platformCond(sql`p.marketplace`, f.platform);
  if (pc) c.push(pc);
  if (f.marketplace) c.push(sql`p.marketplace = ${f.marketplace}`);
  if (isUuid(f.categoryId)) c.push(sql`p.category_id in ${categorySubtree(f.categoryId)}`);
  if (isUuid(f.brandId)) c.push(sql`p.brand_id = ${f.brandId}::uuid`);
  if (f.hasError) c.push(sql`a.last_error is not null and a.last_error <> ''`);
  if (f.offerSeparate) c.push(sql`p.primary_id is not null and a.status <> 'removed'`);
  c.push(...dateRange(f.dateField === "published" ? sql`a.published_at` : sql`a.updated_at`, f.dateFrom, f.dateTo));
  if (search?.trim()) {
    const pat = likePat(search);
    c.push(sql`(lower(p.title) like ${pat} or lower(p.external_id) like ${pat} or lower(ch.name) like ${pat} or p.marketplace like ${pat})`);
  }
  return c;
}
export async function listAffiliatePublicationsPage(tenantId: string, q: AffiliatePageQuery<AffiliatePublicationFilters>): Promise<{ rows: AffiliatePublicationGridRow[]; total: number }> {
  const { size, offset } = pageOf(q);
  return withTenant(tenantId, async (tx) => {
    const where = whereOf(publicationConds(q.filters ?? {}, q.search));
    const { ids, total } = await pagedIds(tx, PUB_FROM, sql`a.id`, where, orderOf(q.sorts, PUB_SORT, sql`a.updated_at desc, a.id`), size, offset);
    if (!ids.length) return { rows: [], total };
    const rows = rowsOf<AffiliatePublicationGridRow>(await tx.execute(sql`
      select a.id, a.product_id as "productId", a.channel_id as "channelId", ch.name as "channelName", ch.store_url as "storeUrl",
        p.title, p.images->>0 as image, p.external_id as "externalId", p.marketplace, a.woo_product_id as "wooProductId", a.status,
        a.last_error as "lastError", to_json(a.published_at)#>>'{}' as "publishedAt", to_json(a.updated_at)#>>'{}' as "updatedAt", (p.primary_id is not null) as "isOffer",
        cat.name as "categoryName", b.name as "brandName"
      ${PUB_FROM} where a.id = any(${uuidArr(ids)})`));
    return { rows: reorder(ids, rows), total };
  });
}
/** Seçili yayınların (ürün, site) çiftleri — toplu güncelle / kaldır. */
export async function listAffiliatePublicationPairs(tenantId: string, ids: string[]): Promise<{ id: string; productId: string; channelId: string; status: string; title: string; channelName: string }[]> {
  const list = ids.filter(isUuid);
  if (!list.length) return [];
  return withTenant(tenantId, async (tx) => rowsOf(await tx.execute(sql`
    select a.id, a.product_id as "productId", a.channel_id as "channelId", a.status, p.title, ch.name as "channelName"
    ${PUB_FROM} where a.id = any(${uuidArr(list)})`)));
}
export async function listAffiliatePublicationIds(tenantId: string, filters: AffiliatePublicationFilters, search?: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => rowsOf<{ id: string }>(await tx.execute(sql`select a.id ${PUB_FROM} ${whereOf(publicationConds(filters, search))} limit 5000`)).map((r) => String(r.id)));
}

// ── İçerikler (tek ürünlü affiliate_contents + çok ürünlü affiliate_articles) ─

export type AffiliateContentGridKind = "page" | "youtube" | "compare" | "roundup" | "guide";
export interface AffiliateContentFilters {
  kind?: AffiliateContentGridKind;
  /** single = ürün içerikleri (page/youtube), multi = çok ürünlü yazılar. */
  scope?: "single" | "multi";
  lang?: string;
  edited?: "edited" | "ai";
  platform?: "amazon" | "etsy" | "ebay";
  categoryId?: string; brandId?: string;
  productId?: string;
  /** Sitede yayında mı (channelId verilirse o site). */
  onSite?: "yes" | "no"; channelId?: string;
  dateFrom?: string; dateTo?: string;
}
export interface AffiliateContentGridRow {
  /** "c:<uuid>" (ürün içeriği) | "a:<uuid>" (çok ürünlü yazı). */
  id: string; source: "product" | "article"; rawId: string; kind: string; lang: string; title: string; edited: boolean; model: string | null;
  productId: string | null; productTitle: string | null; image: string | null; productCount: number;
  products: { id: string; title: string }[];
  sites: { channelId: string; name: string; status: string; link: string | null }[];
  createdAt: string; updatedAt: string;
  /** Metnin kelime sayısı (yazı: kayıtlı sayım; ürün sayfası içeriği: inceleme metni; YouTube: seslendirme). */
  wordCount: number | null;
  /** Yazıya bağlı AI video işinin durumu (script/queued/rendering/done/failed/cancelled) ya da null. */
  videoStatus: string | null;
  /** Yazının altında YouTube senaryosu var mı (ürün YouTube içeriğinde her zaman true). */
  hasYoutube: boolean;
}
/** Birleşik içerik kümesi: her satırın ürün(ler)i `pids`. Yayın: sayfa içeriği = ürünün o dildeki sitelerde yayını; yazı = WP yazısı. */
const CONTENT_ITEMS = sql`items as (
    select 'c:' || c.id as id, 'product' as source, c.id as raw_id, c.kind, c.lang, c.edited, c.model, c.created_at, c.updated_at,
      coalesce(nullif(c.data->>'name', ''), nullif(c.data->>'title', ''), p.title) as title,
      c.product_id, p.title as product_title, p.images->>0 as image, array[c.product_id] as pids,
      null::text as video_job_id, false as has_yt
    from affiliate_contents c join affiliate_products p on p.id = c.product_id
    union all
    select 'a:' || ar.id, 'article', ar.id, ar.kind, ar.lang, ar.edited, ar.model, ar.created_at, ar.updated_at,
      ar.title, null::uuid, null::text,
      (select pp.images->>0 from affiliate_products pp where pp.id = ar.product_ids[1]), ar.product_ids,
      ar.options->'video'->>'jobId', coalesce(jsonb_typeof(ar.data->'youtube') = 'object', false)
    from affiliate_articles ar
  )`;
function contentSiteExists(i: SQL, channelId?: string): SQL {
  const ch = isUuid(channelId) ? sql` and x.channel_id = ${channelId}::uuid` : sql``;
  return sql`(case when ${i}.source = 'article' then exists (select 1 from affiliate_article_publications x where x.article_id = ${i}.raw_id and x.status in ('published', 'draft')${ch})
    when ${i}.kind = 'page' then exists (select 1 from affiliate_publications x join channels sc on sc.id = x.channel_id
      where x.product_id = ${i}.product_id and x.status = 'published' and coalesce(nullif(sc.settings->'affiliate'->>'lang', ''), ${i}.lang) = ${i}.lang${ch})
    else false end)`;
}
function contentConds(f: AffiliateContentFilters, search?: string): SQL[] {
  const c: SQL[] = [];
  if (f.kind) c.push(sql`i.kind = ${f.kind}`);
  if (f.scope === "single") c.push(sql`i.source = 'product'`);
  if (f.scope === "multi") c.push(sql`i.source = 'article'`);
  if (f.lang) c.push(sql`i.lang = ${f.lang}`);
  if (f.edited === "edited") c.push(sql`i.edited`);
  if (f.edited === "ai") c.push(sql`not i.edited`);
  const prodConds: SQL[] = [];
  const pc = platformCond(sql`fp.marketplace`, f.platform);
  if (pc) prodConds.push(pc);
  if (isUuid(f.categoryId)) prodConds.push(sql`fp.category_id in ${categorySubtree(f.categoryId)}`);
  if (isUuid(f.brandId)) prodConds.push(sql`fp.brand_id = ${f.brandId}::uuid`);
  if (prodConds.length) c.push(sql`exists (select 1 from affiliate_products fp where fp.id = any(i.pids) and ${sql.join(prodConds, sql` and `)})`);
  if (isUuid(f.productId)) c.push(sql`${f.productId}::uuid = any(i.pids)`);
  if (f.onSite === "yes") c.push(contentSiteExists(sql`i`, f.channelId));
  if (f.onSite === "no") c.push(sql`not ${contentSiteExists(sql`i`, f.channelId)}`);
  c.push(...dateRange(sql`i.updated_at`, f.dateFrom, f.dateTo));
  if (search?.trim()) { const pat = likePat(search); c.push(sql`(lower(i.title) like ${pat} or lower(coalesce(i.product_title, '')) like ${pat})`); }
  return c;
}
const CONTENT_SORT: Record<string, SQL> = {
  title: sql`lower(i.title)`, kind: sql`i.kind`, lang: sql`i.lang`, edited: sql`i.edited`, products: sql`cardinality(i.pids)`,
  created: sql`i.created_at`, updated: sql`i.updated_at`, model: sql`i.model`,
};
export async function listAffiliateContentsPage(tenantId: string, q: AffiliatePageQuery<AffiliateContentFilters>): Promise<{ rows: AffiliateContentGridRow[]; total: number }> {
  const { size, offset } = pageOf(q);
  return withTenant(tenantId, async (tx) => {
    const where = whereOf(contentConds(q.filters ?? {}, q.search));
    const order = orderOf(q.sorts, CONTENT_SORT, sql`i.updated_at desc, i.id`);
    const rows = rowsOf<Record<string, unknown>>(await tx.execute(sql`with ${CONTENT_ITEMS}
      select i.*, to_json(i.created_at)#>>'{}' as created_iso, to_json(i.updated_at)#>>'{}' as updated_iso, count(*) over()::int as total from items i ${where} order by ${order} limit ${size} offset ${offset}`));
    let total = rows[0] ? Number(rows[0].total) : 0;
    if (!rows.length && offset > 0) total = Number(rowsOf<{ n: number }>(await tx.execute(sql`with ${CONTENT_ITEMS} select count(*)::int as n from items i ${where}`))[0]?.n ?? 0);
    if (!rows.length) return { rows: [], total };
    // Sayfa satırlarının ürün adları + site durumları (yalnız sayfa için).
    const allPids = [...new Set(rows.flatMap((r) => (r.pids as string[] | null) ?? []))];
    const names = new Map(rowsOf<{ id: string; title: string }>(allPids.length ? await tx.execute(sql`select id, title from affiliate_products where id = any(${uuidArr(allPids)})`) : []).map((r) => [String(r.id), r.title]));
    const articleIds = rows.filter((r) => r.source === "article").map((r) => String(r.raw_id));
    const productIds = [...new Set(rows.filter((r) => r.source === "product" && r.kind === "page").map((r) => String(r.product_id)))];
    const artSites = articleIds.length ? rowsOf<{ articleId: string; channelId: string; name: string; status: string; link: string | null }>(await tx.execute(sql`
      select x.article_id as "articleId", x.channel_id as "channelId", ch.name, x.status, x.link from affiliate_article_publications x
      join channels ch on ch.id = x.channel_id where x.article_id = any(${uuidArr(articleIds)}) and x.status <> 'removed'`)) : [];
    const prodSites = productIds.length ? rowsOf<{ productId: string; channelId: string; name: string; status: string; lang: string }>(await tx.execute(sql`
      select x.product_id as "productId", x.channel_id as "channelId", ch.name, x.status, coalesce(ch.settings->'affiliate'->>'lang', '') as lang
      from affiliate_publications x join channels ch on ch.id = x.channel_id where x.product_id = any(${uuidArr(productIds)}) and x.status <> 'removed'`)) : [];
    // Kelime sayısı (yalnız sayfadaki satırlar): yazıda kayıtlı sayım; ürün içeriğinde metinden.
    const contentIds = rows.filter((r) => r.source === "product").map((r) => String(r.raw_id));
    const words = new Map<string, number>();
    if (articleIds.length) {
      for (const w of rowsOf<{ id: string; w: string | null }>(await tx.execute(sql`select id, data->>'wordCount' as w from affiliate_articles where id = any(${uuidArr(articleIds)})`))) {
        if (w.w && /^\d+$/.test(w.w)) words.set(String(w.id), Number(w.w));
      }
    }
    if (contentIds.length) {
      for (const c of rowsOf<{ id: string; kind: string; html: string | null; script: unknown }>(await tx.execute(sql`
        select id, kind, data->>'reviewHtml' as html, data->'script' as script from affiliate_contents where id = any(${uuidArr(contentIds)})`))) {
        const text = c.kind === "page" ? c.html ?? "" : (Array.isArray(c.script) ? c.script : []).map((x) => String((x as { voiceover?: unknown })?.voiceover ?? "")).join(" ");
        words.set(String(c.id), countWordsPlain(text));
      }
    }
    const jobIds = [...new Set(rows.map((r) => r.video_job_id as string | null).filter((x): x is string => isUuid(x)))];
    const jobStatus = new Map(rowsOf<{ id: string; status: string }>(jobIds.length ? await tx.execute(sql`select id::text as id, status from product_video_jobs where id = any(${uuidArr(jobIds)})`) : []).map((j) => [String(j.id), j.status]));
    const out: AffiliateContentGridRow[] = rows.map((r) => {
      const pids = ((r.pids as string[] | null) ?? []).map(String);
      const isArticle = r.source === "article";
      const sites = isArticle
        ? artSites.filter((s) => s.articleId === String(r.raw_id)).map((s) => ({ channelId: s.channelId, name: s.name, status: s.status, link: s.link }))
        : r.kind === "page"
          ? prodSites.filter((s) => s.productId === String(r.product_id) && (!s.lang || s.lang === r.lang)).map((s) => ({ channelId: s.channelId, name: s.name, status: s.status, link: null }))
          : [];
      return {
        id: String(r.id), source: isArticle ? "article" : "product", rawId: String(r.raw_id), kind: String(r.kind), lang: String(r.lang),
        title: String(r.title ?? ""), edited: !!r.edited, model: (r.model as string | null) ?? null,
        productId: r.product_id ? String(r.product_id) : null, productTitle: (r.product_title as string | null) ?? null, image: (r.image as string | null) ?? null,
        productCount: pids.length, products: pids.map((id) => ({ id, title: names.get(id) ?? "" })), sites,
        createdAt: String(r.created_iso), updatedAt: String(r.updated_iso),
        wordCount: words.get(String(r.raw_id)) ?? null,
        videoStatus: isUuid(r.video_job_id) ? (jobStatus.get(String(r.video_job_id)) ?? null) : null,
        hasYoutube: r.kind === "youtube" || !!r.has_yt,
      };
    });
    return { rows: out, total };
  });
}
export async function listAffiliateContentIds(tenantId: string, filters: AffiliateContentFilters, search?: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => rowsOf<{ id: string }>(await tx.execute(sql`with ${CONTENT_ITEMS} select i.id from items i ${whereOf(contentConds(filters, search))} limit 5000`)).map((r) => String(r.id)));
}

/** Ürün içeriği (affiliate_contents) id ile: silme / düzenleme yönlendirmesi için anahtarlar. */
export async function getAffiliateContentKeys(tenantId: string, ids: string[]): Promise<{ id: string; productId: string; lang: string; kind: string }[]> {
  const list = ids.filter(isUuid);
  if (!list.length) return [];
  return withTenant(tenantId, async (tx) => rowsOf(await tx.execute(sql`select id, product_id as "productId", lang, kind from affiliate_contents where id = any(${uuidArr(list)})`)));
}
