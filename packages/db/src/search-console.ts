// SEO > Search Console (0205; PivoSEO'dan taşıma, Faz 1). Sırlar yalnız sunucu içi *Config/*Client ile çözülür; *View istemciye güvenlidir.
// Ham veri sayfa × sorgu × gün (gsc_page_query_daily). Ortalama sıra = gösterim ağırlıklı (Search Console'un kendi hesabı gibi).
import { and, eq, sql } from "drizzle-orm";
import { getDb, withTenant } from "./client";
import * as schema from "./schema";
import { encryptSecret, decryptSecret } from "./crypto";

const C = schema.tenantSearchConsole;
const S = schema.gscSites;
const D = schema.gscPageQueryDaily;

export interface SearchConsoleView { clientId: string; hasSecret: boolean; adsClientAvailable: boolean; connected: boolean; lastError: string | null }
export interface SearchConsoleConfig { clientId: string; clientSecret: string; refreshToken: string }

async function rows(tenantId: string) {
  return withTenant(tenantId, async (tx) => ({
    own: (await tx.select().from(C).where(eq(C.tenantId, tenantId)).limit(1))[0] ?? null,
    ads: (await tx.select({ clientId: schema.tenantGoogleAds.clientId, secret: schema.tenantGoogleAds.clientSecretEnc }).from(schema.tenantGoogleAds).where(eq(schema.tenantGoogleAds.tenantId, tenantId)).limit(1))[0] ?? null,
  }));
}

export async function getSearchConsoleView(tenantId: string): Promise<SearchConsoleView> {
  const { own, ads } = await rows(tenantId);
  return { clientId: own?.clientId ?? "", hasSecret: !!own?.clientSecretEnc, adsClientAvailable: !!(ads?.clientId && ads.secret), connected: !!own?.refreshTokenEnc, lastError: own?.lastError ?? null };
}

/** Kendi istemcisi (kimlik + gizli anahtar) yoksa Google Ads istemcisi — aynı Google Cloud uygulaması iki API'yi de açabilir. */
export async function getSearchConsoleClient(tenantId: string): Promise<{ clientId: string; clientSecret: string } | null> {
  const { own, ads } = await rows(tenantId);
  if (own?.clientId && own.clientSecretEnc) return { clientId: own.clientId, clientSecret: decryptSecret(own.clientSecretEnc) };
  if (ads?.clientId && ads.secret) return { clientId: ads.clientId, clientSecret: decryptSecret(ads.secret) };
  return null;
}

export async function getSearchConsoleConfig(tenantId: string): Promise<SearchConsoleConfig | null> {
  const { own } = await rows(tenantId);
  const client = await getSearchConsoleClient(tenantId);
  if (!own?.refreshTokenEnc || !client) return null;
  return { ...client, refreshToken: decryptSecret(own.refreshTokenEnc) };
}

/** Boş gizli anahtar mevcut değeri korur. İstemci kimliği boş = Google Ads istemcisini kullan. */
export async function saveSearchConsoleClient(tenantId: string, input: { clientId: string; clientSecret?: string }): Promise<void> {
  const set = { clientId: input.clientId, updatedAt: new Date(), ...(input.clientSecret ? { clientSecretEnc: encryptSecret(input.clientSecret) } : {}), ...(!input.clientId ? { clientSecretEnc: null } : {}) };
  await withTenant(tenantId, (tx) => tx.insert(C).values({ tenantId, ...set }).onConflictDoUpdate({ target: C.tenantId, set }));
}

export async function saveSearchConsoleRefreshToken(tenantId: string, refreshToken: string): Promise<void> {
  const set = { refreshTokenEnc: encryptSecret(refreshToken), lastError: null, updatedAt: new Date() };
  await withTenant(tenantId, (tx) => tx.insert(C).values({ tenantId, ...set }).onConflictDoUpdate({ target: C.tenantId, set }));
}
export async function setSearchConsoleError(tenantId: string, error: string | null): Promise<void> {
  const set = { lastError: error?.slice(0, 500) ?? null, updatedAt: new Date() };
  await withTenant(tenantId, (tx) => tx.insert(C).values({ tenantId, ...set }).onConflictDoUpdate({ target: C.tenantId, set }));
}
/** Bağlantıyı kaldırır; site eşlemeleri ve toplanmış veri KALIR (yeniden bağlanınca kaldığı yerden sürer). */
export async function disconnectSearchConsole(tenantId: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(C).set({ refreshTokenEnc: null, lastError: null, updatedAt: new Date() }).where(eq(C.tenantId, tenantId)));
}

// ── Siteler ────────────────────────────────────────────────────────────────

export interface GscSiteRow {
  channelId: string; name: string; storeUrl: string; purpose: string;
  property: string | null; country: string; syncedThrough: string | null; syncedAt: string | null; running: boolean;
  lastError: string | null; rowsLast: number; pagesCount: number; pagesSyncedAt: string | null;
  /** 0208 Dizin Durumu: günlük kota, bugün yapılan denetim (İstanbul günü), son hata. */
  inspectCap: number; inspectToday: number; inspectError: string | null;
}

/** Sistemdeki WooCommerce siteleri (mağaza + affiliate) + varsa Search Console eşlemesi. */
export async function listGscSiteRows(tenantId: string): Promise<GscSiteRow[]> {
  const r = (await withTenant(tenantId, (tx) => tx.execute(sql`
    SELECT c.id, c.name, c.store_url, c.purpose, s.property, coalesce(s.country, 'tur') AS country, s.synced_through::text AS synced_through,
           to_char(s.synced_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS synced_at,
           (s.running_since IS NOT NULL AND s.running_since > now() - interval '30 minutes') AS running, s.last_error, coalesce(s.rows_last, 0) AS rows_last,
           coalesce(s.pages_count, 0) AS pages_count, to_char(s.pages_synced_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS pages_synced_at,
           coalesce(s.inspect_daily_cap, 1000) AS inspect_cap, s.inspect_error,
           CASE WHEN s.inspect_day = (now() AT TIME ZONE 'Europe/Istanbul')::date THEN s.inspect_count ELSE 0 END AS inspect_today
    FROM channels c LEFT JOIN gsc_sites s ON s.channel_id = c.id
    WHERE c.tenant_id = ${tenantId}::uuid AND c.type = 'woocommerce' AND c.store_url <> ''
    ORDER BY c.purpose, c.name`))) as any[];
  return r.map((x) => ({
    channelId: String(x.id), name: String(x.name), storeUrl: String(x.store_url), purpose: String(x.purpose),
    property: x.property ?? null, country: String(x.country), syncedThrough: x.synced_through ?? null, syncedAt: x.synced_at ?? null,
    running: !!x.running, lastError: x.last_error ?? null, rowsLast: Number(x.rows_last ?? 0), pagesCount: Number(x.pages_count ?? 0), pagesSyncedAt: x.pages_synced_at ?? null,
    inspectCap: Number(x.inspect_cap ?? 1000), inspectToday: Number(x.inspect_today ?? 0), inspectError: x.inspect_error ?? null,
  }));
}

/** Mülk/ülke değişirse eski veri silinir ve eşitleme baştan başlar (karışık veri olmasın). */
export async function saveGscSite(tenantId: string, channelId: string, property: string, country: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const ch = (await tx.select({ id: schema.channels.id }).from(schema.channels).where(and(eq(schema.channels.id, channelId), eq(schema.channels.tenantId, tenantId))).limit(1))[0];
    if (!ch) throw new Error("Site bulunamadı.");
    const old = (await tx.select().from(S).where(eq(S.channelId, channelId)).limit(1))[0];
    if (old && old.property === property && old.country === country) return;
    if (old) await tx.delete(D).where(eq(D.channelId, channelId));
    const set = { property, country, syncedThrough: null, syncedAt: null, lastError: null, errorAt: null, rowsLast: 0, updatedAt: new Date() };
    await tx.insert(S).values({ channelId, tenantId, ...set }).onConflictDoUpdate({ target: S.channelId, set });
  });
}

export async function removeGscSite(tenantId: string, channelId: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.delete(D).where(eq(D.channelId, channelId));
    await tx.delete(S).where(eq(S.channelId, channelId));
  });
}

export interface GscSiteClaim { channelId: string; property: string; country: string; syncedThrough: string | null; storeUrl: string }

/** Eşitleme kilidi (30 dk sonra bayat sayılır). Başka tur sürüyorsa null. */
export async function claimGscSite(tenantId: string, channelId: string): Promise<GscSiteClaim | null> {
  const r = (await withTenant(tenantId, (tx) => tx.execute(sql`
    UPDATE gsc_sites s SET running_since = now() FROM channels c
    WHERE s.channel_id = ${channelId}::uuid AND c.id = s.channel_id AND (s.running_since IS NULL OR s.running_since < now() - interval '30 minutes')
    RETURNING s.channel_id, s.property, s.country, s.synced_through::text AS synced_through, c.store_url`))) as any[];
  const x = r[0];
  return x ? { channelId: String(x.channel_id), property: String(x.property), country: String(x.country), syncedThrough: x.synced_through ?? null, storeUrl: String(x.store_url) } : null;
}

export async function finishGscSite(tenantId: string, channelId: string, res: { through?: string | null; rows?: number; error?: string | null }): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(S).set({
    runningSince: null, updatedAt: new Date(),
    ...(res.error ? { lastError: res.error.slice(0, 500), errorAt: new Date() } : { lastError: null, errorAt: null, syncedAt: new Date() }),
    ...(res.through ? { syncedThrough: res.through } : {}),
    ...(res.rows != null ? { rowsLast: res.rows } : {}),
  }).where(eq(S.channelId, channelId)));
}

export interface GscRowInput { day: string; page: string; query: string; clicks: number; impressions: number; position: number }

/** [start, end] aralığını tek işlemde değiştirir (yarım tur eski veriyi silmez). */
export async function replaceGscRows(tenantId: string, channelId: string, start: string, end: string, input: GscRowInput[]): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.delete(D).where(and(eq(D.channelId, channelId), sql`${D.day} BETWEEN ${start}::date AND ${end}::date`));
    for (let i = 0; i < input.length; i += 1000) {
      await tx.insert(D).values(input.slice(i, i + 1000).map((r) => ({ tenantId, channelId, day: r.day, page: r.page, query: r.query, clicks: Math.round(r.clicks), impressions: Math.round(r.impressions), position: r.position })))
        .onConflictDoNothing();
    }
  });
}

export async function pruneGscRows(tenantId: string, channelId: string, before: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(D).where(and(eq(D.channelId, channelId), sql`${D.day} < ${before}::date`)));
}

/** Worker (RLS-bypass): bağlı hesapların eşitleme zamanı gelmiş siteleri. */
export async function listDueGscSites(maxAgeMs: number): Promise<{ tenantId: string; channelId: string }[]> {
  const r = (await getDb().execute(sql`
    SELECT s.tenant_id, s.channel_id FROM gsc_sites s
    JOIN tenant_search_console t ON t.tenant_id = s.tenant_id AND t.refresh_token_enc IS NOT NULL
    JOIN channels c ON c.id = s.channel_id AND c.status = true
    WHERE (s.running_since IS NULL OR s.running_since < now() - interval '30 minutes')
      AND (s.synced_at IS NULL OR s.synced_at < now() - (${maxAgeMs} || ' milliseconds')::interval)
      AND (s.error_at IS NULL OR s.error_at < now() - interval '2 hours')`)) as any[];
  return r.map((x) => ({ tenantId: String(x.tenant_id), channelId: String(x.channel_id) }));
}

// ── Özet ───────────────────────────────────────────────────────────────────

export interface GscTotals { clicks: number; impressions: number; position: number | null; pages: number; queries: number }
export interface GscTopRow { key: string; clicks: number; impressions: number; position: number | null }
export interface GscSummary { from: string | null; to: string | null; current: GscTotals; previous: GscTotals; topPages: GscTopRow[]; topQueries: GscTopRow[] }

/** Son `days` gün (eşitlenen son güne göre) + önceki eş dönem; en çok tıklanan sayfa/sorgular. */
export async function getGscSummary(tenantId: string, channelId: string, days = 28): Promise<GscSummary> {
  return withTenant(tenantId, async (tx) => {
    const s = (await tx.select({ to: S.syncedThrough }).from(S).where(eq(S.channelId, channelId)).limit(1))[0];
    const empty: GscTotals = { clicks: 0, impressions: 0, position: null, pages: 0, queries: 0 };
    if (!s?.to) return { from: null, to: null, current: empty, previous: empty, topPages: [], topQueries: [] };
    const to = s.to;
    const totals = async (endOffset: number): Promise<GscTotals> => {
      const x = ((await tx.execute(sql`
        SELECT coalesce(sum(clicks),0) AS c, coalesce(sum(impressions),0) AS i,
               sum(position * impressions) / nullif(sum(impressions),0) AS p, count(DISTINCT page) AS pg, count(DISTINCT query) AS q
        FROM gsc_page_query_daily WHERE channel_id = ${channelId}::uuid
          AND day BETWEEN (${to}::date - ${endOffset + days - 1}::int) AND (${to}::date - ${endOffset}::int)`)) as any[])[0] ?? {};
      return { clicks: Number(x.c ?? 0), impressions: Number(x.i ?? 0), position: x.p == null ? null : Math.round(Number(x.p) * 10) / 10, pages: Number(x.pg ?? 0), queries: Number(x.q ?? 0) };
    };
    const top = async (col: "page" | "query"): Promise<GscTopRow[]> => {
      const r = (await tx.execute(sql`
        SELECT ${sql.raw(col)} AS k, sum(clicks) AS c, sum(impressions) AS i, sum(position * impressions) / nullif(sum(impressions),0) AS p
        FROM gsc_page_query_daily WHERE channel_id = ${channelId}::uuid AND day > (${to}::date - ${days}::int)
        GROUP BY 1 ORDER BY 2 DESC, 3 DESC LIMIT 100`)) as any[];
      return r.map((x) => ({ key: String(x.k), clicks: Number(x.c), impressions: Number(x.i), position: x.p == null ? null : Math.round(Number(x.p) * 10) / 10 }));
    };
    const fromD = new Date(Date.parse(`${to}T00:00:00Z`) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
    return { from: fromD, to, current: await totals(0), previous: await totals(days), topPages: await top("page"), topQueries: await top("query") };
  });
}

// ── Sıralama Takibi (0206) ─────────────────────────────────────────────────

const PP = schema.gscProductPages;
export interface GscProductPageInput { wooId: number; path: string; name: string; sku: string | null; url?: string | null }

/** Sitedeki yayındaki ürün adreslerini yazar. Güvenlik ağı: site 0 ya da öncekinin %10'undan az ürün döndürdüyse eskiler SİLİNMEZ. */
export async function replaceGscProductPages(tenantId: string, channelId: string, input: GscProductPageInput[]): Promise<{ written: number; pruned: number }> {
  return withTenant(tenantId, async (tx) => {
    const started = new Date();
    for (let i = 0; i < input.length; i += 1000) {
      await tx.insert(PP).values(input.slice(i, i + 1000).map((r) => ({ tenantId, channelId, wooId: r.wooId, path: r.path, name: r.name.slice(0, 500), sku: r.sku, url: r.url ?? null, seenAt: started })))
        .onConflictDoUpdate({ target: [PP.channelId, PP.wooId], set: {
          path: sql`excluded.path`, name: sql`excluded.name`, sku: sql`excluded.sku`, seenAt: started, url: sql`excluded.url`,
          // Adres değiştiyse eski dizin denetimi geçersiz → yeniden sıraya girer.
          idxInspectedAt: sql`CASE WHEN gsc_product_pages.url IS DISTINCT FROM excluded.url THEN NULL ELSE gsc_product_pages.idx_inspected_at END`,
        } });
    }
    const before = Number(((await tx.execute(sql`SELECT count(*) AS n FROM gsc_product_pages WHERE channel_id = ${channelId}::uuid`)) as any[])[0]?.n ?? 0);
    let pruned = 0;
    if (input.length > 0 && input.length >= before * 0.1) {
      const del = (await tx.execute(sql`DELETE FROM gsc_product_pages WHERE channel_id = ${channelId}::uuid AND seen_at < ${started.toISOString()}::timestamptz RETURNING woo_id`)) as any[];
      pruned = del.length;
    }
    await tx.update(S).set({ pagesSyncedAt: started, pagesCount: input.length }).where(eq(S.channelId, channelId));
    return { written: input.length, pruned };
  });
}

export async function gscPagesStale(tenantId: string, channelId: string, maxAgeMs: number): Promise<boolean> {
  const r = await withTenant(tenantId, (tx) => tx.select({ at: S.pagesSyncedAt }).from(S).where(eq(S.channelId, channelId)).limit(1));
  const at = r[0]?.at;
  return !at || Date.now() - at.getTime() > maxAgeMs;
}

export interface GscProductPageRow { wooId: number; path: string; name: string; sku: string | null; mscId: string | null }

/** Sitedeki ürünler + PivoXML kartı (yayın kaydı Woo id ile). */
export async function listGscProductPages(tenantId: string, channelId: string): Promise<GscProductPageRow[]> {
  const r = (await withTenant(tenantId, (tx) => tx.execute(sql`
    SELECT p.woo_id, p.path, p.name, p.sku, mp.msc_id
    FROM gsc_product_pages p
    LEFT JOIN LATERAL (SELECT m.msc_id FROM msc_publications m WHERE m.channel_id = p.channel_id AND m.woo_product_id = p.woo_id AND m.status = 'published' LIMIT 1) mp ON true
    WHERE p.channel_id = ${channelId}::uuid`))) as any[];
  return r.map((x) => ({ wooId: Number(x.woo_id), path: String(x.path), name: String(x.name), sku: x.sku ?? null, mscId: x.msc_id ? String(x.msc_id) : null }));
}

export interface GscPageAggRow { page: string; clicks: number; impressions: number; posSum: number; queries: number; topQuery: string | null; topQueryImpr: number; topQueryPos: number | null }

/** [from, to] günleri için sayfa toplamları + sayfanın en çok gösterim alan sorgusu. */
export async function gscPageAggregates(tenantId: string, channelId: string, from: string, to: string): Promise<GscPageAggRow[]> {
  const r = (await withTenant(tenantId, (tx) => tx.execute(sql`
    WITH pq AS (
      SELECT page, query, sum(clicks) AS c, sum(impressions) AS i, sum(position * impressions) AS ps
      FROM gsc_page_query_daily WHERE channel_id = ${channelId}::uuid AND day BETWEEN ${from}::date AND ${to}::date
      GROUP BY page, query
    ), top AS (
      SELECT DISTINCT ON (page) page, query, i, ps FROM pq ORDER BY page, i DESC, c DESC
    )
    SELECT pq.page, sum(pq.c) AS c, sum(pq.i) AS i, sum(pq.ps) AS ps, count(*) AS q, max(top.query) AS tq, max(top.i) AS ti, max(top.ps / nullif(top.i, 0)) AS tp
    FROM pq JOIN top ON top.page = pq.page GROUP BY pq.page`))) as any[];
  return r.map((x) => ({ page: String(x.page), clicks: Number(x.c), impressions: Number(x.i), posSum: Number(x.ps), queries: Number(x.q), topQuery: x.tq ?? null, topQueryImpr: Number(x.ti ?? 0), topQueryPos: x.tp == null ? null : Number(x.tp) }));
}

export interface GscQueryRow { query: string; clicks: number; impressions: number; position: number | null }

/** Bir ürünün ham sayfa adresleri (www/http/%-kodlu varyantlar; eşlemeyi çağıran JS `pagePath` ile yapar) için aramalar. */
export async function gscQueriesForPages(tenantId: string, channelId: string, pages: string[], from: string, to: string): Promise<GscQueryRow[]> {
  if (!pages.length) return [];
  const r = (await withTenant(tenantId, (tx) => tx.execute(sql`
    SELECT query, sum(clicks) AS c, sum(impressions) AS i, sum(position * impressions) / nullif(sum(impressions), 0) AS p
    FROM gsc_page_query_daily
    WHERE channel_id = ${channelId}::uuid AND day BETWEEN ${from}::date AND ${to}::date AND page IN (${sql.join(pages.slice(0, 50).map((p) => sql`${p}`), sql`, `)})
    GROUP BY query ORDER BY 3 DESC LIMIT 200`))) as any[];
  return r.map((x) => ({ query: String(x.query), clicks: Number(x.c), impressions: Number(x.i), position: x.p == null ? null : Math.round(Number(x.p) * 10) / 10 }));
}

/** Eşlenmiş sitenin eşitlenen son günü (sıralama dönemi buna göre). */
export async function getGscSyncedThrough(tenantId: string, channelId: string): Promise<string | null> {
  const r = await withTenant(tenantId, (tx) => tx.select({ to: S.syncedThrough, pages: S.pagesSyncedAt }).from(S).where(eq(S.channelId, channelId)).limit(1));
  return r[0]?.to ?? null;
}

// ── Ürün başına arama özeti (0207) ─────────────────────────────────────────

export interface GscPqRow { page: string; query: string; clicks: number; impressions: number; posSum: number }
/** [from, to] için sayfa × sorgu toplamları (gösterimi olanlar; en çok 300 bin satır). */
export async function gscPageQueryTotals(tenantId: string, channelId: string, from: string, to: string): Promise<GscPqRow[]> {
  const r = (await withTenant(tenantId, (tx) => tx.execute(sql`
    SELECT page, query, sum(clicks) AS c, sum(impressions) AS i, sum(position * impressions) AS ps
    FROM gsc_page_query_daily WHERE channel_id = ${channelId}::uuid AND day BETWEEN ${from}::date AND ${to}::date AND impressions > 0
    GROUP BY page, query ORDER BY 4 DESC LIMIT 300000`))) as any[];
  return r.map((x) => ({ page: String(x.page), query: String(x.query), clicks: Number(x.c), impressions: Number(x.i), posSum: Number(x.ps) }));
}

export interface GscProductStat { wooId: number; topQueries: { q: string; i: number; c: number; p: number }[]; impressions: number; clicks: number; position: number | null }
/** Kanalın tüm ürün özetlerini değiştirir (görünmeyenler sıfırlanır). */
export async function setGscProductStats(tenantId: string, channelId: string, to: string, stats: GscProductStat[]): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.execute(sql`UPDATE gsc_product_pages SET top_queries = '[]'::jsonb, impressions = 0, clicks = 0, position = NULL, stats_to = ${to}::date WHERE channel_id = ${channelId}::uuid`);
    for (let i = 0; i < stats.length; i += 500) {
      const vals = sql.join(stats.slice(i, i + 500).map((s) => sql`(${s.wooId}::bigint, ${JSON.stringify(s.topQueries)}::jsonb, ${s.impressions}::int, ${s.clicks}::int, ${s.position}::real)`), sql`, `);
      await tx.execute(sql`UPDATE gsc_product_pages p SET top_queries = v.q, impressions = v.i, clicks = v.c, position = v.p
        FROM (VALUES ${vals}) AS v(w, q, i, c, p) WHERE p.channel_id = ${channelId}::uuid AND p.woo_id = v.w`);
    }
  });
}

export type MscSearchQuery = { q: string; i: number; c: number; p: number };
/** Kartların sitelerdeki (yayın kaydı Woo id ile) gerçek aramaları; siteler birleşir (gösterim toplanır, sıra gösterim ağırlıklı), ilk 15. */
export async function getMscSearchQueries(tenantId: string, mscIds: string[]): Promise<Record<string, MscSearchQuery[]>> {
  if (!mscIds.length) return {};
  const r = (await withTenant(tenantId, (tx) => tx.execute(sql`
    SELECT m.msc_id, p.top_queries FROM msc_publications m
    JOIN gsc_product_pages p ON p.channel_id = m.channel_id AND p.woo_id = m.woo_product_id
    WHERE m.msc_id IN (${sql.join(mscIds.map((id) => sql`${id}::uuid`), sql`, `)}) AND m.status = 'published' AND p.impressions > 0`))) as any[];
  const acc = new Map<string, Map<string, { i: number; c: number; ps: number }>>();
  for (const x of r) {
    const m = acc.get(String(x.msc_id)) ?? new Map();
    for (const q of (x.top_queries ?? []) as MscSearchQuery[]) {
      const o = m.get(q.q) ?? { i: 0, c: 0, ps: 0 };
      o.i += q.i; o.c += q.c; o.ps += q.p * q.i;
      m.set(q.q, o);
    }
    acc.set(String(x.msc_id), m);
  }
  const out: Record<string, MscSearchQuery[]> = {};
  for (const [id, m] of acc) out[id] = [...m].map(([q, o]) => ({ q, i: o.i, c: o.c, p: Math.round((o.ps / Math.max(1, o.i)) * 10) / 10 })).sort((a, b) => b.i - a.i).slice(0, 15);
  return out;
}

// ── Dizin Durumu (0208, URL Inspection) ───────────────────────────────────────
const TODAY = sql`(now() AT TIME ZONE 'Europe/Istanbul')::date`;

export interface GscInspectClaim { property: string; storeUrl: string; remaining: number }

/** Denetim kilidi (15 dk sonra bayat) + gün değiştiyse sayaç sıfırlanır. Kota dolmuşsa ya da başka tur sürüyorsa null. */
export async function claimGscInspect(tenantId: string, channelId: string): Promise<GscInspectClaim | null> {
  const r = (await withTenant(tenantId, (tx) => tx.execute(sql`
    UPDATE gsc_sites s SET inspect_running_since = now(),
      inspect_count = CASE WHEN s.inspect_day = ${TODAY} THEN s.inspect_count ELSE 0 END, inspect_day = ${TODAY}
    FROM channels c
    WHERE s.channel_id = ${channelId}::uuid AND c.id = s.channel_id
      AND (s.inspect_running_since IS NULL OR s.inspect_running_since < now() - interval '15 minutes')
      AND s.inspect_daily_cap > CASE WHEN s.inspect_day = ${TODAY} THEN s.inspect_count ELSE 0 END
    RETURNING s.property, c.store_url, s.inspect_daily_cap - s.inspect_count AS remaining`))) as any[];
  const x = r[0];
  return x ? { property: String(x.property), storeUrl: String(x.store_url), remaining: Math.max(0, Number(x.remaining)) } : null;
}

export interface GscInspectTarget { wooId: number; url: string }

/** Denetlenecek ürünler: gösterimsiz; hiç denetlenmemiş önce, sonra hatalı (1 gün), dizinde olmayan (7 gün), dizindeki (30 gün). */
export async function listGscInspectTargets(tenantId: string, channelId: string, limit: number): Promise<GscInspectTarget[]> {
  const r = (await withTenant(tenantId, (tx) => tx.execute(sql`
    SELECT woo_id, url FROM gsc_product_pages
    WHERE channel_id = ${channelId}::uuid AND url IS NOT NULL AND impressions = 0
      AND (idx_inspected_at IS NULL
        OR (idx_error IS NOT NULL AND idx_inspected_at < now() - interval '1 day')
        OR (idx_error IS NULL AND coalesce(idx_verdict, '') <> 'PASS' AND idx_inspected_at < now() - interval '7 days')
        OR (idx_error IS NULL AND idx_verdict = 'PASS' AND idx_inspected_at < now() - interval '30 days'))
    ORDER BY idx_inspected_at NULLS FIRST, woo_id
    LIMIT ${Math.max(0, Math.min(500, limit))}`))) as any[];
  return r.map((x) => ({ wooId: Number(x.woo_id), url: String(x.url) }));
}

export interface GscInspectionSave {
  wooId: number; verdict: string; coverageState: string; indexingState: string; pageFetchState: string; robotsTxtState: string;
  lastCrawlTime: string | null; googleCanonical: string; userCanonical: string; inSitemap: boolean | null; error: string;
}

/** Denetim sonuçlarını yazar + bugünkü sayaca `used` ekler. */
export async function saveGscInspections(tenantId: string, channelId: string, items: GscInspectionSave[], used: number): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const now = new Date();
    for (const it of items) {
      await tx.update(PP).set({
        idxVerdict: it.verdict || null, idxCoverage: it.coverageState || null, idxState: it.indexingState || null, idxFetch: it.pageFetchState || null,
        idxRobots: it.robotsTxtState || null, idxLastCrawl: it.lastCrawlTime ? new Date(it.lastCrawlTime) : null,
        idxGoogleCanonical: it.googleCanonical || null, idxUserCanonical: it.userCanonical || null, idxInSitemap: it.inSitemap,
        idxError: it.error ? it.error.slice(0, 300) : null, idxInspectedAt: now,
      }).where(and(eq(PP.channelId, channelId), eq(PP.wooId, it.wooId)));
    }
    if (used > 0) await tx.execute(sql`UPDATE gsc_sites SET inspect_count = inspect_count + ${used} WHERE channel_id = ${channelId}::uuid`);
  });
}

export async function finishGscInspect(tenantId: string, channelId: string, error: string | null): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(S).set({
    inspectRunningSince: null, inspectError: error ? error.slice(0, 500) : null, inspectErrorAt: error ? new Date() : null,
  }).where(eq(S.channelId, channelId)));
}

export async function setGscInspectCap(tenantId: string, channelId: string, cap: number): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(S).set({ inspectDailyCap: Math.max(0, Math.min(1800, Math.round(cap))), updatedAt: new Date() }).where(eq(S.channelId, channelId)));
}

/** Worker (RLS-bypass): bugünkü kotası dolmamış, denetlenecek ürünü olan siteler. */
export async function listDueGscInspections(): Promise<{ tenantId: string; channelId: string }[]> {
  const r = (await getDb().execute(sql`
    SELECT s.tenant_id, s.channel_id FROM gsc_sites s
    JOIN tenant_search_console t ON t.tenant_id = s.tenant_id AND t.refresh_token_enc IS NOT NULL
    JOIN channels c ON c.id = s.channel_id AND c.status = true
    WHERE s.inspect_daily_cap > 0 AND s.pages_count > 0
      AND (s.inspect_running_since IS NULL OR s.inspect_running_since < now() - interval '15 minutes')
      AND (s.inspect_day IS DISTINCT FROM ${TODAY} OR s.inspect_count < s.inspect_daily_cap)
      AND (s.inspect_error_at IS NULL OR s.inspect_error_at < now() - interval '2 hours')
      AND EXISTS (SELECT 1 FROM gsc_product_pages p WHERE p.channel_id = s.channel_id AND p.url IS NOT NULL AND p.impressions = 0
        AND (p.idx_inspected_at IS NULL OR p.idx_inspected_at < now() - interval '1 day'))`)) as any[];
  return r.map((x) => ({ tenantId: String(x.tenant_id), channelId: String(x.channel_id) }));
}

export interface GscIndexDbRow {
  wooId: number; mscId: string | null; name: string; sku: string | null; url: string | null; path: string; impressions: number;
  verdict: string | null; coverage: string | null; state: string | null; fetch: string | null; robots: string | null;
  lastCrawl: string | null; googleCanonical: string | null; userCanonical: string | null; inSitemap: boolean | null; error: string | null; inspectedAt: string | null;
}

export async function listGscIndexRows(tenantId: string, channelId: string): Promise<GscIndexDbRow[]> {
  const iso = (c: string) => sql.raw(`to_char(p.${c} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`);
  const r = (await withTenant(tenantId, (tx) => tx.execute(sql`
    SELECT p.woo_id, mp.msc_id, p.name, p.sku, p.url, p.path, p.impressions, p.idx_verdict, p.idx_coverage, p.idx_state, p.idx_fetch, p.idx_robots,
      ${iso("idx_last_crawl")} AS last_crawl, p.idx_google_canonical, p.idx_user_canonical, p.idx_in_sitemap, p.idx_error, ${iso("idx_inspected_at")} AS inspected_at
    FROM gsc_product_pages p
    LEFT JOIN LATERAL (SELECT m.msc_id FROM msc_publications m WHERE m.channel_id = p.channel_id AND m.woo_product_id = p.woo_id AND m.status = 'published' LIMIT 1) mp ON true
    WHERE p.channel_id = ${channelId}::uuid`))) as any[];
  return r.map((x) => ({
    wooId: Number(x.woo_id), mscId: x.msc_id ? String(x.msc_id) : null, name: String(x.name), sku: x.sku ?? null, url: x.url ?? null, path: String(x.path),
    impressions: Number(x.impressions ?? 0), verdict: x.idx_verdict ?? null, coverage: x.idx_coverage ?? null, state: x.idx_state ?? null, fetch: x.idx_fetch ?? null,
    robots: x.idx_robots ?? null, lastCrawl: x.last_crawl ?? null, googleCanonical: x.idx_google_canonical ?? null, userCanonical: x.idx_user_canonical ?? null,
    inSitemap: x.idx_in_sitemap ?? null, error: x.idx_error ?? null, inspectedAt: x.inspected_at ?? null,
  }));
}
