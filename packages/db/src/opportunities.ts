import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

// ————————————————————————————————————————————————————————————————
// Ağırlıklar (tenant.settings.opportunityWeights — migration gerektirmez)
// ————————————————————————————————————————————————————————————————

/** Satılabilirlik skoru ağırlıkları. Pozitifler hesaplama anında 100'e normalize edilir; cezalar sabit puan düşer. */
export interface OpportunityWeights {
  profit: number;
  dataQuality: number;
  stockStability: number;
  priceStability: number;
  penaltyNoVat: number;
  penaltyNoCategory: number;
  penaltyNoBarcode: number;
}

export const DEFAULT_OPPORTUNITY_WEIGHTS: OpportunityWeights = {
  profit: 35, dataQuality: 25, stockStability: 20, priceStability: 10,
  penaltyNoVat: 10, penaltyNoCategory: 10, penaltyNoBarcode: 5,
};

interface TenantSettingsShape { opportunityWeights?: Partial<OpportunityWeights>; [k: string]: unknown }

export async function getOpportunityWeights(tenantId: string): Promise<OpportunityWeights> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ settings: schema.tenants.settings }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    const w = ((row?.settings ?? {}) as TenantSettingsShape).opportunityWeights ?? {};
    return { ...DEFAULT_OPPORTUNITY_WEIGHTS, ...w };
  });
}

export async function updateOpportunityWeights(tenantId: string, patch: Partial<OpportunityWeights>): Promise<OpportunityWeights> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ settings: schema.tenants.settings }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    const cur = (row?.settings ?? {}) as TenantSettingsShape;
    const merged: OpportunityWeights = { ...DEFAULT_OPPORTUNITY_WEIGHTS, ...(cur.opportunityWeights ?? {}), ...patch };
    await tx.update(schema.tenants).set({ settings: { ...cur, opportunityWeights: merged }, updatedAt: new Date() }).where(eq(schema.tenants.id, tenantId));
    return merged;
  });
}

// ————————————————————————————————————————————————————————————————
// Satılabilirlik skoru (0–100)
// ————————————————————————————————————————————————————————————————

export type OppMarginType = "percent" | "fixed" | "multiplier";

/** Birim kâr yaklaşıklaması için marj yüzdesi. fixed → 0 (fiyat-bağımsız, skorda nötr), multiplier → (x-1)*100. */
/**
 * Kategori potansiyel kârı: Σ (fiyat × hedef marj), YALNIZ STOKTA OLAN ürünler.
 * Stoksuz ürün bugün satılamaz; kâra sayılması gerçekleşmeyecek bir geliri vaat eder.
 * `filter` eşleşen satır yoksa NULL döndürür → coalesce ile 0.
 * TEK KAYNAK: select, ORDER BY, HAVING ve bounds aynı ifadeyi kullanır — yoksa zamanla ayrışırlar.
 */
function profitSumSql(p: typeof schema.feedProducts, mp: number): SQL {
  return sql`coalesce(sum(coalesce(${p.priceConverted},0) * ${mp} / 100.0) filter (where coalesce(${p.stock},0) > 0), 0)`;
}

function marginPct(type: OppMarginType, value: number): number {
  if (type === "percent") return value;
  if (type === "multiplier") return (value - 1) * 100;
  return 0;
}

/**
 * Skor SQL ifadesi. Ana sorgu `feed_products` tablosundan (as p) seçmeli.
 * approx=true: stok/fiyat istikrarı geçmiş alt-sorguları yerine nötr 0.5 kullanır (kategori agregasyonu için hızlı).
 */
export function sellabilityScoreSql(weights: OpportunityWeights, mType: OppMarginType, mValue: number, approx = false): SQL<number> {
  const p = schema.feedProducts;
  const mp = marginPct(mType, mValue);
  const wp = weights.profit, wd = weights.dataQuality, ws = weights.stockStability, wf = weights.priceStability;
  const wsum = Math.max(1, wp + wd + ws + wf);
  const profit = sql`LEAST(1, GREATEST(0, coalesce(${p.priceConverted},0) * ${mp} / 100.0 / 100.0))`;
  const dq = sql`((jsonb_array_length(${p.images}) > 0)::int + (coalesce(${p.gtin},'') <> '')::int + (coalesce(${p.category},'') <> '')::int + (coalesce(${p.brand},'') <> '')::int + (coalesce(${p.description},'') <> '')::int) / 5.0`;
  const stockStab = approx
    ? sql`0.5`
    : sql`coalesce((select avg((h.stock > 0)::int)::float from (select stock from feed_product_history where product_id = ${p.id} order by recorded_at desc limit 10) h), 0.5)`;
  const priceStab = approx
    ? sql`0.5`
    : sql`coalesce((select 1 - LEAST(1, coalesce(stddev_pop(price) / NULLIF(avg(price),0), 0)) from (select price from feed_product_history where product_id = ${p.id} order by recorded_at desc limit 10) h having count(*) >= 2), 0.5)`;
  const penalty = sql`((coalesce(NULLIF(${p.vat}::text,''),'0')::numeric = 0)::int * ${weights.penaltyNoVat} + (coalesce(${p.category},'') = '')::int * ${weights.penaltyNoCategory} + (coalesce(${p.gtin},'') = '')::int * ${weights.penaltyNoBarcode})`;
  return sql<number>`GREATEST(0, LEAST(100, ROUND(((${wp} * (${profit}) + ${wd} * (${dq}) + ${ws} * (${stockStab}) + ${wf} * (${priceStab})) / ${wsum}) * 100 - (${penalty}))))::int`;
}

export interface PotentialProductsQuery {
  pageIndex: number; pageSize: number;
  targetMarginType: OppMarginType; targetMarginValue: number;
  weights: OpportunityWeights;
  category?: string;
  search?: string;
  /** İç filtreler */
  imageFilter?: "with" | "without"; brand?: string;
  priceMin?: number; priceMax?: number;
  stockMin?: number; stockMax?: number;
  scoreMin?: number; scoreMax?: number;
  sort?: { id: string; desc: boolean };
}
export interface PotentialProductRow {
  id: string; feedId: string; matchValue: string; name: string | null; sku: string | null;
  brand: string | null; category: string | null; price: string | null; priceConverted: string | null;
  currency: string | null; vat: string | null; stock: number | null; images: string[]; score: number;
}

/** İşleme alınmamış (MSC'si yok), kaldırılmamış havuz ürünleri; satılabilirlik skoruna göre (varsayılan) sıralı sayfa. */
export async function listPotentialProductsPage(tenantId: string, q: PotentialProductsQuery): Promise<{ rows: PotentialProductRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts;
    const scoreExpr = sellabilityScoreSql(q.weights, q.targetMarginType, q.targetMarginValue, false);
    const conds: SQL[] = [
      sql`${p.removedAt} IS NULL`,
      sql`NOT EXISTS (select 1 from master_stock_cards mm where mm.source_feed_product_id = ${p.id})`,
    ];
    if (q.category) conds.push(sql`coalesce(${p.category},'') = ${q.category}`);
    if (q.search) conds.push(sql`${p.name} ILIKE ${"%" + q.search + "%"}`);
    if (q.imageFilter === "with") conds.push(sql`jsonb_array_length(${p.images}) > 0`);
    if (q.imageFilter === "without") conds.push(sql`jsonb_array_length(${p.images}) = 0`);
    if (q.brand) conds.push(sql`${p.brand} = ${q.brand}`);
    if (q.priceMin != null) conds.push(sql`${p.priceConverted} >= ${q.priceMin}`);
    if (q.priceMax != null) conds.push(sql`${p.priceConverted} <= ${q.priceMax}`);
    if (q.stockMin != null) conds.push(sql`${p.stock} >= ${q.stockMin}`);
    if (q.stockMax != null) conds.push(sql`${p.stock} <= ${q.stockMax}`);
    if (q.scoreMin != null) conds.push(sql`${scoreExpr} >= ${q.scoreMin}`);
    if (q.scoreMax != null) conds.push(sql`${scoreExpr} <= ${q.scoreMax}`);
    const where = and(...conds);
    const [{ value: total }] = await tx.select({ value: sql<number>`count(*)::int` }).from(p).where(where);
    const orderExpr = q.sort?.id === "name" ? sql`${p.name}`
      : q.sort?.id === "brand" ? sql`${p.brand}`
      : q.sort?.id === "priceConverted" ? sql`${p.priceConverted}`
      : q.sort?.id === "stock" ? sql`${p.stock}`
      : scoreExpr;
    const orderBy = q.sort && !q.sort.desc ? sql`${orderExpr} asc` : sql`${orderExpr} desc`;
    const rows = await tx.select({
      id: p.id, feedId: p.feedId, matchValue: p.matchValue, name: p.name, sku: p.sku,
      brand: p.brand, category: p.category, price: p.price, priceConverted: p.priceConverted,
      currency: p.currency, vat: p.vat, stock: p.stock, images: p.images,
      score: scoreExpr,
    }).from(p).where(where).orderBy(orderBy).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as PotentialProductRow[], total };
  });
}

/** İç filtre paneli için: seçili kategorideki markalar + fiyat/stok sınırları (işleme alınmamış havuz). */
export async function getPotentialProductFacets(tenantId: string, opts: { category?: string }): Promise<{ brands: string[]; priceBounds: { min: number; max: number }; stockBounds: { min: number; max: number } }> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts;
    const conds: SQL[] = [
      sql`${p.removedAt} IS NULL`,
      sql`NOT EXISTS (select 1 from master_stock_cards mm where mm.source_feed_product_id = ${p.id})`,
    ];
    if (opts.category) conds.push(sql`coalesce(${p.category},'') = ${opts.category}`);
    const where = and(...conds);
    const brandRows = await tx.select({ b: p.brand }).from(p).where(and(where, sql`coalesce(${p.brand},'') <> ''`)).groupBy(p.brand).orderBy(sql`${p.brand} asc`);
    const [b] = await tx.select({
      lo: sql<number>`coalesce(floor(min(${p.priceConverted})),0)`, hi: sql<number>`coalesce(ceil(max(${p.priceConverted})),0)`,
      slo: sql<number>`coalesce(min(${p.stock}),0)`, shi: sql<number>`coalesce(max(${p.stock}),0)`,
    }).from(p).where(where);
    return {
      brands: brandRows.map((r) => r.b).filter((x): x is string => !!x),
      priceBounds: { min: Number(b?.lo ?? 0), max: Number(b?.hi ?? 0) },
      stockBounds: { min: Number(b?.slo ?? 0), max: Number(b?.shi ?? 0) },
    };
  });
}

// ————————————————————————————————————————————————————————————————
// Kategori bazlı fırsat konseptleri (yaklaşık SQL — kart metrikleri)
// ————————————————————————————————————————————————————————————————

export interface OpportunityCategory {
  category: string;
  productCount: number;
  avgScore: number;
  avgDataQuality: number;
  potentialProfit: string;
  opportunityScore: number;
}

export interface OpportunityCategoriesQuery {
  targetMarginType: OppMarginType; targetMarginValue: number; weights: OpportunityWeights;
  pageIndex: number; pageSize: number;
  sort?: { id: string; desc: boolean };
  minCount?: number;
  search?: string;
  /** Aralık filtreleri (grup metrikleri üzerinde — HAVING). */
  productCountMin?: number; productCountMax?: number;
  scoreMin?: number; scoreMax?: number;
  dataQualityMin?: number; dataQualityMax?: number;
  profitMin?: number; profitMax?: number;
}

export async function getOpportunityCategories(tenantId: string, q: OpportunityCategoriesQuery): Promise<{ rows: OpportunityCategory[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts;
    const score = sellabilityScoreSql(q.weights, q.targetMarginType, q.targetMarginValue, true);
    const mp = marginPct(q.targetMarginType, q.targetMarginValue);
    const dq = sql`((jsonb_array_length(${p.images}) > 0)::int + (coalesce(${p.gtin},'') <> '')::int + (coalesce(${p.category},'') <> '')::int + (coalesce(${p.brand},'') <> '')::int + (coalesce(${p.description},'') <> '')::int) / 5.0`;
    const catExpr = sql<string>`coalesce(NULLIF(${p.category},''), 'Kategorisiz')`;
    const conds: SQL[] = [
      sql`${p.removedAt} IS NULL`,
      sql`NOT EXISTS (select 1 from master_stock_cards mm where mm.source_feed_product_id = ${p.id})`,
    ];
    if (q.search) conds.push(sql`coalesce(${p.category},'') ILIKE ${"%" + q.search + "%"}`);
    const where = and(...conds);
    const profitExpr = profitSumSql(p, mp);
    const havingConds: SQL[] = [sql`count(*) >= 1`];
    const minC = q.productCountMin ?? (q.minCount && q.minCount > 0 ? q.minCount : undefined);
    if (minC != null) havingConds.push(sql`count(*) >= ${minC}`);
    if (q.productCountMax != null) havingConds.push(sql`count(*) <= ${q.productCountMax}`);
    if (q.scoreMin != null) havingConds.push(sql`round(avg(${score})) >= ${q.scoreMin}`);
    if (q.scoreMax != null) havingConds.push(sql`round(avg(${score})) <= ${q.scoreMax}`);
    if (q.dataQualityMin != null) havingConds.push(sql`round(avg(${dq}) * 100) >= ${q.dataQualityMin}`);
    if (q.dataQualityMax != null) havingConds.push(sql`round(avg(${dq}) * 100) <= ${q.dataQualityMax}`);
    if (q.profitMin != null) havingConds.push(sql`${profitExpr} >= ${q.profitMin}`);
    if (q.profitMax != null) havingConds.push(sql`${profitExpr} <= ${q.profitMax}`);
    const having = and(...havingConds) as SQL;

    // Toplam kategori (grup) sayısı — HAVING filtresi dâhil.
    const sub = tx.select({ c: catExpr }).from(p).where(where).groupBy(catExpr).having(having).as("sub");
    const [{ value: total }] = await tx.select({ value: sql<number>`count(*)::int` }).from(sub);

    // Sıralama: sütun + yön (varsayılan skor azalan).
    const orderExpr = q.sort?.id === "category" ? catExpr
      : q.sort?.id === "productCount" ? sql`count(*)`
      : q.sort?.id === "avgDataQuality" ? sql`avg(${dq})`
      : q.sort?.id === "potentialProfit" ? profitExpr
      : sql`avg(${score})`;
    const orderBy = q.sort && !q.sort.desc ? sql`${orderExpr} asc` : sql`${orderExpr} desc`;

    const rows = await tx.select({
      category: catExpr,
      productCount: sql<number>`count(*)::int`,
      avgScore: sql<number>`round(avg(${score}))::int`,
      avgDataQuality: sql<number>`round(avg(${dq}) * 100)::int`,
      potentialProfit: sql<string>`round(${profitExpr}, 2)::text`,
    }).from(p).where(where).groupBy(catExpr).having(having).orderBy(orderBy).limit(q.pageSize).offset(q.pageIndex * q.pageSize);

    return { rows: rows.map((r) => ({ ...r, opportunityScore: r.avgScore })) as OpportunityCategory[], total };
  });
}

/** Kategori filtre slider'ları için sınırlar: ürün sayısı ve potansiyel kâr üst değerleri (skor/veri kalitesi 0–100 sabit). */
export async function getOpportunityCategoryBounds(tenantId: string, opts: { targetMarginType: OppMarginType; targetMarginValue: number }): Promise<{ productCountMax: number; profitMax: number }> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts;
    const mp = marginPct(opts.targetMarginType, opts.targetMarginValue);
    const catExpr = sql<string>`coalesce(NULLIF(${p.category},''), 'Kategorisiz')`;
    const where = and(
      sql`${p.removedAt} IS NULL`,
      sql`NOT EXISTS (select 1 from master_stock_cards mm where mm.source_feed_product_id = ${p.id})`,
    );
    const sub = tx.select({
      cnt: sql<number>`count(*)`.as("cnt"),
      profit: sql<number>`${profitSumSql(p, mp)}`.as("profit"),
    }).from(p).where(where).groupBy(catExpr).as("sub");
    const [b] = await tx.select({
      cmax: sql<number>`coalesce(max(${sub.cnt}), 0)::int`,
      pmax: sql<number>`coalesce(ceil(max(${sub.profit})), 0)::int`,
    }).from(sub);
    return { productCountMax: Number(b?.cmax ?? 0), profitMax: Number(b?.pmax ?? 0) };
  });
}
