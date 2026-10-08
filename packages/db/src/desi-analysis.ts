// Desi Analizi veri erişimi. Tahminler ve hesaplanmış satırlar karttan AYRI tutulur; karta yalnız kullanıcı
// "Ölçüleri karta yaz" deyince geçer. Tüm erişim withTenant (RLS).
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import { markPublicationsPendingSync } from "./msc-publications";

export interface DesiAnalysisSettings {
  channelId?: string | null;
  carrierId?: string | null;
  threshold?: number;
  customerFee?: number;
  lowProfit?: number;
  bulkyKeywords?: string[];
  useAi?: boolean;
}
export type DesiStatus = "loss" | "low" | "profit" | "unknown";
const rowsOf = (r: unknown) => ((r as { rows?: unknown[] }).rows ?? (r as unknown[])) as Record<string, unknown>[];

export async function getDesiSettings(tenantId: string): Promise<DesiAnalysisSettings> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select({ s: schema.desiAnalysisSettings.settings }).from(schema.desiAnalysisSettings).limit(1);
    return (r?.s ?? {}) as DesiAnalysisSettings;
  });
}
export async function saveDesiSettings(tenantId: string, settings: DesiAnalysisSettings): Promise<void> {
  await withTenant(tenantId, (tx) => tx.insert(schema.desiAnalysisSettings).values({ tenantId, settings, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.desiAnalysisSettings.tenantId, set: { settings, updatedAt: new Date() } }));
}

/** Kanalda yayında (sitede ürünü olan) kartlar — id sıralı sayfa (keyset). Son gönderilen fiyat dahil. */
export async function listDesiCandidatesPage(tenantId: string, channelId: string, afterId: string | null, limit: number): Promise<{ mscId: string; lastSyncedPrice: string | null }[]> {
  return withTenant(tenantId, async (tx) => rowsOf(await tx.execute(sql`
    select p.msc_id, p.last_synced_price from msc_publications p join master_stock_cards m on m.id=p.msc_id
    where p.channel_id=${channelId}::uuid and p.status='published' and p.woo_product_id is not null and m.deleted_at is null
      ${afterId ? sql`and p.msc_id > ${afterId}::uuid` : sql``}
    order by p.msc_id limit ${limit}`)).map((r) => ({ mscId: String(r.msc_id), lastSyncedPrice: r.last_synced_price == null ? null : String(r.last_synced_price) })));
}
export async function countDesiCandidates(tenantId: string, channelId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => Number(rowsOf(await tx.execute(sql`select count(*)::int n from msc_publications p join master_stock_cards m on m.id=p.msc_id
    where p.channel_id=${channelId}::uuid and p.status='published' and p.woo_product_id is not null and m.deleted_at is null`))[0]?.n ?? 0));
}

export interface DesiEstimateRow { mscId: string; en: number | null; boy: number | null; yukseklik: number | null; weight: number | null; source: "ai" | "manual"; confidence: number | null; basisHash: string | null }
const n = (v: unknown) => (v == null || v === "" ? null : Number(v));
export async function getDesiEstimates(tenantId: string, mscIds: string[]): Promise<Map<string, DesiEstimateRow>> {
  if (!mscIds.length) return new Map();
  return withTenant(tenantId, async (tx) => {
    const e = schema.mscDesiEstimates;
    const rows = await tx.select().from(e).where(inArray(e.mscId, mscIds));
    return new Map(rows.map((r) => [r.mscId, { mscId: r.mscId, en: n(r.en), boy: n(r.boy), yukseklik: n(r.yukseklik), weight: n(r.weight), source: r.source as "ai" | "manual", confidence: n(r.confidence), basisHash: r.basisHash }]));
  });
}
/** Elle girilen tahmini AI üzerine yazmaz: AI kaydı yalnız elle kayıt yoksa yazılır. */
export async function upsertDesiEstimates(tenantId: string, rows: DesiEstimateRow[]): Promise<void> {
  if (!rows.length) return;
  const e = schema.mscDesiEstimates;
  const str = (v: number | null) => (v == null ? null : String(v));
  await withTenant(tenantId, async (tx) => {
    for (const r of rows) {
      const values = { mscId: r.mscId, tenantId, en: str(r.en), boy: str(r.boy), yukseklik: str(r.yukseklik), weight: str(r.weight), source: r.source, confidence: str(r.confidence), basisHash: r.basisHash, updatedAt: new Date() };
      await tx.insert(e).values(values).onConflictDoUpdate({
        target: e.mscId,
        set: { en: values.en, boy: values.boy, yukseklik: values.yukseklik, weight: values.weight, source: values.source, confidence: values.confidence, basisHash: values.basisHash, updatedAt: values.updatedAt },
        where: r.source === "manual" ? undefined : sql`${e.source} <> 'manual'`,
      });
    }
  });
}

export interface DesiRowInput {
  mscId: string; en: number | null; boy: number | null; yukseklik: number | null; weight: number | null; desi: number | null; desiSource: string;
  shippingCost: number | null; shippingToUs: number | null; salePrice: number | null; saleExVat: number | null; netCost: number | null; netProfit: number | null; status: DesiStatus;
}
export async function upsertDesiRows(tenantId: string, channelId: string, rows: DesiRowInput[]): Promise<void> {
  if (!rows.length) return;
  const t = schema.desiAnalysisRows;
  const str = (v: number | null) => (v == null ? null : String(v));
  const now = new Date();
  const values = rows.map((r) => ({ tenantId, channelId, mscId: r.mscId, en: str(r.en), boy: str(r.boy), yukseklik: str(r.yukseklik), weight: str(r.weight), desi: str(r.desi), desiSource: r.desiSource,
    shippingCost: str(r.shippingCost), shippingToUs: str(r.shippingToUs), salePrice: str(r.salePrice), saleExVat: str(r.saleExVat), netCost: str(r.netCost), netProfit: str(r.netProfit), status: r.status, computedAt: now }));
  await withTenant(tenantId, (tx) => tx.insert(t).values(values).onConflictDoUpdate({
    target: [t.channelId, t.mscId],
    set: { en: sql`excluded.en`, boy: sql`excluded.boy`, yukseklik: sql`excluded.yukseklik`, weight: sql`excluded.weight`, desi: sql`excluded.desi`, desiSource: sql`excluded.desi_source`,
      shippingCost: sql`excluded.shipping_cost`, shippingToUs: sql`excluded.shipping_to_us`, salePrice: sql`excluded.sale_price`, saleExVat: sql`excluded.sale_ex_vat`,
      netCost: sql`excluded.net_cost`, netProfit: sql`excluded.net_profit`, status: sql`excluded.status`, computedAt: sql`excluded.computed_at` },
  }));
}
/** Bu turda hesaplanmayan (artık yayında olmayan) satırları temizler. */
export async function pruneDesiRows(tenantId: string, channelId: string, before: Date): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const t = schema.desiAnalysisRows;
    const r = await tx.delete(t).where(and(eq(t.channelId, channelId), sql`${t.computedAt} < ${before.toISOString()}::timestamptz`)).returning({ id: t.mscId });
    return r.length;
  });
}

export interface DesiGridRow {
  mscId: string; name: string; sku: string | null; category: string | null; image: string | null; vatRate: string | null;
  en: string | null; boy: string | null; yukseklik: string | null; weight: string | null; desi: string | null; desiSource: string;
  shippingCost: string | null; shippingToUs: string | null; salePrice: string | null; saleExVat: string | null; netCost: string | null; netProfit: string | null; status: DesiStatus; computedAt: Date;
}
export interface DesiGridQuery { pageIndex: number; pageSize: number; search?: string; status?: DesiStatus; source?: string; sort?: { id: string; desc: boolean } }
const SORTS: Record<string, string> = { name: "m.name", desi: "r.desi", shippingToUs: "r.shipping_to_us", salePrice: "r.sale_price", netCost: "r.net_cost", netProfit: "r.net_profit", category: "m.category" };
function gridWhere(tenantId: string, channelId: string, q: Pick<DesiGridQuery, "search" | "status" | "source">): SQL {
  const c: SQL[] = [sql`r.tenant_id=${tenantId}::uuid`, sql`r.channel_id=${channelId}::uuid`];
  if (q.status) c.push(sql`r.status=${q.status}`);
  if (q.source) c.push(sql`r.desi_source=${q.source}`);
  if (q.search?.trim()) { const v = `%${q.search.trim().replace(/[\\%_]/g, "\\$&")}%`; c.push(sql`(m.name ilike ${v} or m.sku ilike ${v} or m.category ilike ${v})`); }
  return sql.join(c, sql` and `);
}
const GRID_COLS = sql`r.msc_id, m.name, m.sku, m.category, m.images->>0 as image, m.vat_rate, r.en, r.boy, r.yukseklik, r.weight, r.desi, r.desi_source, r.shipping_cost, r.shipping_to_us, r.sale_price, r.sale_ex_vat, r.net_cost, r.net_profit, r.status, r.computed_at`;
const mapGrid = (r: Record<string, unknown>): DesiGridRow => ({
  mscId: String(r.msc_id), name: String(r.name ?? ""), sku: (r.sku as string) ?? null, category: (r.category as string) ?? null, image: (r.image as string) ?? null, vatRate: r.vat_rate == null ? null : String(r.vat_rate),
  en: r.en == null ? null : String(r.en), boy: r.boy == null ? null : String(r.boy), yukseklik: r.yukseklik == null ? null : String(r.yukseklik), weight: r.weight == null ? null : String(r.weight),
  desi: r.desi == null ? null : String(r.desi), desiSource: String(r.desi_source), shippingCost: r.shipping_cost == null ? null : String(r.shipping_cost), shippingToUs: r.shipping_to_us == null ? null : String(r.shipping_to_us),
  salePrice: r.sale_price == null ? null : String(r.sale_price), saleExVat: r.sale_ex_vat == null ? null : String(r.sale_ex_vat), netCost: r.net_cost == null ? null : String(r.net_cost),
  netProfit: r.net_profit == null ? null : String(r.net_profit), status: r.status as DesiStatus, computedAt: new Date(String(r.computed_at)),
});
export async function listDesiRowsPage(tenantId: string, channelId: string, q: DesiGridQuery): Promise<{ rows: DesiGridRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const where = gridWhere(tenantId, channelId, q);
    const col = q.sort && SORTS[q.sort.id] ? sql.raw(SORTS[q.sort.id]) : sql.raw("r.net_profit");
    const dir = q.sort ? (q.sort.desc ? sql`desc nulls last` : sql`asc nulls last`) : sql`asc nulls last`;
    const total = Number(rowsOf(await tx.execute(sql`select count(*)::int n from desi_analysis_rows r join master_stock_cards m on m.id=r.msc_id where ${where}`))[0]?.n ?? 0);
    const rows = rowsOf(await tx.execute(sql`select ${GRID_COLS} from desi_analysis_rows r join master_stock_cards m on m.id=r.msc_id where ${where}
      order by ${col} ${dir}, r.msc_id limit ${Math.min(Math.max(q.pageSize, 1), 200)} offset ${Math.max(q.pageIndex, 0) * Math.min(Math.max(q.pageSize, 1), 200)}`));
    return { rows: rows.map(mapGrid), total };
  });
}
/** Excel için filtreli tüm satırlar (en fazla 30.000). */
export async function listDesiRowsForExport(tenantId: string, channelId: string, q: Pick<DesiGridQuery, "search" | "status" | "source">): Promise<DesiGridRow[]> {
  return withTenant(tenantId, async (tx) => rowsOf(await tx.execute(sql`select ${GRID_COLS} from desi_analysis_rows r join master_stock_cards m on m.id=r.msc_id
    where ${gridWhere(tenantId, channelId, q)} order by r.net_profit asc nulls last, r.msc_id limit 30000`)).map(mapGrid));
}
export interface DesiSummary { total: number; loss: number; low: number; profit: number; unknown: number; lossSum: number; bySource: Record<string, number>; computedAt: Date | null }
export async function desiSummary(tenantId: string, channelId: string): Promise<DesiSummary> {
  return withTenant(tenantId, async (tx) => {
    const r = rowsOf(await tx.execute(sql`select count(*)::int total,
      count(*) filter (where status='loss')::int loss, count(*) filter (where status='low')::int low,
      count(*) filter (where status='profit')::int profit, count(*) filter (where status='unknown')::int unknown,
      coalesce(sum(net_profit) filter (where status='loss'),0)::float8 loss_sum, max(computed_at) computed_at
      from desi_analysis_rows where tenant_id=${tenantId}::uuid and channel_id=${channelId}::uuid`))[0] ?? {};
    const src = rowsOf(await tx.execute(sql`select desi_source, count(*)::int n from desi_analysis_rows where tenant_id=${tenantId}::uuid and channel_id=${channelId}::uuid group by desi_source`));
    return { total: Number(r.total ?? 0), loss: Number(r.loss ?? 0), low: Number(r.low ?? 0), profit: Number(r.profit ?? 0), unknown: Number(r.unknown ?? 0),
      lossSum: Number(r.loss_sum ?? 0), bySource: Object.fromEntries(src.map((x) => [String(x.desi_source), Number(x.n)])), computedAt: r.computed_at ? new Date(String(r.computed_at)) : null };
  });
}

/** Tahmini ölçüleri karta yazar (en/boy/yükseklik; kartta ağırlık boşsa ağırlık da). */
export async function writeDesiDimsToCards(tenantId: string, items: { mscId: string; en: number; boy: number; yukseklik: number; weight: number | null }[]): Promise<number> {
  if (!items.length) return 0;
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards;
    let n = 0;
    for (const it of items) {
      const r = await tx.update(m).set({ en: String(it.en), boy: String(it.boy), yukseklik: String(it.yukseklik),
        weight: it.weight == null ? undefined : sql`coalesce(nullif(${m.weight}, 0), ${String(it.weight)}::numeric)`, updatedAt: new Date() })
        .where(and(eq(m.id, it.mscId), sql`${m.deletedAt} is null`)).returning({ id: m.id });
      n += r.length;
    }
    return n;
  });
}
/** "Kargo farkını fiyata ekle": kartın Ek Kargo Ücreti'ne (KDV hariç, fiyata dahil edilir) ekler + senkron kuyruğu. */
export async function addExtraShipping(tenantId: string, items: { mscId: string; add: number }[]): Promise<number> {
  const valid = items.filter((i) => Number.isFinite(i.add) && i.add > 0 && i.add < 100000);
  if (!valid.length) return 0;
  const updated = await withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards;
    let n = 0;
    for (const it of valid) {
      const r = await tx.update(m).set({ extraShipping: sql`round(coalesce(${m.extraShipping}, 0) + ${it.add}::numeric, 2)`, updatedAt: new Date() })
        .where(and(eq(m.id, it.mscId), sql`${m.deletedAt} is null`)).returning({ id: m.id });
      n += r.length;
    }
    return n;
  });
  await markPublicationsPendingSync(tenantId, valid.map((i) => i.mscId));
  return updated;
}

/** "Eşleşen tümünü seç" için filtreye uyan tüm kart id'leri (en fazla 30.000). */
export async function listDesiRowIds(tenantId: string, channelId: string, q: Pick<DesiGridQuery, "search" | "status" | "source">): Promise<string[]> {
  return withTenant(tenantId, async (tx) => rowsOf(await tx.execute(sql`select r.msc_id from desi_analysis_rows r join master_stock_cards m on m.id=r.msc_id
    where ${gridWhere(tenantId, channelId, q)} order by r.msc_id limit 30000`)).map((r) => String(r.msc_id)));
}
/** Seçili kartların hesaplanmış satırları (toplu aksiyonlar için). */
export async function listDesiRowsByIds(tenantId: string, channelId: string, mscIds: string[]): Promise<DesiGridRow[]> {
  if (!mscIds.length) return [];
  return withTenant(tenantId, async (tx) => rowsOf(await tx.execute(sql`select ${GRID_COLS} from desi_analysis_rows r join master_stock_cards m on m.id=r.msc_id
    where r.tenant_id=${tenantId}::uuid and r.channel_id=${channelId}::uuid and r.msc_id in (${sql.join(mscIds.slice(0, 30000).map((id) => sql`${id}::uuid`), sql`, `)})`)).map(mapGrid));
}
