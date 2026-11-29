"use server";
// SEO > Sıralama Takibi: sitedeki ürünlerin Google'daki ortalama sırası (Search Console verisinden; yalnız okuma).
import { getChannelCredentials, getGscSyncedThrough, gscPageAggregates, gscQueriesForPages, listGscProductPages, listGscSiteRows, type GscPageAggRow, type GscQueryRow } from "@velocity/db";
import { wpV2Request } from "@/lib/woo/client";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { addDays } from "@/lib/searchConsole/core";
import { bucketCounts, mergeRanks, pagePath, queryRanks, type ProductRank, type RankBucket, type RankQuery } from "@/lib/searchConsole/rank";
import { refreshGscProductStats, syncGscProductPages } from "@/lib/searchConsole/sync";

async function tenant(): Promise<string> {
  const session = await auth();
  const user = session?.user as { id?: string; memberships?: { tenantId: string; role: string }[] } | undefined;
  const tid = await currentTenantId();
  if (!user?.id || !tid || !user.memberships?.some((m) => m.tenantId === tid && m.role !== "supplier")) throw new Error("Bu işlem için yetkili oturum gerekiyor.");
  return tid;
}
type Res<T> = { ok: true; data: T } | { ok: false; error: string };
const safe = async <T,>(fn: () => Promise<T>): Promise<Res<T>> => { try { return { ok: true, data: await fn() }; } catch (e) { return { ok: false, error: (e as Error).message || "İşlem başarısız." }; } };
const DAYS = [7, 28, 90];

export type RankSite = { channelId: string; name: string; storeUrl: string; syncedThrough: string | null; pagesCount: number; pagesSyncedAt: string | null };
export async function rankSitesAction(): Promise<Res<RankSite[]>> {
  return safe(async () => (await listGscSiteRows(await tenant())).filter((s) => s.property)
    .map((s) => ({ channelId: s.channelId, name: s.name, storeUrl: s.storeUrl, syncedThrough: s.syncedThrough, pagesCount: s.pagesCount, pagesSyncedAt: s.pagesSyncedAt })));
}

// Süreç içi kısa önbellek: sayfalama/sıralama/süzgeç her tıklamada tüm hesabı yeniden yapmasın (veri günde bir değişir).
type Computed = { rows: ProductRank[]; cur: GscPageAggRow[]; from: string; to: string };
const cache = new Map<string, { at: number; v: Computed }>();
async function compute(tid: string, channelId: string, days: number): Promise<Computed | null> {
  const to = await getGscSyncedThrough(tid, channelId);
  if (!to) return null;
  const key = `${tid}:${channelId}:${days}:${to}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 120_000) return hit.v;
  const from = addDays(to, -(days - 1));
  const [products, cur, prev] = await Promise.all([
    listGscProductPages(tid, channelId),
    gscPageAggregates(tid, channelId, from, to),
    gscPageAggregates(tid, channelId, addDays(from, -days), addDays(from, -1)),
  ]);
  const v = { rows: mergeRanks(products, cur, prev), cur, from, to };
  if (cache.size > 50) cache.clear();
  cache.set(key, { at: Date.now(), v });
  return v;
}

export type RankPage = { rows: ProductRank[]; total: number; counts: Record<RankBucket, number>; products: number; from: string | null; to: string | null };
export async function rankingsAction(channelId: string, days: number, q: RankQuery): Promise<Res<RankPage>> {
  return safe(async () => {
    const tid = await tenant();
    const c = await compute(tid, channelId, DAYS.includes(days) ? days : 28);
    if (!c) return { rows: [], total: 0, counts: bucketCounts([]), products: 0, from: null, to: null };
    const page = queryRanks(c.rows, { ...q, pageSize: Math.min(100, Math.max(1, q.pageSize)) });
    return { ...page, counts: bucketCounts(c.rows), products: c.rows.length, from: c.from, to: c.to };
  });
}

/** Bir ürünün aramaları (ürün adresinin tüm www/http/kodlama varyantları). */
export async function productQueriesAction(channelId: string, path: string, days: number): Promise<Res<GscQueryRow[]>> {
  return safe(async () => {
    const tid = await tenant();
    const c = await compute(tid, channelId, DAYS.includes(days) ? days : 28);
    if (!c) return [];
    const pages = c.cur.filter((a) => pagePath(a.page) === path).map((a) => a.page);
    return gscQueriesForPages(tid, channelId, pages, c.from, c.to);
  });
}

/** Ürün adreslerini sitedeki güncel listeyle yeniler (Woo REST, yalnız okuma). */
export async function refreshProductPagesAction(channelId: string) {
  return safe(async () => {
    const tid = await tenant();
    const r = await syncGscProductPages(tid, channelId);
    const through = await getGscSyncedThrough(tid, channelId);
    if (through) await refreshGscProductStats(tid, channelId, through);
    for (const k of cache.keys()) if (k.startsWith(`${tid}:${channelId}:`)) cache.delete(k);
    return r;
  });
}

/** "Tümünü seç": süzgece uyan tüm satırların kimlikleri (kart varsa m:<msc>, yoksa w:<woo>). */
export async function rankingIdsAction(channelId: string, days: number, filter: RankQuery["filter"], search: string): Promise<string[]> {
  const tid = await tenant();
  const c = await compute(tid, channelId, DAYS.includes(days) ? days : 28);
  if (!c) return [];
  return queryRanks(c.rows, { filter, search, sort: [], pageIndex: 0, pageSize: 100_000 }).rows.map((r) => (r.mscId ? `m:${r.mscId}` : `w:${r.wooId}`));
}

/** Son 7 günde siteye eklenen blog yazısı sayısı (taslak dahil). Google'ın seri üretim kuralına karşı haftalık tempo uyarısı için. */
export async function weeklyBlogCountAction(channelId: string): Promise<Res<number>> {
  return safe(async () => {
    const tid = await tenant();
    const c = await getChannelCredentials(tid, channelId);
    if (!c) throw new Error("Site bulunamadı.");
    const after = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 19);
    let n = 0;
    for (let page = 1; page <= 5; page++) {
      const r = await wpV2Request(c, `/posts?per_page=100&page=${page}&after=${after}&status=publish,draft,pending,future,private&_fields=id`);
      if (!r.ok) throw new Error(`Site yazıları okunamadı (${r.status}).`);
      const arr = (await r.json()) as unknown[];
      n += Array.isArray(arr) ? arr.length : 0;
      if (!Array.isArray(arr) || arr.length < 100) break;
    }
    return n;
  });
}
