// Rakip ürün keşfi (worker-safe: göreli import). "full": robots.txt + llms.txt + sitemap'ler → ürün URL'leri → yayındaki
// kartlarla eşleştirme → aday sayfaları JSON-LD ile doğrulama → öneriler. "watch": yalnız sitemap lastmod'u okunur; takipli
// linklerden zamanı değişenler hemen yeniden çekilir. Rakibi yormamak için sayfa doğrulama sınırlı ve yavaş (robots'a uyar).
import { gunzipSync } from "node:zlib";
import {
  getScrapeTarget, listDiscoveryProducts, patchTargetDiscovery, listTrackedLinksForTarget, setLinkLastmods, getSuggestionSkipKeys,
  mergeTargetSuggestions, listSuggestionsToVerify, getDiscoveryProductsByIds, saveSuggestionCheck, suggestionVerifyStats, type SuggestionMatchWrite,
} from "@velocity/db";
import { safeFetch } from "../safeFetch";
import { userAgentFor, fetchHtml } from "./fetchBasic";
import { extract, type Selectors } from "./extract";
import { parseRobots, robotsAllows, parseLlms, parseSitemap, isProductSitemap, isLikelyProductUrl, slugTitle, parsePageProduct, type RobotsInfo, type SitemapEntry } from "./discoverParse";
import { matchCompetitorUrls, verifyWithPage, type OurProduct } from "./discoverMatch";
import { runScrapeTarget } from "./engine";

const MAX_SITEMAPS = 80;
const MAX_URLS = 200_000;
const MAX_BYTES = 40 * 1024 * 1024;
/** Doğrulama partisi (worker 5 dk'da bir), istekler arası bekleme — rakibi yormamak için. */
// 5 dk'da bir hedef başına parti (0,8 sn arayla ≈ 160 sn): saatte ~2400 sayfa → 4800 öneri ~2 saatte bir tazelenir.
export const VERIFY_BATCH = 200;
const VERIFY_DELAY_MS = 800;

/** URL karşılaştırma anahtarı: www/şema/sondaki "/" ve # farkı yok sayılır. */
export const urlKey = (u: string) => {
  try { const x = new URL(u); return `${x.hostname.replace(/^www\./, "").toLowerCase()}${x.pathname.replace(/\/+$/, "")}${x.search}`; } catch { return u.trim(); }
};

async function fetchText(url: string, ua: string, accept = "*/*"): Promise<string | null> {
  try {
    const res = await safeFetch(url, { headers: { "User-Agent": ua, Accept: accept }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return null;
    if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return null;
    let buf: Buffer = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) return null;
    if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf, { maxOutputLength: MAX_BYTES * 3 });
    return buf.toString("utf8");
  } catch { return null; }
}

/** Sitemap'leri (index → alt sitemap'ler) gez; ürün sitemap'leri varsa yalnız onlar. */
async function crawlSitemaps(seeds: string[], ua: string, onProgress: (n: number) => Promise<void>): Promise<{ sitemaps: string[]; entries: (SitemapEntry & { fromProduct: boolean })[] }> {
  const queue = [...seeds], seen = new Set<string>(), used: string[] = [];
  const entries: (SitemapEntry & { fromProduct: boolean })[] = [];
  while (queue.length && seen.size < MAX_SITEMAPS && entries.length < MAX_URLS) {
    const sm = queue.shift()!;
    if (seen.has(sm)) continue;
    seen.add(sm);
    const xml = await fetchText(sm, ua, "application/xml,text/xml,*/*");
    if (!xml) continue;
    const p = parseSitemap(xml);
    if (p.kind === "index") {
      const children = p.entries.map((e) => e.loc);
      const prod = children.filter(isProductSitemap);
      queue.push(...(prod.length ? prod : children));
    } else if (p.entries.length) {
      used.push(sm);
      const fromProduct = isProductSitemap(sm);
      for (const e of p.entries) { entries.push({ ...e, fromProduct }); if (entries.length >= MAX_URLS) break; }
      await onProgress(entries.length);
    }
  }
  return { sitemaps: used, entries };
}

/** lastmod güvenilir mi: çoğu URL'de var ve değerler gerçekten farklılaşıyor (hepsine aynı zaman basılmıyor). */
function lastmodQuality(entries: SitemapEntry[]): { coverage: number; reliable: boolean } {
  if (!entries.length) return { coverage: 0, reliable: false };
  const lm = entries.map((e) => e.lastmod).filter((x): x is string => !!x);
  const coverage = lm.length / entries.length;
  const distinct = new Set(lm.map((x) => x.slice(0, 16))).size;
  return { coverage: Math.round(coverage * 100) / 100, reliable: coverage >= 0.5 && distinct >= Math.min(20, Math.max(2, lm.length * 0.02)) };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runDiscovery(tenantId: string, targetId: string, mode: "full" | "watch"): Promise<Record<string, unknown>> {
  const t = await getScrapeTarget(tenantId, targetId);
  if (!t) return { error: "Hedef yok" };
  const ua = userAgentFor(t.uaPreset, t.uaCustom);
  let origin: string;
  try { origin = new URL(t.baseUrl || t.sitemapUrl || "").origin; } catch { await patchTargetDiscovery(tenantId, targetId, { state: "error", error: "Sitenin adresi (Base URL) tanımlı değil." }); return { error: "baseUrl yok" }; }
  const host = new URL(origin).hostname;
  // İzleme turu ("watch") keşif durumuna dokunmaz — sırada/çalışan bir keşfin "Tamamlandı" diye ezilmemesi için yalnız kendi alanlarını yazar.
  const progress = (phase: string, extra: Record<string, unknown> = {}) => (mode === "watch" ? Promise.resolve() : patchTargetDiscovery(tenantId, targetId, { state: "running", mode, phase, ...extra }));
  try {
    await progress("robots.txt okunuyor");
    const robotsTxt = await fetchText(`${origin}/robots.txt`, ua, "text/plain,*/*");
    const robots: RobotsInfo = parseRobots(robotsTxt ?? "");

    const seeds = t.sitemapUrl ? [t.sitemapUrl] : robots.sitemaps.length ? robots.sitemaps : [`${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`, `${origin}/product-sitemap.xml`];
    await progress("Sitemap okunuyor");
    const { sitemaps, entries } = await crawlSitemaps(seeds, ua, (n) => progress("Sitemap okunuyor", { urlCount: n }));
    const products = entries.filter((e) => isLikelyProductUrl(e.loc, e.fromProduct));
    const lastmod = lastmodQuality(products);

    // Değişiklik izleme: takipli linklerin lastmod'u değiştiyse fiyatı hemen çek.
    const tracked = await listTrackedLinksForTarget(tenantId, targetId);
    const byKey = new Map(products.filter((e) => e.lastmod).map((e) => [urlKey(e.loc), e.lastmod!]));
    const updates: { id: string; lastmod: string }[] = [], changed: string[] = [];
    for (const l of tracked) {
      const lm = byKey.get(urlKey(l.url));
      if (!lm || lm === l.sitemapLastmod) continue;
      updates.push({ id: l.id, lastmod: lm });
      if (l.sitemapLastmod) changed.push(l.id);
    }
    await setLinkLastmods(tenantId, updates);
    let rescraped: Awaited<ReturnType<typeof runScrapeTarget>> | null = null;
    if (changed.length) rescraped = await runScrapeTarget(tenantId, targetId, { linkIds: changed });
    const watch = { at: new Date().toISOString(), tracked: tracked.length, withLastmod: updates.length + tracked.filter((l) => l.sitemapLastmod && byKey.get(urlKey(l.url)) === l.sitemapLastmod).length, changed: changed.length, rescraped };

    if (mode === "watch") {
      await patchTargetDiscovery(tenantId, targetId, { watch, lastmod });
      return { watch };
    }

    // llms.txt / llms-full.txt: rakibin AI'a öne çıkardığı sayfalar.
    await progress("llms.txt okunuyor", { urlCount: entries.length });
    const llmsFiles: string[] = [];
    const llmsItems = new Map<string, string | null>();
    for (const f of ["/llms.txt", "/llms-full.txt"]) {
      const txt = await fetchText(`${origin}${f}`, ua, "text/plain,text/markdown,*/*");
      if (!txt || /<html[\s>]/i.test(txt.slice(0, 500))) continue; // 200 dönen HTML (soft-404) sayılmaz
      llmsFiles.push(f);
      for (const x of parseLlms(txt, host)) if (!llmsItems.has(x.url)) llmsItems.set(x.url, x.title);
    }
    const aiKeys = new Set([...llmsItems.keys()].map(urlKey));

    // Eşleştirme (yalnız URL/sitemap başlığı — rakibe istek yok).
    await progress("Ürünlerinle eşleştiriliyor", { urlCount: entries.length, productUrlCount: products.length });
    const ours = await listDiscoveryProducts(tenantId);
    const titleOf = new Map(products.map((e) => [e.loc, e.imageTitle || slugTitle(e.loc)]));
    const lmOf = new Map(products.map((e) => [e.loc, e.lastmod]));
    // llms.txt'te olup sitemap'te olmayan ürün sayfaları da aday olsun.
    for (const [u, title] of llmsItems) if (!titleOf.has(u) && isLikelyProductUrl(u, false)) titleOf.set(u, title || slugTitle(u));
    const skip = await getSuggestionSkipKeys(tenantId, targetId);
    const raw = matchCompetitorUrls(ours, [...titleOf].map(([url, title]) => ({ url, title }))).filter((s) => !skip.has(`${s.mscId}|${s.url}`));

    // Öneriler birleştirilir (doğrulanmış sayfa verisi korunur); sayfa doğrulaması worker'da sırayla (runVerifyBatch).
    const matches: SuggestionMatchWrite[] = raw.map((x) => ({
      mscId: x.mscId, url: x.url, urlTitle: titleOf.get(x.url) ?? null, method: x.method, score: x.score, verdict: x.verdict, reasons: x.reasons,
      aiPriority: aiKeys.has(urlKey(x.url)), lastmod: lmOf.get(x.url) ?? null,
    }));
    const merged = await mergeTargetSuggestions(tenantId, targetId, matches);
    // İlk partiyi hemen doğrula (kullanıcı beklemesin); kalanları zamanlayıcı 5 dk'da bir sırayla bitirir.
    await progress("Aday sayfalar doğrulanıyor");
    const firstBatch = await runVerifyBatch(tenantId, targetId, { robots, quiet: true });
    const stats = await suggestionVerifyStats(tenantId, targetId);
    const out = matches;
    const ourMatchedAi = new Set(out.filter((x) => x.aiPriority).map((x) => x.url));
    const summary = {
      state: "done", phase: "Tamamlandı", mode, at: new Date().toISOString(), error: null,
      sitemaps: sitemaps.slice(0, 30), sitemapCount: sitemaps.length, urlCount: entries.length, productUrlCount: products.length,
      products: ours.length, suggestions: stats.total, strong: stats.strong, verified: stats.verified, dropped: stats.dismissed, pendingVerify: stats.pending,
      newSuggestions: merged.inserted, removedSuggestions: merged.removed, firstBatch,
      lastmod, watch,
      robots: { found: !!robotsTxt, aiBots: robots.aiBots },
      llms: {
        found: llmsFiles.length > 0, files: llmsFiles, urlCount: llmsItems.size,
        items: [...llmsItems].slice(0, 300).map(([url, title]) => ({ url, title: title ?? slugTitle(url), ours: ourMatchedAi.has(url) })),
      },
    };
    await patchTargetDiscovery(tenantId, targetId, summary);
    return summary;
  } catch (e) {
    if (mode === "watch") throw e;
    await patchTargetDiscovery(tenantId, targetId, { state: "error", error: (e as Error).message.slice(0, 300), errorAt: new Date().toISOString() });
    throw e;
  }
}

/** Sıradaki doğrulanmamış önerilerin rakip sayfasını aç: ürün verisi (JSON-LD / microdata / og + site seçicileri) okunur,
 *  eşleşme sayfa adıyla/barkodla yeniden puanlanır; bambaşka ürünse öneri kalıcı elenir. robots.txt'e uyar, istekler arası bekler. */
export async function runVerifyBatch(tenantId: string, targetId: string, opts: { limit?: number; robots?: RobotsInfo; quiet?: boolean } = {}): Promise<{ opened: number; verified: number; dismissed: number; failed: number; pending: number }> {
  const t = await getScrapeTarget(tenantId, targetId);
  const res0 = { opened: 0, verified: 0, dismissed: 0, failed: 0, pending: 0 };
  if (!t) return res0;
  const ua = userAgentFor(t.uaPreset, t.uaCustom);
  let robots = opts.robots;
  if (!robots) {
    try { robots = parseRobots((await fetchText(`${new URL(t.baseUrl || t.sitemapUrl || "").origin}/robots.txt`, ua, "text/plain,*/*")) ?? ""); }
    catch { robots = parseRobots(""); }
  }
  const sels: Selectors = {
    nameSel: t.nameSel, nameType: t.nameType, brandSel: t.brandSel, brandType: t.brandType, breadcrumbSel: t.breadcrumbSel, breadcrumbType: t.breadcrumbType,
    priceSel: t.priceSel, priceType: t.priceType, salePriceSel: t.salePriceSel, salePriceType: t.salePriceType, skuSel: t.skuSel, skuType: t.skuType, stockSel: t.stockSel, stockType: t.stockType,
    imageSel: t.imageSel, imageType: t.imageType,
  };
  const batch = await listSuggestionsToVerify(tenantId, targetId, opts.limit ?? VERIFY_BATCH);
  const ours = new Map<string, OurProduct>((await getDiscoveryProductsByIds(tenantId, [...new Set(batch.map((b) => b.mscId))])).map((o) => [o.id, o]));
  const r = { ...res0 };
  for (const s of batch) {
    let path = "/";
    try { path = new URL(s.url).pathname; } catch { /* yok say */ }
    const o = ours.get(s.mscId);
    if (!o || !robotsAllows(robots.general, path)) { await saveSuggestionCheck(tenantId, s.id, { error: !o ? "Kart bulunamadı" : "robots.txt bu sayfayı kapatıyor" }); r.failed++; continue; }
    if (r.opened > 0) await sleep(VERIFY_DELAY_MS);
    r.opened++;
    const res = await fetchHtml(s.url, ua);
    if (!res.ok || !res.html) {
      // 404/410: ürün rakipten kalkmış → öneri değil.
      if (/HTTP 40[4]|HTTP 410/.test(res.error ?? "")) { await saveSuggestionCheck(tenantId, s.id, { dismiss: true }); r.dismissed++; }
      else { await saveSuggestionCheck(tenantId, s.id, { error: res.error ?? "erişim hatası" }); r.failed++; }
      continue;
    }
    const page = parsePageProduct(res.html);
    const sel = extract(res.html, sels);
    const name = page?.name ?? sel.name;
    const v = verifyWithPage(o, { name, gtin: page?.gtin ?? null, brand: page?.brand ?? sel.brand, mpn: page?.mpn ?? null, sku: page?.sku ?? sel.sku });
    if (!v && name) { await saveSuggestionCheck(tenantId, s.id, { dismiss: true }); r.dismissed++; continue; } // sayfa bambaşka ürün
    const img = sel.image ?? page?.image ?? null;
    let image: string | null = null;
    try { image = img ? new URL(img, s.url).href : null; } catch { image = null; }
    await saveSuggestionCheck(tenantId, s.id, {
      match: v,
      page: { name, gtin: page?.gtin ?? null, brand: page?.brand ?? sel.brand, price: sel.salePrice ?? sel.price ?? page?.price ?? null, currency: page?.currency ?? null, inStock: page?.inStock ?? null, image },
    });
    if (v) r.verified++;
  }
  const stats = await suggestionVerifyStats(tenantId, targetId);
  r.pending = stats.pending;
  if (!opts.quiet) await patchTargetDiscovery(tenantId, targetId, { suggestions: stats.total, strong: stats.strong, verified: stats.verified, dropped: stats.dismissed, pendingVerify: stats.pending, verifyAt: new Date().toISOString() });
  return r;
}
