// Rakip ürün keşfi: öneriler (bizim kart ↔ rakip URL), hedef keşif özeti, takipli linklerin sitemap lastmod'u.
import { sql } from "drizzle-orm";
import { withTenant, getDb } from "./client";

const uuids = (ids: string[]) => sql`${`{${ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)).join(",")}}`}::uuid[]`;

/** Eşleştirmeye girecek kartlar: en az bir kanalda yayında olanlar. */
export async function listDiscoveryProducts(tenantId: string): Promise<{ id: string; name: string; brand: string | null; barcode: string | null; modelNo: string | null }[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`select m.id, m.name, m.brand, m.barcode, m.model_no from master_stock_cards m
      where m.deleted_at is null and m.name <> ''
        and exists (select 1 from msc_publications p where p.msc_id = m.id and p.status = 'published')`)) as unknown as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), name: String(r.name), brand: (r.brand as string) ?? null, barcode: (r.barcode as string) ?? null, modelNo: (r.model_no as string) ?? null }));
  });
}

/** Keşif özetini birleştirerek yaz (jsonb ||). */
export async function patchTargetDiscovery(tenantId: string, targetId: string, patch: Record<string, unknown>): Promise<void> {
  await withTenant(tenantId, (tx) => tx.execute(sql`update scrape_targets set discovery = discovery || ${JSON.stringify(patch)}::jsonb, updated_at = now() where id = ${targetId}::uuid`));
}

export interface TrackedLink { id: string; mscId: string | null; url: string; sitemapLastmod: string | null }
export async function listTrackedLinksForTarget(tenantId: string, targetId: string): Promise<TrackedLink[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`select id, msc_id, url, sitemap_lastmod from competitor_links where target_id = ${targetId}::uuid`)) as unknown as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), mscId: (r.msc_id as string) ?? null, url: String(r.url), sitemapLastmod: (r.sitemap_lastmod as string) ?? null }));
  });
}
export async function setLinkLastmods(tenantId: string, rows: { id: string; lastmod: string }[]): Promise<void> {
  if (!rows.length) return;
  await withTenant(tenantId, async (tx) => {
    for (let i = 0; i < rows.length; i += 500) {
      const part = rows.slice(i, i + 500);
      await tx.execute(sql`update competitor_links l set sitemap_lastmod = v.lm from (values ${sql.join(part.map((r) => sql`(${r.id}::uuid, ${r.lastmod})`), sql`, `)}) v(id, lm) where l.id = v.id`);
    }
  });
}

/** Öneri üretiminde atlanacak çiftler: zaten takipte olanlar + kullanıcının kabul/ret ettiği öneriler. */
export async function getSuggestionSkipKeys(tenantId: string, targetId: string): Promise<Set<string>> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`select msc_id, url from competitor_links where target_id = ${targetId}::uuid and msc_id is not null
      union select msc_id, url from competitor_suggestions where target_id = ${targetId}::uuid and status <> 'suggested'`)) as unknown as { msc_id: string; url: string }[];
    return new Set(rows.map((r) => `${r.msc_id}|${r.url}`));
  });
}

export interface SuggestionWrite {
  mscId: string; url: string; urlTitle: string | null; method: string; score: number; verdict: string; reasons: string[]; verified: boolean;
  pageName: string | null; pageGtin: string | null; pageBrand: string | null; pagePrice: number | null; pageCurrency: string | null; pageInStock: boolean | null; pageImage: string | null;
  aiPriority: boolean; lastmod: string | null;
}
/** Hedefin bekleyen önerilerini yenileriyle değiştir (kabul/ret edilenler korunur). */
export async function replaceTargetSuggestions(tenantId: string, targetId: string, rows: SuggestionWrite[]): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.execute(sql`delete from competitor_suggestions where target_id = ${targetId}::uuid and status = 'suggested'`);
    for (let i = 0; i < rows.length; i += 300) {
      const part = rows.slice(i, i + 300);
      await tx.execute(sql`insert into competitor_suggestions (tenant_id, target_id, msc_id, url, url_title, method, score, verdict, reasons, verified,
          page_name, page_gtin, page_brand, page_price, page_currency, page_in_stock, page_image, ai_priority, lastmod)
        values ${sql.join(part.map((r) => sql`(${tenantId}::uuid, ${targetId}::uuid, ${r.mscId}::uuid, ${r.url}, ${r.urlTitle}, ${r.method}, ${r.score}, ${r.verdict}, ${JSON.stringify(r.reasons)}::jsonb, ${r.verified},
          ${r.pageName}, ${r.pageGtin}, ${r.pageBrand}, ${r.pagePrice}, ${r.pageCurrency}, ${r.pageInStock}, ${r.pageImage}, ${r.aiPriority}, ${r.lastmod})`), sql`, `)}
        on conflict (target_id, msc_id, url) do nothing`);
    }
  });
}

export interface CompetitorSuggestionRow {
  id: string; targetId: string; targetName: string; mscId: string; mscName: string; mscSku: string | null; mscBarcode: string | null; mscImage: string | null;
  /** Kartın yayınlandığı tedarikçi (feed/tedarikçi adı); kaynaksız kart = null (Manuel). */
  mscSupplier: string | null;
  url: string; urlTitle: string | null; method: string; score: number; verdict: string; reasons: string[]; verified: boolean;
  pageName: string | null; pageGtin: string | null; pagePrice: number | null; pageInStock: boolean | null; pageImage: string | null;
  aiPriority: boolean; lastmod: string | null; status: string;
}
export interface SuggestionFilters { targetId?: string; confidence?: "strong" | "review"; onlyAi?: boolean; search?: string }
const suggestionWhere = (tenantId: string, f: SuggestionFilters) => {
  const c = [sql`s.tenant_id = ${tenantId}::uuid`, sql`s.status = 'suggested'`];
  if (f.targetId) c.push(sql`s.target_id = ${f.targetId}::uuid`);
  if (f.confidence === "strong") c.push(sql`s.verdict = 'accept'`);
  if (f.confidence === "review") c.push(sql`s.verdict <> 'accept'`);
  if (f.onlyAi) c.push(sql`s.ai_priority`);
  if (f.search?.trim()) { const like = `%${f.search.trim().replace(/[\\%_]/g, (x) => "\\" + x)}%`; c.push(sql`(m.name ilike ${like} or m.sku ilike ${like} or m.barcode ilike ${like} or s.url ilike ${like} or s.page_name ilike ${like})`); }
  return sql.join(c, sql` and `);
};
export async function listCompetitorSuggestions(tenantId: string, q: { pageIndex: number; pageSize: number }, f: SuggestionFilters = {}): Promise<{ rows: CompetitorSuggestionRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const where = suggestionWhere(tenantId, f);
    const rows = (await tx.execute(sql`select s.*, s.score::float8 sc, s.page_price::float8 pp, t.name target_name, m.name msc_name, m.sku msc_sku, m.barcode msc_barcode, m.images->>0 msc_image,
        coalesce(sup.name, fsup.name, sf.name) msc_supplier
      from competitor_suggestions s join scrape_targets t on t.id = s.target_id join master_stock_cards m on m.id = s.msc_id
      left join suppliers sup on sup.id = m.supplier_id left join supplier_feeds sf on sf.id = m.feed_id left join suppliers fsup on fsup.id = sf.supplier_id
      where ${where} order by (s.verdict = 'accept') desc, s.verified desc, s.ai_priority desc, s.score desc, s.id
      limit ${q.pageSize} offset ${q.pageIndex * q.pageSize}`)) as unknown as Record<string, unknown>[];
    const [cnt] = (await tx.execute(sql`select count(*)::int c from competitor_suggestions s join master_stock_cards m on m.id = s.msc_id where ${where}`)) as unknown as { c: number }[];
    return {
      total: cnt?.c ?? 0,
      rows: rows.map((r) => ({
        id: String(r.id), targetId: String(r.target_id), targetName: String(r.target_name), mscId: String(r.msc_id), mscName: String(r.msc_name ?? ""),
        mscSku: (r.msc_sku as string) ?? null, mscBarcode: (r.msc_barcode as string) ?? null, mscImage: (r.msc_image as string) ?? null,
        mscSupplier: (r.msc_supplier as string) ?? null,
        url: String(r.url), urlTitle: (r.url_title as string) ?? null, method: String(r.method), score: Number(r.sc ?? 0), verdict: String(r.verdict),
        reasons: (r.reasons as string[]) ?? [], verified: !!r.verified, pageName: (r.page_name as string) ?? null, pageGtin: (r.page_gtin as string) ?? null,
        pagePrice: r.pp == null ? null : Number(r.pp), pageInStock: r.page_in_stock == null ? null : !!r.page_in_stock, pageImage: (r.page_image as string) ?? null,
        aiPriority: !!r.ai_priority, lastmod: (r.lastmod as string) ?? null, status: String(r.status),
      })),
    };
  });
}

/** Önerileri işaretle; kabul edilenler için (msc, hedef, url) döner — takip linki açmak çağıranın işi (paket limiti orada). */
export async function setSuggestionsStatus(tenantId: string, ids: string[], status: "accepted" | "rejected"): Promise<{ mscId: string; targetId: string; url: string }[]> {
  if (!ids.length) return [];
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`update competitor_suggestions set status = ${status}, updated_at = now()
      where id = any(${uuids(ids)}) and status = 'suggested' returning msc_id, target_id, url`)) as unknown as { msc_id: string; target_id: string; url: string }[];
    return rows.map((r) => ({ mscId: String(r.msc_id), targetId: String(r.target_id), url: String(r.url) }));
  });
}
/** Filtreye uyan tüm bekleyen önerilerin id'leri (toplu "takibe al" için). */
export async function listSuggestionIds(tenantId: string, f: SuggestionFilters, limit = 5000): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`select s.id from competitor_suggestions s join master_stock_cards m on m.id = s.msc_id where ${suggestionWhere(tenantId, f)}
      order by (s.verdict = 'accept') desc, s.score desc limit ${limit}`)) as unknown as { id: string }[];
    return rows.map((r) => String(r.id));
  });
}
export async function suggestionCounts(tenantId: string): Promise<{ targetId: string; pending: number; strong: number; ai: number; lastChecked: string | null }[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`select target_id, count(*)::int pending, count(*) filter (where verdict = 'accept')::int strong, count(*) filter (where ai_priority)::int ai,
        max(checked_at)::text last_checked
      from competitor_suggestions where tenant_id = ${tenantId}::uuid and status = 'suggested' group by 1`)) as unknown as Record<string, unknown>[];
    return rows.map((r) => ({ targetId: String(r.target_id), pending: Number(r.pending), strong: Number(r.strong), ai: Number(r.ai), lastChecked: r.last_checked ? new Date(String(r.last_checked)).toISOString() : null }));
  });
}

/** Worker (RLS-dışı): sitemap izlemesi açık aktif hedefler. */
export async function listWatchTargets(): Promise<{ id: string; tenantId: string; lastWatchAt: Date | null; discoveredAt: string | null }[]> {
  const rows = (await getDb().execute(sql`select id, tenant_id, last_watch_at, discovery->>'at' disc_at from scrape_targets where active and sitemap_watch and kind = 'site'`)) as unknown as Record<string, unknown>[];
  return rows.map((r) => ({ id: String(r.id), tenantId: String(r.tenant_id), lastWatchAt: r.last_watch_at ? new Date(r.last_watch_at as string) : null, discoveredAt: (r.disc_at as string) ?? null }));
}
/** Worker (RLS-dışı): keşif gereken aktif hedefler — hiç keşfedilmemiş ya da son keşfi 7 günden eski; sırada/çalışan hariç
 *  (3 saatten eski "sırada" takılı sayılır — deploy işi öldürmüş olabilir); hata verdiyse 1 gün beklenir. Kuyruğa alınanlar
 *  aynı sorguda "queued" işaretlenir (çift kuyruğa girmesin). */
export async function claimTargetsNeedingDiscovery(): Promise<{ id: string; tenantId: string }[]> {
  const rows = (await getDb().execute(sql`update scrape_targets t set discovery = t.discovery || jsonb_build_object('state', 'queued', 'phase', 'Sırada', 'queuedAt', now()::text)
    where t.active and t.kind = 'site' and (coalesce(t.base_url, '') <> '' or t.sitemap_url is not null)
      and (coalesce(t.discovery->>'state', '') not in ('queued', 'running') or coalesce((t.discovery->>'queuedAt')::timestamptz, 'epoch') < now() - interval '3 hours')
      and (t.discovery->>'at' is null or (t.discovery->>'at')::timestamptz < now() - interval '7 days')
      and not (coalesce(t.discovery->>'state', '') = 'error' and coalesce((t.discovery->>'errorAt')::timestamptz, 'epoch') > now() - interval '1 day')
    returning t.id, t.tenant_id`)) as unknown as Record<string, unknown>[];
  return rows.map((r) => ({ id: String(r.id), tenantId: String(r.tenant_id) }));
}
export async function setTargetLastWatch(id: string, at: Date): Promise<void> {
  await getDb().execute(sql`update scrape_targets set last_watch_at = ${at.toISOString()}::timestamptz where id = ${id}::uuid`);
}

/** Bekleyen öneriler (id listesi) — takibe alırken paket limiti kontrolü için. */
export async function getPendingSuggestionsByIds(tenantId: string, ids: string[]): Promise<{ id: string; mscId: string; targetId: string; url: string; compName: string | null }[]> {
  if (!ids.length) return [];
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`select id, msc_id, target_id, url, coalesce(page_name, url_title) comp_name from competitor_suggestions where id = any(${uuids(ids)}) and status = 'suggested'
      order by (verdict = 'accept') desc, score desc`)) as unknown as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), mscId: String(r.msc_id), targetId: String(r.target_id), url: String(r.url), compName: (r.comp_name as string) ?? null }));
  });
}


// ——— Sıralı sayfa doğrulaması (worker) ———

export interface SuggestionMatchWrite { mscId: string; url: string; urlTitle: string | null; method: string; score: number; verdict: string; reasons: string[]; aiPriority: boolean; lastmod: string | null }
/** Keşif eşleşmelerini birleştir: yeni çift eklenir; var olanın eşleşme bilgisi güncellenir (doğrulanmışsa sayfa kararı korunur),
 *  doğrulama verisi (sayfa adı/görsel/fiyat) saklanır. lastmod değiştiyse yeniden doğrulanmak üzere checked_at sıfırlanır.
 *  Bu turda üretilmeyen bekleyen öneriler silinir. */
export async function mergeTargetSuggestions(tenantId: string, targetId: string, rows: SuggestionMatchWrite[]): Promise<{ inserted: number; removed: number }> {
  return withTenant(tenantId, async (tx) => {
    const [{ now }] = (await tx.execute(sql`select now()::text now`)) as unknown as { now: string }[];
    let inserted = 0;
    for (let i = 0; i < rows.length; i += 300) {
      const part = rows.slice(i, i + 300);
      const r = (await tx.execute(sql`insert into competitor_suggestions (tenant_id, target_id, msc_id, url, url_title, method, score, verdict, reasons, ai_priority, lastmod)
        values ${sql.join(part.map((x) => sql`(${tenantId}::uuid, ${targetId}::uuid, ${x.mscId}::uuid, ${x.url}, ${x.urlTitle}, ${x.method}, ${x.score}, ${x.verdict}, ${JSON.stringify(x.reasons)}::jsonb, ${x.aiPriority}, ${x.lastmod})`), sql`, `)}
        on conflict (target_id, msc_id, url) do update set
          url_title = excluded.url_title, ai_priority = excluded.ai_priority, lastmod = excluded.lastmod, updated_at = now(),
          method = case when competitor_suggestions.verified then competitor_suggestions.method else excluded.method end,
          score = case when competitor_suggestions.verified then competitor_suggestions.score else excluded.score end,
          verdict = case when competitor_suggestions.verified then competitor_suggestions.verdict else excluded.verdict end,
          reasons = case when competitor_suggestions.verified then competitor_suggestions.reasons else excluded.reasons end,
          checked_at = case when excluded.lastmod is distinct from competitor_suggestions.lastmod and competitor_suggestions.lastmod is not null then null else competitor_suggestions.checked_at end
        where competitor_suggestions.status = 'suggested'
        returning (xmax = 0) ins`)) as unknown as { ins: boolean }[];
      inserted += r.filter((x) => x.ins).length;
    }
    const del = (await tx.execute(sql`delete from competitor_suggestions where target_id = ${targetId}::uuid and status = 'suggested' and updated_at < ${now}::timestamptz returning id`)) as unknown as unknown[];
    return { inserted, removed: del.length };
  });
}

/** Sıradaki doğrulanacak öneriler: AI öncelikli, güçlü, yüksek puanlı önce. */
/** Öneri sayfalarının fiyatı bu süreden eskiyse yeniden okunur (Ürün Önerileri'ndeki rakip fiyatı bayatlamasın). */
export const SUGGESTION_REFRESH = "2 hours";
export async function listSuggestionsToVerify(tenantId: string, targetId: string, limit: number): Promise<{ id: string; mscId: string; url: string }[]> {
  return withTenant(tenantId, async (tx) => {
    // Hiç bakılmamışlar önce; sonra fiyatı SUGGESTION_REFRESH'ten eski olanlar en eskiden başlayarak (öneri fiyatı tazelenir).
    const rows = (await tx.execute(sql`select id, msc_id, url from competitor_suggestions where target_id = ${targetId}::uuid and status = 'suggested'
        and (checked_at is null or checked_at < now() - ${SUGGESTION_REFRESH}::interval)
      order by (checked_at is null) desc, checked_at nulls first, ai_priority desc, (verdict = 'accept') desc, score desc, id limit ${limit}`)) as unknown as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), mscId: String(r.msc_id), url: String(r.url) }));
  });
}
export async function getDiscoveryProductsByIds(tenantId: string, ids: string[]): Promise<{ id: string; name: string; brand: string | null; barcode: string | null; modelNo: string | null }[]> {
  if (!ids.length) return [];
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`select id, name, brand, barcode, model_no from master_stock_cards where id = any(${uuids(ids)})`)) as unknown as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), name: String(r.name), brand: (r.brand as string) ?? null, barcode: (r.barcode as string) ?? null, modelNo: (r.model_no as string) ?? null }));
  });
}
export interface SuggestionCheck {
  dismiss?: boolean; error?: string | null;
  match?: { method: string; score: number; verdict: string; reasons: string[] } | null;
  page?: { name: string | null; gtin: string | null; brand: string | null; price: number | null; currency: string | null; inStock: boolean | null; image: string | null } | null;
}
/** Doğrulama sonucu: bambaşka ürün → auto_rejected (bir daha önerilmez); eşleşme kararı + sayfa verisi; erişim hatası → yalnız işaret. */
export async function saveSuggestionCheck(tenantId: string, id: string, c: SuggestionCheck): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    if (c.dismiss) { await tx.execute(sql`update competitor_suggestions set status = 'auto_rejected', checked_at = now(), check_error = null, updated_at = now() where id = ${id}::uuid`); return; }
    const p = c.page;
    await tx.execute(sql`update competitor_suggestions set checked_at = now(), check_error = ${c.error ?? null},
      ${c.match ? sql`verified = true, method = ${c.match.method}, score = ${c.match.score}, verdict = ${c.match.verdict}, reasons = ${JSON.stringify(c.match.reasons)}::jsonb,` : sql``}
      ${p ? sql`page_name = ${p.name}, page_gtin = ${p.gtin}, page_brand = ${p.brand}, page_price = ${p.price}, page_currency = ${p.currency}, page_in_stock = ${p.inStock}, page_image = ${p.image},` : sql``}
      updated_at = updated_at where id = ${id}::uuid`);
  });
}
export async function suggestionVerifyStats(tenantId: string, targetId: string): Promise<{ total: number; strong: number; verified: number; pending: number; dismissed: number }> {
  return withTenant(tenantId, async (tx) => {
    const [r] = (await tx.execute(sql`select count(*) filter (where status = 'suggested')::int total, count(*) filter (where status = 'suggested' and verdict = 'accept')::int strong,
        count(*) filter (where status = 'suggested' and verified)::int verified, count(*) filter (where status = 'suggested' and checked_at is null)::int pending,
        count(*) filter (where status = 'auto_rejected')::int dismissed
      from competitor_suggestions where target_id = ${targetId}::uuid`)) as unknown as Record<string, unknown>[];
    return { total: Number(r?.total ?? 0), strong: Number(r?.strong ?? 0), verified: Number(r?.verified ?? 0), pending: Number(r?.pending ?? 0), dismissed: Number(r?.dismissed ?? 0) };
  });
}
/** Worker (RLS-dışı): doğrulanmayı ya da fiyatı tazelenmeyi bekleyen önerisi olan aktif hedefler. */
export async function listTargetsNeedingVerify(): Promise<{ tenantId: string; targetId: string; pending: number }[]> {
  const rows = (await getDb().execute(sql`select s.tenant_id, s.target_id, count(*)::int pending from competitor_suggestions s join scrape_targets t on t.id = s.target_id
    where t.active and s.status = 'suggested' and (s.checked_at is null or s.checked_at < now() - ${SUGGESTION_REFRESH}::interval) group by 1, 2`)) as unknown as Record<string, unknown>[];
  return rows.map((r) => ({ tenantId: String(r.tenant_id), targetId: String(r.target_id), pending: Number(r.pending) }));
}
