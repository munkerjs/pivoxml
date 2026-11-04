// Trend Ürün Keşfi — sunucu: liste / arama sayfasını çek (önbellekli), ayrıştır, anlık görüntüyü sakla, süz, rozetleri hesapla.
// Önbellek: aynı liste ya da arama sayfası 6 saat içinde yeniden çekilmez (scrape kredisi). "Yenile" en erken 15 dk sonra çeker.
// Arama sayfaları affiliate_trend_snapshots'ta list = 'search', category = searchCacheKey (sayfa başına ayrı; 1→3 sayfaya
// çıkınca 1. sayfa yeniden çekilmez). "Listeye yeni giren" = ~5 gün önceki görüntüde olmayan ürün (yalnız kategori listeleri).
// Çekim fetchAmazonListPage = ürün içe aktarmayla AYNI strateji (doğrudan / scrape.do); bot korumasını aşma girişimi YOK.
import {
  getAffiliateTrendSnapshot, saveAffiliateTrendSnapshot, affiliateAsinsFor, getAffiliateScraperConfig, type AffiliateTrendSnapshot,
} from "@velocity/db";
import { AMAZON_MARKETS } from "./amazon";
import { fetchAmazonListPage } from "./importProduct";
import { cleanTrendDepartments, parseSearchPage, parseTrendPage } from "./trendsParse";
import {
  filterTrendItems, isTrendList, newEntries, normalizeSearchParams, normalizeTrendCategory, normalizeTrendFilters, searchCacheKey, searchPath,
  trendKeywords, trendPath, type TrendDepartment, type TrendItem, type TrendList, type TrendSearchParams,
} from "./trends";

const FRESH_MS = 6 * 3600_000;
const MIN_REFRESH_MS = 15 * 60_000;
const NEW_ENTRY_MS = 5 * 86400_000;
const DEPARTMENTS_MS = 7 * 86400_000;
/** Arama görüntüsünde "sonraki sayfa var" işareti (departments alanı aramada başka iş görmez). */
const NEXT_MARK: TrendDepartment = { slug: "__next", name: "" };

export interface DiscoverRequest {
  mode: "list" | "search";
  marketplace: string;
  /** Kategori listeleri. */
  list?: string;
  /** Liste kategorisi ya da aramanın kategori düğümü: "kitchen" | "kitchen/13511256031" | "". */
  category?: string;
  keyword?: string;
  sort?: string;
  pages?: number;
  /** Fiyat süzgecini Amazon aramasına da gönder (rh=p_36). */
  priceToAmazon?: boolean;
  refresh?: boolean;
  /** Yalnız önbellek (süzgeç uygulama / sayfaya dönüş): eskimiş olsa da kayıtlı görüntü kullanılır, Amazon'a istek ATILMAZ. */
  cacheOnly?: boolean;
  filters?: unknown;
}
export interface DiscoverRow extends TrendItem { existingId: string | null; isNew: boolean }
export interface DiscoverView {
  mode: "list" | "search";
  marketplace: string;
  /** Pazaryerinin para birimi (süzgeç alanı etiketi). */
  currency: string | null;
  rows: DiscoverRow[];
  /** Süzgeçten önceki ürün sayısı. */
  total: number;
  /** En eski kullanılan görüntünün zamanı (ISO). */
  fetchedAt: string | null;
  /** Bu istekte hiç sayfa çekilmedi (kredi harcanmadı). */
  cached: boolean;
  /** Bu istekte çekilen sayfa sayısı ve tahmini scrape.do kredisi. */
  fetchedPages: number;
  credits: number;
  via: "direct" | "scrapedo" | null;
  /** Arama: sonraki sayfa var (sayfa sayısı artırılabilir). */
  hasMore: boolean;
  warnings: string[];
  keywords: { term: string; count: number }[];
  /** Liste: kök sayfa (kategori sütunu). */
  isRoot: boolean;
}

type Cost = { credits: number; fetched: number; via: "direct" | "scrapedo" | null };

async function fetchListSnapshot(tid: string, marketplace: string, list: TrendList, category: string, cost?: Cost, perCredit = 1): Promise<{ snap?: AffiliateTrendSnapshot; error?: string }> {
  const got = await fetchAmazonListPage(tid, marketplace, trendPath(list, category));
  if (cost && got.via) { cost.fetched++; cost.via = got.via; if (got.via === "scrapedo") cost.credits += perCredit; }
  if (!got.html) return { error: got.error ?? "Liste sayfası alınamadı." };
  const parsed = parseTrendPage(got.html, list, category, marketplace);
  // Ne ürün ne menü varsa sayfa beklenen sayfa değil (ör. yönlendirme / hata sayfası) → kaydetme.
  if (parsed.empty && !parsed.departments.length && !/zeitgeist|zg-left-col|zg_banner/i.test(got.html)) return { error: "Amazon liste sayfası tanınmadı (sayfa yapısı değişmiş olabilir)." };
  const snap = await saveAffiliateTrendSnapshot(tid, { marketplace, list, category, items: parsed.items, departments: parsed.departments, via: got.via ?? null });
  return { snap };
}

type Mode = { refresh: boolean; cacheOnly: boolean };
const stale = (snap: AffiliateTrendSnapshot | null, m: Mode) => {
  if (m.cacheOnly) return false;
  const age = snap ? Date.now() - new Date(snap.fetchedAt).getTime() : Infinity;
  return !snap || age > FRESH_MS || (m.refresh && age > MIN_REFRESH_MS);
};
const NOT_CACHED = "Bu sorgunun kayıtlı sonucu yok; yeniden arayın.";

/** Keşif: kategori listesi ya da kelime araması → süzülmüş satırlar. */
export async function discoverAffiliateTrends(tid: string, req: DiscoverRequest): Promise<{ ok: true; view: DiscoverView } | { ok: false; error: string }> {
  const marketplace = req.marketplace;
  if (!AMAZON_MARKETS[marketplace]) return { ok: false, error: "Geçersiz pazaryeri." };
  const filters = normalizeTrendFilters(req.filters);
  const mode: Mode = { refresh: !!req.refresh && !req.cacheOnly, cacheOnly: !!req.cacheOnly };
  const cfg = await getAffiliateScraperConfig(tid);
  const perCredit = cfg.useSuper ? 10 : 1;
  const cost: Cost = { credits: 0, fetched: 0, via: null };
  const warnings: string[] = [];
  let items: TrendItem[] = [];
  let newAsins = new Set<string>();
  let fetchedAt: Date | null = null;
  let hasMore = false;
  let isRoot = false;
  const older = (d: Date) => { if (!fetchedAt || d < fetchedAt) fetchedAt = d; };

  if (req.mode === "list") {
    if (!isTrendList(req.list ?? "")) return { ok: false, error: "Geçersiz liste." };
    const list = req.list as TrendList;
    const category = normalizeTrendCategory(req.category ?? "");
    isRoot = !category;
    let snap = await getAffiliateTrendSnapshot(tid, marketplace, list, category);
    if (!snap && mode.cacheOnly) return { ok: false, error: NOT_CACHED };
    if (stale(snap, mode)) {
      const r = await fetchListSnapshot(tid, marketplace, list, category, cost, perCredit);
      if (r.snap) snap = r.snap;
      else if (!snap) return { ok: false, error: r.error! };
      else warnings.push(`Yenilenemedi (${r.error}); önceki görüntü gösteriliyor.`);
    }
    items = snap!.items;
    older(new Date(snap!.fetchedAt));
    const prev = await getAffiliateTrendSnapshot(tid, marketplace, list, category, new Date(Date.now() - NEW_ENTRY_MS));
    newAsins = newEntries(items.map((i) => i.asin), prev ? prev.items.map((i) => i.asin) : null);
  } else {
    const params = normalizeSearchParams({
      keyword: req.keyword, category: req.category, sort: req.sort, pages: req.pages,
      priceMin: req.priceToAmazon ? filters.priceMin : null, priceMax: req.priceToAmazon ? filters.priceMax : null,
    });
    if (!params) return { ok: false, error: "Aranacak kelimeyi yazın (en az 2 karakter)." };
    const r = await loadSearchPages(tid, marketplace, params, mode, cost, perCredit);
    if (!r.ok) return r;
    items = r.items; hasMore = r.hasMore; warnings.push(...r.warnings);
    for (const d of r.fetchedAt) older(d);
  }

  const existing = await affiliateAsinsFor(tid, marketplace, items.map((i) => i.asin));
  const rows: DiscoverRow[] = filterTrendItems(items, filters, { existing, newAsins })
    .map((i) => ({ ...i, existingId: existing[i.asin] ?? null, isNew: newAsins.has(i.asin) }));
  const at = fetchedAt as Date | null;
  return {
    ok: true,
    view: {
      mode: req.mode, marketplace, currency: AMAZON_MARKETS[marketplace].currency, rows, total: items.length,
      fetchedAt: at ? at.toISOString() : null, cached: cost.fetched === 0, fetchedPages: cost.fetched, credits: cost.credits, via: cost.via,
      hasMore, warnings, keywords: trendKeywords(items.map((i) => i.title), AMAZON_MARKETS[marketplace].lang), isRoot,
    },
  };
}

/** Arama sayfalarını sırayla getir (önbellekli); sonraki sayfa yoksa ya da sayfa boşsa durur. */
async function loadSearchPages(tid: string, marketplace: string, p: TrendSearchParams, mode: Mode, cost: Cost, perCredit: number):
  Promise<{ ok: true; items: TrendItem[]; hasMore: boolean; warnings: string[]; fetchedAt: Date[] } | { ok: false; error: string }> {
  const items: TrendItem[] = [];
  const seen = new Set<string>();
  const warnings: string[] = [];
  const fetchedAt: Date[] = [];
  let hasMore = false;
  for (let page = 1; page <= p.pages; page++) {
    const key = searchCacheKey(p, page);
    let snap = await getAffiliateTrendSnapshot(tid, marketplace, "search", key);
    if (!snap && mode.cacheOnly) {
      if (page === 1) return { ok: false, error: NOT_CACHED };
      break;
    }
    if (stale(snap, mode)) {
      const got = await fetchAmazonListPage(tid, marketplace, searchPath(p, page));
      if (got.via) { cost.fetched++; cost.via = got.via; if (got.via === "scrapedo") cost.credits += perCredit; }
      const parsed = got.html ? parseSearchPage(got.html, marketplace, items.length) : null;
      if (!parsed || !parsed.recognized) {
        const err = got.error ?? "Amazon arama sayfası tanınmadı (sayfa yapısı değişmiş olabilir).";
        if (!snap) {
          if (page === 1) return { ok: false, error: err };
          warnings.push(`${page}. sayfa alınamadı: ${err}`);
          break;
        }
        warnings.push(`${page}. sayfa yenilenemedi (${err}); önceki görüntü kullanıldı.`);
      } else {
        snap = await saveAffiliateTrendSnapshot(tid, {
          marketplace, list: "search", category: key, items: parsed.items, departments: parsed.hasNext ? [NEXT_MARK] : [], via: got.via ?? null,
        }, 1);
      }
    }
    if (!snap) break;
    fetchedAt.push(new Date(snap.fetchedAt));
    // Sıra numarası sayfa birleşince yeniden verilir (önbellekteki sayfa farklı başlangıçla kaydedilmiş olabilir).
    for (const it of snap.items) {
      if (seen.has(it.asin)) continue;
      seen.add(it.asin);
      items.push({ ...it, rank: items.length + 1 });
    }
    hasMore = snap.departments.some((d) => d.slug === NEXT_MARK.slug);
    if (!hasMore || !snap.items.length) break;
  }
  return { ok: true, items, hasMore, warnings, fetchedAt };
}

/** Ülkenin departmanları (kök Çok Satanlar sayfasının sol menüsü; 7 gün önbellek). */
export async function loadAffiliateTrendDepartments(tid: string, marketplace: string): Promise<{ ok: true; departments: TrendDepartment[] } | { ok: false; error: string }> {
  if (!AMAZON_MARKETS[marketplace]) return { ok: false, error: "Geçersiz pazaryeri." };
  const snap = await getAffiliateTrendSnapshot(tid, marketplace, "bestsellers", "");
  const cached = snap ? cleanTrendDepartments(snap.departments) : null;
  if (snap && cached && cached.departments.length && !cached.dirty && Date.now() - new Date(snap.fetchedAt).getTime() < DEPARTMENTS_MS) return { ok: true, departments: cached.departments };
  const r = await fetchListSnapshot(tid, marketplace, "bestsellers", "");
  if (r.snap?.departments.length) return { ok: true, departments: r.snap.departments };
  if (cached?.departments.length) return { ok: true, departments: cached.departments };
  return { ok: false, error: r.error ?? "Kategori listesi okunamadı." };
}

/**
 * Bir kategorinin sol menü linkleri (Çok Satanlar sayfası; 7 gün önbellek). Ham linkler döner — alt kategori ayrımı (yol /
 * kardeş) istemcide `childNodes` ile yapılır. Önbellekte yoksa 1 sayfa isteğidir (scrape.do'lu ülkede 1 kredi).
 */
export async function loadAffiliateTrendNode(tid: string, marketplace: string, slugRaw: string): Promise<{ ok: true; links: TrendDepartment[]; cached: boolean } | { ok: false; error: string }> {
  if (!AMAZON_MARKETS[marketplace]) return { ok: false, error: "Geçersiz pazaryeri." };
  const slug = normalizeTrendCategory(slugRaw);
  if (!slug) {
    const r = await loadAffiliateTrendDepartments(tid, marketplace);
    return r.ok ? { ok: true, links: r.departments, cached: true } : r;
  }
  const snap = await getAffiliateTrendSnapshot(tid, marketplace, "bestsellers", slug);
  const cached = snap ? cleanTrendDepartments(snap.departments) : null;
  if (snap && cached && !cached.dirty && Date.now() - new Date(snap.fetchedAt).getTime() < DEPARTMENTS_MS) return { ok: true, links: cached.departments, cached: true };
  const r = await fetchListSnapshot(tid, marketplace, "bestsellers", slug);
  if (r.snap) return { ok: true, links: r.snap.departments, cached: false };
  if (cached) return { ok: true, links: cached.departments, cached: true };
  return { ok: false, error: r.error ?? "Alt kategoriler okunamadı." };
}
