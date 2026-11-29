// SEO > Dizin Durumu — SAF kurallar (istemci de import eder). Google Search Console URL Inspection API yanıtını ayrıştırır,
// ürünü dizin durumuna göre sınıflar ve Google'ın İngilizce gerekçesini sade Türkçeye çevirir (API en-US ile çağrılır ki
// metinler sabit kalsın). Kaynak: PivoSEO url-inspection.ts.

export const URL_INSPECTION_ENDPOINT = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect";
/** Google sınırı mülk başına günde 2000; kullanıcının Search Console'daki elle denetimine pay bırakılır. */
export const INSPECT_CAP_MAX = 1800;
export const INSPECT_CAP_DEFAULT = 1000;
/** Gösterimsiz + dizinde olmayan ürün 7 günde, dizindeki 30 günde bir yeniden denetlenir. */
export const RECHECK_NOT_INDEXED_DAYS = 7;
export const RECHECK_INDEXED_DAYS = 30;

export interface InspectionResult {
  verdict: string;
  coverageState: string;
  indexingState: string;
  pageFetchState: string;
  robotsTxtState: string;
  lastCrawlTime: string | null;
  googleCanonical: string;
  userCanonical: string;
  inSitemap: boolean | null;
  error: string;
  status: number;
}

const str = (v: unknown, n = 2048) => (typeof v === "string" ? v.slice(0, n) : "");

export function parseInspection(body: unknown): InspectionResult {
  const r = (body as { inspectionResult?: { indexStatusResult?: Record<string, unknown> } } | null)?.inspectionResult?.indexStatusResult ?? {};
  const time = str(r.lastCrawlTime);
  const sitemaps = Array.isArray(r.sitemap) ? r.sitemap : null;
  return {
    verdict: str(r.verdict, 40),
    coverageState: str(r.coverageState, 200),
    indexingState: str(r.indexingState, 60),
    pageFetchState: str(r.pageFetchState, 60),
    robotsTxtState: str(r.robotsTxtState, 40),
    lastCrawlTime: time && !Number.isNaN(Date.parse(time)) ? new Date(time).toISOString() : null,
    googleCanonical: str(r.googleCanonical),
    userCanonical: str(r.userCanonical),
    inSitemap: sitemaps ? sitemaps.length > 0 : null,
    error: "",
    status: 200,
  };
}

export type IndexStatus = "indexed" | "seen" | "not_indexed" | "unknown" | "excluded" | "error" | "pending";

export const INDEX_STATUSES: { key: IndexStatus; label: string; hint: string }[] = [
  { key: "seen", label: "Aramada görünüyor", hint: "Son 28 günde Google aramalarında gösterildi; dizinde olduğu kesin (denetim gerekmez)." },
  { key: "indexed", label: "Dizinde", hint: "Google dizininde ama son 28 günde aramada gösterilmedi." },
  { key: "not_indexed", label: "Dizinde değil", hint: "Google adresi biliyor ama dizine almadı." },
  { key: "unknown", label: "Google bilmiyor", hint: "Google bu adresi hiç görmemiş." },
  { key: "excluded", label: "Hariç tutuldu", hint: "noindex, robots.txt, yönlendirme, 404 ya da başka bir adresin kopyası sayıldı." },
  { key: "error", label: "Denetlenemedi", hint: "Google denetimi hata verdi; sonraki turda yeniden denenir." },
  { key: "pending", label: "Sırada", hint: "Henüz denetlenmedi; günlük kota içinde sırayla denetlenir." },
];

export interface IndexRowInput {
  impressions: number;
  inspectedAt: string | null;
  verdict: string | null;
  coverage: string | null;
  state: string | null;
  fetch: string | null;
  robots: string | null;
  googleCanonical: string | null;
  userCanonical: string | null;
  error: string | null;
}

const has = (s: string | null, ...needles: string[]) => !!s && needles.some((n) => s.toLowerCase().includes(n));

/** Ürünün dizin durumu. Gösterim alan ürün dizindedir (denetimden önce de). */
export function indexStatusOf(r: IndexRowInput): IndexStatus {
  if (r.impressions > 0) return "seen";
  if (!r.inspectedAt) return "pending";
  if (r.error) return "error";
  if (r.verdict === "PASS") return "indexed";
  const c = r.coverage ?? "";
  if (has(c, "unknown to google")) return "unknown";
  if (has(c, "discovered", "crawled - currently not indexed", "crawled – currently not indexed")) return "not_indexed";
  if (has(c, "noindex", "robots.txt", "redirect", "not found", "404", "soft 404", "duplicate", "alternate", "canonical", "blocked", "server error", "5xx", "access denied", "401", "403"))
    return "excluded";
  if (r.state && r.state !== "INDEXING_ALLOWED") return "excluded";
  if (r.robots === "DISALLOWED") return "excluded";
  return r.verdict === "FAIL" || r.verdict === "NEUTRAL" ? "not_indexed" : "error";
}

/** Google'ın gerekçesi → sade Türkçe açıklama + ne yapılmalı. */
export function explainIndex(r: IndexRowInput): { reason: string; advice: string } {
  const st = indexStatusOf(r);
  const c = r.coverage ?? "";
  if (st === "seen") return { reason: "Google aramalarında gösteriliyor.", advice: "" };
  if (st === "pending") return { reason: "Henüz denetlenmedi.", advice: "Günlük kota içinde sırayla denetlenecek." };
  if (st === "error") return { reason: `Denetim hatası: ${r.error ?? "bilinmiyor"}`, advice: "Sonraki turda kendiliğinden yeniden denenir." };
  if (st === "indexed")
    return { reason: "Dizinde, ama son 28 günde hiçbir aramada gösterilmedi.", advice: "Ürün adı ve açıklaması insanların aradığı kelimeleri içermiyor olabilir: Toplu SEO Editörü ile güçlendirin." };
  if (has(c, "unknown to google"))
    return { reason: "Google bu adresi hiç görmemiş.", advice: "Ürün site haritasında olmalı ve siteden (kategori, blog yazısı) bağlantı almalı. Search Console'da 'Dizine eklenmesini iste' de kullanılabilir." };
  if (has(c, "discovered"))
    return { reason: "Google adresi biliyor ama henüz taramadı.", advice: "Genelde sitenin çok sayıda zayıf sayfası olduğunda olur. Kategori ve blog yazılarından bu ürüne bağlantı verin; benzer/boş ürünleri azaltın." };
  if (has(c, "crawled"))
    return { reason: "Google sayfayı taradı ama dizine almadı.", advice: "İçerik zayıf ya da başka ürünlere çok benzer bulunmuş olabilir. Ürüne özgün açıklama yazın (Toplu SEO Editörü)." };
  if (has(c, "noindex")) return { reason: "Sayfada 'noindex' etiketi var; Google dizine almıyor.", advice: "SEO eklentisinin ürün ayarlarını kontrol edin." };
  if (has(c, "robots.txt") || r.robots === "DISALLOWED") return { reason: "robots.txt bu adresi engelliyor.", advice: "robots.txt kurallarını kontrol edin." };
  if (has(c, "redirect")) return { reason: "Adres başka bir sayfaya yönleniyor.", advice: "Normalde sorun değildir; ürün adresi değiştiyse yeni adres dizinlenir." };
  if (has(c, "soft 404")) return { reason: "Google sayfayı 'boş/bulunamadı' gibi gördü (soft 404).", advice: "Stokta olmayan ya da içeriği çok az ürün olabilir; açıklamayı zenginleştirin." };
  if (has(c, "not found", "404")) return { reason: "Sayfa bulunamadı (404).", advice: "Ürün silinmiş ya da adresi değişmiş olabilir." };
  if (has(c, "duplicate", "alternate", "canonical")) {
    const other = r.googleCanonical && r.userCanonical && r.googleCanonical !== r.userCanonical ? ` Google'ın seçtiği adres: ${r.googleCanonical}` : "";
    return { reason: `Google bu sayfayı başka bir sayfanın kopyası saydı.${other}`, advice: "Ürün açıklaması başka ürünlerle aynıysa özgünleştirin." };
  }
  if (has(c, "server error", "5xx")) return { reason: "Google tararken sunucu hata verdi.", advice: "Site yavaş ya da aşırı yüklü olabilir; barındırma tarafını kontrol edin." };
  return { reason: c || "Dizinde değil.", advice: "" };
}

/** Denetlenecek mi? Gösterim alan ürün atlanır; dizinde olmayan 7, dizindeki 30 günde bir. */
export function needsInspection(r: { impressions: number; inspectedAt: string | null; verdict: string | null; error: string | null }, now = Date.now()): boolean {
  if (r.impressions > 0) return false;
  if (!r.inspectedAt) return true;
  const age = (now - Date.parse(r.inspectedAt)) / 86_400_000;
  if (r.error) return age >= 1;
  return age >= (r.verdict === "PASS" ? RECHECK_INDEXED_DAYS : RECHECK_NOT_INDEXED_DAYS);
}

export function clampInspectCap(n: unknown): number {
  const v = Math.round(Number(n));
  return Number.isFinite(v) ? Math.min(INSPECT_CAP_MAX, Math.max(0, v)) : INSPECT_CAP_DEFAULT;
}

export interface IndexRow {
  wooId: number;
  mscId: string | null;
  name: string;
  sku: string | null;
  url: string | null;
  path: string;
  impressions: number;
  status: IndexStatus;
  reason: string;
  advice: string;
  coverage: string | null;
  lastCrawl: string | null;
  inspectedAt: string | null;
  inSitemap: boolean | null;
}

export type IndexFilter = IndexStatus | "all" | "problem";
export interface IndexQuery { filter: IndexFilter; search: string; sort: { id: string; desc: boolean }[]; pageIndex: number; pageSize: number }

export const isProblem = (s: IndexStatus) => s === "not_indexed" || s === "unknown" || s === "excluded";

export function indexCounts(rows: { status: IndexStatus }[]): Record<IndexStatus, number> {
  const out = Object.fromEntries(INDEX_STATUSES.map((s) => [s.key, 0])) as Record<IndexStatus, number>;
  for (const r of rows) out[r.status]++;
  return out;
}

export function queryIndex(rows: IndexRow[], q: IndexQuery): { rows: IndexRow[]; total: number } {
  const s = q.search.trim().toLocaleLowerCase("tr");
  let out = rows.filter((r) => {
    if (q.filter === "problem" ? !isProblem(r.status) : q.filter !== "all" && r.status !== q.filter) return false;
    return !s || r.name.toLocaleLowerCase("tr").includes(s) || (r.sku ?? "").toLocaleLowerCase("tr").includes(s) || r.path.includes(s);
  });
  const sort = q.sort[0] ?? { id: "status", desc: false };
  const order = new Map(INDEX_STATUSES.map((x, i) => [x.key, i]));
  // Sorunlu durumlar önce (Dizinde değil → Google bilmiyor → Hariç → hata → sırada → dizinde → görünüyor).
  const rank: Record<IndexStatus, number> = { not_indexed: 0, unknown: 1, excluded: 2, error: 3, pending: 4, indexed: 5, seen: 6 };
  const val = (r: IndexRow): number | string => {
    switch (sort.id) {
      case "name": return r.name.toLocaleLowerCase("tr");
      case "impressions": return r.impressions;
      case "lastCrawl": return r.lastCrawl ?? (sort.desc ? "" : "9999");
      case "inspectedAt": return r.inspectedAt ?? (sort.desc ? "" : "9999");
      default: return rank[r.status] * 10 + (order.get(r.status) ?? 0) / 100;
    }
  };
  out = [...out].sort((a, b) => { const x = val(a), y = val(b); const d = x < y ? -1 : x > y ? 1 : a.wooId - b.wooId; return sort.desc ? -d : d; });
  return { rows: out.slice(q.pageIndex * q.pageSize, (q.pageIndex + 1) * q.pageSize), total: out.length };
}
