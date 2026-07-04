import { and, asc, count, desc, eq, getTableColumns, gte, ilike, inArray, lte, sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface FeedProductInput {
  feedId: string;
  supplierId?: string | null;
  matchValue: string;
  category?: string | null;
  gtin?: string | null;
  name?: string | null; sku?: string | null; mpn?: string | null; brand?: string | null;
  description?: string | null; shortDescription?: string | null;
  sefUrl?: string | null; metaTitle?: string | null; metaDescription?: string | null;
  price?: string | null; priceConverted?: string | null; currency?: string | null; vat?: string | null;
  stock?: number | null; minOrder?: number | null; maxOrder?: number | null; stockUnit?: string | null;
  en?: string | null; boy?: string | null; yukseklik?: string | null; genislik?: string | null;
  weight?: string | null; extraShipping?: string | null;
  discount1?: string | null; discount2?: string | null; discount3?: string | null; discount4?: string | null; discount5?: string | null;
  images?: string[]; status?: boolean; dataHash?: string | null;
}

export interface FeedProductRow extends Required<Omit<FeedProductInput, "images" | "status">> {
  id: string; tenantId: string; images: string[]; status: boolean; removedAt: Date | null; createdAt: Date; updatedAt: Date;
  mscId?: string | null; // bu üründen üretilmiş Master Stok Kartı (varsa)
}

const ASSIGNABLE = [
  "feedId", "supplierId", "matchValue", "category", "gtin", "name", "sku", "mpn", "brand", "description", "shortDescription",
  "sefUrl", "metaTitle", "metaDescription",
  "price", "priceConverted", "currency", "vat", "stock", "minOrder", "maxOrder", "stockUnit",
  "en", "boy", "yukseklik", "genislik", "weight", "extraShipping",
  "discount1", "discount2", "discount3", "discount4", "discount5",
  "images", "status", "dataHash",
] as const;

export type UpsertResult = "inserted" | "updated" | "skipped";

/** (feedId, matchValue) ile upsert: yoksa ekle, varsa ve dataHash değiştiyse güncelle, aynıysa atla. */
export async function upsertFeedProduct(tenantId: string, input: FeedProductInput): Promise<UpsertResult> {
  return withTenant(tenantId, async (tx) => {
    const existing = await tx.query.feedProducts.findFirst({
      where: and(eq(schema.feedProducts.feedId, input.feedId), eq(schema.feedProducts.matchValue, input.matchValue)),
    });
    const set: Record<string, unknown> = {};
    for (const k of ASSIGNABLE) if (input[k] !== undefined) set[k] = input[k];
    if (!existing) {
      set.tenantId = tenantId;
      await tx.insert(schema.feedProducts).values(set as typeof schema.feedProducts.$inferInsert);
      return "inserted";
    }
    if ((existing as { dataHash?: string | null }).dataHash !== (input.dataHash ?? null)) {
      set.updatedAt = new Date();
      await tx.update(schema.feedProducts).set(set).where(eq(schema.feedProducts.id, existing.id));
      return "updated";
    }
    return "skipped";
  });
}

/** Güncellenen bir üründe fiyat/stok değişimi (loglara "Fiyat X→Y · Stok Z→V" notu için). */
export interface FeedProductChange {
  matchValue: string; name: string | null; sku: string | null;
  currency: string | null; stockUnit: string | null; vat: string | null;
  oldPrice: string | null; newPrice: string | null; oldStock: number | null; newStock: number | null;
}
export interface BulkUpsertResult { inserted: number; updated: number; skipped: number; changes?: FeedProductChange[] }

/**
 * Çok-satırlı ON CONFLICT upsert: dataHash değişmeyen satırlar güncellenmez (atlanır).
 * runId verilirse, partideki tüm ürünler "bu run'da görüldü" olarak işaretlenir (lastSeenRunId) ve
 * daha önce kaldırılmış olanlar (removedAt) yeniden aktifleşir. Kaldırma tespiti için markRemovedProducts kullanılır.
 * opts.captureChanges > 0 ise, güncellenen ürünlerde fiyat/stok değişimi (eskiye kıyasla) yakalanıp
 * `changes` ile döner (en çok captureChanges kayıt). Bu, upsert öncesi ek bir SELECT gerektirir; sıcak yolu
 * yavaşlatmamak için çağıran bütçeyi (kalan olay kotası) geçirir — kota bitince yakalama devre dışı kalır.
 */
export async function bulkUpsertFeedProducts(
  tenantId: string, inputs: FeedProductInput[], runId?: string, opts?: { captureChanges?: number },
): Promise<BulkUpsertResult> {
  if (inputs.length === 0) return { inserted: 0, updated: 0, skipped: 0 };
  // Parti-içi dedupe (aynı matchValue ON CONFLICT'te iki kez satır etkileyemez) — son kazanır.
  const byMv = new Map<string, FeedProductInput>();
  for (const i of inputs) byMv.set(i.matchValue, i);
  const rows = [...byMv.values()];
  const dupSkipped = inputs.length - rows.length;

  const capture = Math.max(0, opts?.captureChanges ?? 0);

  return withTenant(tenantId, async (tx) => {
    // Değişim yakalama açıksa: upsert ÖNCESİ mevcut fiyat/stoku oku (eski değerler).
    let oldMap: Map<string, { price: string | null; stock: number | null }> | null = null;
    if (capture > 0) {
      const existing = await tx.select({ matchValue: schema.feedProducts.matchValue, price: schema.feedProducts.price, stock: schema.feedProducts.stock })
        .from(schema.feedProducts)
        .where(and(eq(schema.feedProducts.feedId, rows[0].feedId), inArray(schema.feedProducts.matchValue, rows.map((r) => r.matchValue))));
      oldMap = new Map(existing.map((e) => [e.matchValue, { price: e.price, stock: e.stock }]));
    }

    const values = rows.map((r) => ({
      tenantId, feedId: r.feedId, supplierId: r.supplierId ?? null, matchValue: r.matchValue,
      category: r.category ?? null,
      gtin: r.gtin ?? null, name: r.name ?? null, sku: r.sku ?? null, mpn: r.mpn ?? null, brand: r.brand ?? null,
      description: r.description ?? null, shortDescription: r.shortDescription ?? null,
      sefUrl: r.sefUrl ?? null, metaTitle: r.metaTitle ?? null, metaDescription: r.metaDescription ?? null,
      price: r.price ?? null, priceConverted: r.priceConverted ?? null, currency: r.currency ?? null, vat: r.vat ?? null,
      stock: r.stock ?? null, minOrder: r.minOrder ?? null, maxOrder: r.maxOrder ?? null, stockUnit: r.stockUnit ?? null,
      en: r.en ?? null, boy: r.boy ?? null, yukseklik: r.yukseklik ?? null, genislik: r.genislik ?? null,
      weight: r.weight ?? null, extraShipping: r.extraShipping ?? null,
      discount1: r.discount1 ?? null, discount2: r.discount2 ?? null, discount3: r.discount3 ?? null, discount4: r.discount4 ?? null, discount5: r.discount5 ?? null,
      images: r.images ?? [], status: r.status ?? true, dataHash: r.dataHash ?? null,
    }));

    const ret = await tx.insert(schema.feedProducts).values(values)
      .onConflictDoUpdate({
        target: [schema.feedProducts.feedId, schema.feedProducts.matchValue],
        set: {
          supplierId: sql`excluded.supplier_id`, category: sql`excluded.category`, gtin: sql`excluded.gtin`, name: sql`excluded.name`,
          sku: sql`excluded.sku`, mpn: sql`excluded.mpn`, brand: sql`excluded.brand`,
          description: sql`excluded.description`, shortDescription: sql`excluded.short_description`,
          sefUrl: sql`excluded.sef_url`, metaTitle: sql`excluded.meta_title`, metaDescription: sql`excluded.meta_description`,
          price: sql`excluded.price`, priceConverted: sql`excluded.price_converted`, currency: sql`excluded.currency`,
          vat: sql`excluded.vat`, stock: sql`excluded.stock`, minOrder: sql`excluded.min_order`,
          maxOrder: sql`excluded.max_order`, stockUnit: sql`excluded.stock_unit`, en: sql`excluded.en`,
          boy: sql`excluded.boy`, yukseklik: sql`excluded.yukseklik`, genislik: sql`excluded.genislik`,
          weight: sql`excluded.weight`, extraShipping: sql`excluded.extra_shipping`,
          discount1: sql`excluded.discount1`, discount2: sql`excluded.discount2`, discount3: sql`excluded.discount3`, discount4: sql`excluded.discount4`, discount5: sql`excluded.discount5`,
          images: sql`excluded.images`,
          status: sql`excluded.status`, dataHash: sql`excluded.data_hash`, updatedAt: sql`now()`,
        },
        setWhere: sql`${schema.feedProducts.dataHash} IS DISTINCT FROM excluded.data_hash`,
      })
      .returning({ id: schema.feedProducts.id, matchValue: schema.feedProducts.matchValue, inserted: sql<boolean>`(xmax = 0)` });

    // Etkilenen (eklenen/güncellenen) ürünler için fiyat/stok geçmişi yaz.
    const byMatch = new Map(rows.map((r) => [r.matchValue, r]));
    const history = ret.map((r) => {
      const src = byMatch.get(r.matchValue);
      return { tenantId, feedId: src?.feedId ?? rows[0].feedId, productId: r.id, price: src?.price ?? null, stock: src?.stock ?? null };
    });
    if (history.length) await tx.insert(schema.feedProductHistory).values(history);

    // Bu partideki tüm ürünleri "görüldü" işaretle + kaldırılmışları yeniden aktifleştir (removedAt=null).
    if (runId) {
      await tx.update(schema.feedProducts)
        .set({ lastSeenRunId: runId, removedAt: null })
        .where(and(eq(schema.feedProducts.feedId, rows[0].feedId), inArray(schema.feedProducts.matchValue, rows.map((r) => r.matchValue))));
    }

    // Fiyat/stok değişimlerini derle (yalnız güncellenen — yeni eklenenlerde "eski değer" yok).
    let changes: FeedProductChange[] | undefined;
    if (oldMap) {
      const pNorm = (v: string | null): string | number | null => {
        if (v == null || v === "") return null;
        const n = Number(String(v).replace(",", "."));
        return isNaN(n) ? String(v) : n;
      };
      changes = [];
      for (const r of ret) {
        if (r.inserted || changes.length >= capture) continue;
        const old = oldMap.get(r.matchValue); const src = byMatch.get(r.matchValue);
        if (!old || !src) continue;
        const np = src.price ?? null, ns = src.stock ?? null;
        const priceChanged = pNorm(old.price) !== pNorm(np);
        const stockChanged = (old.stock ?? null) !== (ns ?? null);
        if (!priceChanged && !stockChanged) continue;
        changes.push({
          matchValue: r.matchValue, name: src.name ?? null, sku: src.sku ?? null,
          currency: src.currency ?? null, stockUnit: src.stockUnit ?? null, vat: src.vat ?? null,
          oldPrice: old.price, newPrice: np, oldStock: old.stock, newStock: ns,
        });
      }
    }

    const inserted = ret.filter((r) => r.inserted).length;
    const updated = ret.length - inserted;
    const skipped = rows.length - ret.length + dupSkipped;
    return { inserted, updated, skipped, changes };
  });
}

/** Başarılı tam senkron sonrası: bu run'da görülmeyen (lastSeenRunId ≠ runId) ürünleri kaldırıldı işaretle. */
export async function markRemovedProducts(tenantId: string, feedId: string, runId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts;
    const res = await tx.update(p).set({ removedAt: new Date() })
      .where(and(eq(p.feedId, feedId), sql`${p.lastSeenRunId} IS DISTINCT FROM ${runId}`, sql`${p.removedAt} IS NULL`))
      .returning({ id: p.id });
    return res.length;
  });
}

export type ProductView = "all" | "new" | "removed";
export interface FeedProductTabCounts { all: number; new: number; removed: number }

/** Ürün havuzu tab sayıları. new: removedAt boş + son newProductDays gün içinde eklenen. */
export async function getFeedProductTabCounts(tenantId: string, feedId: string, newProductDays: number): Promise<FeedProductTabCounts> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts;
    const feed = eq(p.feedId, feedId);
    const [all] = await tx.select({ v: count() }).from(p).where(and(feed, sql`${p.removedAt} IS NULL`));
    const [removed] = await tx.select({ v: count() }).from(p).where(and(feed, sql`${p.removedAt} IS NOT NULL`));
    let newCount = 0;
    if (newProductDays > 0) {
      const [n] = await tx.select({ v: count() }).from(p)
        .where(and(feed, sql`${p.removedAt} IS NULL`, sql`${p.createdAt} >= now() - make_interval(days => ${newProductDays})`));
      newCount = n.v;
    }
    return { all: all.v, new: newCount, removed: removed.v };
  });
}

export interface FeedProductFilters {
  name?: string; brand?: string; noImages?: boolean; sku?: string; gtin?: string; mpn?: string;
  priceMin?: number; priceMax?: number; vat?: string; stockMin?: number; stockMax?: number;
  currency?: string; minOrder?: number; stockUnit?: string; status?: "active" | "passive";
  msc?: "converted" | "not"; // MSC'ye çevrilmiş / çevrilmemiş
}
export interface FeedProductsPageQuery {
  pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean }; search?: string; filters?: FeedProductFilters;
  view?: ProductView; newProductDays?: number;
}

export interface FeedProductFacets { brands: string[]; vats: string[]; currencies: string[]; minOrders: number[]; stockUnits: string[] }

/** Bu feed'deki ürünlere göre dinamik filtre seçenekleri. */
export async function getFeedProductFacets(tenantId: string, feedId: string): Promise<FeedProductFacets> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts;
    const feed = eq(p.feedId, feedId);
    const brands = await tx.selectDistinct({ v: p.brand }).from(p).where(feed).orderBy(asc(p.brand));
    const vats = await tx.selectDistinct({ v: p.vat }).from(p).where(feed).orderBy(asc(p.vat));
    const currencies = await tx.selectDistinct({ v: p.currency }).from(p).where(feed).orderBy(asc(p.currency));
    const minOrders = await tx.selectDistinct({ v: p.minOrder }).from(p).where(feed).orderBy(asc(p.minOrder));
    const stockUnits = await tx.selectDistinct({ v: p.stockUnit }).from(p).where(feed).orderBy(asc(p.stockUnit));
    const clean = <T,>(rows: { v: T | null }[]) => rows.map((r) => r.v).filter((v): v is T => v != null && v !== "");
    return { brands: clean(brands), vats: clean(vats), currencies: clean(currencies), minOrders: clean(minOrders), stockUnits: clean(stockUnits) };
  });
}

export async function listFeedProductsPage(tenantId: string, feedId: string, q: FeedProductsPageQuery): Promise<{ rows: FeedProductRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts;
    const conds: SQL[] = [eq(p.feedId, feedId)];
    const view = q.view ?? "all";
    if (view === "removed") {
      conds.push(sql`${p.removedAt} IS NOT NULL`);
    } else {
      conds.push(sql`${p.removedAt} IS NULL`);
      if (view === "new") {
        const days = q.newProductDays ?? 0;
        if (days > 0) conds.push(sql`${p.createdAt} >= now() - make_interval(days => ${days})`);
        else conds.push(sql`false`); // Yeni Ürün Gün Sayısı tanımsız → "yeni" ürün yok
      }
    }
    if (q.search) conds.push(ilike(p.name, `%${q.search}%`));
    const f = q.filters ?? {};
    if (f.name) conds.push(ilike(p.name, `%${f.name}%`));
    if (f.brand) conds.push(eq(p.brand, f.brand));
    if (f.noImages) conds.push(sql`jsonb_array_length(${p.images}) = 0`);
    if (f.sku) conds.push(ilike(p.sku, `%${f.sku}%`));
    if (f.gtin) conds.push(ilike(p.gtin, `%${f.gtin}%`));
    if (f.mpn) conds.push(ilike(p.mpn, `%${f.mpn}%`));
    if (f.priceMin != null) conds.push(gte(p.price, String(f.priceMin)));
    if (f.priceMax != null) conds.push(lte(p.price, String(f.priceMax)));
    if (f.vat) conds.push(eq(p.vat, f.vat));
    if (f.stockMin != null) conds.push(gte(p.stock, f.stockMin));
    if (f.stockMax != null) conds.push(lte(p.stock, f.stockMax));
    if (f.currency) conds.push(eq(p.currency, f.currency));
    if (f.minOrder != null) conds.push(eq(p.minOrder, f.minOrder));
    if (f.stockUnit) conds.push(eq(p.stockUnit, f.stockUnit));
    if (f.status) conds.push(eq(p.status, f.status === "active"));
    const m = schema.masterStockCards;
    if (f.msc === "converted") conds.push(sql`${m.id} IS NOT NULL`);
    if (f.msc === "not") conds.push(sql`${m.id} IS NULL`);
    const where = and(...conds);
    const [{ value: total }] = await tx.select({ value: count() }).from(p).leftJoin(m, eq(m.sourceFeedProductId, p.id)).where(where);
    const SORT_COLS = {
      name: schema.feedProducts.name, brand: schema.feedProducts.brand, sku: schema.feedProducts.sku,
      gtin: schema.feedProducts.gtin, mpn: schema.feedProducts.mpn, price: schema.feedProducts.price,
      vat: schema.feedProducts.vat, stock: schema.feedProducts.stock, currency: schema.feedProducts.currency,
      minOrder: schema.feedProducts.minOrder, status: schema.feedProducts.status,
      updatedAt: schema.feedProducts.updatedAt,
    } as const;
    const orderCol = (q.sort && q.sort.id in SORT_COLS) ? SORT_COLS[q.sort.id as keyof typeof SORT_COLS] : schema.feedProducts.updatedAt;
    const order = q.sort?.desc ? desc(orderCol) : asc(orderCol);
    const rows = await tx.select({ ...getTableColumns(p), mscId: m.id }).from(p).leftJoin(m, eq(m.sourceFeedProductId, p.id)).where(where).orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as FeedProductRow[], total };
  });
}

// ————————————————————————————————————————————————————————————————
// Global Ürün Havuzu (tüm feed'ler): tedarikçi + feed adı + kaynak tipi ile
// ————————————————————————————————————————————————————————————————

export interface PoolProductFilters extends FeedProductFilters {
  supplierId?: string; feedId?: string; sourceType?: "xml" | "scraper";
}
export interface PoolProductRow extends FeedProductRow {
  supplierName: string | null; feedName: string | null; sourceType: string;
}
export interface PoolProductsPageQuery {
  pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean }; search?: string;
  filters?: PoolProductFilters; view?: ProductView;
}
export interface PoolFacets extends FeedProductFacets {
  suppliers: { id: string; name: string }[];
  feeds: { id: string; name: string }[];
}

/** Global havuz filtre/görünüm koşulları (feed_products p + supplier_feeds sf join'li). */
function poolConds(view: ProductView, f: PoolProductFilters, search?: string): SQL[] {
  const p = schema.feedProducts, sf = schema.supplierFeeds;
  const conds: SQL[] = [];
  if (view === "removed") conds.push(sql`${p.removedAt} IS NOT NULL`);
  else {
    conds.push(sql`${p.removedAt} IS NULL`);
    // "new": her ürün KENDİ feed'inin new_product_days ayarına göre değerlendirilir.
    if (view === "new") conds.push(sql`${sf.newProductDays} > 0 AND ${p.createdAt} >= now() - make_interval(days => ${sf.newProductDays})`);
  }
  if (search) conds.push(ilike(p.name, `%${search}%`));
  if (f.name) conds.push(ilike(p.name, `%${f.name}%`));
  if (f.brand) conds.push(eq(p.brand, f.brand));
  if (f.noImages) conds.push(sql`jsonb_array_length(${p.images}) = 0`);
  if (f.sku) conds.push(ilike(p.sku, `%${f.sku}%`));
  if (f.gtin) conds.push(ilike(p.gtin, `%${f.gtin}%`));
  if (f.mpn) conds.push(ilike(p.mpn, `%${f.mpn}%`));
  if (f.priceMin != null) conds.push(gte(p.price, String(f.priceMin)));
  if (f.priceMax != null) conds.push(lte(p.price, String(f.priceMax)));
  if (f.vat) conds.push(eq(p.vat, f.vat));
  if (f.stockMin != null) conds.push(gte(p.stock, f.stockMin));
  if (f.stockMax != null) conds.push(lte(p.stock, f.stockMax));
  if (f.currency) conds.push(eq(p.currency, f.currency));
  if (f.minOrder != null) conds.push(eq(p.minOrder, f.minOrder));
  if (f.stockUnit) conds.push(eq(p.stockUnit, f.stockUnit));
  if (f.status) conds.push(eq(p.status, f.status === "active"));
  if (f.feedId) conds.push(eq(p.feedId, f.feedId));
  if (f.supplierId) conds.push(eq(sf.supplierId, f.supplierId));
  if (f.sourceType) conds.push(eq(sf.sourceType, f.sourceType));
  const m = schema.masterStockCards;
  if (f.msc === "converted") conds.push(sql`${m.id} IS NOT NULL`);
  if (f.msc === "not") conds.push(sql`${m.id} IS NULL`);
  return conds;
}

export async function listAllFeedProductsPage(tenantId: string, q: PoolProductsPageQuery): Promise<{ rows: PoolProductRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts, sf = schema.supplierFeeds, s = schema.suppliers, m = schema.masterStockCards;
    const where = and(...poolConds(q.view ?? "all", q.filters ?? {}, q.search));
    const [{ value: total }] = await tx.select({ value: count() }).from(p)
      .leftJoin(sf, eq(sf.id, p.feedId)).leftJoin(m, eq(m.sourceFeedProductId, p.id)).where(where);
    const SORT_COLS = {
      name: p.name, brand: p.brand, sku: p.sku, gtin: p.gtin, mpn: p.mpn, price: p.price,
      priceConverted: p.priceConverted, vat: p.vat, stock: p.stock, currency: p.currency,
      minOrder: p.minOrder, status: p.status, updatedAt: p.updatedAt, supplierName: s.name, feedName: sf.name,
    } as const;
    const orderCol = (q.sort && q.sort.id in SORT_COLS) ? SORT_COLS[q.sort.id as keyof typeof SORT_COLS] : p.updatedAt;
    const order = q.sort?.desc ? desc(orderCol) : asc(orderCol);
    const rows = await tx.select({ ...getTableColumns(p), supplierName: s.name, feedName: sf.name, sourceType: sf.sourceType, mscId: m.id })
      .from(p).leftJoin(sf, eq(sf.id, p.feedId)).leftJoin(s, eq(s.id, sf.supplierId)).leftJoin(m, eq(m.sourceFeedProductId, p.id))
      .where(where).orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as unknown as PoolProductRow[], total };
  });
}

export async function getAllFeedProductFacets(tenantId: string): Promise<PoolFacets> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts, sf = schema.supplierFeeds, s = schema.suppliers;
    const brands = await tx.selectDistinct({ v: p.brand }).from(p).orderBy(asc(p.brand));
    const vats = await tx.selectDistinct({ v: p.vat }).from(p).orderBy(asc(p.vat));
    const currencies = await tx.selectDistinct({ v: p.currency }).from(p).orderBy(asc(p.currency));
    const minOrders = await tx.selectDistinct({ v: p.minOrder }).from(p).orderBy(asc(p.minOrder));
    const stockUnits = await tx.selectDistinct({ v: p.stockUnit }).from(p).orderBy(asc(p.stockUnit));
    const suppliers = await tx.selectDistinct({ id: s.id, name: s.name }).from(s)
      .innerJoin(sf, eq(sf.supplierId, s.id)).orderBy(asc(s.name));
    const feeds = await tx.select({ id: sf.id, name: sf.name }).from(sf).orderBy(asc(sf.name));
    const clean = <T,>(rows: { v: T | null }[]) => rows.map((r) => r.v).filter((v): v is T => v != null && v !== "");
    return {
      brands: clean(brands), vats: clean(vats), currencies: clean(currencies), minOrders: clean(minOrders), stockUnits: clean(stockUnits),
      suppliers: suppliers as { id: string; name: string }[], feeds: feeds as { id: string; name: string }[],
    };
  });
}

export async function getAllFeedProductTabCounts(tenantId: string): Promise<FeedProductTabCounts> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts, sf = schema.supplierFeeds, m = schema.masterStockCards;
    // Bekleme Havuzu = yalnız işleme alınmamış (MSC'si olmayan) ürünler.
    const notConverted = sql`${m.id} IS NULL`;
    const [all] = await tx.select({ v: count() }).from(p).leftJoin(m, eq(m.sourceFeedProductId, p.id)).where(and(sql`${p.removedAt} IS NULL`, notConverted));
    const [removed] = await tx.select({ v: count() }).from(p).leftJoin(m, eq(m.sourceFeedProductId, p.id)).where(and(sql`${p.removedAt} IS NOT NULL`, notConverted));
    const [nw] = await tx.select({ v: count() }).from(p).leftJoin(sf, eq(sf.id, p.feedId)).leftJoin(m, eq(m.sourceFeedProductId, p.id))
      .where(and(sql`${p.removedAt} IS NULL`, notConverted, sql`${sf.newProductDays} > 0 AND ${p.createdAt} >= now() - make_interval(days => ${sf.newProductDays})`));
    return { all: all.v, new: nw.v, removed: removed.v };
  });
}

export interface ProductHistoryRow { id: string; price: string | null; stock: number | null; recordedAt: Date }
export async function getProductHistory(tenantId: string, productId: string, limit = 200): Promise<ProductHistoryRow[]> {
  return withTenant(tenantId, async (tx) => {
    const h = schema.feedProductHistory;
    const rows = await tx.select({ id: h.id, price: h.price, stock: h.stock, recordedAt: h.recordedAt })
      .from(h).where(eq(h.productId, productId)).orderBy(desc(h.recordedAt)).limit(limit);
    return rows as ProductHistoryRow[];
  });
}

export async function getFeedProduct(tenantId: string, productId: string): Promise<FeedProductRow | null> {
  return withTenant(tenantId, async (tx) => {
    const row = await tx.query.feedProducts.findFirst({ where: eq(schema.feedProducts.id, productId) });
    return (row as FeedProductRow) ?? null;
  });
}

export async function countFeedProducts(tenantId: string, feedId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const [{ value }] = await tx.select({ value: count() }).from(schema.feedProducts).where(eq(schema.feedProducts.feedId, feedId));
    return value;
  });
}
