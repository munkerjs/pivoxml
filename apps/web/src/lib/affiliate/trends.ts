// Trend Ürün Keşfi — SAF tipler/yardımcılar (istemci de import eder). Ayrıştırıcı: trendsParse.ts (cheerio, sunucu).
// İki keşif yolu:
//  1) Kategori listeleri — Amazon "zeitgeist" listeleri: Çok Satanlar (/gp/bestsellers), Yükselenler (/gp/movers-and-shakers,
//     son 24 saatte satış sırası en çok yükselenler), Yeni Çıkanlar (/gp/new-releases).
//  2) Kelime araması — Amazon arama sonuç sayfası (/s?k=…), isteğe bağlı kategori düğümü + Amazon'un kendi sıralaması, 1–3 sayfa.
// Süzgeçler (yorum/fiyat/puan/"geçen ay satın alındı"/rozet/sponsorlu/Prime/marka/kelime/sıra/yükseliş) ve sıralama burada saf
// fonksiyonlardır: sunucu süzer, istemci sıralar/sayfalar.

export type TrendList = "bestsellers" | "movers-and-shakers" | "new-releases";
export const TREND_LISTS: { id: TrendList; label: string; hint: string }[] = [
  { id: "bestsellers", label: "Çok Satanlar", hint: "Kategoride en çok satan ürünler (saatlik güncellenir)." },
  { id: "movers-and-shakers", label: "Yükselenler", hint: "Son 24 saatte satış sırası en çok yükselen ürünler — “bu hafta popüler” sinyali." },
  { id: "new-releases", label: "Yeni Çıkanlar", hint: "Kategorideki en çok satan yeni ürünler." },
];
export const isTrendList = (v: string): v is TrendList => TREND_LISTS.some((l) => l.id === v);

export interface TrendItem {
  asin: string; rank: number; title: string | null; image: string | null;
  /** Değerlendirme (yorum) sayısı (ilgi sinyali; sitede gösterilmez). */
  ratings: number | null;
  /** Yükselenler: satış sırasındaki % artış. */
  pctChange: number | null;
  /** Kök sayfada ürünün geldiği kategori karuseli başlığı. */
  section: string | null;
  // ── Aşağıdakiler liste kartında varsa / arama sonucunda dolar (eski anlık görüntülerde yok) ──
  /** Ödenecek fiyat (pazaryerinin para biriminde). */
  price?: number | null;
  currency?: string | null;
  /** Üstü çizili liste fiyatı (indirim göstergesi). */
  listPrice?: number | null;
  /** Ortalama puan (0–5). */
  rating?: number | null;
  /** "Geçen ay X+ kez satın alındı" alt sınırı. */
  bought?: number | null;
  brand?: string | null;
  prime?: boolean;
  bestSeller?: boolean;
  amazonsChoice?: boolean;
  sponsored?: boolean;
}
/** slug: "kitchen" (departman) ya da "kitchen/12466469031" (alt kategori düğümü). */
export interface TrendDepartment { slug: string; name: string }
export interface TrendParse { items: TrendItem[]; departments: TrendDepartment[]; empty: boolean }
export interface SearchParse { items: TrendItem[]; hasNext: boolean; empty: boolean; recognized: boolean }

/** Kategori anahtarını güvenli biçime getir: "kitchen" | "kitchen/12466469031" | "" (tüm kategoriler). */
export function normalizeTrendCategory(category: string): string {
  const m = (category ?? "").trim().toLowerCase().match(/^([a-z0-9-]{2,60})(?:\/(\d{3,20}))?\/?$/);
  return m ? (m[2] ? `${m[1]}/${m[2]}` : m[1]) : "";
}

/** Liste sayfası yolu: /gp/bestsellers/ · /gp/bestsellers/kitchen/ · /gp/bestsellers/kitchen/12466469031/. */
export function trendPath(list: TrendList, category: string): string {
  const slug = normalizeTrendCategory(category);
  return `/gp/${list}/${slug ? `${slug}/` : ""}`;
}

// ───────────────────────── Kategori ağacı ─────────────────────────

/**
 * Bir kategori sayfasının sol menü linklerinden ALT kategorileri seçer. Amazon menüsü üst kategorileri (yol) de, yaprak
 * düğümde kardeşleri de gösterir: yol üzerindekiler atılır; kalanlar üst düğümün çocuklarıyla aynıysa bu düğüm yapraktır (boş).
 * path: kökten bu düğüme kadar slug'lar (son = bu düğüm); parentChildren: üst düğümün bilinen çocukları.
 */
export function childNodes(links: TrendDepartment[], path: string[], parentChildren: TrendDepartment[] | null): TrendDepartment[] {
  const onPath = new Set(path);
  const dept = path[0]?.split("/")[0] ?? "";
  const kids = links.filter((l) => !onPath.has(l.slug) && (!dept || l.slug.startsWith(`${dept}/`)));
  if (parentChildren?.length && kids.length && kids.every((k) => parentChildren.some((p) => p.slug === k.slug))) return [];
  return kids;
}

// ───────────────────────── Kelime araması ─────────────────────────

export const SEARCH_SORTS = [
  { id: "", label: "Amazon önerisi (varsayılan)" },
  { id: "exact-aware-popularity-rank", label: "Popülerlik (en çok satan)" },
  { id: "review-rank", label: "Ortalama müşteri puanı" },
  { id: "date-desc-rank", label: "En yeni" },
  { id: "price-asc-rank", label: "Fiyat: düşükten yükseğe" },
  { id: "price-desc-rank", label: "Fiyat: yüksekten düşüğe" },
] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number]["id"];
const isSearchSort = (v: unknown): v is SearchSort => SEARCH_SORTS.some((s) => s.id === v);

export const SEARCH_MAX_PAGES = 3;

export interface TrendSearchParams {
  keyword: string;
  /** Çok Satanlar ağacından kategori: "kitchen" | "kitchen/13511256031" | "". */
  category: string;
  sort: SearchSort;
  pages: number;
  /** Fiyat aralığı Amazon aramasına da gönderilsin mi (rh=p_36; daha çok uygun aday). */
  priceMin: number | null;
  priceMax: number | null;
}

const num = (v: unknown): number | null => {
  if (v === "" || v == null || typeof v === "boolean") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

export function normalizeSearchParams(raw: Partial<Record<keyof TrendSearchParams, unknown>>): TrendSearchParams | null {
  const keyword = String(raw.keyword ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (keyword.length < 2) return null;
  const pages = Math.max(1, Math.min(SEARCH_MAX_PAGES, Math.round(num(raw.pages) ?? 1)));
  const pMin = num(raw.priceMin); const pMax = num(raw.priceMax);
  return {
    keyword, category: normalizeTrendCategory(String(raw.category ?? "")), sort: isSearchSort(raw.sort) ? raw.sort : "", pages,
    priceMin: pMin != null && pMin > 0 ? pMin : null, priceMax: pMax != null && pMax > 0 ? pMax : null,
  };
}

/**
 * Çok Satanlar departman slug'ı → arama "i=" takma adı. Çoğu aynı; bilinen farklar eşlenir. Bilinmeyen/uyumsuz takma adı
 * Amazon yok sayar ya da tüm kategorilerde arar.
 */
const SEARCH_ALIAS: Record<string, string> = {
  books: "stripbooks", "digital-text": "digital-text", garden: "lawngarden", "sporting-goods": "sporting", "sports": "sporting",
  dvd: "movies-tv", music: "popular", "musical-instruments": "mi", "office-products": "office-products", "pet-supplies": "pets",
  "home-garden": "garden", wireless: "mobile", "boost": "", "gift-cards": "gift-cards",
};
export function searchAlias(dept: string): string {
  return dept in SEARCH_ALIAS ? SEARCH_ALIAS[dept] : dept;
}

/** /s?k=…&i=…&rh=n:…,p_36:…&s=…&page=N */
export function searchPath(p: TrendSearchParams, page: number): string {
  const q = new URLSearchParams({ k: p.keyword });
  const [dept, node] = p.category.split("/");
  const alias = dept ? searchAlias(dept) : "";
  if (alias) q.set("i", alias);
  const rh: string[] = [];
  if (node) rh.push(`n:${node}`);
  if (p.priceMin != null || p.priceMax != null) {
    // Amazon fiyat süzgeci kuruş cinsinden: p_36:<min*100>-<max*100> (uçlardan biri boş olabilir).
    rh.push(`p_36:${p.priceMin != null ? Math.round(p.priceMin * 100) : ""}-${p.priceMax != null ? Math.round(p.priceMax * 100) : ""}`);
  }
  if (rh.length) q.set("rh", rh.join(","));
  if (p.sort) q.set("s", p.sort);
  if (page > 1) q.set("page", String(page));
  return `/s?${q.toString()}`;
}

/** Arama sayfası önbellek anahtarı (affiliate_trend_snapshots.category; list = "search"). */
export function searchCacheKey(p: TrendSearchParams, page: number): string {
  const pr = p.priceMin != null || p.priceMax != null ? `|pr=${p.priceMin ?? ""}-${p.priceMax ?? ""}` : "";
  return `k=${p.keyword.toLocaleLowerCase("en-US")}|c=${p.category}|s=${p.sort}${pr}|p=${page}`.slice(0, 400);
}

// ───────────────────────── Sayı ayrıştırma (metin) ─────────────────────────

const ascii = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
const MULT: [RegExp, number][] = [
  [/^(k|tsd\.?|bin|b|mil|tys\.?|千)$/i, 1_000],
  [/^(m|mn|mio\.?|mln\.?|mi|millones|万)$/i, 1_000_000],
];
// Kaynak paylaşılır, durum (lastIndex) paylaşılmaz: her kullanımda yeni RegExp (matchAll lastIndex'i kopyalar).
const NUM_SRC = String.raw`(\d+(?:[.,   ]\d+)*)\s*(k|tsd\.?|bin|b|mil|tys\.?|mn|mio\.?|mln\.?|m|千|万)?(?![a-zçğıöşü])`;
const numRe = () => new RegExp(NUM_SRC, "gi");

function compactValue(digits: string, suffix: string | undefined): number | null {
  const d = digits.replace(/[   ]/g, "");
  if (suffix) {
    const mult = suffix === "万" ? 10_000 : (MULT.find(([re]) => re.test(suffix))?.[1] ?? 1);
    const n = parseFloat(d.replace(/[.,](?=\d{3}(?:\D|$))/g, "").replace(",", "."));
    return Number.isFinite(n) ? Math.round(n * mult) : null;
  }
  const n = parseInt(d.replace(/[.,]/g, ""), 10);
  return Number.isFinite(n) ? n : null;
}

/** "12.3K" → 12300 · "(1.072)" → 1072 · "1,2 B" → 1200 · "2,5 Tsd." → 2500 · "1 mil" → 1000 · "1M" → 1000000. */
export function parseCompactNumber(text: string | null | undefined): number | null {
  const m = numRe().exec(ascii(text ?? ""));
  return m ? compactValue(m[1], m[2]) : null;
}

const BOUGHT_RE = /bought|purchased|satın al|gekauft|achet|comprad|acquistat|gekocht|köpt|kupion|kupiono|購入|اشتر|खरीद/i;

/** "50+ bought in past month" / "Geçen ay 1 B+ adet satın alındı" / "Mehr als 1.000 im letzten Monat gekauft" → alt sınır. */
export function parseBoughtPastMonth(text: string | null | undefined): number | null {
  const t = ascii((text ?? "").replace(/\s+/g, " ").trim());
  if (!t || t.length > 140 || !BOUGHT_RE.test(t)) return null;
  const all = [...t.matchAll(numRe())];
  if (!all.length) return null;
  // "+" / "以上" ile biten sayı asıl sayıdır ("過去1か月で1000点以上" gibi önce başka sayı geçebilir).
  const plus = all.find((m) => /^\s*(\+|以上|点以上)/.test(t.slice((m.index ?? 0) + m[0].length)));
  const m = plus ?? all[0];
  const v = compactValue(m[1], m[2]);
  return v != null && v > 0 ? v : null;
}

// ───────────────────────── Süzgeçler ─────────────────────────

export interface TrendFilters {
  reviewsMin: number | null; reviewsMax: number | null;
  priceMin: number | null; priceMax: number | null;
  ratingMin: number | null;
  boughtMin: number | null;
  rankMin: number | null; rankMax: number | null;
  pctMin: number | null;
  bestSeller: boolean; amazonsChoice: boolean; anyBadge: boolean;
  excludeSponsored: boolean; primeOnly: boolean; dealOnly: boolean; newOnly: boolean; hasPrice: boolean;
  /** Virgülle ayrılmış terimler. include: en az biri geçmeli; exclude: hiçbiri geçmemeli. */
  brandInclude: string; brandExclude: string; titleInclude: string; titleExclude: string;
  /** "" = hepsi · "hide" = Ürünler'de olanları gizle · "only" = yalnız eklenmiş olanlar. */
  existing: "" | "hide" | "only";
}
export const EMPTY_TREND_FILTERS: TrendFilters = {
  reviewsMin: null, reviewsMax: null, priceMin: null, priceMax: null, ratingMin: null, boughtMin: null,
  rankMin: null, rankMax: null, pctMin: null,
  bestSeller: false, amazonsChoice: false, anyBadge: false,
  excludeSponsored: false, primeOnly: false, dealOnly: false, newOnly: false, hasPrice: false,
  brandInclude: "", brandExclude: "", titleInclude: "", titleExclude: "", existing: "",
};

/** İstemciden gelen ham süzgeç → güvenli biçim (bilinmeyen alan atılır, sayı/boole zorlanır). */
export function normalizeTrendFilters(raw: unknown): TrendFilters {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = { ...EMPTY_TREND_FILTERS } as Record<string, unknown>;
  for (const [k, def] of Object.entries(EMPTY_TREND_FILTERS)) {
    const v = r[k];
    if (typeof def === "boolean") out[k] = v === true || v === "true";
    else if (k === "existing") out[k] = v === "hide" || v === "only" ? v : "";
    else if (typeof def === "string") out[k] = String(v ?? "").slice(0, 300);
    else { const n = num(v); out[k] = n != null && n >= 0 ? n : null; }
  }
  return out as unknown as TrendFilters;
}

/** Türkçe + aksan duyarsız küçük harf ("Kahve Makinesi" ~ "kahve makinesi", "ı" ~ "i"). */
export function fold(s: string): string {
  return s.toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/[̀-ͯ]/g, "");
}
export const splitTerms = (s: string): string[] => s.split(/[,;\n]+/).map((x) => fold(x.trim())).filter(Boolean);

export interface FilterContext { existing: Record<string, string>; newAsins: Set<string> }

/** Süzgeç uygula. Bilinmeyen değer (ör. listede fiyat yok) sınır süzgecini SAĞLAMAZ → o satır elenir. */
export function filterTrendItems<T extends TrendItem>(items: T[], f: TrendFilters, ctx: FilterContext): T[] {
  const bi = splitTerms(f.brandInclude), be = splitTerms(f.brandExclude), ti = splitTerms(f.titleInclude), te = splitTerms(f.titleExclude);
  const range = (v: number | null | undefined, min: number | null, max: number | null) =>
    (min == null && max == null) || (v != null && (min == null || v >= min) && (max == null || v <= max));
  return items.filter((i) => {
    if (!range(i.ratings, f.reviewsMin, f.reviewsMax)) return false;
    if (!range(i.price, f.priceMin, f.priceMax)) return false;
    if (f.ratingMin != null && f.ratingMin > 0 && !(i.rating != null && i.rating >= f.ratingMin)) return false;
    if (f.boughtMin != null && f.boughtMin > 0 && !(i.bought != null && i.bought >= f.boughtMin)) return false;
    if (!range(i.rank, f.rankMin, f.rankMax)) return false;
    if (f.pctMin != null && f.pctMin > 0 && !(i.pctChange != null && i.pctChange >= f.pctMin)) return false;
    if (f.bestSeller && !i.bestSeller) return false;
    if (f.amazonsChoice && !i.amazonsChoice) return false;
    if (f.anyBadge && !i.bestSeller && !i.amazonsChoice) return false;
    if (f.excludeSponsored && i.sponsored) return false;
    if (f.primeOnly && !i.prime) return false;
    if (f.dealOnly && !(i.listPrice != null && i.price != null && i.listPrice > i.price)) return false;
    if (f.hasPrice && i.price == null) return false;
    if (f.newOnly && !ctx.newAsins.has(i.asin)) return false;
    if (f.existing === "hide" && ctx.existing[i.asin]) return false;
    if (f.existing === "only" && !ctx.existing[i.asin]) return false;
    const title = fold(i.title ?? "");
    const brand = fold(i.brand || i.title || "");
    if (bi.length && !bi.some((t) => brand.includes(t))) return false;
    if (be.length && be.some((t) => brand.includes(t))) return false;
    if (ti.length && !ti.some((t) => title.includes(t))) return false;
    if (te.length && te.some((t) => title.includes(t))) return false;
    return true;
  });
}

// ───────────────────────── Keşif sorgusu (ekran durumu + kayıtlı arama) ─────────────────────────

export interface TrendQuery {
  mode: "list" | "search";
  marketplace: string;
  list: TrendList;
  /** Seçili kategori düğümüne giden yol (kökten); son öğe = kategori. */
  categoryPath: TrendDepartment[];
  keyword: string;
  sort: SearchSort;
  pages: number;
  priceToAmazon: boolean;
}
/** affiliate_trend_searches.params (0195). */
export interface SavedTrendSearch { query: TrendQuery; filters: Partial<Record<keyof TrendFilters, unknown>> }

export const queryCategory = (q: Pick<TrendQuery, "categoryPath">): string => q.categoryPath[q.categoryPath.length - 1]?.slug ?? "";

/** Kayıtlı/oturumdaki ham sorgu → güvenli biçim (bozuk ya da eski kayıtta varsayılanlar). */
export function normalizeTrendQuery(raw: unknown, fallbackMarket: string): TrendQuery {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const path = Array.isArray(r.categoryPath) ? (r.categoryPath as unknown[]).flatMap((x) => {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const slug = normalizeTrendCategory(String(o.slug ?? ""));
    return slug ? [{ slug, name: String(o.name ?? slug).slice(0, 80) }] : [];
  }).slice(0, 8) : [];
  return {
    mode: r.mode === "list" ? "list" : "search",
    marketplace: typeof r.marketplace === "string" && r.marketplace ? r.marketplace : fallbackMarket,
    list: isTrendList(String(r.list ?? "")) ? (r.list as TrendList) : "bestsellers",
    categoryPath: path,
    keyword: String(r.keyword ?? "").slice(0, 120),
    sort: isSearchSort(r.sort) ? r.sort : "",
    pages: Math.max(1, Math.min(SEARCH_MAX_PAGES, Math.round(num(r.pages) ?? 1))),
    priceToAmazon: r.priceToAmazon === true,
  };
}

// ───────────────────────── Sıralama ─────────────────────────

export const TREND_SORT_KEYS = ["rank", "reviews", "rating", "price", "bought", "pct", "title", "discount"] as const;
export type TrendSortKey = (typeof TREND_SORT_KEYS)[number];

const discountOf = (i: TrendItem) => (i.listPrice != null && i.price != null && i.listPrice > i.price ? (i.listPrice - i.price) / i.listPrice : null);
const sortValue = (i: TrendItem, k: string): number | string | null => {
  switch (k) {
    case "rank": return i.rank;
    case "reviews": return i.ratings;
    case "rating": return i.rating ?? null;
    case "price": return i.price ?? null;
    case "bought": return i.bought ?? null;
    case "pct": return i.pctChange;
    case "discount": return discountOf(i);
    case "title": return i.title ? fold(i.title) : null;
    default: return null;
  }
};

/** Çoklu sıralama (DataGrid sorting[]); bilinmeyen değerler yöne bakmadan SONA. Sıralama yoksa sıra (rank). */
export function sortTrendItems<T extends TrendItem>(items: T[], sorting: { id: string; desc: boolean }[]): T[] {
  const keys = sorting.filter((s) => (TREND_SORT_KEYS as readonly string[]).includes(s.id));
  const by = keys.length ? keys : [{ id: "rank", desc: false }];
  return [...items].sort((a, b) => {
    for (const s of by) {
      const x = sortValue(a, s.id), y = sortValue(b, s.id);
      if (x == null && y == null) continue;
      if (x == null) return 1;
      if (y == null) return -1;
      const c = typeof x === "string" ? x.localeCompare(String(y), "tr") : (x as number) - (y as number);
      if (c) return s.desc ? -c : c;
    }
    return a.rank - b.rank;
  });
}

// ───────────────────────── Öne çıkan kelimeler ─────────────────────────

const STOP = new Set((
  // tr
  "ve ile için bir bu da de en çok set adet li lu lü lık lik siyah beyaz gri mavi kırmızı yeşil pembe renk renkli yeni büyük küçük orta " +
  "paket paketi boy boyut model uyumlu özellikli tip tipi kg gr g ml l lt cm mm adet'li x " +
  // en
  "the and for with of to in on by a an pack set new black white grey gray blue red green pink size large small medium inch inches " +
  "compatible edition model piece pieces count oz ml cm mm kg lb lbs x " +
  // de/fr/es/it
  "und mit für der die das set schwarz weiß et pour avec noir blanc y con para negro blanco e per nero bianco"
).split(/\s+/));

const tokens = (title: string, lang: string): string[] =>
  title.toLocaleLowerCase(lang === "tr" ? "tr-TR" : "en-US")
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w) && !/\d.*[a-z]|[a-z].*\d/i.test(w));

/** Liste başlıklarından "bu listede öne çıkanlar": en az 2 üründe geçen kelime/ikili kelimeler (belge sıklığı). */
export function trendKeywords(titles: (string | null)[], lang = "en", limit = 18): { term: string; count: number }[] {
  const df = new Map<string, number>();
  for (const t of titles) {
    if (!t) continue;
    const w = tokens(t, lang).slice(0, 12); // başlığın başı ürün türünü taşır
    const terms = new Set<string>(w);
    for (let i = 0; i + 1 < w.length; i++) terms.add(`${w[i]} ${w[i + 1]}`);
    for (const x of terms) df.set(x, (df.get(x) ?? 0) + 1);
  }
  const all = [...df.entries()].filter(([, c]) => c >= 2).map(([term, count]) => ({ term, count }));
  // İkili kelime tekinden güçlüyse (aynı sıklık) teki gizle: "kahve makinesi" varken "makinesi" tekrar etmesin.
  const kept = all.filter((k) => k.term.includes(" ") || !all.some((b) => b.term.includes(" ") && b.count >= k.count && b.term.split(" ").includes(k.term)));
  return kept.sort((a, b) => b.count - a.count || b.term.length - a.term.length).slice(0, limit);
}

/** Önceki anlık görüntüde olmayan (listeye yeni giren) ASIN'ler. Önceki yoksa boş. */
export function newEntries(current: string[], previous: string[] | null): Set<string> {
  if (!previous?.length) return new Set();
  const prev = new Set(previous);
  return new Set(current.filter((a) => !prev.has(a)));
}
