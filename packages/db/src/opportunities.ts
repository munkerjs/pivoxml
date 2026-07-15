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
}
export interface PotentialProductRow {
  id: string; feedId: string; matchValue: string; name: string | null; sku: string | null;
  brand: string | null; category: string | null; price: string | null; priceConverted: string | null;
  currency: string | null; vat: string | null; stock: number | null; images: string[]; score: number;
}

/** İşleme alınmamış (MSC'si yok), kaldırılmamış havuz ürünleri; satılabilirlik skoruna göre azalan sayfa. */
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
    const where = and(...conds);
    const [{ value: total }] = await tx.select({ value: sql<number>`count(*)::int` }).from(p).where(where);
    const rows = await tx.select({
      id: p.id, feedId: p.feedId, matchValue: p.matchValue, name: p.name, sku: p.sku,
      brand: p.brand, category: p.category, price: p.price, priceConverted: p.priceConverted,
      currency: p.currency, vat: p.vat, stock: p.stock, images: p.images,
      score: scoreExpr,
    }).from(p).where(where).orderBy(desc(scoreExpr)).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as PotentialProductRow[], total };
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
    const minC = q.minCount && q.minCount > 0 ? q.minCount : 1;
    const having = sql`count(*) >= ${minC}`;

    // Toplam kategori (grup) sayısı — HAVING filtresi dâhil.
    const sub = tx.select({ c: catExpr }).from(p).where(where).groupBy(catExpr).having(having).as("sub");
    const [{ value: total }] = await tx.select({ value: sql<number>`count(*)::int` }).from(sub);

    // Sıralama: sütun + yön (varsayılan skor azalan).
    const orderExpr = q.sort?.id === "category" ? catExpr
      : q.sort?.id === "productCount" ? sql`count(*)`
      : q.sort?.id === "avgDataQuality" ? sql`avg(${dq})`
      : q.sort?.id === "potentialProfit" ? sql`sum(coalesce(${p.priceConverted},0) * ${mp} / 100.0)`
      : sql`avg(${score})`;
    const orderBy = q.sort && !q.sort.desc ? sql`${orderExpr} asc` : sql`${orderExpr} desc`;

    const rows = await tx.select({
      category: catExpr,
      productCount: sql<number>`count(*)::int`,
      avgScore: sql<number>`round(avg(${score}))::int`,
      avgDataQuality: sql<number>`round(avg(${dq}) * 100)::int`,
      potentialProfit: sql<string>`round(sum(coalesce(${p.priceConverted},0) * ${mp} / 100.0), 2)::text`,
    }).from(p).where(where).groupBy(catExpr).having(having).orderBy(orderBy).limit(q.pageSize).offset(q.pageIndex * q.pageSize);

    return { rows: rows.map((r) => ({ ...r, opportunityScore: r.avgScore })) as OpportunityCategory[], total };
  });
}
