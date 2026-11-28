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

/** Eşleştirme önerisinin dayanağı: barkod = kart barkodu; sku = barkod/stok kodu kart SKU'su ya da barkoduyla aynı; name = ad benzerliği. */
export type MpMatchKind = "barcode" | "sku" | "name";

export interface MpStoreRow extends Omit<MpStoreProductInput, "modifiedAt"> {
  modifiedAt: string | null; syncedAt: string;
  link: MpStoreLink; mscId: string | null; mscName: string | null; pubStatus: string | null;
  panelPrice: number | null; panelStock: number | null; lastError: string | null;
  /** Bağlı değilse önerilen kart (barkod/SKU eşleşmesi ya da ad benzerliği). */
  suggestion: { mscId: string; name: string; sku: string | null; barcode: string | null; kind: MpMatchKind; score: number | null; published: boolean } | null;
  buyboxOrder: number | null; buyboxPrice: number | null; buyboxSecond: number | null; buyboxMulti: boolean | null; buyboxAt: string | null;
  /** 0204: buybox otomatik fiyatı (KDV dahil) + son kararın açıklaması. */
  autoPrice: number | null; autoNote: string | null;
}

export type MpBuyboxFilter = "won" | "lost" | "single" | "unknown";

export interface MpStoreBuyboxInput { barcode: string; order: number | null; price: number | null; second: number | null; multi: boolean | null }

export interface MpStoreFilter {
  status?: MpStoreStatus | "problem"; link?: MpStoreLink | "unlinked"; brand?: string; category?: string;
  minPrice?: number; maxPrice?: number; minStock?: number; maxStock?: number; buybox?: MpBuyboxFilter;
}

export interface MpStoreSummary {
  total: number; byStatus: Partial<Record<MpStoreStatus, number>>; problem: number;
  linked: number; pool: number; none: number;
  /** Buybox: bizde (sıra 1, rakip var) / rakipte / tek satıcı. */
  buyboxWon: number; buyboxLost: number; buyboxSingle: number;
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

/** Buybox sonuçlarını yazar (yalnız gelen barkodlar). */
export async function setMpStoreBuybox(tenantId: string, channelId: string, rows: MpStoreBuyboxInput[]): Promise<void> {
  if (!rows.length) return;
  await withTenant(tenantId, async (tx) => {
    for (let i = 0; i < rows.length; i += 200) {
      const vals = sql.join(rows.slice(i, i + 200).map((r) => sql`(${r.barcode}, ${r.order}::int, ${r.price}::numeric, ${r.second}::numeric, ${r.multi}::boolean)`), sql`, `);
      await tx.execute(sql`UPDATE mp_store_products s SET buybox_order = v.o, buybox_price = v.p, buybox_second = v.s2, buybox_multi = v.m, buybox_at = now()
        FROM (VALUES ${vals}) AS v(b, o, p, s2, m) WHERE s.channel_id = ${channelId}::uuid AND s.barcode = v.b`);
    }
  });
}

/** Worker: gönderimi zamanlanmış pazaryeri kanalları (RLS-bypass). */
export async function listMpScheduledChannels(): Promise<{ tenantId: string; channelId: string; schedule: { mode: string; everyHours?: number; times?: string[] }; lastRun: string | null }[]> {
  const rows = (await getDb().execute(sql`
    SELECT tenant_id, id, settings->'mpSchedule' AS sch, settings->>'mpScheduleLastRun' AS last_run FROM channels
    WHERE type IN ('trendyol', 'hepsiburada', 'n11') AND status = true AND settings->'mpSchedule'->>'mode' IN ('interval', 'times')`)) as any[];
  return rows.map((r) => ({ tenantId: String(r.tenant_id), channelId: String(r.id), schedule: r.sch ?? { mode: "instant" }, lastRun: r.last_run ?? null }));
}

// ————————————————————————————————— Okuma —————————————————————————————————

const PROBLEM: MpStoreStatus[] = ["locked", "blacklisted", "rejected"];

/** Ayna + panel bağlantısı (CTE): bu kanaldaki yayın kaydı (silinmemiş kart) ya da barkod/SKU'su tutan kart (önerinin güçlü hali).
 *  Bu kanalda başka barkoda zaten bağlı kartlar öneri olmaz. */
const base = (tenantId: string, channelId: string) => sql`
  WITH pubs AS (
    SELECT DISTINCT ON (p.external_sku) p.external_sku, p.msc_id, p.status::text AS pub_status, m.name AS msc_name,
      p.last_synced_price, p.last_synced_stock, p.mp_auto_price, p.mp_auto_note,
      (SELECT CASE WHEN l.action = 'error' THEN l.note END FROM channel_sync_logs l
        WHERE l.channel_id = p.channel_id AND l.msc_id = p.msc_id AND l.action IN ('price-stock', 'error', 'publish') AND l.created_at > now() - interval '7 days'
        ORDER BY l.created_at DESC LIMIT 1) AS last_error
    FROM msc_publications p JOIN master_stock_cards m ON m.id = p.msc_id AND m.deleted_at IS NULL
    WHERE p.channel_id = ${channelId}::uuid AND p.external_sku IS NOT NULL AND p.external_sku <> ''
    ORDER BY p.external_sku, (p.status = 'published') DESC, p.updated_at DESC
  ), x AS (
    SELECT s.*, pb.msc_id AS pub_msc, pb.msc_name, pb.pub_status, pb.last_synced_price, pb.last_synced_stock, pb.last_error, pb.mp_auto_price, pb.mp_auto_note,
      CASE WHEN pb.msc_id IS NULL THEN (
        -- OR yerine UNION ALL: her kol (tenant_id, barcode|sku) indeksini kullanır (0202). Barkod eşleşmesi önce, sonra yayındaki kart.
        SELECT c.id FROM (
          SELECT m.id, 0 AS pri, m.published FROM master_stock_cards m WHERE m.tenant_id = ${tenantId}::uuid AND m.deleted_at IS NULL AND m.barcode = s.barcode
          UNION ALL SELECT m.id, 1, m.published FROM master_stock_cards m WHERE m.tenant_id = ${tenantId}::uuid AND m.deleted_at IS NULL AND m.sku = s.barcode
          UNION ALL SELECT m.id, 2, m.published FROM master_stock_cards m WHERE m.tenant_id = ${tenantId}::uuid AND m.deleted_at IS NULL AND s.stock_code IS NOT NULL AND m.sku = s.stock_code
          UNION ALL SELECT m.id, 3, m.published FROM master_stock_cards m WHERE m.tenant_id = ${tenantId}::uuid AND m.deleted_at IS NULL AND s.stock_code IS NOT NULL AND m.barcode = s.stock_code
        ) c
        WHERE NOT EXISTS (SELECT 1 FROM msc_publications q WHERE q.msc_id = c.id AND q.channel_id = s.channel_id AND q.external_sku IS NOT NULL AND q.external_sku <> '')
        ORDER BY c.pri, c.published DESC LIMIT 1) END AS pool_msc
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
  if (f.buybox === "won") c.push(sql`x.buybox_order = 1 AND x.buybox_multi`);
  else if (f.buybox === "lost") c.push(sql`x.buybox_order > 1`);
  else if (f.buybox === "single") c.push(sql`x.buybox_order = 1 AND NOT coalesce(x.buybox_multi, false)`);
  else if (f.buybox === "unknown") c.push(sql`x.buybox_order IS NULL`);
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
  buybox: "x.buybox_order",
};

/** Ad benzerliği eşiği (pg_trgm similarity): altı öneri sayılmaz. */
const NAME_SIM = 0.45;

export async function listMpStoreGrid(tenantId: string, channelId: string, q: {
  pageIndex: number; pageSize: number; search?: string; sort?: { id: string; desc: boolean }; filter: MpStoreFilter;
}): Promise<{ rows: MpStoreRow[]; total: number }> {
  const col = SORTS[q.sort?.id ?? ""] ?? "x.modified_at";
  const dir = q.sort ? (q.sort.desc ? "DESC" : "ASC") : "DESC";
  const size = Math.min(Math.max(q.pageSize, 1), 200);
  return withTenant(tenantId, async (tx) => {
    const w = where(q.filter, q.search);
    // % operatörü bu eşikle aday süzer (varsayılan 0,3 → uzun adlarda binlerce aday); yalnız bu işlem.
    await tx.execute(sql`SELECT set_config('pg_trgm.similarity_threshold', ${String(NAME_SIM)}, true)`);
    // Sayfa seçildikten SONRA öneri kartı: barkod/SKU eşleşmesi (pool_msc) yoksa ad benzerliği (yalnız bu sayfanın satırları).
    const rows = (await tx.execute(sql`${base(tenantId, channelId)}, page AS (
        SELECT x.*, count(*) OVER () AS total_count FROM x WHERE ${w}
        ORDER BY ${sql.raw(col)} ${sql.raw(dir)} NULLS LAST, x.barcode
        LIMIT ${size} OFFSET ${Math.max(0, q.pageIndex) * size}
      )
      SELECT page.*, sg.id AS sg_id, sg.name AS sg_name, sg.sku AS sg_sku, sg.barcode AS sg_barcode, sg.published AS sg_published, sg.kind AS sg_kind, sg.score AS sg_score
      FROM page
      LEFT JOIN LATERAL (
        SELECT m.id, m.name, m.sku, m.barcode, m.published,
          CASE WHEN m.barcode = page.barcode THEN 'barcode' ELSE 'sku' END AS kind, NULL::real AS score
        FROM master_stock_cards m WHERE page.pub_msc IS NULL AND m.id = page.pool_msc
        UNION ALL
        SELECT * FROM (
          SELECT m.id, m.name, m.sku, m.barcode, m.published, 'name' AS kind, similarity(lower(m.name), lower(page.title)) AS score
          FROM master_stock_cards m
          WHERE page.pub_msc IS NULL AND page.pool_msc IS NULL AND page.title <> ''
            AND m.tenant_id = ${tenantId}::uuid AND m.deleted_at IS NULL AND lower(m.name) % lower(page.title)
            AND NOT EXISTS (SELECT 1 FROM msc_publications q WHERE q.channel_id = page.channel_id AND q.msc_id = m.id AND q.external_sku IS NOT NULL AND q.external_sku <> '')
          ORDER BY similarity(lower(m.name), lower(page.title)) DESC LIMIT 1
        ) nm WHERE nm.score >= ${NAME_SIM}
        LIMIT 1
      ) sg ON true
      ORDER BY ${sql.raw(col.replace("x.", "page."))} ${sql.raw(dir)} NULLS LAST, page.barcode`)) as any[];
    const n = (v: any) => (v == null ? null : Number(v));
    return {
      total: Number(rows[0]?.total_count ?? 0),
      rows: rows.map((r) => ({
        barcode: r.barcode, title: r.title, stockCode: r.stock_code, brand: r.brand, category: r.category, image: r.image, productUrl: r.product_url,
        salePrice: n(r.sale_price), listPrice: n(r.list_price), quantity: Number(r.quantity ?? 0), vatRate: n(r.vat_rate), commission: n(r.commission),
        status: r.status, statusReason: r.status_reason, contentId: r.content_id,
        modifiedAt: r.modified_at ? new Date(r.modified_at).toISOString() : null, syncedAt: new Date(r.synced_at).toISOString(),
        link: r.pub_msc ? "linked" : r.pool_msc ? "pool" : "none", mscId: r.pub_msc ?? null, mscName: r.msc_name ?? null,
        pubStatus: r.pub_status ?? null, panelPrice: n(r.last_synced_price), panelStock: n(r.last_synced_stock), lastError: r.last_error ?? null,
        suggestion: r.sg_id ? { mscId: r.sg_id, name: r.sg_name, sku: r.sg_sku ?? null, barcode: r.sg_barcode ?? null, kind: r.sg_kind, score: n(r.sg_score), published: !!r.sg_published } : null,
        buyboxOrder: n(r.buybox_order), buyboxPrice: n(r.buybox_price), buyboxSecond: n(r.buybox_second), buyboxMulti: r.buybox_multi ?? null,
        buyboxAt: r.buybox_at ? new Date(r.buybox_at).toISOString() : null,
        autoPrice: n(r.mp_auto_price), autoNote: r.mp_auto_note ?? null,
      })),
    };
  });
}

/** Barkod/SKU'su tutan (güçlü) önerilerin tamamı — toplu eşleştirme için (ad benzerliği DAHİL DEĞİL). */
export async function listMpStoreStrongSuggestions(tenantId: string, channelId: string, barcodes?: string[]): Promise<{ barcode: string; mscId: string }[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`${base(tenantId, channelId)}
      SELECT x.barcode, x.pool_msc FROM x WHERE x.pub_msc IS NULL AND x.pool_msc IS NOT NULL
      ${barcodes ? sql`AND x.barcode = ANY(${barcodes}::text[])` : sql``}`)) as any[];
    // Aynı kart iki barkoda önerilmişse ikisini de atla (hangisinin doğru olduğu belirsiz).
    const byMsc = new Map<string, number>();
    for (const r of rows) byMsc.set(r.pool_msc, (byMsc.get(r.pool_msc) ?? 0) + 1);
    return rows.filter((r) => byMsc.get(r.pool_msc) === 1).map((r) => ({ barcode: String(r.barcode), mscId: String(r.pool_msc) }));
  });
}

export async function getMpStoreProduct(tenantId: string, channelId: string, barcode: string): Promise<{ barcode: string; title: string; salePrice: number | null; quantity: number; status: string } | null> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`SELECT barcode, title, sale_price, quantity, status FROM mp_store_products WHERE channel_id = ${channelId}::uuid AND barcode = ${barcode}`)) as any[];
    const r = rows[0];
    return r ? { barcode: r.barcode, title: r.title, salePrice: r.sale_price == null ? null : Number(r.sale_price), quantity: Number(r.quantity ?? 0), status: r.status } : null;
  });
}

export async function getMpStoreSummary(tenantId: string, channelId: string): Promise<MpStoreSummary & { brands: string[]; categories: string[] }> {
  return withTenant(tenantId, async (tx) => {
    const sums = (await tx.execute(sql`${base(tenantId, channelId)}
      SELECT count(*)::int AS total,
        count(*) FILTER (WHERE x.pub_msc IS NOT NULL)::int AS linked,
        count(*) FILTER (WHERE x.pub_msc IS NULL AND x.pool_msc IS NOT NULL)::int AS pool,
        count(*) FILTER (WHERE x.buybox_order = 1 AND x.buybox_multi)::int AS bb_won,
        count(*) FILTER (WHERE x.buybox_order > 1)::int AS bb_lost,
        count(*) FILTER (WHERE x.buybox_order = 1 AND NOT coalesce(x.buybox_multi, false))::int AS bb_single,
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
      buyboxWon: Number(s.bb_won ?? 0), buyboxLost: Number(s.bb_lost ?? 0), buyboxSingle: Number(s.bb_single ?? 0),
      brands: ((s.brands ?? []) as string[]).sort((a, b) => a.localeCompare(b, "tr")),
      categories: ((s.categories ?? []) as string[]).sort((a, b) => a.localeCompare(b, "tr")),
    };
  });
}

// ————————————————————————— Buybox'a göre otomatik fiyat (0204) —————————————————————————

export interface MpBuyboxCandidate {
  pubId: string; mscId: string; barcode: string; mpMarkupPct: string | null; autoPrice: number | null;
  commission: number | null; order: number | null; buyboxPrice: number | null; second: number | null; multi: boolean | null;
}

/** Kanalda yayında (eşleşmiş) ve aynada buybox bilgisi olan ürünler. */
export async function listMpBuyboxCandidates(tenantId: string, channelId: string): Promise<MpBuyboxCandidate[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`
      SELECT p.id AS pub_id, p.msc_id, p.external_sku, p.mp_markup_pct, p.mp_auto_price,
        s.commission, s.buybox_order, s.buybox_price, s.buybox_second, s.buybox_multi
      FROM msc_publications p
      JOIN master_stock_cards m ON m.id = p.msc_id AND m.deleted_at IS NULL
      JOIN mp_store_products s ON s.channel_id = p.channel_id AND s.barcode = p.external_sku
      WHERE p.channel_id = ${channelId}::uuid AND p.status = 'published' AND p.external_sku IS NOT NULL AND p.external_sku <> ''`)) as any[];
    const n = (v: any) => (v == null ? null : Number(v));
    return rows.map((r) => ({
      pubId: r.pub_id, mscId: r.msc_id, barcode: r.external_sku, mpMarkupPct: r.mp_markup_pct ?? null, autoPrice: n(r.mp_auto_price),
      commission: n(r.commission), order: n(r.buybox_order), buyboxPrice: n(r.buybox_price), second: n(r.buybox_second), multi: r.buybox_multi ?? null,
    }));
  });
}

/** Otomatik fiyatları yazar (null = normal fiyata dön); değişen yayın senkron bekliyor işaretlenir. */
export async function setMpAutoPrices(tenantId: string, rows: { pubId: string; price: number | null; note: string }[]): Promise<void> {
  if (!rows.length) return;
  await withTenant(tenantId, async (tx) => {
    for (const r of rows) {
      await tx.execute(sql`UPDATE msc_publications SET mp_auto_price = ${r.price}, mp_auto_price_at = now(), mp_auto_note = ${r.note},
        pending_at = coalesce(pending_at, now()), updated_at = now() WHERE id = ${r.pubId}::uuid`);
    }
  });
}

/** Yalnız açıklamayı tazeler (fiyat değişmedi). */
export async function touchMpAutoNotes(tenantId: string, rows: { pubId: string; note: string }[]): Promise<void> {
  if (!rows.length) return;
  await withTenant(tenantId, async (tx) => {
    for (const r of rows) await tx.execute(sql`UPDATE msc_publications SET mp_auto_note = ${r.note}, mp_auto_price_at = now() WHERE id = ${r.pubId}::uuid`);
  });
}

/** Özellik kapatılınca: kanaldaki tüm otomatik fiyatları temizler (normal fiyat geri gider). Etkilenen kart id'leri döner. */
export async function clearMpAutoPrices(tenantId: string, channelId: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`UPDATE msc_publications SET mp_auto_price = NULL, mp_auto_price_at = now(), mp_auto_note = NULL,
      pending_at = coalesce(pending_at, now()), updated_at = now()
      WHERE channel_id = ${channelId}::uuid AND mp_auto_price IS NOT NULL RETURNING msc_id`)) as any[];
    return rows.map((r) => String(r.msc_id));
  });
}

export async function countMpAutoPrices(tenantId: string, channelId: string): Promise<{ active: number; lastAt: string | null }> {
  return withTenant(tenantId, async (tx) => {
    const [r] = (await tx.execute(sql`SELECT count(*) FILTER (WHERE mp_auto_price IS NOT NULL)::int AS n, max(mp_auto_price_at) AS at
      FROM msc_publications WHERE channel_id = ${channelId}::uuid`)) as any[];
    return { active: Number(r?.n ?? 0), lastAt: r?.at ? new Date(r.at).toISOString() : null };
  });
}

/** Trendyol sorusundaki ürün adından panel kartını bulur (aynadaki aynı adlı, eşleşmiş ürün). Yoksa null. */
export async function findMpStoreMscByTitle(tenantId: string, channelId: string, title: string): Promise<string | null> {
  if (!title.trim()) return null;
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`SELECT p.msc_id FROM mp_store_products s
      JOIN msc_publications p ON p.channel_id = s.channel_id AND p.external_sku = s.barcode
      WHERE s.channel_id = ${channelId}::uuid AND lower(s.title) = lower(${title.trim()}) LIMIT 1`)) as any[];
    return rows[0]?.msc_id ? String(rows[0].msc_id) : null;
  });
}

export interface MpCreateCandidate { id: string; name: string; barcode: string; sku: string | null; brand: string | null; category: string | null; stock: number; image: string | null; images: number }
/** Toplu ürün açma adayları: barkodlu + görselli, bu kanala yayını olmayan ve pazaryeri mağazasında (ayna) aynı barkodu bulunmayan kartlar. */
export async function listMpCreateCandidates(tenantId: string, channelId: string, f: { q?: string; category?: string; brand?: string; inStock?: boolean; limit?: number } = {}): Promise<{ rows: MpCreateCandidate[]; total: number }> {
  const q = (f.q ?? "").trim();
  return withTenant(tenantId, async (tx) => {
    const where = sql`m.deleted_at IS NULL AND coalesce(trim(m.barcode), '') <> '' AND jsonb_array_length(m.images) > 0
      AND NOT EXISTS (SELECT 1 FROM msc_publications p WHERE p.msc_id = m.id AND p.channel_id = ${channelId}::uuid AND p.status <> 'removed')
      AND NOT EXISTS (SELECT 1 FROM mp_store_products s WHERE s.channel_id = ${channelId}::uuid AND s.barcode = trim(m.barcode))
      ${q ? sql`AND (m.name ILIKE ${"%" + q + "%"} OR m.barcode = ${q} OR m.sku = ${q})` : sql``}
      ${f.category ? sql`AND m.category = ${f.category}` : sql``}
      ${f.brand ? sql`AND m.brand = ${f.brand}` : sql``}
      ${f.inStock ? sql`AND m.stock > 0` : sql``}`;
    const rows = (await tx.execute(sql`SELECT m.id::text id, m.name, trim(m.barcode) barcode, m.sku, m.brand, m.category, m.stock,
        m.images->>0 image, jsonb_array_length(m.images) images
      FROM master_stock_cards m WHERE ${where} ORDER BY m.stock DESC, m.name LIMIT ${Math.min(f.limit ?? 300, 1000)}`)) as any[];
    const [cnt] = (await tx.execute(sql`SELECT count(*)::int n FROM master_stock_cards m WHERE ${where}`)) as any[];
    return { rows: rows.map((r) => ({ id: r.id, name: r.name, barcode: r.barcode, sku: r.sku, brand: r.brand, category: r.category, stock: Number(r.stock), image: r.image, images: Number(r.images) })), total: Number(cnt?.n ?? 0) };
  });
}

/** Komisyona göre fiyat: yayına pazaryeri kâr marjı % yazar; değişen yayın senkron bekliyor işaretlenir. */
export async function setMpMarkups(tenantId: string, rows: { pubId: string; markup: number }[]): Promise<void> {
  if (!rows.length) return;
  await withTenant(tenantId, async (tx) => {
    for (const r of rows) {
      await tx.execute(sql`UPDATE msc_publications SET mp_markup_pct = ${String(r.markup)}, pending_at = coalesce(pending_at, now()), updated_at = now()
        WHERE id = ${r.pubId}::uuid`);
    }
  });
}

export interface MpMatchedPrice { mscId: string; barcode: string; title: string; image: string | null; salePrice: number | null; commission: number | null; quantity: number; category: string | null }
/** Kampanya hesabı: panel kartına eşleşmiş, satıştaki pazaryeri ürünleri (aynadaki güncel fiyat + komisyon). */
export async function listMpMatchedPrices(tenantId: string, channelId: string): Promise<MpMatchedPrice[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`
      SELECT p.msc_id, s.barcode, s.title, s.image, s.sale_price, s.commission, s.quantity, s.category
      FROM msc_publications p
      JOIN master_stock_cards m ON m.id = p.msc_id AND m.deleted_at IS NULL
      JOIN mp_store_products s ON s.channel_id = p.channel_id AND s.barcode = p.external_sku
      WHERE p.channel_id = ${channelId}::uuid AND p.status = 'published' AND s.quantity > 0`)) as any[];
    const n = (v: any) => (v == null ? null : Number(v));
    return rows.map((r) => ({ mscId: r.msc_id, barcode: r.barcode, title: r.title, image: r.image ?? null, salePrice: n(r.sale_price), commission: n(r.commission), quantity: Number(r.quantity ?? 0), category: r.category ?? null }));
  });
}

export interface MpHealthRow {
  barcode: string; title: string; image: string | null; productUrl: string | null; status: MpStoreStatus; statusReason: string | null;
  salePrice: number | null; quantity: number; commission: number | null; buyboxOrder: number | null; buyboxMulti: boolean | null;
  pubId: string | null; mscId: string | null; manualStock: number | null; maxStock: number | null; markupPct: string | null; autoPrice: string | null; pending: boolean;
}
/** Ürün sağlığı: mağaza aynasının tamamı + eşleşmiş yayın bilgisi (beklenen fiyat/stok TS'de hesaplanır). */
export async function listMpHealthRows(tenantId: string, channelId: string): Promise<MpHealthRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`
      SELECT s.barcode, s.title, s.image, s.product_url, s.status, s.status_reason, s.sale_price, s.quantity, s.commission, s.buybox_order, s.buybox_multi,
        p.id AS pub_id, p.msc_id, p.manual_stock, p.mp_max_stock, p.mp_markup_pct, p.mp_auto_price, p.pending_at IS NOT NULL AS pending
      FROM mp_store_products s
      LEFT JOIN msc_publications p ON p.channel_id = s.channel_id AND p.external_sku = s.barcode AND p.status = 'published'
      WHERE s.channel_id = ${channelId}::uuid AND s.status <> 'archived'`)) as any[];
    const n = (v: any) => (v == null ? null : Number(v));
    return rows.map((r) => ({
      barcode: r.barcode, title: r.title ?? "", image: r.image ?? null, productUrl: r.product_url ?? null, status: r.status, statusReason: r.status_reason ?? null,
      salePrice: n(r.sale_price), quantity: Number(r.quantity ?? 0), commission: n(r.commission), buyboxOrder: n(r.buybox_order), buyboxMulti: r.buybox_multi ?? null,
      pubId: r.pub_id ?? null, mscId: r.msc_id ?? null, manualStock: n(r.manual_stock), maxStock: n(r.mp_max_stock),
      markupPct: r.mp_markup_pct != null ? String(r.mp_markup_pct) : null, autoPrice: r.mp_auto_price != null ? String(r.mp_auto_price) : null, pending: !!r.pending,
    }));
  });
}

// ————————————————————————— Devralma: panelde olmayan pazaryeri ürünlerini kart olarak al —————————————————————————

export interface MpAdoptFilter { brand?: string; category?: string; inStock?: boolean; onSale?: boolean }

const adoptWhere = (f: MpAdoptFilter) => sql.join([
  sql`x.pub_msc IS NULL AND x.pool_msc IS NULL AND coalesce(trim(x.title), '') <> ''`,
  ...(f.brand ? [sql`x.brand = ${f.brand}`] : []),
  ...(f.category ? [sql`x.category = ${f.category}`] : []),
  ...(f.inStock ? [sql`x.quantity > 0`] : []),
  ...(f.onSale ? [sql`x.status = 'on_sale'`] : []),
], sql` AND `);

/** Devralınabilecek (panelde ne yayını ne aynı barkodlu/SKU'lu kartı olan) ürün sayısı — süzgece göre. */
export async function countMpAdoptable(tenantId: string, channelId: string, f: MpAdoptFilter = {}): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const [r] = (await tx.execute(sql`${base(tenantId, channelId)} SELECT count(*)::int n FROM x WHERE ${adoptWhere(f)}`)) as any[];
    return Number(r?.n ?? 0);
  });
}

/** Pazaryerindeki ürünü MANUEL (feed'siz) karta çevirir + bu kanala barkodla bağlar. Pazaryerine HİÇBİR ŞEY GÖNDERMEZ:
 *  kart fiyatı = pazaryerindeki satış fiyatı (KDV ayrılır, marj sabit 0), stok = pazaryeri stoğu; yayına son gönderilen
 *  fiyat/stok aynı değerle yazılır → sonraki senkron fark görmez. Parti parti (limit). */
export async function adoptMpStoreAsManual(tenantId: string, channelId: string, f: MpAdoptFilter & { barcodes?: string[]; limit?: number }): Promise<{ created: number; remaining: number }> {
  const limit = Math.min(Math.max(f.limit ?? 100, 1), 300);
  let created = 0;
  await withTenant(tenantId, async (tx) => {
    // Aynı kanalda aynı anda iki devralma çalışmasın (çift kart).
    await tx.execute(sql`SELECT id FROM channels WHERE id = ${channelId}::uuid FOR UPDATE`);
    const rows = (await tx.execute(sql`${base(tenantId, channelId)}
      SELECT x.barcode, x.title, x.stock_code, x.brand, x.category, x.image, x.sale_price, x.vat_rate, x.quantity FROM x
      WHERE ${adoptWhere(f)} ${f.barcodes?.length ? sql`AND x.barcode = ANY(${f.barcodes}::text[])` : sql``}
      ORDER BY x.quantity DESC, x.title LIMIT ${limit}`)) as any[];
    for (const r of rows) {
      const vat = r.vat_rate != null && Number.isFinite(Number(r.vat_rate)) ? Number(r.vat_rate) : 20;
      const sale = r.sale_price != null ? Number(r.sale_price) : null;
      const list = sale != null && sale > 0 ? sale / (1 + vat / 100) : null;
      const qty = Math.max(0, Number(r.quantity ?? 0));
      const [ins] = (await tx.execute(sql`
        INSERT INTO master_stock_cards
          (tenant_id, name, sku, barcode, min_stock, max_stock, brand, category, vat_rate, list_price, cost_currency, sale_currency, fx_rate,
           margin_type, margin_value, supplier_margin, stock, images, published)
        VALUES (${tenantId}::uuid, ${String(r.title).trim()}, ${r.stock_code || null}, ${String(r.barcode)}, 1, ${qty > 0 ? qty : 1},
           ${r.brand || null}, ${r.category || null}, ${vat}, ${list == null ? null : list.toFixed(4)}, 'TRY', 'TRY', 1,
           'fixed'::msc_margin_type, 0, 0, ${qty}, ${JSON.stringify(r.image ? [r.image] : [])}::jsonb, true)
        RETURNING id`)) as any[];
      await tx.execute(sql`
        INSERT INTO msc_publications (tenant_id, msc_id, channel_id, external_sku, status, update_fields, manual_stock, last_synced_price, last_synced_stock, last_published_at)
        VALUES (${tenantId}::uuid, ${ins.id}::uuid, ${channelId}::uuid, ${String(r.barcode)}, 'published', null, 0, ${sale}, ${qty}, now())
        ON CONFLICT (msc_id, channel_id) DO NOTHING`);
      await tx.execute(sql`INSERT INTO channel_sync_logs (tenant_id, channel_id, msc_id, sku, action, source, note)
        VALUES (${tenantId}::uuid, ${channelId}::uuid, ${ins.id}::uuid, ${String(r.barcode)}, 'link', 'adopt', ${"Devralındı — yeni kart: " + String(r.title).slice(0, 80)})`);
      created++;
    }
  });
  const remaining = f.barcodes?.length ? 0 : await countMpAdoptable(tenantId, channelId, f);
  return { created, remaining };
}
