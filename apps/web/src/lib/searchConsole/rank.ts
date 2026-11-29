// Sıralama Takibi — SAF (istemci de import eder). Search Console sayfa toplamlarını ürün adresleriyle birleştirir,
// ürünü sıra kovasına koyar ve önceki döneme göre hareketi hesaplar. Sıra = gösterim ağırlıklı ortalama (küçük = iyi).

/** Adres → karşılaştırma anahtarı: host'suz, sorgu/çapa yok, çözülmüş (%c4%b1 → ı), küçük harf, sondaki / yok. "/" kök. */
export function pagePath(url: string): string {
  let p = url.trim().replace(/^https?:\/\/[^/]+/i, "").replace(/[?#].*$/, "");
  try { p = decodeURI(p); } catch { /* bozuk kodlama: olduğu gibi */ }
  p = p.toLowerCase().replace(/\/+$/, "");
  return p.startsWith("/") ? p : `/${p}`;
}

export type RankBucket = "top3" | "top10" | "top20" | "top50" | "deep" | "none";
export const BUCKETS: { key: RankBucket; label: string; hint: string }[] = [
  { key: "top3", label: "İlk 3", hint: "Ortalama sıra 1–3" },
  { key: "top10", label: "İlk sayfa", hint: "4–10 (Google'ın 1. sayfası)" },
  { key: "top20", label: "2. sayfa", hint: "11–20" },
  { key: "top50", label: "21–50", hint: "Görünüyor ama geride" },
  { key: "deep", label: "50+", hint: "Çok geride" },
  { key: "none", label: "Görünmüyor", hint: "Bu dönemde Google'da hiç gösterilmedi" },
];

export function bucketOf(position: number | null, impressions: number): RankBucket {
  if (!impressions || position == null) return "none";
  if (position <= 3) return "top3";
  if (position <= 10) return "top10";
  if (position <= 20) return "top20";
  if (position <= 50) return "top50";
  return "deep";
}

export interface PageAgg { page: string; clicks: number; impressions: number; posSum: number; queries: number; topQuery: string | null; topQueryImpr: number; topQueryPos: number | null }
export interface ProductPage { wooId: number; path: string; name: string; sku: string | null; mscId: string | null }
export interface ProductRank {
  wooId: number; mscId: string | null; name: string; sku: string | null; path: string;
  clicks: number; impressions: number; position: number | null; queries: number; topQuery: string | null; topQueryPos: number | null;
  prevPosition: number | null; prevImpressions: number; change: number | null; bucket: RankBucket;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Aynı ürüne birden çok adres düşebilir (www/http, eski adres): toplanır; en çok gösterim alan sorgu ürünün sorgusudur. */
function byPath(aggs: PageAgg[]): Map<string, PageAgg> {
  const m = new Map<string, PageAgg>();
  for (const a of aggs) {
    const k = pagePath(a.page);
    const o = m.get(k);
    if (!o) { m.set(k, { ...a, page: k }); continue; }
    o.clicks += a.clicks; o.impressions += a.impressions; o.posSum += a.posSum; o.queries += a.queries;
    if (a.topQueryImpr > o.topQueryImpr) { o.topQuery = a.topQuery; o.topQueryImpr = a.topQueryImpr; o.topQueryPos = a.topQueryPos; }
  }
  return m;
}

/** change > 0 = yükseldi (sıra sayısı küçüldü). Önceki dönemde görünmeyip şimdi görünen ürünün değişimi null (yeni). */
export function mergeRanks(products: ProductPage[], cur: PageAgg[], prev: PageAgg[]): ProductRank[] {
  const c = byPath(cur), p = byPath(prev);
  return products.map((x) => {
    const a = c.get(x.path), b = p.get(x.path);
    const position = a && a.impressions ? r1(a.posSum / a.impressions) : null;
    const prevPosition = b && b.impressions ? r1(b.posSum / b.impressions) : null;
    return {
      wooId: x.wooId, mscId: x.mscId, name: x.name, sku: x.sku, path: x.path,
      clicks: a?.clicks ?? 0, impressions: a?.impressions ?? 0, position, queries: a?.queries ?? 0,
      topQuery: a?.topQuery ?? null, topQueryPos: a?.topQueryPos == null ? null : r1(a.topQueryPos),
      prevPosition, prevImpressions: b?.impressions ?? 0,
      change: position != null && prevPosition != null ? r1(prevPosition - position) : null,
      bucket: bucketOf(position, a?.impressions ?? 0),
    };
  });
}

export function bucketCounts(rows: ProductRank[]): Record<RankBucket, number> {
  const out = { top3: 0, top10: 0, top20: 0, top50: 0, deep: 0, none: 0 } as Record<RankBucket, number>;
  for (const r of rows) out[r.bucket]++;
  return out;
}

export type RankFilter = RankBucket | "all" | "weak" | "up" | "down";
export interface RankQuery { filter: RankFilter; search: string; sort: { id: string; desc: boolean }[]; pageIndex: number; pageSize: number }

/** weak = blog önerisi adayları: görünmüyor ya da 20'nin gerisinde. up/down = 1 sıradan fazla hareket. */
export function queryRanks(rows: ProductRank[], q: RankQuery): { rows: ProductRank[]; total: number } {
  const s = q.search.trim().toLocaleLowerCase("tr");
  let out = rows.filter((r) => {
    if (q.filter === "weak" && !(r.bucket === "none" || r.bucket === "top50" || r.bucket === "deep")) return false;
    if (q.filter === "up" && !(r.change != null && r.change >= 1)) return false;
    if (q.filter === "down" && !(r.change != null && r.change <= -1)) return false;
    if (q.filter !== "all" && q.filter !== "weak" && q.filter !== "up" && q.filter !== "down" && r.bucket !== q.filter) return false;
    return !s || r.name.toLocaleLowerCase("tr").includes(s) || (r.sku ?? "").toLocaleLowerCase("tr").includes(s) || (r.topQuery ?? "").includes(s);
  });
  const sort = q.sort[0] ?? { id: "impressions", desc: true };
  const val = (r: ProductRank): number | string => {
    switch (sort.id) {
      case "name": return r.name.toLocaleLowerCase("tr");
      case "clicks": return r.clicks;
      case "position": return r.position ?? (sort.desc ? -1 : 1e9); // görünmeyen her zaman sonda
      case "change": return r.change ?? (sort.desc ? -1e9 : 1e9);
      case "queries": return r.queries;
      default: return r.impressions;
    }
  };
  out = [...out].sort((a, b) => { const x = val(a), y = val(b); const d = x < y ? -1 : x > y ? 1 : 0; return sort.desc ? -d : d; });
  return { rows: out.slice(q.pageIndex * q.pageSize, (q.pageIndex + 1) * q.pageSize), total: out.length };
}

export interface PqRow { page: string; query: string; clicks: number; impressions: number; posSum: number }
export interface ProductStat { wooId: number; topQueries: { q: string; i: number; c: number; p: number }[]; impressions: number; clicks: number; position: number | null }

/** Sayfa × sorgu toplamlarından ürün başına özet: toplam gösterim/tıklama, ağırlıklı sıra ve gösterime göre ilk `top` arama. */
export function productStats(products: { wooId: number; path: string }[], rows: PqRow[], top = 15): ProductStat[] {
  const byPath = new Map(products.map((p) => [p.path, p.wooId]));
  const acc = new Map<number, { c: number; i: number; ps: number; q: Map<string, { c: number; i: number; ps: number }> }>();
  for (const r of rows) {
    const woo = byPath.get(pagePath(r.page));
    if (woo == null) continue;
    const a = acc.get(woo) ?? { c: 0, i: 0, ps: 0, q: new Map() };
    a.c += r.clicks; a.i += r.impressions; a.ps += r.posSum;
    const q = a.q.get(r.query) ?? { c: 0, i: 0, ps: 0 };
    q.c += r.clicks; q.i += r.impressions; q.ps += r.posSum;
    a.q.set(r.query, q);
    acc.set(woo, a);
  }
  return [...acc].map(([wooId, a]) => ({
    wooId, impressions: a.i, clicks: a.c, position: a.i ? r1(a.ps / a.i) : null,
    topQueries: [...a.q].map(([q, o]) => ({ q, i: o.i, c: o.c, p: o.i ? r1(o.ps / o.i) : 0 })).sort((x, y) => y.i - x.i || y.c - x.c).slice(0, top),
  }));
}
