// SEO > Site Sağlığı (0216): son denetim sonucu + içerik sayıları + toplu eylem için ürün kimlikleri.
import { sql } from "drizzle-orm";
import { withTenant, getDb } from "./client";

const rowsOf = <T,>(r: unknown): T[] => ((r as { rows?: T[] }).rows ?? r) as T[];

export interface SiteHealthRecord { channelId: string; result: unknown | null; checkedAt: string | null; running: boolean; lastError: string | null }

export async function getSiteHealth(tid: string, channelId: string): Promise<SiteHealthRecord | null> {
  const [r] = rowsOf<any>(await withTenant(tid, (tx) => tx.execute(sql`
    SELECT channel_id, result, to_char(checked_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS checked_at,
      (running_since IS NOT NULL AND running_since > now() - interval '20 minutes') AS running, last_error
    FROM seo_site_health WHERE channel_id = ${channelId}::uuid`)));
  return r ? { channelId: String(r.channel_id), result: r.result ?? null, checkedAt: r.checked_at ?? null, running: !!r.running, lastError: r.last_error ?? null } : null;
}

/** Kilit: çalışan (20 dk içinde başlamış) denetim varsa false. */
export async function claimSiteHealth(tid: string, channelId: string): Promise<boolean> {
  const r = rowsOf<unknown>(await withTenant(tid, (tx) => tx.execute(sql`
    INSERT INTO seo_site_health (channel_id, tenant_id, running_since) VALUES (${channelId}::uuid, ${tid}::uuid, now())
    ON CONFLICT (channel_id) DO UPDATE SET running_since = now(), updated_at = now()
      WHERE seo_site_health.running_since IS NULL OR seo_site_health.running_since < now() - interval '20 minutes'
    RETURNING channel_id`)));
  return r.length > 0;
}

export async function finishSiteHealth(tid: string, channelId: string, out: { result?: unknown; error?: string | null }): Promise<void> {
  await withTenant(tid, (tx) => tx.execute(out.result !== undefined
    ? sql`UPDATE seo_site_health SET result = ${JSON.stringify(out.result)}::jsonb, checked_at = now(), running_since = NULL, last_error = NULL, updated_at = now() WHERE channel_id = ${channelId}::uuid`
    : sql`UPDATE seo_site_health SET running_since = NULL, last_error = ${(out.error ?? "").slice(0, 500)}, updated_at = now() WHERE channel_id = ${channelId}::uuid`));
}

/** Worker (RLS-bypass): Search Console'a bağlı, ~24 saattir denetlenmemiş aktif mağaza siteleri. */
export async function listDueSiteHealth(maxAgeHours = 24): Promise<{ tenantId: string; channelId: string }[]> {
  const r = rowsOf<any>(await getDb().execute(sql`
    SELECT s.tenant_id, s.channel_id FROM gsc_sites s
    JOIN tenant_search_console t ON t.tenant_id = s.tenant_id AND t.refresh_token_enc IS NOT NULL
    JOIN channels c ON c.id = s.channel_id AND c.status = true AND c.purpose = 'store'
    LEFT JOIN seo_site_health h ON h.channel_id = s.channel_id
    WHERE s.synced_through IS NOT NULL
      AND (h.running_since IS NULL OR h.running_since < now() - interval '20 minutes')
      AND (h.checked_at IS NULL OR h.checked_at < now() - make_interval(hours => ${maxAgeHours}))
      AND (h.updated_at IS NULL OR h.last_error IS NULL OR h.updated_at < now() - interval '2 hours')
    ORDER BY h.checked_at NULLS FIRST LIMIT 5`));
  return r.map((x) => ({ tenantId: String(x.tenant_id), channelId: String(x.channel_id) }));
}

// Kart içeriği koşulları (yalnız bu sitede yayındaki kartlar).
const DESC_TEXT = sql`btrim(regexp_replace(regexp_replace(coalesce(m.long_description, ''), '<[^>]*>', ' ', 'g'), '\s+', ' ', 'g'))`;
const CONTENT_KEYS = ["no_desc", "short_desc", "no_meta_desc", "dup_name"] as const;
export type SiteHealthContentKey = (typeof CONTENT_KEYS)[number];
function cond(key: SiteHealthContentKey, channelId: string) {
  switch (key) {
    case "no_desc": return sql`${DESC_TEXT} = ''`;
    case "short_desc": return sql`${DESC_TEXT} <> '' AND array_length(regexp_split_to_array(${DESC_TEXT}, ' '), 1) < 50`;
    case "no_meta_desc": return sql`btrim(coalesce(m.meta_description, '')) = ''`;
    case "dup_name": return sql`lower(btrim(m.name)) IN (SELECT lower(btrim(m2.name)) FROM msc_publications p2 JOIN master_stock_cards m2 ON m2.id = p2.msc_id
      WHERE p2.channel_id = ${channelId}::uuid AND p2.status = 'published' AND m2.deleted_at IS NULL GROUP BY 1 HAVING count(*) > 1)`;
  }
}

export interface SiteHealthContent { published: number; noDesc: number; shortDesc: number; noMetaDesc: number; dupName: number }

export async function siteHealthContent(tid: string, channelId: string): Promise<SiteHealthContent> {
  const [r] = rowsOf<any>(await withTenant(tid, (tx) => tx.execute(sql`
    SELECT count(*) AS n,
      count(*) FILTER (WHERE ${cond("no_desc", channelId)}) AS no_desc,
      count(*) FILTER (WHERE ${cond("short_desc", channelId)}) AS short_desc,
      count(*) FILTER (WHERE ${cond("no_meta_desc", channelId)}) AS no_meta,
      count(*) FILTER (WHERE ${cond("dup_name", channelId)}) AS dup
    FROM msc_publications p JOIN master_stock_cards m ON m.id = p.msc_id
    WHERE p.channel_id = ${channelId}::uuid AND p.status = 'published' AND m.deleted_at IS NULL`)));
  return { published: Number(r?.n ?? 0), noDesc: Number(r?.no_desc ?? 0), shortDesc: Number(r?.short_desc ?? 0), noMetaDesc: Number(r?.no_meta ?? 0), dupName: Number(r?.dup ?? 0) };
}

/**
 * Toplu eylem: sorunun ürün kartları (en çok `limit`, varsayılan 1000 = Toplu SEO Editörü planı sınırı).
 * Google anahtarları (not_indexed / indexed_no_impr) Dizin Durumu sonuçlarından; önce kilitli içerikli kartlar sona.
 */
export async function siteHealthIssueMscIds(tid: string, channelId: string, key: string, limit = 1000): Promise<string[]> {
  const lim = Math.max(1, Math.min(1000, Math.round(limit)));
  let q;
  if ((CONTENT_KEYS as readonly string[]).includes(key)) {
    q = sql`SELECT m.id FROM msc_publications p JOIN master_stock_cards m ON m.id = p.msc_id
      WHERE p.channel_id = ${channelId}::uuid AND p.status = 'published' AND m.deleted_at IS NULL AND ${cond(key as SiteHealthContentKey, channelId)}
      ORDER BY m.updated_at DESC LIMIT ${lim}`;
  } else if (key === "not_indexed" || key === "indexed_no_impr") {
    const cond = key === "indexed_no_impr"
      ? sql`g.idx_verdict = 'PASS'`
      : sql`g.idx_verdict IS DISTINCT FROM 'PASS' AND (g.idx_coverage ILIKE '%crawled%' OR g.idx_coverage ILIKE '%discovered%' OR g.idx_coverage ILIKE '%duplicate%')`;
    q = sql`SELECT DISTINCT ON (p.msc_id) p.msc_id AS id FROM gsc_product_pages g
      JOIN msc_publications p ON p.channel_id = g.channel_id AND p.woo_product_id = g.woo_id AND p.status = 'published'
      WHERE g.channel_id = ${channelId}::uuid AND g.impressions = 0 AND g.idx_inspected_at IS NOT NULL AND g.idx_error IS NULL AND ${cond}
      LIMIT ${lim}`;
  } else throw new Error("Bilinmeyen sorun türü.");
  return rowsOf<{ id: string }>(await withTenant(tid, (tx) => tx.execute(q))).map((r) => String(r.id));
}
