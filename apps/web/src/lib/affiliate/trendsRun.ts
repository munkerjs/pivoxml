// Trend Ürün Keşfi — sunucu: liste sayfasını çek (önbellekli), ayrıştır, anlık görüntüyü sakla, rozetleri hesapla.
// Önbellek: aynı liste 6 saat içinde yeniden çekilmez (scrape kredisi). "Yenile" en erken 15 dk sonra yeniden çeker.
// "Listeye yeni giren" = ~5 gün önceki görüntüde olmayan ürün (o kadar eski görüntü yoksa rozet çıkmaz).
import {
  getAffiliateTrendSnapshot, saveAffiliateTrendSnapshot, affiliateAsinsFor, type AffiliateTrendSnapshot,
} from "@velocity/db";
import { AMAZON_MARKETS } from "./amazon";
import { fetchAmazonListPage } from "./importProduct";
import { parseTrendPage } from "./trendsParse";
import { isTrendList, newEntries, normalizeTrendCategory, trendKeywords, trendPath, type TrendDepartment, type TrendList } from "./trends";

const FRESH_MS = 6 * 3600_000;
const MIN_REFRESH_MS = 15 * 60_000;
const NEW_ENTRY_MS = 5 * 86400_000;
const DEPARTMENTS_MS = 7 * 86400_000;

export interface TrendView {
  snapshot: AffiliateTrendSnapshot;
  /** Önbellekten mi geldi (kredi harcanmadı). */
  cached: boolean;
  existing: Record<string, string>;
  newAsins: string[];
  keywords: { term: string; count: number }[];
  /** Kategori sayfasında alt kategoriler (sol menü). */
  subcategories: TrendDepartment[];
}

async function fetchSnapshot(tid: string, marketplace: string, list: TrendList, category: string): Promise<{ snap?: AffiliateTrendSnapshot; error?: string }> {
  const got = await fetchAmazonListPage(tid, marketplace, trendPath(list, category));
  if (!got.html) return { error: got.error ?? "Liste sayfası alınamadı." };
  const parsed = parseTrendPage(got.html, list, category);
  // Ne ürün ne menü varsa sayfa beklenen sayfa değil (ör. yönlendirme / hata sayfası) → kaydetme.
  if (parsed.empty && !parsed.departments.length && !/zeitgeist|zg-left-col|zg_banner/i.test(got.html)) return { error: "Amazon liste sayfası tanınmadı (sayfa yapısı değişmiş olabilir)." };
  const snap = await saveAffiliateTrendSnapshot(tid, { marketplace, list, category, items: parsed.items, departments: parsed.departments, via: got.via ?? null });
  return { snap };
}

export async function loadAffiliateTrend(tid: string, marketplace: string, listRaw: string, categoryRaw: string, refresh = false): Promise<{ ok: true; view: TrendView } | { ok: false; error: string }> {
  if (!AMAZON_MARKETS[marketplace]) return { ok: false, error: "Geçersiz pazaryeri." };
  if (!isTrendList(listRaw)) return { ok: false, error: "Geçersiz liste." };
  const list = listRaw;
  const category = normalizeTrendCategory(categoryRaw);
  let snap = await getAffiliateTrendSnapshot(tid, marketplace, list, category);
  let cached = true;
  const age = snap ? Date.now() - new Date(snap.fetchedAt).getTime() : Infinity;
  if (!snap || age > FRESH_MS || (refresh && age > MIN_REFRESH_MS)) {
    const r = await fetchSnapshot(tid, marketplace, list, category);
    if (r.snap) { snap = r.snap; cached = false; }
    else if (!snap) return { ok: false, error: r.error! };
    // Çekilemediyse ama eski görüntü varsa onu göster (kullanıcı tarihini görür).
  }
  const asins = snap.items.map((i) => i.asin);
  const [existing, prev] = await Promise.all([
    affiliateAsinsFor(tid, marketplace, asins),
    getAffiliateTrendSnapshot(tid, marketplace, list, category, new Date(Date.now() - NEW_ENTRY_MS)),
  ]);
  const lang = AMAZON_MARKETS[marketplace].lang;
  return {
    ok: true,
    view: {
      snapshot: snap, cached, existing,
      newAsins: [...newEntries(asins, prev ? prev.items.map((i) => i.asin) : null)],
      keywords: trendKeywords(snap.items.map((i) => i.title), lang),
      subcategories: category ? snap.departments : [],
    },
  };
}

/** Ülkenin departmanları (kök Çok Satanlar sayfasının sol menüsü; 7 gün önbellek). */
export async function loadAffiliateTrendDepartments(tid: string, marketplace: string): Promise<{ ok: true; departments: TrendDepartment[] } | { ok: false; error: string }> {
  if (!AMAZON_MARKETS[marketplace]) return { ok: false, error: "Geçersiz pazaryeri." };
  const snap = await getAffiliateTrendSnapshot(tid, marketplace, "bestsellers", "");
  if (snap && snap.departments.length && Date.now() - new Date(snap.fetchedAt).getTime() < DEPARTMENTS_MS) return { ok: true, departments: snap.departments };
  const r = await fetchSnapshot(tid, marketplace, "bestsellers", "");
  if (r.snap?.departments.length) return { ok: true, departments: r.snap.departments };
  if (snap?.departments.length) return { ok: true, departments: snap.departments };
  return { ok: false, error: r.error ?? "Kategori listesi okunamadı." };
}
