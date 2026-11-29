"use server";
// SEO > Dizin Durumu: sitedeki ürünlerin Google dizininde olup olmadığı (Search Console URL Inspection; yalnız okuma).
import { listGscIndexRows, listGscSiteRows, setGscInspectCap } from "@velocity/db";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { clampInspectCap, explainIndex, indexCounts, indexStatusOf, needsInspection, queryIndex, type IndexQuery, type IndexRow, type IndexStatus } from "@/lib/searchConsole/inspect";
import { inspectGscSite, syncGscProductPages } from "@/lib/searchConsole/sync";

async function tenant(): Promise<string> {
  const session = await auth();
  const user = session?.user as { id?: string; memberships?: { tenantId: string; role: string }[] } | undefined;
  const tid = await currentTenantId();
  if (!user?.id || !tid || !user.memberships?.some((m) => m.tenantId === tid && m.role !== "supplier")) throw new Error("Bu işlem için yetkili oturum gerekiyor.");
  return tid;
}
type Res<T> = { ok: true; data: T } | { ok: false; error: string };
const safe = async <T,>(fn: () => Promise<T>): Promise<Res<T>> => { try { return { ok: true, data: await fn() }; } catch (e) { return { ok: false, error: (e as Error).message || "İşlem başarısız." }; } };

export type IndexSite = { channelId: string; name: string; storeUrl: string; syncedThrough: string | null; pagesCount: number; inspectCap: number; inspectToday: number; inspectError: string | null };
export async function indexSitesAction(): Promise<Res<IndexSite[]>> {
  return safe(async () => (await listGscSiteRows(await tenant())).filter((s) => s.property).map((s) => ({
    channelId: s.channelId, name: s.name, storeUrl: s.storeUrl, syncedThrough: s.syncedThrough, pagesCount: s.pagesCount,
    inspectCap: s.inspectCap, inspectToday: s.inspectToday, inspectError: s.inspectError,
  })));
}

// Süreç içi kısa önbellek (sayfalama/süzgeç her tıklamada tüm listeyi yeniden okumasın).
const cache = new Map<string, { at: number; rows: IndexRow[]; queued: number }>();
async function compute(tid: string, channelId: string, fresh = false) {
  const key = `${tid}:${channelId}`;
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < 60_000) return hit;
  const now = Date.now();
  let queued = 0;
  const rows = (await listGscIndexRows(tid, channelId)).map((r): IndexRow => {
    const input = { impressions: r.impressions, inspectedAt: r.inspectedAt, verdict: r.verdict, coverage: r.coverage, state: r.state, fetch: r.fetch, robots: r.robots, googleCanonical: r.googleCanonical, userCanonical: r.userCanonical, error: r.error };
    if (r.url && needsInspection(input, now)) queued++;
    const { reason, advice } = explainIndex(input);
    return {
      wooId: r.wooId, mscId: r.mscId, name: r.name, sku: r.sku, url: r.url, path: r.path, impressions: r.impressions,
      status: indexStatusOf(input), reason, advice, coverage: r.coverage, lastCrawl: r.lastCrawl, inspectedAt: r.inspectedAt, inSitemap: r.inSitemap,
    };
  });
  const v = { at: Date.now(), rows, queued };
  if (cache.size > 50) cache.clear();
  cache.set(key, v);
  return v;
}

export type IndexPage = { rows: IndexRow[]; total: number; counts: Record<IndexStatus, number>; products: number; queued: number };
export async function indexRowsAction(channelId: string, q: IndexQuery): Promise<Res<IndexPage>> {
  return safe(async () => {
    const c = await compute(await tenant(), channelId);
    const page = queryIndex(c.rows, { ...q, pageSize: Math.min(100, Math.max(1, q.pageSize)) });
    return { ...page, counts: indexCounts(c.rows), products: c.rows.length, queued: c.queued };
  });
}

/** "Tümünü seç": kart varsa m:<msc>, yoksa w:<woo>. */
export async function indexIdsAction(channelId: string, filter: IndexQuery["filter"], search: string): Promise<string[]> {
  const c = await compute(await tenant(), channelId);
  return queryIndex(c.rows, { filter, search, sort: [], pageIndex: 0, pageSize: 100_000 }).rows.map((r) => (r.mscId ? `m:${r.mscId}` : `w:${r.wooId}`));
}

/** Seçili ürünleri hemen denetler (en çok 50; günlük kotadan düşer). */
export async function inspectNowAction(channelId: string, ids: string[]): Promise<Res<{ inspected: number; stopped: string | null }>> {
  return safe(async () => {
    const tid = await tenant();
    const c = await compute(tid, channelId);
    const want = new Set(ids.slice(0, 50));
    const only = c.rows.filter((r) => r.url && (want.has(`w:${r.wooId}`) || (r.mscId && want.has(`m:${r.mscId}`)))).slice(0, 50).map((r) => ({ wooId: r.wooId, url: r.url! }));
    if (!only.length) throw new Error("Seçilen ürünlerin site adresi henüz okunmadı. \"Ürün adreslerini yenile\"ye basın.");
    const r = await inspectGscSite(tid, channelId, { only, max: 50 });
    if (!r.ok) throw new Error(r.error);
    await compute(tid, channelId, true);
    return { inspected: r.inspected, stopped: r.stopped };
  });
}

export async function setInspectCapAction(channelId: string, cap: number): Promise<Res<number>> {
  return safe(async () => { const v = clampInspectCap(cap); await setGscInspectCap(await tenant(), channelId, v); return v; });
}

/** Ürün adreslerini sitedeki güncel listeyle yeniler (Woo REST, yalnız okuma; adresi değişen ürün yeniden sıraya girer). */
export async function refreshIndexPagesAction(channelId: string): Promise<Res<{ written: number }>> {
  return safe(async () => {
    const tid = await tenant();
    const r = await syncGscProductPages(tid, channelId);
    await compute(tid, channelId, true);
    return { written: r.written };
  });
}
