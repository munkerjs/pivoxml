// Pazaryeri mağaza aynası (0201): satıcının Trendyol/Hepsiburada'daki TÜM ürünleri + panel bağlantı durumu.
// Yazım: worker/panel tazelemesi (claim → upsert sayfa sayfa → finish). Okuma: pazaryeri detay sayfası.
import { sql } from "drizzle-orm";
import { getDb, withTenant } from "./client";

/* eslint-disable @typescript-eslint/no-explicit-any */

export type MpStoreStatus = "on_sale" | "off_sale" | "out_of_stock" | "archived" | "locked" | "blacklisted" | "rejected" | "pending";

export interface MpStoreProductInput {
  barcode: string; title: string; stockCode: string | null; brand: string | null; category: string | null;
  image: string | null; productUrl: string | null; salePrice: number | null; listPrice: number | null;
  quantity: number; vatRate: number | null; commission: number | null;
  status: MpStoreStatus; statusReason: string | null; contentId: string | null; modifiedAt: Date | null;
}

export interface MpStoreSyncState { runningSince: string | null; syncedAt: string | null; total: number; error: string | null; errorAt: string | null }

/** Panel bağlantısı: linked = bu kanalda yayın kaydı var; pool = kayıt yok ama panelde aynı barkodlu kart var; none = panelde yok. */
export type MpStoreLink = "linked" | "pool" | "none";

export interface MpStoreRow extends Omit<MpStoreProductInput, "modifiedAt"> {
  modifiedAt: string | null; syncedAt: string;
  link: MpStoreLink; mscId: string | null; mscName: string | null; pubStatus: string | null;
  panelPrice: number | null; panelStock: number | null; lastError: string | null;
}

export interface MpStoreFilter {
  status?: MpStoreStatus | "problem"; link?: MpStoreLink | "unlinked"; brand?: string; category?: string;
  minPrice?: number; maxPrice?: number; minStock?: number; maxStock?: number;
}

export interface MpStoreSummary {
  total: number; byStatus: Partial<Record<MpStoreStatus, number>>; problem: number;
  linked: number; pool: number; none: number;
}

const STALE_RUN_MS = 15 * 60_000;

/** Tazeleme hakkını alır (aynı kanalda aynı anda tek tazeleme; 15 dk'dan eski "çalışıyor" kaydı bayat sayılır). */
export async function claimMpStoreSync(tenantId: string, channelId: string): Promise<Date | null> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`
      INSERT INTO mp_store_sync (channel_id, tenant_id, running_since, updated_at) VALUES (${channelId}::uuid, ${tenantId}::uuid, now(), now())
      ON CONFLICT (channel_id) DO UPDATE SET running_since = now(), updated_at = now()
        WHERE mp_store_sync.running_since IS NULL OR mp_store_sync.running_since < now() - (${STALE_RUN_MS} || ' milliseconds')::interval
      RETURNING running_since`)) as any[];
    return rows[0]?.running_since ? new Date(rows[0].running_since) : null;
  });
}

export async function upsertMpStoreProducts(tenantId: string, channelId: string, items: MpStoreProductInput[]): Promise<void> {
  // Aynı barkod bir sayfada iki kez gelebilir (varyant) → son kayıt kazanır (ON CONFLICT aynı komutta iki kez güncelleyemez).
  const uniq = [...new Map(items.filter((x) => x.barcode).map((x) => [x.barcode, x])).values()];
  if (!uniq.length) return;
  await withTenant(tenantId, async (tx) => {
    for (let i = 0; i < uniq.length; i += 200) {
      const part = uniq.slice(i, i + 200);
      const values = sql.join(part.map((p) => sql`(${tenantId}::uuid, ${channelId}::uuid, ${p.barcode}, ${p.title}, ${p.stockCode}, ${p.brand}, ${p.category},
        ${p.image}, ${p.productUrl}, ${p.salePrice}, ${p.listPrice}, ${Math.max(0, Math.trunc(p.quantity || 0))}, ${p.vatRate}, ${p.commission},
        ${p.status}, ${p.statusReason}, ${p.contentId}, ${p.modifiedAt ? p.modifiedAt.toISOString() : null}::timestamptz, now())`), sql`, `);
      await tx.execute(sql`
        INSERT INTO mp_store_products (tenant_id, channel_id, barcode, title, stock_code, brand, category, image, product_url, sale_price, list_price,
          quantity, vat_rate, commission, status, status_reason, content_id, modified_at, synced_at)
        VALUES ${values}
        ON CONFLICT (channel_id, barcode) DO UPDATE SET title = EXCLUDED.title, stock_code = EXCLUDED.stock_code, brand = EXCLUDED.brand,
          category = EXCLUDED.category, image = EXCLUDED.image, product_url = EXCLUDED.product_url, sale_price = EXCLUDED.sale_price,
          list_price = EXCLUDED.list_price, quantity = EXCLUDED.quantity, vat_rate = EXCLUDED.vat_rate, commission = EXCLUDED.commission,
          status = EXCLUDED.status, status_reason = EXCLUDED.status_reason, content_id = EXCLUDED.content_id, modified_at = EXCLUDED.modified_at,
          synced_at = now()`);
    }
  });
}

/** Tazelemeyi bitirir. Başarılıysa bu turda görülmeyen ürünler silinir — ama tur şüpheliyse (0 ürün ya da öncekinin
 *  yarısından az) SİLME yapılmaz (pazaryeri boş/eksik yanıt verebilir; ayna sessizce boşalmasın). */
export async function finishMpStoreSync(tenantId: string, channelId: string, startedAt: Date, r: { ok: true; seen: number } | { ok: false; error: string }): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    if (!r.ok) {
      await tx.execute(sql`UPDATE mp_store_sync SET running_since = NULL, error = ${r.error.slice(0, 500)}, error_at = now(), updated_at = now() WHERE channel_id = ${channelId}::uuid`);
      return;
    }
    const prev = (await tx.execute(sql`SELECT total FROM mp_store_sync WHERE channel_id = ${channelId}::uuid`)) as any[];
    const prevTotal = Number(prev[0]?.total ?? 0);
    const safe = r.seen > 0 && (prevTotal === 0 || r.seen >= prevTotal * 0.5);
    if (safe) await tx.execute(sql`DELETE FROM mp_store_products WHERE channel_id = ${channelId}::uuid AND synced_at < ${startedAt.toISOString()}::timestamptz`);
    const cnt = (await tx.execute(sql`SELECT count(*)::int AS n FROM mp_store_products WHERE channel_id = ${channelId}::uuid`)) as any[];
    await tx.execute(sql`UPDATE mp_store_sync SET running_since = NULL, synced_at = now(), total = ${Number(cnt[0]?.n ?? 0)},
      error = ${safe ? null : "Pazaryeri beklenenden az ürün döndürdü; eski kayıtlar korundu."}, error_at = ${safe ? null : sql`now()`}, updated_at = now()
      WHERE channel_id = ${channelId}::uuid`);
  });
}

export async function getMpStoreSync(tenantId: string, channelId: string): Promise<MpStoreSyncState | null> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`SELECT running_since, synced_at, total, error, error_at FROM mp_store_sync WHERE channel_id = ${channelId}::uuid`)) as any[];
    const r = rows[0];
    if (!r) return null;
    const iso = (v: any) => (v ? new Date(v).toISOString() : null);
    return { runningSince: iso(r.running_since), syncedAt: iso(r.synced_at), total: Number(r.total ?? 0), error: r.error ?? null, errorAt: iso(r.error_at) };
  });
}

/** Worker: tazelenmesi gereken pazaryeri kanalları (RLS-bypass; yalnız id döner). */
export async function listDueMpStoreChannels(maxAgeMs: number): Promise<{ tenantId: string; channelId: string }[]> {
  const rows = (await getDb().execute(sql`
    SELECT c.tenant_id, c.id FROM channels c
    LEFT JOIN mp_store_sync s ON s.channel_id = c.id
    WHERE c.type IN ('trendyol', 'hepsiburada') AND c.status = true
      AND (s.channel_id IS NULL OR (s.running_since IS NULL OR s.running_since < now() - interval '15 minutes')
        AND (s.synced_at IS NULL OR s.synced_at < now() - (${maxAgeMs} || ' milliseconds')::interval)
        AND (s.error_at IS NULL OR s.error_at < now() - interval '30 minutes'))`)) as any[];
  return rows.map((r) => ({ tenantId: String(r.tenant_id), channelId: String(r.id) }));
}

// ————————————————————————————————— Okuma —————————————————————————————————

const PROBLEM: MpStoreStatus[] = ["locked", "blacklisted", "rejected"];

/** Ayna + panel bağlantısı (CTE): yayın kaydı (silinmemiş kart) ya da aynı barkodlu kart. */
const base = (tenantId: string, channelId: string) => sql`
  WITH pubs AS (
    SELECT DISTINCT ON (p.external_sku) p.external_sku, p.msc_id, p.status::text AS pub_status, m.name AS msc_name,
      p.last_synced_price, p.last_synced_stock,
      (SELECT CASE WHEN l.action = 'error' THEN l.note END FROM channel_sync_logs l
        WHERE l.channel_id = p.channel_id AND l.msc_id = p.msc_id AND l.action IN ('price-stock', 'error', 'publish') AND l.created_at > now() - interval '7 days'
        ORDER BY l.created_at DESC LIMIT 1) AS last_error
    FROM msc_publications p JOIN master_stock_cards m ON m.id = p.msc_id AND m.deleted_at IS NULL
    WHERE p.channel_id = ${channelId}::uuid AND p.external_sku IS NOT NULL
    ORDER BY p.external_sku, (p.status = 'published') DESC, p.updated_at DESC
  ), x AS (
    SELECT s.*, pb.msc_id AS pub_msc, pb.msc_name, pb.pub_status, pb.last_synced_price, pb.last_synced_stock, pb.last_error,
      CASE WHEN pb.msc_id IS NULL THEN (SELECT m.id FROM master_stock_cards m WHERE m.tenant_id = ${tenantId}::uuid AND m.deleted_at IS NULL AND (m.barcode = s.barcode OR m.sku = s.barcode) ORDER BY (m.barcode = s.barcode) DESC LIMIT 1) END AS pool_msc
    FROM mp_store_products s LEFT JOIN pubs pb ON pb.external_sku = s.barcode
    WHERE s.channel_id = ${channelId}::uuid
  )`;

function where(f: MpStoreFilter, search?: string) {
  const c: ReturnType<typeof sql>[] = [sql`true`];
  if (f.status === "problem") c.push(sql`x.status IN ('locked', 'blacklisted', 'rejected')`);
  else if (f.status) c.push(sql`x.status = ${f.status}`);
  if (f.link === "linked") c.push(sql`x.pub_msc IS NOT NULL`);
  else if (f.link === "pool") c.push(sql`x.pub_msc IS NULL AND x.pool_msc IS NOT NULL`);
  else if (f.link === "none") c.push(sql`x.pub_msc IS NULL AND x.pool_msc IS NULL`);
  else if (f.link === "unlinked") c.push(sql`x.pub_msc IS NULL`);
  if (f.brand) c.push(sql`x.brand = ${f.brand}`);
  if (f.category) c.push(sql`x.category = ${f.category}`);
  if (f.minPrice != null) c.push(sql`x.sale_price >= ${f.minPrice}`);
  if (f.maxPrice != null) c.push(sql`x.sale_price <= ${f.maxPrice}`);
  if (f.minStock != null) c.push(sql`x.quantity >= ${f.minStock}`);
  if (f.maxStock != null) c.push(sql`x.quantity <= ${f.maxStock}`);
  const q = search?.trim();
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    c.push(sql`(x.title ILIKE ${like} OR x.barcode ILIKE ${like} OR x.stock_code ILIKE ${like} OR x.brand ILIKE ${like} OR x.msc_name ILIKE ${like})`);
  }
  return sql.join(c, sql` AND `);
}

const SORTS: Record<string, string> = {
  title: "x.title", price: "x.sale_price", stock: "x.quantity", modified: "x.modified_at", commission: "x.commission", brand: "x.brand",
};

export async function listMpStoreGrid(tenantId: string, channelId: string, q: {
  pageIndex: number; pageSize: number; search?: string; sort?: { id: string; desc: boolean }; filter: MpStoreFilter;
}): Promise<{ rows: MpStoreRow[]; total: number }> {
  const col = SORTS[q.sort?.id ?? ""] ?? "x.modified_at";
  const dir = q.sort ? (q.sort.desc ? "DESC" : "ASC") : "DESC";
  const size = Math.min(Math.max(q.pageSize, 1), 200);
  return withTenant(tenantId, async (tx) => {
    const w = where(q.filter, q.search);
    const rows = (await tx.execute(sql`${base(tenantId, channelId)}
      SELECT x.*, count(*) OVER () AS total_count FROM x WHERE ${w}
      ORDER BY ${sql.raw(col)} ${sql.raw(dir)} NULLS LAST, x.barcode
      LIMIT ${size} OFFSET ${Math.max(0, q.pageIndex) * size}`)) as any[];
    const n = (v: any) => (v == null ? null : Number(v));
    return {
      total: Number(rows[0]?.total_count ?? 0),
      rows: rows.map((r) => ({
        barcode: r.barcode, title: r.title, stockCode: r.stock_code, brand: r.brand, category: r.category, image: r.image, productUrl: r.product_url,
        salePrice: n(r.sale_price), listPrice: n(r.list_price), quantity: Number(r.quantity ?? 0), vatRate: n(r.vat_rate), commission: n(r.commission),
        status: r.status, statusReason: r.status_reason, contentId: r.content_id,
        modifiedAt: r.modified_at ? new Date(r.modified_at).toISOString() : null, syncedAt: new Date(r.synced_at).toISOString(),
        link: r.pub_msc ? "linked" : r.pool_msc ? "pool" : "none", mscId: r.pub_msc ?? r.pool_msc ?? null, mscName: r.msc_name ?? null,
        pubStatus: r.pub_status ?? null, panelPrice: n(r.last_synced_price), panelStock: n(r.last_synced_stock), lastError: r.last_error ?? null,
      })),
    };
  });
}

export async function getMpStoreSummary(tenantId: string, channelId: string): Promise<MpStoreSummary & { brands: string[]; categories: string[] }> {
  return withTenant(tenantId, async (tx) => {
    const sums = (await tx.execute(sql`${base(tenantId, channelId)}
      SELECT count(*)::int AS total,
        count(*) FILTER (WHERE x.pub_msc IS NOT NULL)::int AS linked,
        count(*) FILTER (WHERE x.pub_msc IS NULL AND x.pool_msc IS NOT NULL)::int AS pool,
        array_agg(DISTINCT x.brand) FILTER (WHERE x.brand IS NOT NULL AND x.brand <> '') AS brands,
        array_agg(DISTINCT x.category) FILTER (WHERE x.category IS NOT NULL AND x.category <> '') AS categories
      FROM x`)) as any[];
    const st = (await tx.execute(sql`SELECT status, count(*)::int AS n FROM mp_store_products WHERE channel_id = ${channelId}::uuid GROUP BY status`)) as any[];
    const s = sums[0] ?? {};
    const byStatus = Object.fromEntries(st.map((r) => [r.status, Number(r.n)])) as Partial<Record<MpStoreStatus, number>>;
    const total = Number(s.total ?? 0), linked = Number(s.linked ?? 0), pool = Number(s.pool ?? 0);
    return {
      total, byStatus, problem: PROBLEM.reduce((a, k) => a + (byStatus[k] ?? 0), 0),
      linked, pool, none: total - linked - pool,
      brands: ((s.brands ?? []) as string[]).sort((a, b) => a.localeCompare(b, "tr")),
      categories: ((s.categories ?? []) as string[]).sort((a, b) => a.localeCompare(b, "tr")),
    };
  });
}
