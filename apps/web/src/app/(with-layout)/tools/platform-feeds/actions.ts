"use server";
// Araçlar > Platform Feedleri: site bazlı feed CRUD + önizleme. Üretim worker'da (site-feed-runs kuyruğu).
import { revalidatePath } from "next/cache";
import {
  createPlatformFeed, updatePlatformFeed, deletePlatformFeed, getPlatformFeed, ensureSiteFeed, listSiteFacets, getChannel,
  listPlatformFeedChanges, summarizePlatformFeedChanges, type FeedChangeRow, type FeedChangeKind,
  listPlatformFeedHits, summarizePlatformFeedHits, type FeedHitRow,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { enqueueSiteFeed } from "@/lib/siteFeeds/queue";
import { loadFeedContext, specOf } from "@/lib/siteFeeds/sync";
import { buildPlatformFeed, ruleStats, ruleMatchList, type RuleMatchItem } from "@/lib/siteFeeds/build";
import {
  DEFAULT_FILTERS, FEED_PLATFORMS, sanitizeFilters, sanitizeRules, sanitizeSettings,
  type FeedFilters, type FeedPlatform, type FeedRule, type FeedSettings,
} from "@/lib/siteFeeds/platform";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
async function tid(): Promise<string> {
  const t = await currentTenantId();
  if (!t) throw new Error("Oturum yok.");
  return t;
}
/** Feed değişti → ayna hazırsa hemen yeniden üret; hiç okunmamışsa önce tam okuma (o da üretir). */
async function kick(t: string, channelId: string): Promise<void> {
  const m = await ensureSiteFeed(t, channelId);
  await enqueueSiteFeed(t, channelId, m.fullSyncedAt ? "generate" : "full").catch(() => {});
}

export async function createPlatformFeedAction(input: { channelId: string; name: string; platform: string }): Promise<R<{ id: string }>> {
  const t = await tid();
  const ch = await getChannel(t, input.channelId);
  if (!ch || ch.type !== "woocommerce") return { ok: false, error: "Bir WooCommerce sitesi seçin." };
  if (!FEED_PLATFORMS.some((p) => p.key === input.platform)) return { ok: false, error: "Platform seçin." };
  const name = input.name.trim().slice(0, 120) || `${ch.name} — ${FEED_PLATFORMS.find((p) => p.key === input.platform)!.label}`;
  const id = await createPlatformFeed(t, { channelId: ch.id, name, platform: input.platform, settings: sanitizeSettings({}), filters: sanitizeFilters(DEFAULT_FILTERS), rules: [] });
  await kick(t, ch.id);
  revalidatePath("/tools/platform-feeds");
  return { ok: true, id };
}

export async function savePlatformFeedAction(id: string, v: { name?: string; enabled?: boolean; settings?: FeedSettings; filters?: FeedFilters; rules?: FeedRule[] }): Promise<R> {
  const t = await tid();
  const f = await getPlatformFeed(t, id);
  if (!f) return { ok: false, error: "Feed bulunamadı." };
  await updatePlatformFeed(t, id, {
    ...(v.name !== undefined ? { name: v.name.trim().slice(0, 120) || f.name } : {}),
    ...(v.enabled !== undefined ? { enabled: !!v.enabled } : {}),
    ...(v.settings ? { settings: sanitizeSettings(v.settings) } : {}),
    ...(v.filters ? { filters: sanitizeFilters(v.filters) } : {}),
    ...(v.rules ? { rules: sanitizeRules(v.rules) } : {}),
  });
  if (v.enabled !== false) await kick(t, f.channelId);
  revalidatePath("/tools/platform-feeds"); revalidatePath(`/tools/platform-feeds/${id}`);
  return { ok: true };
}

export async function deletePlatformFeedAction(id: string): Promise<R> {
  const t = await tid();
  await deletePlatformFeed(t, id);
  revalidatePath("/tools/platform-feeds");
  return { ok: true };
}
export async function regeneratePlatformFeedTokenAction(id: string): Promise<R> {
  await updatePlatformFeed(await tid(), id, { regenerateToken: true });
  revalidatePath(`/tools/platform-feeds/${id}`);
  return { ok: true };
}
/** "Şimdi üret" / "Siteden tam yeniden oku". */
export async function runPlatformFeedAction(id: string, mode: "generate" | "full"): Promise<R<{ queued: boolean }>> {
  const t = await tid();
  const f = await getPlatformFeed(t, id);
  if (!f) return { ok: false, error: "Feed bulunamadı." };
  if (!f.enabled) return { ok: false, error: "Feed kapalı; önce açın." };
  return { ok: true, queued: await enqueueSiteFeed(t, f.channelId, mode) };
}

export interface PreviewRow { wooId: number; id: string; title: string; price: number; quantity: number; brand: string; reason?: string }
export interface PreviewResult { total: number; items: number; skipped: Record<string, number>; included: PreviewRow[]; excluded: PreviewRow[]; xmlSample: string; mirrorEmpty: boolean }
/** Kaydetmeden dene: taslak filtre/kural/ayarlarla aynadan üretip sonucu gösterir (XML Kuralları "test" gibi). */
export async function previewPlatformFeedAction(id: string, draft: { platform?: FeedPlatform; settings: FeedSettings; filters: FeedFilters; rules: FeedRule[] }, search = ""): Promise<R<PreviewResult>> {
  const t = await tid();
  const f = await getPlatformFeed(t, id);
  if (!f) return { ok: false, error: "Feed bulunamadı." };
  const { rows, enrich, cfg } = await loadFeedContext(t, f.channelId);
  const spec = specOf({ platform: f.platform, settings: draft.settings, filters: draft.filters, rules: draft.rules });
  const out = buildPlatformFeed(rows, cfg, spec, enrich, true);
  const q = search.trim().toLocaleLowerCase("tr-TR");
  const hit = (d: PreviewRow) => !q || d.title.toLocaleLowerCase("tr-TR").includes(q) || d.id.toLocaleLowerCase("tr-TR").includes(q) || String(d.wooId) === q;
  const decisions = out.decisions ?? [];
  const firstItem = out.xml.indexOf(f.platform === "akakce" ? "\t<product>" : "\t<item>");
  const sampleEnd = firstItem < 0 ? -1 : out.xml.indexOf(f.platform === "akakce" ? "\t</product>" : "\t</item>", firstItem);
  return {
    ok: true, total: decisions.length, items: out.items, skipped: out.skipped, mirrorEmpty: rows.length === 0,
    included: decisions.filter((d) => d.included && hit(d)).slice(0, 200),
    excluded: decisions.filter((d) => !d.included && hit(d)).slice(0, 300),
    xmlSample: sampleEnd > 0 ? out.xml.slice(firstItem, sampleEnd + (f.platform === "akakce" ? 11 : 8)) : "",
  };
}

export async function getSiteFacetsAction(channelId: string): Promise<{ brands: { v: string; n: number }[]; categories: { v: string; n: number }[] }> {
  return listSiteFacets(await tid(), channelId);
}

// ── Değişiklik günlüğü ──
const RANGES: Record<string, number> = { "1h": 1, "24h": 24, "7d": 168, "30d": 720, "90d": 2160 };
const sinceOf = (range: string) => (RANGES[range] ? new Date(Date.now() - RANGES[range] * 3600_000) : null);
export interface ChangeFilter { kind: string; range: string }
export async function listFeedChangesAction(feedId: string, q: { pageIndex: number; pageSize: number; sorting: { id: string; desc: boolean }[]; globalFilter: string }, f: ChangeFilter): Promise<{ rows: FeedChangeRow[]; total: number }> {
  const t = await currentTenantId();
  if (!t) return { rows: [], total: 0 };
  return listPlatformFeedChanges(t, feedId, { pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined, kind: f.kind || undefined, since: sinceOf(f.range) });
}
export async function summarizeFeedChangesAction(feedId: string, range: string): Promise<Record<FeedChangeKind, number> & { runs: number; last: string | null }> {
  return summarizePlatformFeedChanges(await tid(), feedId, sinceOf(range));
}

// ── Erişim günlüğü ──
export interface HitFilter { bot: string; range: string; status: string }
export async function listFeedHitsAction(feedId: string, q: { pageIndex: number; pageSize: number; sorting: { id: string; desc: boolean }[]; globalFilter: string }, f: HitFilter): Promise<{ rows: FeedHitRow[]; total: number }> {
  const t = await currentTenantId();
  if (!t) return { rows: [], total: 0 };
  return listPlatformFeedHits(t, feedId, { pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined, bot: f.bot || undefined, status: f.status || undefined, since: sinceOf(f.range) });
}
export async function summarizeFeedHitsAction(feedId: string, range: string) {
  return summarizePlatformFeedHits(await tid(), feedId, sinceOf(range));
}

/** Kural sayaçları: taslak filtre/kurallarla, filtrelerden geçen ürünlerin kaçı her kurala uyuyor. */
export async function ruleStatsAction(id: string, draft: { settings: FeedSettings; filters: FeedFilters; rules: FeedRule[] }): Promise<R<{ eligible: number; rules: { id: string; matched: number }[] }>> {
  const t = await tid();
  const f = await getPlatformFeed(t, id);
  if (!f) return { ok: false, error: "Feed bulunamadı." };
  const { rows, enrich, cfg } = await loadFeedContext(t, f.channelId);
  // Kimlikler korunmalı (sanitize boş id'ye sıra numarası verir) → istemcinin id'leriyle eşle.
  const spec = specOf({ platform: f.platform, settings: draft.settings, filters: draft.filters, rules: draft.rules });
  const out = ruleStats(rows, cfg, spec, enrich);
  return { ok: true, eligible: out.eligible, rules: out.rules };
}

/** Kurala uyan / uymayan ürünler (popup): arama + sıralama + sayfalama sunucuda. */
export async function ruleMatchesAction(id: string, draft: { settings: FeedSettings; filters: FeedFilters; rules: FeedRule[] }, q: { ruleId: string; matched: boolean; search: string; page: number; pageSize: number; sort: "title" | "id" | "price" | "quantity" | "orderStep" | "weight"; desc: boolean }): Promise<R<{ rows: RuleMatchItem[]; total: number }>> {
  const t = await tid();
  const f = await getPlatformFeed(t, id);
  if (!f) return { ok: false, error: "Feed bulunamadı." };
  const { rows, enrich, cfg } = await loadFeedContext(t, f.channelId);
  const spec = specOf({ platform: f.platform, settings: draft.settings, filters: draft.filters, rules: draft.rules });
  let list = ruleMatchList(rows, cfg, spec, q.ruleId, q.matched, enrich);
  const s = q.search.trim().toLocaleLowerCase("tr-TR");
  if (s) list = list.filter((x) => x.title.toLocaleLowerCase("tr-TR").includes(s) || x.id.toLocaleLowerCase("tr-TR").includes(s) || x.brand.toLocaleLowerCase("tr-TR").includes(s) || String(x.wooId) === s);
  const k = q.sort, dir = q.desc ? -1 : 1;
  list.sort((a, b) => {
    const av = a[k] ?? -Infinity, bv = b[k] ?? -Infinity;
    return (typeof av === "string" ? av.localeCompare(String(bv), "tr") : (av as number) - (bv as number)) * dir;
  });
  const size = Math.min(1000, Math.max(10, q.pageSize));
  return { ok: true, total: list.length, rows: list.slice(q.page * size, q.page * size + size) };
}
