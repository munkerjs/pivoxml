// Trend Ürün Keşfi — SAF tipler/yardımcılar (istemci de import eder). Ayrıştırıcı: trendsParse.ts (cheerio, sunucu).
// Amazon "zeitgeist" listeleri: Çok Satanlar (/gp/bestsellers), Yükselenler (/gp/movers-and-shakers, son 24 saatte satış
// sırası en çok yükselenler), Yeni Çıkanlar (/gp/new-releases).

export type TrendList = "bestsellers" | "movers-and-shakers" | "new-releases";
export const TREND_LISTS: { id: TrendList; label: string; hint: string }[] = [
  { id: "bestsellers", label: "Çok Satanlar", hint: "Kategoride en çok satan ürünler (saatlik güncellenir)." },
  { id: "movers-and-shakers", label: "Yükselenler", hint: "Son 24 saatte satış sırası en çok yükselen ürünler — “bu hafta popüler” sinyali." },
  { id: "new-releases", label: "Yeni Çıkanlar", hint: "Kategorideki en çok satan yeni ürünler." },
];
export const isTrendList = (v: string): v is TrendList => TREND_LISTS.some((l) => l.id === v);

export interface TrendItem {
  asin: string; rank: number; title: string | null; image: string | null;
  /** Değerlendirme sayısı (ilgi sinyali; sitede gösterilmez). */
  ratings: number | null;
  /** Yükselenler: satış sırasındaki % artış. */
  pctChange: number | null;
  /** Kök sayfada ürünün geldiği kategori karuseli başlığı. */
  section: string | null;
}
/** slug: "kitchen" (departman) ya da "kitchen/12466469031" (alt kategori düğümü). */
export interface TrendDepartment { slug: string; name: string }
export interface TrendParse { items: TrendItem[]; departments: TrendDepartment[]; empty: boolean }

/** Kategori anahtarını güvenli biçime getir: "kitchen" | "kitchen/12466469031" | "" (tüm kategoriler). */
export function normalizeTrendCategory(category: string): string {
  const m = category.trim().toLowerCase().match(/^([a-z0-9-]{2,60})(?:\/(\d{3,20}))?\/?$/);
  return m ? (m[2] ? `${m[1]}/${m[2]}` : m[1]) : "";
}

/** Liste sayfası yolu: /gp/bestsellers/ · /gp/bestsellers/kitchen/ · /gp/bestsellers/kitchen/12466469031/. */
export function trendPath(list: TrendList, category: string): string {
  const slug = normalizeTrendCategory(category);
  return `/gp/${list}/${slug ? `${slug}/` : ""}`;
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
