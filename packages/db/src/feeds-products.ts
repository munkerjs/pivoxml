import { and, asc, count, desc, eq, getTableColumns, gte, ilike, inArray, lte, sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";
import { categoryPathCond, CATEGORY_COUNT_LIMIT, type CategoryCount } from "./category-path";
import * as schema from "./schema";

export interface FeedMatchRow { feedName: string | null; feedSku: string | null; costTry: number | null; listTry: number | null; currency: string | null; supplierCount: number; marginPct: number | null }
/** Verilen anahtarları (Woo SKU'ları) havuz ürünleriyle eşleştirir — mağaza devralma kuru-çalışması. Salt-okunur.
 * costTry = tedarikçi iskontoları UYGULANMIŞ net maliyet (MSC motoruyla aynı: liste × Π(1−iskontoN/100)). listTry = ham liste.
 * marginPct = devralınca uygulanacak "bizim marj" (feed default kâr marjı, yoksa tedarikçininki) — en ucuz kaynağın marjı. */
export async function reconcileFeedMatch(tenantId: string, keys: string[]): Promise<Record<string, FeedMatchRow>> {
  const clean = [...new Set(keys.map((k) => k.trim()).filter(Boolean))];
  if (clean.length === 0) return {};
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts;
    const sf = schema.supplierFeeds;
    const sup = schema.suppliers;
    const netCost = sql`${p.priceConverted} * (1 - coalesce(${p.discount1},0)/100) * (1 - coalesce(${p.discount2},0)/100) * (1 - coalesce(${p.discount3},0)/100) * (1 - coalesce(${p.discount4},0)/100) * (1 - coalesce(${p.discount5},0)/100)`;
    // "Bizim marj" = feed varsayılan kâr marjı, yoksa tedarikçininki (bulkCreateMscFromProducts ile aynı öncelik).
    const ourMargin = sql`coalesce(${sf.defaultProfitMargin}, ${sup.defaultProfitMargin})`;
    const rows = await tx.select({
      key: p.matchValue,
      costTry: sql<string>`min(${netCost})`,
      listTry: sql<string>`min(${p.priceConverted})`,
      supplierCount: sql<number>`count(distinct ${p.supplierId})::int`,
      feedName: sql<string>`(array_agg(${p.name} order by ${netCost} nulls last))[1]`,
      feedSku: sql<string>`(array_agg(${p.sku} order by ${netCost} nulls last))[1]`,
      currency: sql<string>`(array_agg(${p.currency} order by ${netCost} nulls last))[1]`,
      marginPct: sql<string>`(array_agg(${ourMargin} order by ${netCost} nulls last))[1]`,
    }).from(p)
      .leftJoin(sf, eq(sf.id, p.feedId))
      .leftJoin(sup, eq(sup.id, p.supplierId))
      .where(and(eq(p.status, true), inArray(p.matchValue, clean)))
      .groupBy(p.matchValue);
    const out: Record<string, FeedMatchRow> = {};
    for (const r of rows) out[r.key] = { feedName: r.feedName ?? null, feedSku: r.feedSku ?? null, costTry: r.costTry != null ? Number(r.costTry) : null, listTry: r.listTry != null ? Number(r.listTry) : null, currency: r.currency ?? null, supplierCount: Number(r.supplierCount), marginPct: r.marginPct != null ? Number(r.marginPct) : null };
    return out;
  });
}

export interface ProductRegPoint { day: string; created: number; updated: number }

/** Tenant'ın son N günlük kayıtlı (havuz) ürün logları: güne göre yeni kayıt + güncellenen. */
export async function productRegistrationDailyForTenant(tenantId: string, days = 30): Promise<ProductRegPoint[]> {
  return withTenant(tenantId, async (tx) => {
    const since = new Date(Date.now() - days * 86_400_000).toISOString();
    const rows = await tx.execute(sql`
      with c as (
        select to_char(created_at, 'YYYY-MM-DD') as d, count(*) as n
        from feed_products where created_at >= ${since}::timestamptz group by 1
      ), u as (
        select to_char(updated_at, 'YYYY-MM-DD') as d, count(*) as n
        from feed_products where updated_at >= ${since}::timestamptz group by 1
      )
      select coalesce(c.d, u.d) as day, coalesce(c.n,0)::int as created, coalesce(u.n,0)::int as updated
      from c full outer join u on c.d = u.d
      order by day
    `);
    const list = (rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown as unknown[]);
    return (list as Record<string, unknown>[]).map((r) => ({
      day: String(r.day), created: Number(r.created), updated: Number(r.updated),
    }));
  });
}

export interface FeedProductInput {
  feedId: string;
  supplierId?: string | null;
  matchValue: string;
  category?: string | null;
  gtin?: string | null;
  name?: string | null; sku?: string | null; mpn?: string | null; brand?: string | null;
  description?: string | null; shortDescription?: string | null;
  sefUrl?: string | null; metaTitle?: string | null; metaDescription?: string | null;
  price?: string | null; priceConverted?: string | null; priceRaw?: string | null; currency?: string | null; vat?: string | null;
  stock?: number | null; minOrder?: number | null; maxOrder?: number | null; stockUnit?: string | null;
  en?: string | null; boy?: string | null; yukseklik?: string | null; genislik?: string | null;
  weight?: string | null; extraShipping?: string | null;
  discount1?: string | null; discount2?: string | null; discount3?: string | null; discount4?: string | null; discount5?: string | null;
  images?: string[]; status?: boolean; dataHash?: string | null; customValues?: Record<string, string>;
}

export interface FeedProductRow extends Required<Omit<FeedProductInput, "images" | "status">> {
  id: string; tenantId: string; images: string[]; status: boolean; removedAt: Date | null; createdAt: Date; updatedAt: Date;
  mscId?: string | null; // bu üründen üretilmiş Master Stok Kartı (varsa)
}

const ASSIGNABLE = [
  "feedId", "supplierId", "matchValue", "category", "gtin", "name", "sku", "mpn", "brand", "description", "shortDescription",
  "sefUrl", "metaTitle", "metaDescription",
  "price", "priceConverted", "priceRaw", "currency", "vat", "stock", "minOrder", "maxOrder", "stockUnit",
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

/** Güncellenen bir üründe değişen tek bir alan (loglara "ne idi → ne oldu" notu için). */
export interface FieldDiff { field: string; label: string; old: string | null; new: string | null; long?: boolean }
/** Güncellenen bir ürün (dataHash değişmiş) ve değişen alanları. */
export interface FeedProductChange {
  matchValue: string; name: string | null; sku: string | null;
  currency: string | null; stockUnit: string | null; vat: string | null;
  price: string | null; stock: number | null; // yeni değerler (olay anlık görüntü kolonları)
  diffs: FieldDiff[];
}
/** unchanged: okundu ama dataHash aynı → yazılmadı. "atlandı" DEĞİLDİR (eskiden skipped'a katılıyordu ve
 *  özet yanıltıcı oluyordu: "4.997 atlandı" gibi görünüyordu; oysa o ürünlerde değişiklik yoktu). */
export interface BulkUpsertResult { inserted: number; updated: number; unchanged: number; skipped: number; changes?: FeedProductChange[] }

/** Diff'te izlenen alanlar. long: değeri uzun/dizi (metni gösterme, yalnız "değişti" de). */
const DIFF_FIELDS: { key: keyof FeedProductInput; label: string; numeric?: boolean; long?: boolean }[] = [
  { key: "name", label: "Ürün Adı" },
  { key: "sku", label: "SKU" },
  { key: "mpn", label: "MPN" },
  { key: "gtin", label: "Barkod" },
  { key: "brand", label: "Marka" },
  { key: "category", label: "Kategori" },
  { key: "price", label: "Fiyat", numeric: true },
  { key: "priceConverted", label: "Fiyat (₺)", numeric: true },
  { key: "currency", label: "Para Birimi" },
  { key: "vat", label: "KDV", numeric: true },
  { key: "stock", label: "Stok", numeric: true },
  { key: "stockUnit", label: "Stok Birimi" },
  { key: "minOrder", label: "Min. Sipariş", numeric: true },
  { key: "maxOrder", label: "Maks. Sipariş", numeric: true },
  { key: "weight", label: "Ağırlık", numeric: true },
  { key: "discount1", label: "İskonto 1", numeric: true },
  { key: "discount2", label: "İskonto 2", numeric: true },
  { key: "discount3", label: "İskonto 3", numeric: true },
  { key: "discount4", label: "İskonto 4", numeric: true },
  { key: "discount5", label: "İskonto 5", numeric: true },
  { key: "shortDescription", label: "Kısa Açıklama", long: true },
  { key: "description", label: "Açıklama", long: true },
  { key: "images", label: "Görseller", long: true },
];

const diffNum = (v: unknown): string | number | null => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  return isNaN(n) ? String(v) : n;
};
const diffStr = (v: unknown): string => (v == null ? "" : String(v)).trim();
/** Bir alanın eski/yeni değeri farklı mı? */
function fieldDiffers(cfg: { key: string; numeric?: boolean; long?: boolean }, ov: unknown, nv: unknown): boolean {
  if (cfg.key === "images") return JSON.stringify(ov ?? []) !== JSON.stringify(nv ?? []);
  if (cfg.numeric) return diffNum(ov) !== diffNum(nv);
  return diffStr(ov) !== diffStr(nv);
}
const diffVal = (v: unknown): string | null => { const s = v == null ? "" : String(v).trim(); return s === "" ? null : s; };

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
  if (inputs.length === 0) return { inserted: 0, updated: 0, unchanged: 0, skipped: 0 };
  // Parti-içi dedupe (aynı matchValue ON CONFLICT'te iki kez satır etkileyemez) — son kazanır.
  const byMv = new Map<string, FeedProductInput>();
  for (const i of inputs) byMv.set(i.matchValue, i);
  const rows = [...byMv.values()];
  const dupSkipped = inputs.length - rows.length;

  const capture = Math.max(0, opts?.captureChanges ?? 0);

  return withTenant(tenantId, async (tx) => {
    // Değişim yakalama açıksa: upsert ÖNCESİ mevcut satırların tamamını oku (eski değerler).
    let oldMap: Map<string, Record<string, unknown>> | null = null;
    if (capture > 0) {
      const existing = await tx.select().from(schema.feedProducts)
        .where(and(eq(schema.feedProducts.feedId, rows[0].feedId), inArray(schema.feedProducts.matchValue, rows.map((r) => r.matchValue))));
      oldMap = new Map(existing.map((e) => [e.matchValue as string, e as Record<string, unknown>]));
    }

    const values = rows.map((r) => ({
      tenantId, feedId: r.feedId, supplierId: r.supplierId ?? null, matchValue: r.matchValue,
      category: r.category ?? null,
      gtin: r.gtin ?? null, name: r.name ?? null, sku: r.sku ?? null, mpn: r.mpn ?? null, brand: r.brand ?? null,
      description: r.description ?? null, shortDescription: r.shortDescription ?? null,
      sefUrl: r.sefUrl ?? null, metaTitle: r.metaTitle ?? null, metaDescription: r.metaDescription ?? null,
      price: r.price ?? null, priceConverted: r.priceConverted ?? null, priceRaw: r.priceRaw ?? null, currency: r.currency ?? null, vat: r.vat ?? null,
      stock: r.stock ?? null, minOrder: r.minOrder ?? null, maxOrder: r.maxOrder ?? null, stockUnit: r.stockUnit ?? null,
      en: r.en ?? null, boy: r.boy ?? null, yukseklik: r.yukseklik ?? null, genislik: r.genislik ?? null,
      weight: r.weight ?? null, extraShipping: r.extraShipping ?? null,
      discount1: r.discount1 ?? null, discount2: r.discount2 ?? null, discount3: r.discount3 ?? null, discount4: r.discount4 ?? null, discount5: r.discount5 ?? null,
      images: r.images ?? [], status: r.status ?? true, dataHash: r.dataHash ?? null, customValues: r.customValues ?? {},
    }));

    const ret = await tx.insert(schema.feedProducts).values(values)
      .onConflictDoUpdate({
        target: [schema.feedProducts.feedId, schema.feedProducts.matchValue],
        set: {
          supplierId: sql`excluded.supplier_id`, category: sql`excluded.category`, gtin: sql`excluded.gtin`, name: sql`excluded.name`,
          sku: sql`excluded.sku`, mpn: sql`excluded.mpn`, brand: sql`excluded.brand`,
          description: sql`excluded.description`, shortDescription: sql`excluded.short_description`,
          sefUrl: sql`excluded.sef_url`, metaTitle: sql`excluded.meta_title`, metaDescription: sql`excluded.meta_description`,
          price: sql`excluded.price`, priceConverted: sql`excluded.price_converted`, priceRaw: sql`excluded.price_raw`, currency: sql`excluded.currency`,
          vat: sql`excluded.vat`, stock: sql`excluded.stock`, minOrder: sql`excluded.min_order`,
          maxOrder: sql`excluded.max_order`, stockUnit: sql`excluded.stock_unit`, en: sql`excluded.en`,
          boy: sql`excluded.boy`, yukseklik: sql`excluded.yukseklik`, genislik: sql`excluded.genislik`,
          weight: sql`excluded.weight`, extraShipping: sql`excluded.extra_shipping`,
          discount1: sql`excluded.discount1`, discount2: sql`excluded.discount2`, discount3: sql`excluded.discount3`, discount4: sql`excluded.discount4`, discount5: sql`excluded.discount5`,
          images: sql`excluded.images`,
          customValues: sql`excluded.custom_values`,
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

    // Güncellenen (dataHash değişen) ürünlerde değişen ALANLARI derle — yeni eklenenlerde "eski değer" yok.
    let changes: FeedProductChange[] | undefined;
    if (oldMap) {
      changes = [];
      for (const r of ret) {
        if (r.inserted || changes.length >= capture) continue;
        const old = oldMap.get(r.matchValue); const src = byMatch.get(r.matchValue) as unknown as Record<string, unknown> | undefined;
        if (!old || !src) continue;
        const diffs: FieldDiff[] = [];
        for (const cfg of DIFF_FIELDS) {
          const ov = old[cfg.key], nv = src[cfg.key];
          if (!fieldDiffers(cfg, ov, nv)) continue;
          diffs.push(cfg.long
            ? { field: cfg.key, label: cfg.label, old: null, new: null, long: true }
            : { field: cfg.key, label: cfg.label, old: diffVal(ov), new: diffVal(nv) });
        }
        changes.push({
          matchValue: r.matchValue, name: (src.name as string) ?? null, sku: (src.sku as string) ?? null,
          currency: (src.currency as string) ?? null, stockUnit: (src.stockUnit as string) ?? null, vat: (src.vat as string) ?? null,
          price: (src.price as string) ?? null, stock: (src.stock as number) ?? null, diffs,
        });
      }
    }

    const inserted = ret.filter((r) => r.inserted).length;
    const updated = ret.length - inserted;
    // dataHash aynı → yazılmadı. Bu "atlandı" değil "değişmedi"dir (ayrı sayılır ki özet yanıltmasın).
    const unchanged = rows.length - ret.length;
    return { inserted, updated, unchanged, skipped: dupSkipped, changes };
  });
}

/** Başarılı tam senkron sonrası: bu run'da görülmeyen (lastSeenRunId ≠ runId) ürünleri kaldırıldı işaretle. */
const rowsOf = (r: unknown): Record<string, unknown>[] =>
  ((r as { rows?: unknown[] }).rows ?? (r as unknown[])) as Record<string, unknown>[];

/**
 * Zorunlu alanı eksik ama kayıtlarda VAR olan ürünlerin yalnız fiyat/stoğunu günceller.
 * - Var OLMAYAN ürün INSERT EDİLMEZ (eksik veriyle kart açılmaz) → dönüşte güncellenen matchValue'lar
 *   bildirilir; kalanlar çağıran tarafından "atlandı" sayılır.
 * - COALESCE: boş gelen alan mevcut değeri SİLMEZ (ör. eksik alan price'ın kendisiyse yalnız stok yazılır).
 * - lastSeenRunId yazılır + removedAt temizlenir → ürün feed'de durduğu için "Kaldırıldı" sayılmaz.
 * - dataHash'e DOKUNULMAZ: eksik alan geri geldiğinde normal tam güncelleme kendiliğinden devreye girer.
 */
export async function bulkUpdateVolatileIfExists(
  tenantId: string, feedId: string,
  rows: { matchValue: string; price: string | null; priceConverted: string | null; stock: number | null }[],
  runId: string,
): Promise<string[]> {
  if (rows.length === 0) return [];
  return withTenant(tenantId, async (tx) => {
    const byMv = new Map(rows.map((r) => [r.matchValue, r])); // parti-içi dedupe (son kazanır)
    const values = sql.join([...byMv.values()].map((r) =>
      sql`(${r.matchValue}::text, ${r.price}::numeric, ${r.priceConverted}::numeric, ${r.stock}::int)`), sql`, `);
    const res = await tx.execute(sql`
      update feed_products p set
        price = coalesce(v.price, p.price),
        -- price DEĞİŞTİYSE price_converted ONA BAĞLANIR (tam-yol semantiği): yeni price + kur-yok durumunda
        -- v.price_converted null yazılır → propagate fx_rate'i son geçerli m.fx_rate'ten KORUR. Aksi halde eski
        -- conv + yeni price → fx_rate=eskiConv/yeniPrice (yanlış) türetilip TL satış fiyatı donardı.
        price_converted = case when v.price is not null then v.price_converted else coalesce(v.price_converted, p.price_converted) end,
        stock = coalesce(v.stock, p.stock),
        last_seen_run_id = ${runId}::uuid,
        removed_at = null,
        updated_at = now()
      from (values ${values}) as v(match_value, price, price_converted, stock)
      where p.feed_id = ${feedId}::uuid and p.match_value = v.match_value
      returning p.match_value
    `);
    return rowsOf(res).map((r) => String(r.match_value));
  });
}

export async function markRemovedProducts(tenantId: string, feedId: string, runId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts;
    const res = await tx.update(p).set({ removedAt: new Date() })
      .where(and(eq(p.feedId, feedId), sql`${p.lastSeenRunId} IS DISTINCT FROM ${runId}`, sql`${p.removedAt} IS NULL`))
      .returning({ id: p.id });
    return res.length;
  });
}

/**
 * Kaldırma GÜVENLİK-AĞI sayaçları: `active` = feed'in aktif (kaldırılmamış) ürün sayısı; `stale` = bu turda
 * GÖRÜLMEYEN (lastSeenRunId ≠ runId) aktif ürün sayısı = markRemovedProducts'ın kaldıracağı adet. runEngine,
 * `stale` aktifin neredeyse tamamıysa (kaynak boş/hatalı XML, 301 yönlendirme, günlük limit) markRemovedProducts'ı
 * ATLAR → geçici bir tedarikçi hatası tüm katalogu 'kaldırıldı' yapamaz.
 */
export async function getRemovalGuardCounts(tenantId: string, feedId: string, runId: string): Promise<{ active: number; stale: number }> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts;
    const [row] = await tx.select({
      active: sql<number>`count(*) FILTER (WHERE ${p.removedAt} IS NULL)`,
      stale: sql<number>`count(*) FILTER (WHERE ${p.removedAt} IS NULL AND ${p.lastSeenRunId} IS DISTINCT FROM ${runId}::uuid)`,
    }).from(p).where(eq(p.feedId, feedId));
    return { active: Number(row?.active ?? 0), stale: Number(row?.stale ?? 0) };
  });
}

export type ProductView = "all" | "new" | "removed" | "restock";
/** Feed'de "Yeni Ürün Gün Sayısı" girilmemişse (0) yeni gelenler bu kadar gün gösterilir — sekme hiç boş/kapalı kalmasın. */
export const DEFAULT_NEW_PRODUCT_DAYS = 7;
/** "Stoğa Gelenler": stoğa dönüş son bu kadar gün içinde olmalı (yoksa aylar önce dönenler de listede kalıyordu). */
const RESTOCK_WINDOW_DAYS = 7;
const effNewDays = (d: number | null | undefined) => (d && d > 0 ? d : DEFAULT_NEW_PRODUCT_DAYS);
/** Görünüme göre varsayılan sıra: en GÜNCEL olay üstte (kaldırılma / eklenme / son okuma). */
function viewOrder(view: ProductView) {
  const p = schema.feedProducts;
  if (view === "removed") return sql`${p.removedAt} desc nulls last`;
  if (view === "new") return sql`${p.createdAt} desc`;
  return sql`${p.updatedAt} desc`;
}
const restockCond = () => {
  const p = schema.feedProducts;
  // Önce "son günlerde geçmiş kaydı olan" ürünlere daralt (IN — prod'da 3,9 sn → 0,7 sn), sonra önceki okumanın stoğuna bak.
  return sql`${p.stock} > 0
    AND ${p.id} in (select h.product_id from feed_product_history h where h.recorded_at >= now() - make_interval(days => ${RESTOCK_WINDOW_DAYS}))
    AND (select h.stock from feed_product_history h where h.product_id = ${p.id} order by h.recorded_at desc offset 1 limit 1) <= 0`;
};
export interface FeedProductTabCounts { all: number; new: number; removed: number; restock?: number }

/** Ürün havuzu tab sayıları. new: removedAt boş + son newProductDays gün içinde eklenen. */
export async function getFeedProductTabCounts(tenantId: string, feedId: string, newProductDays: number): Promise<FeedProductTabCounts> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts;
    const feed = eq(p.feedId, feedId);
    const [all] = await tx.select({ v: count() }).from(p).where(and(feed, sql`${p.removedAt} IS NULL`));
    const [removed] = await tx.select({ v: count() }).from(p).where(and(feed, sql`${p.removedAt} IS NOT NULL`));
    const [n] = await tx.select({ v: count() }).from(p)
      .where(and(feed, sql`${p.removedAt} IS NULL`, sql`${p.createdAt} >= now() - make_interval(days => ${effNewDays(newProductDays)})`));
    return { all: all.v, new: n.v, removed: removed.v };
  });
}

export interface FeedProductFilters {
  name?: string; brand?: string; category?: string; noImages?: boolean; sku?: string; gtin?: string; mpn?: string;
  /** Kategori ağacından seçilen düğüm ("A>B"): o dal ve altı. */
  categoryPath?: string;
  priceMin?: number; priceMax?: number; vat?: string; stockMin?: number; stockMax?: number;
  currency?: string; minOrder?: number; stockUnit?: string; status?: "active" | "passive";
  msc?: "converted" | "not"; // MSC'ye çevrilmiş / çevrilmemiş
  /** Tedarikçi fiyatı en son FARKLI değere göre: artan / azalan / değişen (herhangi). */
  priceChange?: "drop" | "rise" | "any";
  /** Hazır filtreler (eksik/boş veri) + iskonto tanımlı (Yayınlanan Ürünler ile aynı). */
  noBrand?: boolean; noCategory?: boolean; noBarcode?: boolean; noSku?: boolean; noPrice?: boolean; noStock?: boolean; hasDiscount?: boolean;
}

/** Hazır filtreler (havuz + tek feed ortak). */
function presetConds(f: FeedProductFilters): SQL[] {
  const p = schema.feedProducts;
  const c: SQL[] = [];
  if (f.noBrand) c.push(sql`coalesce(trim(${p.brand}), '') = ''`);
  if (f.noCategory) c.push(sql`coalesce(trim(${p.category}), '') = ''`);
  if (f.noBarcode) c.push(sql`coalesce(trim(${p.gtin}), '') = ''`);
  if (f.noSku) c.push(sql`coalesce(trim(${p.sku}), '') = ''`);
  if (f.noPrice) c.push(sql`coalesce(${p.price}, 0) = 0`);
  if (f.noStock) c.push(sql`coalesce(${p.stock}, 0) <= 0`);
  if (f.hasDiscount) c.push(sql`(coalesce(${p.discount1},0) > 0 or coalesce(${p.discount2},0) > 0 or coalesce(${p.discount3},0) > 0 or coalesce(${p.discount4},0) > 0 or coalesce(${p.discount5},0) > 0)`);
  return c;
}
export interface FeedProductsPageQuery {
  pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean }; search?: string; filters?: FeedProductFilters;
  view?: ProductView; newProductDays?: number;
}

export interface FeedProductFacets {
  brands: string[]; vats: string[]; currencies: string[]; minOrders: number[]; stockUnits: string[];
  priceBounds: { min: number; max: number };
  stockBounds: { min: number; max: number };
}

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
    // Slider sınırları: bu feed'deki ham fiyat ve stok min/max.
    const bounds = await tx.execute(sql`
      select coalesce(min(price),0) as plo, coalesce(max(price),0) as phi,
             coalesce(min(stock),0) as slo, coalesce(max(stock),0) as shi
      from feed_products where feed_id = ${feedId} and removed_at is null
    `);
    const bRows = (bounds as unknown as { rows?: unknown[] }).rows ?? (bounds as unknown as unknown[]);
    const b = (bRows as Record<string, unknown>[])[0] ?? {};
    return {
      brands: clean(brands), vats: clean(vats), currencies: clean(currencies), minOrders: clean(minOrders), stockUnits: clean(stockUnits),
      priceBounds: { min: Math.floor(Number(b.plo ?? 0)), max: Math.ceil(Number(b.phi ?? 0)) },
      stockBounds: { min: Math.floor(Number(b.slo ?? 0)), max: Math.ceil(Number(b.shi ?? 0)) },
    };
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
      if (view === "new") conds.push(sql`${p.createdAt} >= now() - make_interval(days => ${effNewDays(q.newProductDays)})`);
      if (view === "restock") conds.push(restockCond());
    }
    if (q.search) conds.push(ilike(p.name, `%${q.search}%`));
    const f = q.filters ?? {};
    if (f.name) conds.push(ilike(p.name, `%${f.name}%`));
    if (f.brand) conds.push(eq(p.brand, f.brand));
    // Kategoriler XML'den birleşik metin olarak gelir (ör. "Ev > Mutfak > Bardak") → içinde arama yeterli.
    if (f.category) conds.push(ilike(p.category, `%${f.category}%`));
    if (f.categoryPath) { const cp = categoryPathCond(p.category, f.categoryPath); if (cp) conds.push(cp); }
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
    conds.push(...presetConds(f));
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
      updatedAt: schema.feedProducts.updatedAt, createdAt: schema.feedProducts.createdAt, removedAt: schema.feedProducts.removedAt,
    } as const;
    const order = q.sort && q.sort.id in SORT_COLS
      ? (q.sort.desc ? desc(SORT_COLS[q.sort.id as keyof typeof SORT_COLS]) : asc(SORT_COLS[q.sort.id as keyof typeof SORT_COLS]))
      : viewOrder(view);
    const rows = await tx.select({ ...getTableColumns(p), mscId: m.id }).from(p).leftJoin(m, eq(m.sourceFeedProductId, p.id)).where(where).orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as FeedProductRow[], total };
  });
}

// ————————————————————————————————————————————————————————————————
// Global Ürün Havuzu (tüm feed'ler): tedarikçi + feed adı + kaynak tipi ile
// ————————————————————————————————————————————————————————————————

export interface PoolProductFilters extends FeedProductFilters {
  supplierId?: string; feedId?: string; sourceType?: "xml" | "scraper";
  /** Kaldırılan Ürünler raporu: kaldırılma (removed_at) ve eklenme (created_at) tarih aralıkları (YYYY-MM-DD). */
  removedFrom?: string; removedTo?: string; createdFrom?: string; createdTo?: string;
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
  feeds: { id: string; name: string; supplierId: string }[];
  priceBounds: { min: number; max: number };
}

/** Global havuz filtre/görünüm koşulları (feed_products p + supplier_feeds sf join'li). */
function poolConds(view: ProductView, f: PoolProductFilters, search?: string): SQL[] {
  const p = schema.feedProducts, sf = schema.supplierFeeds;
  const conds: SQL[] = [];
  if (view === "removed") conds.push(sql`${p.removedAt} IS NOT NULL`);
  else {
    conds.push(sql`${p.removedAt} IS NULL`);
    // "new": her ürün KENDİ feed'inin new_product_days ayarına göre değerlendirilir.
    if (view === "new") conds.push(sql`${p.createdAt} >= now() - make_interval(days => coalesce(nullif(${sf.newProductDays}, 0), ${DEFAULT_NEW_PRODUCT_DAYS}))`);
    // "restock" (Stoğa Gelenler): şu an stokta (>0), bir önceki okumada stok ≤ 0 idi ve dönüş son günlerde oldu.
    if (view === "restock") conds.push(restockCond());
  }
  // Tarih aralığı filtreleri (Kaldırılan Ürünler raporunda kullanılır; "to" gün sonu dâhil).
  if (f.removedFrom) conds.push(sql`${p.removedAt} >= ${f.removedFrom}::date`);
  if (f.removedTo) conds.push(sql`${p.removedAt} < (${f.removedTo}::date + 1)`);
  if (f.createdFrom) conds.push(sql`${p.createdAt} >= ${f.createdFrom}::date`);
  if (f.createdTo) conds.push(sql`${p.createdAt} < (${f.createdTo}::date + 1)`);
  if (search) conds.push(ilike(p.name, `%${search}%`));
  if (f.name) conds.push(ilike(p.name, `%${f.name}%`));
  if (f.brand) conds.push(eq(p.brand, f.brand));
  if (f.category) conds.push(ilike(p.category, `%${f.category}%`)); // serbest metin: kategori içinde ara (hiyerarşik/virgüllü değerlerde alt başlık yakalar)
  if (f.categoryPath) { const cp = categoryPathCond(p.category, f.categoryPath); if (cp) conds.push(cp); }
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
  // Tedarikçi fiyat değişimi (havuz): feed ürününün mevcut fiyatı (p.price) ile geçmişteki EN SON FARKLI fiyatı.
  if (f.priceChange) {
    const prevPrice = sql`(select h.price from feed_product_history h where h.product_id = ${p.id} and h.price is distinct from ${p.price} order by h.recorded_at desc limit 1)`;
    if (f.priceChange === "rise") conds.push(sql`${p.price} > ${prevPrice}`);
    else if (f.priceChange === "drop") conds.push(sql`${p.price} < ${prevPrice}`);
    else conds.push(sql`${prevPrice} is not null`); // "any" = fiyatı değişmiş
  }
  conds.push(...presetConds(f));
  const m = schema.masterStockCards;
  if (f.msc === "converted") conds.push(sql`${m.id} IS NOT NULL`);
  if (f.msc === "not") conds.push(sql`${m.id} IS NULL`);
  return conds;
}

/** Kategori ağacı (havuz / tek feed): süzgece uyan ürünlerin ham kategori metinleri + adetleri (kategori süzgeçleri hariç). */
export async function listPoolCategoryCounts(tenantId: string, view: ProductView, filters: PoolProductFilters, search?: string): Promise<CategoryCount[]> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts, sf = schema.supplierFeeds, m = schema.masterStockCards;
    const conds = poolConds(view, { ...filters, category: undefined, categoryPath: undefined }, search);
    conds.push(sql`coalesce(trim(${p.category}), '') <> ''`);
    const rows = await tx.select({ category: p.category, n: count() }).from(p)
      .leftJoin(sf, eq(sf.id, p.feedId)).leftJoin(m, eq(m.sourceFeedProductId, p.id))
      .where(and(...conds)).groupBy(p.category).orderBy(desc(count())).limit(CATEGORY_COUNT_LIMIT);
    return rows.map((r) => ({ category: r.category ?? "", count: Number(r.n) }));
  });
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
      createdAt: p.createdAt, removedAt: p.removedAt,
    } as const;
    const order = q.sort && q.sort.id in SORT_COLS
      ? (q.sort.desc ? desc(SORT_COLS[q.sort.id as keyof typeof SORT_COLS]) : asc(SORT_COLS[q.sort.id as keyof typeof SORT_COLS]))
      : viewOrder(q.view ?? "all");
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
    const feeds = await tx.select({ id: sf.id, name: sf.name, supplierId: sf.supplierId }).from(sf).orderBy(asc(sf.name));
    // Fiyat filtresi slider'ı için havuzdaki ham fiyat sınırları (price zaten numeric).
    const bounds = await tx.execute(sql`
      select coalesce(min(price),0) as lo, coalesce(max(price),0) as hi,
             coalesce(min(stock),0) as slo, coalesce(max(stock),0) as shi
      from feed_products where removed_at is null and price is not null
    `);
    const bRows = (bounds as unknown as { rows?: unknown[] }).rows ?? (bounds as unknown as unknown[]);
    const b = (bRows as Record<string, unknown>[])[0] ?? {};
    const clean = <T,>(rows: { v: T | null }[]) => rows.map((r) => r.v).filter((v): v is T => v != null && v !== "");
    return {
      brands: clean(brands), vats: clean(vats), currencies: clean(currencies), minOrders: clean(minOrders), stockUnits: clean(stockUnits),
      suppliers: suppliers as { id: string; name: string }[], feeds: feeds as { id: string; name: string; supplierId: string }[],
      priceBounds: { min: Math.floor(Number(b.lo ?? 0)), max: Math.ceil(Number(b.hi ?? 0)) },
      stockBounds: { min: Math.floor(Number(b.slo ?? 0)), max: Math.ceil(Number(b.shi ?? 0)) },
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
      .where(and(sql`${p.removedAt} IS NULL`, notConverted, sql`${p.createdAt} >= now() - make_interval(days => coalesce(nullif(${sf.newProductDays}, 0), ${DEFAULT_NEW_PRODUCT_DAYS}))`));
    // Stoğa Gelenler: şu an stokta, önceki okumada stok ≤ 0 idi, dönüş son günlerde.
    const [restock] = await tx.select({ v: count() }).from(p).leftJoin(m, eq(m.sourceFeedProductId, p.id))
      .where(and(sql`${p.removedAt} IS NULL`, notConverted, restockCond()));
    return { all: all.v, new: nw.v, removed: removed.v, restock: restock.v };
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

/** Elle kaynak bağlama: SKU/barkod/ad ile TÜM feed'lerde aktif ürün ara (feed adı + fiyatla). */
export interface FeedProductLinkHit { id: string; feedId: string; feedName: string | null; supplierName: string | null; sku: string | null; gtin: string | null; name: string; price: string | null; currency: string | null; linkedMscId: string | null; linkedMscName: string | null }
export async function searchFeedProductsForLink(tenantId: string, query: string, limit = 25, unlinkedOnly = false): Promise<FeedProductLinkHit[]> {
  const q = query.trim();
  if (!q) return [];
  return withTenant(tenantId, async (tx) => {
    const fp = schema.feedProducts, sf = schema.supplierFeeds, sup = schema.suppliers;
    const like = `%${q}%`;
    const rows = await tx.select({
      id: fp.id, feedId: fp.feedId, feedName: sf.name, supplierName: sup.name, sku: fp.sku, gtin: fp.gtin,
      name: fp.name, matchValue: fp.matchValue, price: fp.price, currency: fp.currency,
      linkedMscId: sql<string | null>`(select m.id from master_stock_cards m where m.source_feed_product_id = ${fp.id} limit 1)`,
      linkedMscName: sql<string | null>`(select m.name from master_stock_cards m where m.source_feed_product_id = ${fp.id} limit 1)`,
    }).from(fp).leftJoin(sf, eq(sf.id, fp.feedId)).leftJoin(sup, eq(sup.id, sf.supplierId))
      .where(and(sql`${fp.removedAt} is null and (${fp.sku} ilike ${like} or ${fp.gtin} ilike ${like} or ${fp.name} ilike ${like} or ${fp.matchValue} ilike ${like})`,
        unlinkedOnly ? sql`not exists (select 1 from master_stock_cards m where m.source_feed_product_id = ${fp.id})` : undefined))
      .limit(limit);
    return rows.map((r) => ({ id: r.id, feedId: r.feedId, feedName: r.feedName, supplierName: r.supplierName, sku: r.sku, gtin: r.gtin, name: r.name || r.matchValue || r.sku || "—", price: r.price, currency: r.currency, linkedMscId: r.linkedMscId, linkedMscName: r.linkedMscName }));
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

/** Tedarikçi bağlantı önerisi: kaynağı olmayan (manuel) karta, bir feed'de SKU ve/veya barkodu BİREBİR tutan,
 *  başka karta bağlı olmayan aktif ürün. Kart başına en iyi aday (SKU+barkod > stoklu > ucuz) + alternatif sayısı. */
export interface SupplierLinkSuggestion {
  mscId: string; mscName: string; mscSku: string | null; mscBarcode: string | null; mscImage: string | null;
  mscListPrice: string | null; mscCurrency: string | null; mscStock: number; publishedCount: number;
  fpId: string; fpName: string; fpSku: string | null; fpGtin: string | null; fpPrice: string | null; fpCurrency: string | null; fpStock: number | null;
  feedName: string | null; supplierName: string | null; match: "both" | "sku" | "barcode"; alternatives: number;
}
export async function listSupplierLinkSuggestions(tenantId: string, limit = 1000): Promise<SupplierLinkSuggestion[]> {
  return withTenant(tenantId, async (tx) => {
    const res = await tx.execute(sql`
      with man as (
        select m.id, m.name, m.sku, m.barcode, m.images->>0 image, m.list_price, m.cost_currency, m.stock,
          lower(btrim(coalesce(m.sku, ''))) k_sku, btrim(coalesce(m.barcode, '')) k_bc
        from master_stock_cards m
        where m.deleted_at is null and m.source_feed_product_id is null and m.feed_id is null and m.supplier_id is null
          and not exists (select 1 from supplier_products sp where sp.msc_id = m.id)
      ), fp as (
        select f.id, f.name, f.sku, f.gtin, f.price, f.currency, f.stock, f.feed_id, f.match_value,
          lower(btrim(coalesce(f.sku, ''))) k_sku, btrim(coalesce(f.gtin, '')) k_bc
        from feed_products f
        where f.removed_at is null and not exists (select 1 from master_stock_cards x where x.source_feed_product_id = f.id and x.deleted_at is null)
      ), pairs as (
        select man.id mid, fp.id fid from man join fp on man.k_sku <> '' and fp.k_sku = man.k_sku
        union
        select man.id, fp.id from man join fp on man.k_bc <> '' and fp.k_bc = man.k_bc
      ), ranked as (
        select p.mid, p.fid,
          (man.k_sku <> '' and fp.k_sku = man.k_sku) sku_hit, (man.k_bc <> '' and fp.k_bc = man.k_bc) bc_hit,
          count(*) over (partition by p.mid) n,
          row_number() over (partition by p.mid order by ((man.k_sku <> '' and fp.k_sku = man.k_sku) and (man.k_bc <> '' and fp.k_bc = man.k_bc)) desc,
            (coalesce(fp.stock, 0) > 0) desc, fp.price asc nulls last, fp.id) rn
        from pairs p join man on man.id = p.mid join fp on fp.id = p.fid
      )
      select r.mid, man.name m_name, man.sku m_sku, man.barcode m_bc, man.image m_img, man.list_price::text m_price, man.cost_currency m_cur, man.stock m_stock,
        (select count(*)::int from msc_publications pb join channels c on c.id = pb.channel_id where pb.msc_id = r.mid and pb.status = 'published' and c.status) m_pub,
        r.fid, coalesce(nullif(fp.name, ''), fp.match_value, fp.sku, '—') f_name, fp.sku f_sku, fp.gtin f_gtin, fp.price::text f_price, fp.currency f_cur, fp.stock f_stock,
        sf.name feed_name, s.name supplier_name, r.sku_hit, r.bc_hit, r.n
      from ranked r join man on man.id = r.mid join fp on fp.id = r.fid
        left join supplier_feeds sf on sf.id = fp.feed_id left join suppliers s on s.id = sf.supplier_id
      where r.rn = 1 order by m_pub desc, man.name limit ${limit}`);
    const rows = ((res as { rows?: Record<string, unknown>[] }).rows ?? (res as unknown as Record<string, unknown>[]));
    return rows.map((r) => ({
      mscId: String(r.mid), mscName: String(r.m_name ?? "—"), mscSku: (r.m_sku as string) || null, mscBarcode: (r.m_bc as string) || null,
      mscImage: (r.m_img as string) || null, mscListPrice: (r.m_price as string) ?? null, mscCurrency: (r.m_cur as string) ?? null,
      mscStock: Number(r.m_stock ?? 0), publishedCount: Number(r.m_pub ?? 0),
      fpId: String(r.fid), fpName: String(r.f_name), fpSku: (r.f_sku as string) || null, fpGtin: (r.f_gtin as string) || null,
      fpPrice: (r.f_price as string) ?? null, fpCurrency: (r.f_cur as string) ?? null, fpStock: r.f_stock == null ? null : Number(r.f_stock),
      feedName: (r.feed_name as string) ?? null, supplierName: (r.supplier_name as string) ?? null,
      match: r.sku_hit && r.bc_hit ? "both" as const : r.sku_hit ? "sku" as const : "barcode" as const, alternatives: Math.max(0, Number(r.n ?? 1) - 1),
    }));
  });
}
