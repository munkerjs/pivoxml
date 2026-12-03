// SEO > Site Sağlığı denetimi (worker-güvenli: GÖRELİ import). Yalnız OKUR: sitenin robots.txt / site haritası / örnek ürün
// sayfaları (kendi mağaza sitemiz, nazik: istekler arası bekleme, boyut ve süre sınırı), Search Console resmi API (site haritaları +
// sayfa bazında gösterim), panel verisi. Sonuç seo_site_health'e yazılır. Kuyruksuz, tekrar-güvenli → deploy'u bekletmez.
import { claimSiteHealth, finishSiteHealth, getSiteHealth, getPagespeedKey, setPagespeedError, getSearchConsoleConfig, listGscIndexRows, listGscSiteRows, siteHealthContent } from "@velocity/db";
import { gscAccessToken } from "../searchConsole/sync";
import { addDays, latestFinalDate, pageRegexFor } from "../searchConsole/core";
import { indexStatusOf } from "../searchConsole/inspect";
import { pagePath } from "../searchConsole/rank";
import { analyzePage, appendHistory, buildIssues, healthScore, llmsInfo, parsePsi, robotsExtra, shownBase, type HealthHistoryPoint, type LlmsInfo, type PsiPage, type PsiSummary, type RobotsExtra, parseRobots, parseSitemap, pickSample, sitemapKind, type HealthInput, type HealthIssue, type PageCheck } from "./core";

const UA = "Mozilla/5.0 (compatible; PivoXML-SiteHealth/1.0; +https://pivoxml.com)";
const API = "https://www.googleapis.com/webmasters/v3";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const SAMPLE_PAGES = 30;

export interface SiteHealthResult {
  score: number;
  issues: HealthIssue[];
  stats: {
    published: number; shown: number | null; inspected: number; indexed: number; unknown: number; notIndexed: number;
    sitemapUrl: string | null; sitemapProducts: number | null; sitemapCategories: number | null; gscSitemaps: number | null;
    sampled: number; avgMs: number | null; noDesc: number; noMetaDesc: number;
    /** Sitedeki ürün sayfası sayısı (Google oranının paydası). */
    siteProducts?: number | null;
  };
  /** AI botları + tarama tuzakları, llms.txt, PageSpeed (anahtar yoksa "no_key"). */
  robotsExtra?: RobotsExtra | null;
  llms?: LlmsInfo | null;
  pagespeed?: PsiSummary | "no_key" | null;
  /** Günlük denetim geçmişi (≤180 gün). */
  history?: HealthHistoryPoint[];
  /** Haftalık: 7 günde Google aramasında gösterilen ürün sayfası (son 12 hafta, `end` = haftanın son günü). */
  weekly?: { end: string; shown: number }[];
  checkedAt: string;
}

export async function get(url: string, maxBytes = 3_000_000, timeoutMs = 25_000): Promise<{ status: number; text: string; ms: number; xRobots: string }> {
  const t0 = Date.now();
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html,application/xml,text/xml,*/*" }, redirect: "follow", signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (reader) for (;;) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value); size += value.length;
      if (size >= maxBytes) { await reader.cancel().catch(() => {}); break; }
    }
    const buf = Buffer.concat(chunks.map((c) => Buffer.from(c)));
    return { status: res.status, text: buf.toString("utf8"), ms: Date.now() - t0, xRobots: res.headers.get("x-robots-tag") ?? "" };
  } catch {
    return { status: 0, text: "", ms: Date.now() - t0, xRobots: "" };
  }
}

/** Site haritası: robots'taki ilk harita ya da bilinen adresler; ürün ve ürün kategorisi adreslerini sayar (en çok 80 alt harita). */
export async function readSitemap(origin: string, fromRobots: string[]): Promise<HealthInput["sitemap"]> {
  const candidates = [...fromRobots, `${origin}/sitemap_index.xml`, `${origin}/sitemaps.xml`, `${origin}/wp-sitemap.xml`, `${origin}/sitemap.xml`];
  for (const url of [...new Set(candidates)]) {
    const r = await get(url, 8_000_000);
    if (r.status !== 200) continue;
    const sm = parseSitemap(r.text);
    if (sm.kind === "unknown") continue;
    if (sm.kind === "urlset") {
      const prod = sm.locs.filter((l) => /\/(urun|product)\//i.test(l)).length;
      return { found: true, url, productUrls: prod, productCatUrls: sm.locs.filter((l) => /\/(urun-kategori|product-category)\//i.test(l)).length };
    }
    let products = 0, cats = 0, files = 0;
    for (const child of sm.locs) {
      const kind = sitemapKind(child);
      if (kind === "other") continue;
      if (++files > 80) break;
      await sleep(300);
      const c = await get(child, 20_000_000, 60_000);
      if (c.status !== 200) continue;
      const n = parseSitemap(c.text).locs.length;
      if (kind === "product") products += n; else cats += n;
    }
    return { found: true, url, productUrls: products, productCatUrls: cats };
  }
  return { found: false, url: null, productUrls: null, productCatUrls: null };
}

async function gscJson(token: string, path: string, body?: unknown): Promise<unknown> {
  const res = await fetch(`${API}${path}`, {
    method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60_000), cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Search Console (${res.status})`);
  return JSON.parse(text);
}

/** `end`e kadar `days` günde aramada gösterilen ürün sayfası sayısı (yalnız "sayfa" boyutu → anonim sorgular da sayılır). */
async function shownProductPages(token: string, property: string, storeUrl: string, country: string, productPaths: Set<string>, end = latestFinalDate(), days = 28): Promise<number> {
  const start = addDays(end, -(days - 1));
  const filters: { dimension: string; operator: string; expression: string }[] = [];
  const re = pageRegexFor(property, storeUrl);
  if (re) filters.push({ dimension: "page", operator: "includingRegex", expression: re });
  if (country !== "all") filters.push({ dimension: "country", operator: "equals", expression: country });
  const seen = new Set<string>();
  for (let startRow = 0; startRow < 200_000; startRow += 25_000) {
    const j = (await gscJson(token, `/sites/${encodeURIComponent(property)}/searchAnalytics/query`, {
      startDate: start, endDate: end, dimensions: ["page"], type: "web", rowLimit: 25_000, startRow,
      ...(filters.length ? { dimensionFilterGroups: [{ groupType: "and", filters }] } : {}),
    })) as { rows?: { keys?: string[]; impressions?: number }[] };
    const rows = j.rows ?? [];
    for (const r of rows) { const p = pagePath(r.keys?.[0] ?? ""); if (productPaths.has(p) && (r.impressions ?? 0) > 0) seen.add(p); }
    if (rows.length < 25_000) break;
  }
  return seen.size;
}

const PSI = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";

/** Google PageSpeed Insights (resmi API, mobil, Türkçe metinler): ana sayfa + en çok 2 ürün sayfası, sırayla. */
async function pagespeed(tenantId: string, targets: { url: string; kind: PsiPage["kind"] }[]): Promise<PsiSummary | "no_key" | null> {
  const key = await getPagespeedKey(tenantId);
  if (!key) return "no_key";
  const pages: PsiPage[] = [];
  let field: PsiSummary["field"] = null;
  let lastError: string | null = null;
  for (const t of targets) {
    const q = new URLSearchParams({ url: t.url, strategy: "mobile", locale: "tr", key });
    for (const c of ["PERFORMANCE", "SEO", "ACCESSIBILITY", "BEST_PRACTICES"]) q.append("category", c);
    try {
      const res = await fetch(`${PSI}?${q}`, { signal: AbortSignal.timeout(120_000), cache: "no-store" });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        lastError = `PageSpeed (${res.status}): ${String((body as { error?: { message?: string } } | null)?.error?.message ?? "").slice(0, 200)}`;
        if (res.status === 400 || res.status === 403 || res.status === 429) break; // anahtar/kota sorunu: diğer sayfaları deneme
        continue;
      }
      const r = parsePsi(body, t.url, t.kind);
      pages.push(r.page);
      field ??= r.field;
    } catch (e) { lastError = `PageSpeed: ${(e as Error).message}`; }
  }
  await setPagespeedError(tenantId, pages.length ? null : lastError).catch(() => {});
  return pages.length ? { pages, field } : null;
}

export type SiteHealthRun = { ok: true; result: SiteHealthResult } | { ok: false; error: string; busy?: boolean };

export async function runSiteHealth(tenantId: string, channelId: string): Promise<SiteHealthRun> {
  const site = (await listGscSiteRows(tenantId)).find((s) => s.channelId === channelId);
  if (!site?.storeUrl) return { ok: false, error: "Site bulunamadı." };
  if (!(await claimSiteHealth(tenantId, channelId))) return { ok: false, error: "Bu site için denetim zaten sürüyor.", busy: true };
  try {
    const origin = new URL(site.storeUrl).origin;
    // 1) robots + site haritası
    const rb = await get(`${origin}/robots.txt`, 500_000);
    const robots = parseRobots(rb.status === 200 ? rb.text : null);
    const sitemap = await readSitemap(origin, robots.sitemaps);
    const rx = robotsExtra(rb.status === 200 ? rb.text : null);
    const lt = await get(`${origin}/llms.txt`, 500_000);
    const llms = lt.status === 0 ? null : llmsInfo(lt.status, lt.text, new URL(origin).hostname);

    // 2) Google: dizin denetimi dağılımı + Search Console site haritaları + gösterilen ürün sayfası
    const idx = await listGscIndexRows(tenantId, channelId);
    const prev = (await getSiteHealth(tenantId, channelId))?.result as Partial<SiteHealthResult> | null;
    let weekly: { end: string; shown: number }[] = Array.isArray(prev?.weekly) ? prev.weekly : [];
    const g = { shown: null as number | null, siteProducts: idx.length || null, inspected: 0, indexed: 0, unknown: 0, notIndexed: 0, excluded: 0, noindex: 0, notFound: 0, duplicate: 0 };
    const statuses = idx.map((r) => ({ url: r.url, status: indexStatusOf(r) as string, coverage: (r.coverage ?? "").toLowerCase() }));
    for (const s of statuses) {
      if (s.status === "pending" || s.status === "error" || s.status === "seen") continue;
      g.inspected++;
      if (s.status === "indexed") g.indexed++;
      else if (s.status === "unknown") g.unknown++;
      else if (s.status === "not_indexed") g.notIndexed++;
      else if (s.status === "excluded") {
        g.excluded++;
        if (s.coverage.includes("noindex")) g.noindex++;
        else if (s.coverage.includes("404") || s.coverage.includes("not found")) g.notFound++;
        else if (/duplicate|alternate|canonical/.test(s.coverage)) g.duplicate++;
      }
    }
    let gscSitemaps: HealthInput["gscSitemaps"] = null;
    const cfg = site.property ? await getSearchConsoleConfig(tenantId) : null;
    if (cfg && site.property) {
      try {
        const token = await gscAccessToken(cfg);
        const sm = (await gscJson(token, `/sites/${encodeURIComponent(site.property)}/sitemaps`)) as { sitemap?: { path?: string; errors?: string | number; warnings?: string | number; lastDownloaded?: string; isPending?: boolean }[] };
        gscSitemaps = (sm.sitemap ?? []).map((s) => ({ path: s.path ?? "", errors: Number(s.errors ?? 0), warnings: Number(s.warnings ?? 0), lastDownloaded: s.lastDownloaded ?? null, isPending: !!s.isPending }));
        const paths = new Set(idx.map((r) => r.path));
        g.shown = await shownProductPages(token, site.property, site.storeUrl, site.country, paths);
        // Haftalık seri: eksik haftaları doldur (ilk turda 12, sonra haftada 1 istek).
        const latest = latestFinalDate();
        const ends = Array.from({ length: 12 }, (_, k) => addDays(latest, -7 * (11 - k)));
        const have = new Map(weekly.map((w) => [w.end, w.shown]));
        for (const end of ends) {
          if (have.has(end)) continue;
          try { have.set(end, await shownProductPages(token, site.property, site.storeUrl, site.country, paths, end, 7)); } catch { break; }
        }
        weekly = ends.filter((e) => have.has(e)).map((end) => ({ end, shown: have.get(end)! }));
      } catch (e) { console.warn("[site-health] gsc", channelId, (e as Error).message); }
    }

    // 3) örnek ürün sayfaları (önce dizinde olmayanlar), nazik
    const pages: PageCheck[] = [];
    for (const url of pickSample(statuses, SAMPLE_PAGES)) {
      if (!url.startsWith(origin)) continue;
      const r = await get(url, 1_500_000, 30_000);
      pages.push(analyzePage(url, r.status, r.ms, r.text, r.xRobots));
      await sleep(800);
    }

    // 4) hız: PageSpeed (anahtar varsa) — ana sayfa + açılabilen ilk 2 ürün sayfası
    const psi = await pagespeed(tenantId, [
      { url: `${origin}/`, kind: "home" as const },
      ...pages.filter((p) => p.status === 200 && !p.noindex).slice(0, 2).map((p) => ({ url: p.url, kind: "product" as const })),
    ]);

    // 5) panel içeriği + sorunlar
    const content = await siteHealthContent(tenantId, channelId);
    const issues = buildIssues({ siteUrl: site.storeUrl, robots, sitemap, gscSitemaps, pages, content, google: g, robotsExtra: rx, llms, pagespeed: psi });
    const ok = pages.filter((p) => p.status === 200);
    const result: SiteHealthResult = {
      score: healthScore(issues, g.shown != null && shownBase({ content, google: g }) ? g.shown / shownBase({ content, google: g }) : null),
      issues,
      stats: {
        published: content.published, shown: g.shown, inspected: g.inspected, indexed: g.indexed, unknown: g.unknown, notIndexed: g.notIndexed,
        sitemapUrl: sitemap.url, sitemapProducts: sitemap.productUrls, sitemapCategories: sitemap.productCatUrls, gscSitemaps: gscSitemaps?.length ?? null,
        sampled: pages.length, avgMs: ok.length ? Math.round(ok.reduce((a, p) => a + p.ms, 0) / ok.length) : null,
        noDesc: content.noDesc, noMetaDesc: content.noMetaDesc, siteProducts: g.siteProducts,
      },
      history: appendHistory(prev?.history, {
        day: new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date()),
        shown: g.shown, base: shownBase({ content, google: g }), published: content.published, noDesc: content.noDesc, indexed: g.indexed,
      }),
      weekly,
      robotsExtra: rx,
      llms,
      pagespeed: psi,
      checkedAt: new Date().toISOString(),
    };
    await finishSiteHealth(tenantId, channelId, { result });
    return { ok: true, result };
  } catch (e) {
    const error = (e as Error).message || "Denetim başarısız.";
    await finishSiteHealth(tenantId, channelId, { error }).catch(() => {});
    return { ok: false, error };
  }
}
