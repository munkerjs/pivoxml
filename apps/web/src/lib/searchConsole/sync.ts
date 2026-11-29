// Search Console — ağ + eşitleme (worker-güvenli: GÖRELİ import). Yalnız resmi API (searchAnalytics.query, sites.list);
// Google sonuç sayfası KAZINMAZ. Veri sayfa × sorgu × gün, kesin (final) veri; pencere başına en çok 100 bin satır.
import { claimGscInspect, finishGscInspect, listGscInspectTargets, saveGscInspections, type GscInspectTarget, type GscInspectionSave, claimGscSite, finishGscSite, getChannelCredentials, getSearchConsoleConfig, gscPageQueryTotals, gscPagesStale, listGscProductPages, pruneGscRows, replaceGscProductPages, replaceGscRows, setGscProductStats, setSearchConsoleError, type GscProductPageInput, type GscRowInput, type SearchConsoleConfig } from "@velocity/db";
import { wooRequest } from "../woo/client";
import { pagePath, productStats } from "./rank";
import { URL_INSPECTION_ENDPOINT, parseInspection } from "./inspect";
import { GOOGLE_OAUTH_TOKEN } from "../googleAds/keywordIdeas";
import { GSC_KEEP_DAYS, GSC_PAGE_SIZE, GSC_WINDOW_ROW_CAP, addDays, latestFinalDate, pageRegexFor, syncWindows } from "./core";

export const SEARCH_CONSOLE_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const API = "https://www.googleapis.com/webmasters/v3";

function googleError(status: number, body: string): string {
  let msg = "";
  try { const j = JSON.parse(body) as { error?: { message?: string } | string; error_description?: string }; msg = typeof j.error === "string" ? (j.error_description ?? j.error) : (j.error?.message ?? ""); } catch { /* düz metin */ }
  if (status === 401 || /invalid_grant/i.test(msg)) return "Google bağlantısının süresi dolmuş ya da izin geri alınmış. Entegrasyonu yeniden bağlayın.";
  if (status === 403) return `Bu mülke erişim izni yok ya da Search Console API açık değil (${msg || "403"}).`;
  if (status === 429) return "Search Console istek sınırı doldu; biraz sonra yeniden denenecek.";
  return `Search Console yanıtı (${status}): ${msg || "bilinmeyen hata"}`.slice(0, 400);
}

export async function gscAccessToken(cfg: SearchConsoleConfig): Promise<string> {
  const res = await fetch(GOOGLE_OAUTH_TOKEN, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(30_000),
    body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, refresh_token: cfg.refreshToken, grant_type: "refresh_token" }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(googleError(res.status, text));
  return (JSON.parse(text) as { access_token: string }).access_token;
}

/** Hesabın erişebildiği doğrulanmış mülkler. */
export async function listGscProperties(token: string): Promise<string[]> {
  const res = await fetch(`${API}/sites`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000), cache: "no-store" });
  const text = await res.text();
  if (!res.ok) throw new Error(googleError(res.status, text));
  const j = JSON.parse(text) as { siteEntry?: { siteUrl?: string; permissionLevel?: string }[] };
  return (j.siteEntry ?? []).filter((s) => s.siteUrl && s.permissionLevel !== "siteUnverifiedUser").map((s) => s.siteUrl!).sort();
}

/** Bir pencerenin sayfa × sorgu satırları (startRow sayfalaması). Sınıra ulaşılırsa `capped` = true (en çok tıklananlar saklanır). */
export async function fetchGscWindow(token: string, input: { property: string; storeUrl: string; country: string; start: string; end: string }): Promise<{ rows: GscRowInput[]; capped: boolean }> {
  const filters: { dimension: string; operator: string; expression: string }[] = [];
  const re = pageRegexFor(input.property, input.storeUrl);
  if (re) filters.push({ dimension: "page", operator: "includingRegex", expression: re });
  if (input.country !== "all") filters.push({ dimension: "country", operator: "equals", expression: input.country });
  const rows: GscRowInput[] = [];
  for (let startRow = 0; ; startRow += GSC_PAGE_SIZE) {
    const res = await fetch(`${API}/sites/${encodeURIComponent(input.property)}/searchAnalytics/query`, {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(90_000), cache: "no-store",
      body: JSON.stringify({
        startDate: input.start, endDate: input.end, dimensions: ["date", "page", "query"], type: "web", dataState: "final",
        rowLimit: GSC_PAGE_SIZE, startRow, ...(filters.length ? { dimensionFilterGroups: [{ groupType: "and", filters }] } : {}),
      }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(googleError(res.status, text));
    const page = ((JSON.parse(text) as { rows?: { keys?: string[]; clicks?: number; impressions?: number; position?: number }[] }).rows ?? []);
    for (const r of page) {
      const [day, url, query] = r.keys ?? [];
      if (!day || !url || query == null || day < input.start || day > input.end) continue;
      rows.push({ day, page: url, query, clicks: Number(r.clicks ?? 0), impressions: Number(r.impressions ?? 0), position: Number(r.position ?? 0) });
      if (rows.length >= GSC_WINDOW_ROW_CAP) return { rows, capped: true };
    }
    if (page.length < GSC_PAGE_SIZE) return { rows, capped: false };
  }
}

export type GscSyncResult = { ok: true; windows: number; rows: number; through: string | null; capped: boolean; done: boolean } | { ok: false; error: string; busy?: boolean };

/** Bir siteyi eşitler: kaldığı günden kesin veri son gününe kadar, tur başına en çok `maxWindows` pencere (7 gün). Tekrar-güvenli. */
export async function syncGscSite(tenantId: string, channelId: string, maxWindows = 4): Promise<GscSyncResult> {
  const cfg = await getSearchConsoleConfig(tenantId);
  if (!cfg) return { ok: false, error: "Search Console bağlı değil." };
  const site = await claimGscSite(tenantId, channelId);
  if (!site) return { ok: false, error: "Bu site için eşitleme zaten sürüyor.", busy: true };
  let through = site.syncedThrough;
  let total = 0;
  let capped = false;
  try {
    const token = await gscAccessToken(cfg).catch(async (e) => { await setSearchConsoleError(tenantId, (e as Error).message); throw e; });
    const final = latestFinalDate();
    const windows = syncWindows(through, final, maxWindows);
    for (const w of windows) {
      const r = await fetchGscWindow(token, { property: site.property, storeUrl: site.storeUrl, country: site.country, ...w });
      await replaceGscRows(tenantId, channelId, w.start, w.end, r.rows);
      total += r.rows.length;
      capped ||= r.capped;
      through = w.end;
    }
    await pruneGscRows(tenantId, channelId, addDays(final, -(GSC_KEEP_DAYS - 1)));
    // Ürün adresleri günde bir (Sıralama Takibi). Hata eşitlemeyi bozmaz; sonraki turda yeniden denenir.
    let pagesRefreshed = false;
    if (await gscPagesStale(tenantId, channelId, 20 * 3_600_000)) pagesRefreshed = await syncGscProductPages(tenantId, channelId).then(() => true, (e) => { console.warn("[gsc] ürün adresleri", (e as Error).message); return false; });
    // Ürün özeti yalnız yeni veri geldiyse ya da adresler tazelendiyse yeniden hesaplanır.
    if (through && (windows.length > 0 || pagesRefreshed)) await refreshGscProductStats(tenantId, channelId, through).catch((e) => console.warn("[gsc] ürün özeti", (e as Error).message));
    await finishGscSite(tenantId, channelId, { through, rows: total });
    await setSearchConsoleError(tenantId, null);
    return { ok: true, windows: windows.length, rows: total, through, capped, done: syncWindows(through, final, 1).length === 0 };
  } catch (e) {
    const msg = (e as Error).message || "Eşitleme başarısız.";
    // Yarıda kalan turda tamamlanan pencereler korunur (through ilerlemiş olabilir).
    await finishGscSite(tenantId, channelId, { through, error: msg }).catch(() => undefined);
    return { ok: false, error: msg };
  }
}

/** Sitedeki yayındaki ürünlerin adresleri (Woo REST, 100'lük sayfa, YALNIZ OKUR). X-WP-TotalPages'e güvenilmez: sayfa dolu geldikçe devam. */
export async function syncGscProductPages(tenantId: string, channelId: string): Promise<{ written: number; pruned: number }> {
  const c = await getChannelCredentials(tenantId, channelId);
  if (!c || c.type !== "woocommerce") throw new Error("Yalnız WooCommerce siteleri.");
  const out: GscProductPageInput[] = [];
  for (let page = 1; page <= 2000; page++) {
    const r = await wooRequest(c, `/products?status=publish&per_page=100&page=${page}&orderby=id&order=asc&_fields=id,permalink,name,sku`, { cache: "no-store", signal: AbortSignal.timeout(60_000) });
    if (!r.ok) throw new Error(`Woo ${r.status}: ürün adresleri okunamadı`);
    const data = (await r.json()) as { id?: number; permalink?: string; name?: string; sku?: string }[];
    if (!Array.isArray(data)) throw new Error("Woo ürün listesi biçimi geçersiz.");
    for (const p of data) if (p.id && p.permalink) out.push({ wooId: p.id, path: pagePath(p.permalink), name: p.name ?? "", sku: p.sku || null, url: p.permalink });
    if (data.length < 100) break;
  }
  return replaceGscProductPages(tenantId, channelId, out);
}

/** Ürün başına son 28 günün özeti (Toplu SEO Editörü + blog akışı ürünün gerçek aramalarını buradan okur). */
export async function refreshGscProductStats(tenantId: string, channelId: string, through: string): Promise<number> {
  const products = await listGscProductPages(tenantId, channelId);
  if (!products.length) return 0;
  const rows = await gscPageQueryTotals(tenantId, channelId, addDays(through, -27), through);
  const stats = productStats(products, rows);
  await setGscProductStats(tenantId, channelId, through, stats);
  return stats.length;
}

export type GscInspectResult = { ok: true; inspected: number; stopped: string | null } | { ok: false; error: string; busy?: boolean };

/**
 * Dizin Durumu: gösterimsiz ürün adreslerini Google URL Inspection API ile denetler (yalnız okuma; mülk başına günde 2000,
 * dakikada 600 sınırı → günlük kotamız + 4 paralel istek). 401/403/429'da tur durur, kalanlar sonraki tura kalır.
 * `only` verilirse yalnız o ürünler (elle "Şimdi denetle").
 */
export async function inspectGscSite(tenantId: string, channelId: string, opts: { max?: number; only?: GscInspectTarget[] } = {}): Promise<GscInspectResult> {
  const cfg = await getSearchConsoleConfig(tenantId);
  if (!cfg) return { ok: false, error: "Search Console bağlı değil." };
  const claim = await claimGscInspect(tenantId, channelId);
  if (!claim) return { ok: false, error: "Bugünkü denetim kotası doldu ya da bu sitede denetim zaten sürüyor.", busy: true };
  let stopped: string | null = null;
  try {
    const limit = Math.min(claim.remaining, opts.max ?? 100);
    const targets = opts.only ? opts.only.slice(0, limit) : await listGscInspectTargets(tenantId, channelId, limit);
    if (!targets.length) { await finishGscInspect(tenantId, channelId, null); return { ok: true, inspected: 0, stopped: null }; }
    const token = await gscAccessToken(cfg);
    const queue = [...targets];
    const out: GscInspectionSave[] = [];
    let used = 0;
    const worker = async () => {
      while (queue.length && !stopped) {
        const t = queue.shift()!;
        used++;
        try {
          const res = await fetch(URL_INSPECTION_ENDPOINT, {
            method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(30_000),
            body: JSON.stringify({ inspectionUrl: t.url, siteUrl: claim.property, languageCode: "en-US" }),
          });
          const text = await res.text();
          if (res.ok) { let body: unknown = null; try { body = JSON.parse(text); } catch { /* boş */ } out.push({ wooId: t.wooId, ...parseInspection(body) }); continue; }
          if (res.status === 401 || res.status === 403 || res.status === 429) { stopped = googleError(res.status, text); used--; queue.unshift(t); break; }
          out.push({ wooId: t.wooId, ...parseInspection(null), error: googleError(res.status, text) });
        } catch (e) {
          out.push({ wooId: t.wooId, ...parseInspection(null), error: (e as Error).name === "TimeoutError" ? "Google yanıt vermedi (zaman aşımı)." : "Ağ hatası." });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, targets.length) }, worker));
    await saveGscInspections(tenantId, channelId, out, used);
    await finishGscInspect(tenantId, channelId, stopped);
    return { ok: true, inspected: out.length, stopped };
  } catch (e) {
    const msg = (e as Error).message || "Denetim başarısız.";
    await finishGscInspect(tenantId, channelId, msg).catch(() => undefined);
    return { ok: false, error: msg };
  }
}
