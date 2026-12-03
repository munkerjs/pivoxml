// SEO > Site Sağlığı — SAF kurallar (ağ/DB yok; istemci de import edebilir). Girdi: robots/site haritası/örnek ürün sayfaları/
// Google (Search Console) verisi/panel içerik sayıları → önem sırasına göre sorunlar + 0–100 puan. Her sorun "neden önemli" + "ne yapmalı" +
// varsa toplu eylem taşır (ürün çok: tek tek değil, toplu/otomatik düzeltme).
import { parseRobots as parseRobotsGroups, parseLlms } from "../scraper/discoverParse";

export type Severity = "critical" | "warning" | "info";
export type IssueAction =
  | { kind: "seo-editor"; key: ProductIssueKey; label: string }
  | { kind: "link"; href: string; label: string };
export type ProductIssueKey = "no_desc" | "short_desc" | "no_meta_desc" | "dup_name" | "not_indexed" | "indexed_no_impr";

export interface HealthIssue {
  key: string;
  severity: Severity;
  title: string;
  count: number | null;
  total: number | null;
  why: string;
  fix: string;
  samples?: string[];
  action?: IssueAction;
}

// ---- robots.txt (AI botları + tarama tuzakları) / llms.txt / PageSpeed ----

/** Yapay zekâ ARAMA/yanıt botları: engellenirse ürünler ChatGPT/Perplexity yanıtlarında görünmez. */
export const AI_ANSWER_BOTS = ["OAI-SearchBot", "ChatGPT-User", "PerplexityBot"] as const;
/** Model EĞİTİM botları: engellemek bilinçli bir tercih olabilir (arama görünürlüğünü etkilemez). */
export const AI_TRAINING_BOTS = ["GPTBot", "ClaudeBot", "Claude-Web", "anthropic-ai", "Google-Extended", "Applebot-Extended", "Meta-ExternalAgent", "CCBot", "Bytespider"] as const;
export interface RobotsExtra { answerBlocked: string[]; trainingBlocked: string[]; crawlTrapOpen: boolean }

/** AI bot izinleri + WooCommerce tarama tuzakları (sepete ekle / sıralama / süzgeç parametreleri) kapalı mı. */
export function robotsExtra(text: string | null): RobotsExtra | null {
  if (text == null) return null;
  const r = parseRobotsGroups(text);
  const blocked = (b: string) => r.aiBots[b]?.access === "blocked";
  return {
    answerBlocked: AI_ANSWER_BOTS.filter(blocked),
    trainingBlocked: AI_TRAINING_BOTS.filter(blocked),
    crawlTrapOpen: !r.general.disallow.some((d) => /add-to-cart|orderby|filter_|\?/.test(d)),
  };
}

export interface LlmsInfo { found: boolean; links: number }
export function llmsInfo(status: number, text: string, host: string): LlmsInfo {
  // Bazı siteler olmayan adrese 200 + HTML sayfa döner → yalnız düz metin/markdown sayılır.
  if (status !== 200 || /^\s*</.test(text) || !text.trim()) return { found: false, links: 0 };
  return { found: true, links: parseLlms(text, host).length };
}

export type FieldCategory = "FAST" | "AVERAGE" | "SLOW";
export interface FieldMetric { p: number; cat: FieldCategory }
export interface PsiPage {
  url: string;
  kind: "home" | "product";
  scores: { performance: number | null; seo: number | null; accessibility: number | null; bestPractices: number | null };
  lab: { lcpMs: number | null; cls: number | null; tbtMs: number | null };
  opportunities: { title: string; savingsMs: number }[];
  seoFails: string[];
  error?: string;
}
export interface PsiSummary {
  pages: PsiPage[];
  /** Sitenin gerçek ziyaretçi verisi (Chrome UX, 28 gün; trafik azsa yok). */
  field: { lcp: FieldMetric | null; inp: FieldMetric | null; cls: FieldMetric | null } | null;
}

const score = (c: unknown) => { const v = (c as { score?: unknown } | undefined)?.score; return typeof v === "number" ? Math.round(v * 100) : null; };
const num = (a: unknown) => { const v = (a as { numericValue?: unknown } | undefined)?.numericValue; return typeof v === "number" && Number.isFinite(v) ? v : null; };
function fieldOf(m: unknown): FieldMetric | null {
  const x = m as { percentile?: unknown; category?: unknown } | undefined;
  return x && typeof x.percentile === "number" && (x.category === "FAST" || x.category === "AVERAGE" || x.category === "SLOW") ? { p: x.percentile, cat: x.category } : null;
}

/** PageSpeed Insights v5 yanıtı → sayfa özeti (+ ilk sayfadan site geneli gerçek kullanıcı verisi). */
export function parsePsi(json: unknown, url: string, kind: PsiPage["kind"]): { page: PsiPage; field: PsiSummary["field"] } {
  const j = (json ?? {}) as { lighthouseResult?: { categories?: Record<string, { score?: number; auditRefs?: { id: string }[] }>; audits?: Record<string, any> }; originLoadingExperience?: { metrics?: Record<string, unknown> } };
  const cats = j.lighthouseResult?.categories ?? {};
  const audits = j.lighthouseResult?.audits ?? {};
  const opportunities = Object.values(audits)
    .filter((a: any) => a && typeof a.score === "number" && a.score < 0.9 && typeof a.title === "string")
    .map((a: any) => {
      const ms = Number(a.details?.overallSavingsMs ?? 0) || Number(a.metricSavings?.LCP ?? 0) + Number(a.metricSavings?.FCP ?? 0) + Number(a.metricSavings?.TBT ?? 0);
      return { title: String(a.title).slice(0, 160), savingsMs: Math.round(ms) };
    })
    .filter((o) => o.savingsMs >= 100)
    .sort((a, b) => b.savingsMs - a.savingsMs)
    .slice(0, 5);
  const seoFails = (cats.seo?.auditRefs ?? [])
    .map((r) => audits[r.id])
    .filter((a: any) => a && a.score === 0 && typeof a.title === "string")
    .map((a: any) => String(a.title).slice(0, 160));
  const om = j.originLoadingExperience?.metrics;
  const field = om ? { lcp: fieldOf(om.LARGEST_CONTENTFUL_PAINT_MS), inp: fieldOf(om.INTERACTION_TO_NEXT_PAINT), cls: fieldOf(om.CUMULATIVE_LAYOUT_SHIFT_SCORE) } : null;
  return {
    page: {
      url, kind,
      scores: { performance: score(cats.performance), seo: score(cats.seo), accessibility: score(cats.accessibility), bestPractices: score(cats["best-practices"]) },
      lab: { lcpMs: num(audits["largest-contentful-paint"]), cls: num(audits["cumulative-layout-shift"]), tbtMs: num(audits["total-blocking-time"]) },
      opportunities, seoFails,
    },
    field: field && (field.lcp || field.inp || field.cls) ? field : null,
  };
}

// ---- robots.txt ----
export interface RobotsInfo { found: boolean; blocksAll: boolean; blocksProducts: boolean; sitemaps: string[] }
/** Yalnız "User-agent: *" ve "Googlebot" grupları; "Disallow: /" tüm siteyi, "/urun/" ya da "/product/" ürünleri kapatır. */
export function parseRobots(text: string | null, productPrefix = "/urun/"): RobotsInfo {
  if (text == null) return { found: false, blocksAll: false, blocksProducts: false, sitemaps: [] };
  const sitemaps: string[] = [];
  let agents: string[] = [];
  let inRules = false;
  let blocksAll = false, blocksProducts = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) continue;
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === "sitemap") { if (v) sitemaps.push(v); continue; }
    if (k === "user-agent") { if (inRules) { agents = []; inRules = false; } agents.push(v.toLowerCase()); continue; }
    inRules = true;
    const applies = agents.some((a) => a === "*" || a === "googlebot");
    if (!applies || k !== "disallow" || !v) continue;
    if (v === "/" || v === "/*") blocksAll = true;
    if (productPrefix.startsWith(v.replace(/\*$/, "")) && v !== "/" && !v.includes("?")) blocksProducts = true;
  }
  return { found: true, blocksAll, blocksProducts, sitemaps };
}

// ---- site haritası ----
/** <sitemapindex> alt haritaları ya da <urlset> adresleri. */
export function parseSitemap(xml: string): { kind: "index" | "urlset" | "unknown"; locs: string[] } {
  const locs = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, "&"));
  if (/<sitemapindex[\s>]/i.test(xml)) return { kind: "index", locs };
  if (/<urlset[\s>]/i.test(xml)) return { kind: "urlset", locs };
  return { kind: "unknown", locs };
}
/** Alt harita adından tür: ürün / ürün kategorisi / diğer. */
export function sitemapKind(url: string): "product" | "product_cat" | "other" {
  const u = url.toLowerCase();
  if (/product[_-]?cat|urun[_-]?kategori|product-category/.test(u)) return "product_cat";
  if (/product|urun/.test(u)) return "product";
  return "other";
}

// ---- ürün sayfası ----
export interface PageCheck {
  url: string;
  status: number;
  ms: number;
  noindex: boolean;
  canonicalOther: boolean;
  title: string;
  metaDesc: string;
  h1: number;
  productSchema: boolean;
}
const attr = (tag: string, name: string) => tag.match(new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"))?.slice(2).find((x) => x != null) ?? "";
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
const norm = (u: string) => { try { const x = new URL(u); return (x.host.replace(/^www\./, "") + decodeURI(x.pathname)).replace(/\/+$/, "").toLowerCase(); } catch { return u; } };

export function analyzePage(url: string, status: number, ms: number, html: string, xRobots = ""): PageCheck {
  const head = html.slice(0, 400_000);
  const metas = [...head.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
  const metaBy = (n: string) => metas.find((t) => attr(t, "name").toLowerCase() === n) ?? "";
  const robots = `${attr(metaBy("robots"), "content")} ${attr(metaBy("googlebot"), "content")} ${xRobots}`.toLowerCase();
  const canonTag = [...head.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).find((t) => attr(t, "rel").toLowerCase() === "canonical");
  const canon = canonTag ? attr(canonTag, "href") : "";
  return {
    url, status, ms,
    noindex: /noindex/.test(robots),
    canonicalOther: !!canon && norm(canon) !== norm(url),
    title: decode(head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ""),
    metaDesc: decode(attr(metaBy("description"), "content")),
    h1: (html.match(/<h1[\s>]/gi) ?? []).length,
    productSchema: /"@type"\s*:\s*(\[[^\]]*)?"Product"/.test(html),
  };
}

// ---- girdi + sorunlar ----
export interface HealthInput {
  siteUrl: string;
  robots: RobotsInfo;
  sitemap: { found: boolean; url: string | null; productUrls: number | null; productCatUrls: number | null; error?: string | null };
  /** Search Console'a gönderilmiş site haritaları (null = okunamadı). */
  gscSitemaps: { path: string; errors: number; warnings: number; lastDownloaded: string | null; isPending: boolean }[] | null;
  pages: PageCheck[];
  /** AI botları + tarama tuzakları (robots.txt yoksa null). */
  robotsExtra?: RobotsExtra | null;
  /** /llms.txt (okunamadıysa null). */
  llms?: LlmsInfo | null;
  /** PageSpeed (anahtar yoksa "no_key", okunamadıysa null). */
  pagespeed?: PsiSummary | "no_key" | null;
  /** Panel: bu sitede yayındaki ürün sayısı + içerik eksikleri (kart verisi). */
  content: { published: number; noDesc: number; shortDesc: number; noMetaDesc: number; dupName: number };
  /** Google: son 28 günde aramada gösterilen ürün sayfası, dizin denetimi dağılımı. */
  /** shown = son 28 günde gösterilen ürün sayfası; siteProducts = sitedeki ürün sayfası sayısı (oran paydası; yoksa panelde yayındaki). */
  google: { shown: number | null; siteProducts?: number | null; inspected: number; indexed: number; unknown: number; notIndexed: number; excluded: number; noindex: number; notFound: number; duplicate: number };
}

/** "Google'da görünen" oranının paydası: sitedeki ürün sayfası (panele bağsız ürünler de gösterim alır), yoksa panelde yayındaki. */
export function shownBase(i: Pick<HealthInput, "content" | "google">): number {
  const sp = i.google.siteProducts ?? 0;
  return Math.max(sp, i.content.published, i.google.shown ?? 0);
}

export interface HealthHistoryPoint { day: string; shown: number | null; base: number; published: number; noDesc: number; indexed: number }

/** Günlük geçmişe ekle (aynı gün üzerine yazılır), en çok `keep` gün. */
export function appendHistory(prev: unknown, p: HealthHistoryPoint, keep = 180): HealthHistoryPoint[] {
  const arr = Array.isArray(prev) ? (prev as HealthHistoryPoint[]).filter((x) => x && typeof x.day === "string" && x.day !== p.day) : [];
  return [...arr, p].sort((a, b) => a.day.localeCompare(b.day)).slice(-keep);
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

export function buildIssues(i: HealthInput): HealthIssue[] {
  const out: HealthIssue[] = [];
  const P = i.content.published;
  const add = (x: HealthIssue) => out.push(x);

  // Erişim engelleri
  if (i.robots.blocksAll) add({ key: "robots_all", severity: "critical", title: "robots.txt tüm siteyi Google'a kapatıyor", count: null, total: null, why: "Google sitedeki hiçbir sayfayı tarayamaz.", fix: "robots.txt'ten \"Disallow: /\" satırını kaldırın." });
  else if (i.robots.blocksProducts) add({ key: "robots_products", severity: "critical", title: "robots.txt ürün sayfalarını engelliyor", count: null, total: null, why: "Ürün sayfaları taranamaz, dizine giremez.", fix: "robots.txt'teki ürün yolunu engelleyen Disallow kuralını kaldırın." });
  if (!i.sitemap.found) add({ key: "sitemap_missing", severity: "critical", title: "Site haritası bulunamadı", count: null, total: null, why: "Google binlerce ürünü site haritası olmadan bulmakta çok zorlanır.", fix: "SEO eklentisinde XML site haritasını açın; ürünler ve ürün kategorileri dahil olsun." });
  else {
    if (i.sitemap.productUrls != null && P > 0 && i.sitemap.productUrls < P * 0.9)
      add({ key: "sitemap_products", severity: "critical", title: "Ürünlerin bir kısmı site haritasında yok", count: Math.max(0, P - i.sitemap.productUrls), total: P, why: `Site haritasında ${i.sitemap.productUrls.toLocaleString("tr-TR")} ürün var, sitede ${P.toLocaleString("tr-TR")} ürün yayında. Haritada olmayan ürünü Google zor bulur.`, fix: "SEO eklentisinin site haritası ayarında ürünlerin tamamının dahil olduğunu ve sayfa başına sınırın aşılmadığını kontrol edin." });
    if (i.sitemap.productCatUrls === 0)
      add({ key: "sitemap_categories", severity: "warning", title: "Ürün kategorileri site haritasında yok", count: null, total: null, why: "Kategori sayfaları Google'ın ürünlere ulaştığı ana kapılardır; haritada olmamaları binlerce ürünün keşfini yavaşlatır.", fix: "SEO eklentisinin site haritası ayarında \"Ürün kategorileri\" taksonomisini açın." });
  }
  if (!i.robots.found) add({ key: "robots_missing", severity: "info", title: "robots.txt yok", count: null, total: null, why: "Zorunlu değil ama site haritasının adresini Google'a bildirmenin en kolay yolu.", fix: "robots.txt'e \"Sitemap: <site haritası adresi>\" satırı ekleyin." });
  else if (!i.robots.sitemaps.length && i.sitemap.found) add({ key: "robots_no_sitemap", severity: "info", title: "robots.txt site haritasını göstermiyor", count: null, total: null, why: "Arama motorları site haritasını robots.txt'ten de bulur.", fix: `robots.txt'e "Sitemap: ${i.sitemap.url ?? ""}" satırı ekleyin.` });
  const rx = i.robotsExtra;
  if (rx?.answerBlocked.length)
    add({ key: "robots_ai_answer", severity: "warning", title: "robots.txt yapay zekâ arama botlarını engelliyor", count: null, total: null, samples: rx.answerBlocked, why: "ChatGPT ve Perplexity ürün sorularına yanıt verirken siteyi okuyamaz; ürünleriniz bu yanıtlarda önerilmez.", fix: `robots.txt'te şu botların "Disallow: /" kuralını kaldırın: ${rx.answerBlocked.join(", ")}.` });
  if (rx?.trainingBlocked.length)
    add({ key: "robots_ai_training", severity: "info", title: "robots.txt bazı yapay zekâ eğitim botlarını engelliyor", count: null, total: null, samples: rx.trainingBlocked, why: "Bu botlar model eğitimi içindir; engellemek Google sıralamasını etkilemez. Bilinçli bir tercihse sorun yok.", fix: "Markanızın yapay zekâ modellerince tanınmasını istiyorsanız bu engelleri kaldırabilirsiniz." });
  if (rx?.crawlTrapOpen)
    add({ key: "robots_crawl_trap", severity: "warning", title: "Sepete ekle / sıralama / süzgeç adresleri taranmaya açık", count: null, total: null, why: "Botlar aynı ürünün ?add-to-cart=, ?orderby=, ?filter_ gibi sonsuz sayıda kopyasını tarar; Google'ın ürünlere ayırdığı tarama payı boşa gider, sunucu yorulur ve önbellek diski dolabilir.", fix: "robots.txt'e ekleyin: \"Disallow: /*?add-to-cart=\", \"Disallow: /*?*orderby=\", \"Disallow: /*?*filter_\"." });
  if (i.llms && !i.llms.found)
    add({ key: "llms_missing", severity: "info", title: "llms.txt yok", count: null, total: null, why: "llms.txt, yapay zekâ asistanlarına mağazanızı ve önemli sayfalarınızı kısaca anlatan yeni bir dosyadır. Zorunlu değil, ancak ChatGPT/Perplexity gibi sistemlerin siteyi doğru tanımasına yardım eder.", fix: "Sitenin köküne /llms.txt koyun: mağaza adı, tek paragraflık tanım, ana kategoriler ve iade/kargo/iletişim sayfalarının bağlantıları (markdown)." });
  else if (i.llms?.found && i.llms.links === 0)
    add({ key: "llms_empty", severity: "info", title: "llms.txt'te bağlantı yok", count: null, total: null, why: "Dosya var ama yapay zekâya hiçbir sayfa göstermiyor.", fix: "llms.txt'e ana kategori ve önemli sayfaların bağlantılarını ekleyin." });

  const ps = i.pagespeed;
  if (ps === "no_key")
    add({ key: "psi_no_key", severity: "info", title: "Hız denetimi (PageSpeed) kapalı", count: null, total: null, why: "Google sıralamasında sayfa hızı ve gerçek ziyaretçi deneyimi (Core Web Vitals) de rol oynar.", fix: "Entegrasyonlar > Google PageSpeed'e ücretsiz bir API anahtarı girin; denetim her gün hızı da ölçer.", action: { kind: "link", href: "/tools/ai", label: "Anahtar ekle" } });
  else if (ps && typeof ps === "object") {
    const f = ps.field;
    if (f) {
      const sec = (ms: number) => `${(ms / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} sn`;
      const parts: string[] = [];
      if (f.lcp && f.lcp.cat !== "FAST") parts.push(`ana içerik ${sec(f.lcp.p)}'de yükleniyor (hedef 2,5 sn)`);
      if (f.inp && f.inp.cat !== "FAST") parts.push(`tıklamaya yanıt ${f.inp.p} ms (hedef 200 ms)`);
      if (f.cls && f.cls.cat !== "FAST") parts.push(`sayfa kayması ${(f.cls.p / 100).toLocaleString("tr-TR")} (hedef 0,1)`);
      const slow = [f.lcp, f.inp, f.cls].some((m) => m?.cat === "SLOW");
      if (parts.length)
        add({ key: "psi_field", severity: slow ? "warning" : "info", title: slow ? "Gerçek ziyaretçilerde site yavaş (Core Web Vitals başarısız)" : "Gerçek ziyaretçi deneyimi sınırda (Core Web Vitals)", count: null, total: null, why: `Chrome kullanıcılarının son 28 gün verisi: ${parts.join("; ")}. Google bu ölçüleri sıralamada kullanır.`, fix: "Aşağıdaki hız fırsatlarından başlayın; görsel boyutları, gereksiz eklenti/betikler ve önbellek en sık nedenlerdir." });
    }
    const prods = ps.pages.filter((p) => p.kind === "product" && p.scores.performance != null);
    const worst = prods.length ? Math.min(...prods.map((p) => p.scores.performance!)) : null;
    if (worst != null && worst < 90) {
      const opp = new Map<string, number>();
      for (const p of ps.pages) for (const o of p.opportunities) opp.set(o.title, Math.max(opp.get(o.title) ?? 0, o.savingsMs));
      add({ key: "psi_perf", severity: worst < 50 ? "warning" : "info", title: `Ürün sayfaları mobilde ${worst < 50 ? "yavaş" : "orta hızda"} (PageSpeed ${worst}/100)`, count: null, total: null,
        samples: [...opp].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t, ms]) => `${t} — yaklaşık ${(ms / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} sn kazanç`),
        why: "Yavaş açılan ürün sayfası hem ziyaretçiyi kaçırır hem de Google'ın aynı sürede tarayabildiği ürün sayısını düşürür.", fix: "Örneklerdeki fırsatlar en büyük kazançtan küçüğe sıralı; çoğu tema/önbellek/görsel ayarıyla çözülür." });
    }
    const seoFails = [...new Set(ps.pages.flatMap((p) => p.seoFails))];
    if (seoFails.length)
      add({ key: "psi_seo", severity: "warning", title: "PageSpeed SEO denetiminde başarısız maddeler", count: seoFails.length, total: null, samples: seoFails, why: "Google'ın kendi temel SEO kontrollerinden geçmeyen maddeler.", fix: "Örneklerdeki maddeleri tema ya da SEO eklentisi ayarlarından düzeltin." });
  }

  if (i.gscSitemaps) {
    if (!i.gscSitemaps.length) add({ key: "gsc_sitemap_none", severity: "critical", title: "Site haritası Google Search Console'a gönderilmemiş", count: null, total: null, why: "Gönderilmemiş haritayı Google geç ve eksik okur; hangi ürünlerin okunduğu da görünmez.", fix: `Search Console > Site haritaları'na ${i.sitemap.url ?? "site haritası adresini"} ekleyin.`, action: { kind: "link", href: "https://search.google.com/search-console/sitemaps", label: "Search Console'u aç" } });
    else {
      const bad = i.gscSitemaps.filter((s) => s.errors > 0);
      if (bad.length) add({ key: "gsc_sitemap_errors", severity: "warning", title: "Google site haritasında hata buldu", count: bad.reduce((a, s) => a + s.errors, 0), total: null, why: "Hatalı harita satırları okunmaz.", fix: "Search Console > Site haritaları'nda hataları açıp kaynağı düzeltin.", samples: bad.map((s) => s.path).slice(0, 5) });
      const last = Math.max(...i.gscSitemaps.map((s) => (s.lastDownloaded ? Date.parse(s.lastDownloaded) : 0)));
      if (last > 0 && Date.now() - last > 14 * 86_400_000) add({ key: "gsc_sitemap_stale", severity: "warning", title: "Google site haritasını 2 haftadır okumamış", count: null, total: null, why: "Yeni ürünler geç keşfedilir.", fix: "Search Console'da site haritasını yeniden gönderin; sunucunun Googlebot'a hızlı yanıt verdiğini kontrol edin." });
    }
  }

  // Örnek ürün sayfaları
  const ok = i.pages.filter((p) => p.status === 200);
  const n = i.pages.length;
  if (n) {
    const err = i.pages.filter((p) => p.status !== 200);
    if (err.length) add({ key: "page_errors", severity: err.length > n * 0.2 ? "critical" : "warning", title: "Örnek ürün sayfalarından bazıları açılmadı", count: err.length, total: n, why: "Google'ın açamadığı sayfa dizine girmez.", fix: "Sunucu hatası / 404 veren ürünleri kontrol edin.", samples: err.slice(0, 5).map((p) => `${p.status || "zaman aşımı"} · ${p.url}`) });
    const ni = ok.filter((p) => p.noindex);
    if (ni.length) add({ key: "page_noindex", severity: "critical", title: "Ürün sayfalarında noindex var", count: ni.length, total: ok.length, why: "noindex olan sayfayı Google kesinlikle dizine almaz.", fix: "SEO eklentisinin ürün ayarlarında 'arama motorlarında gösterme' kapalı olmalı.", samples: ni.slice(0, 5).map((p) => p.url) });
    const co = ok.filter((p) => p.canonicalOther);
    if (co.length) add({ key: "page_canonical", severity: "warning", title: "Ürün sayfası canonical'ı başka adresi gösteriyor", count: co.length, total: ok.length, why: "Google ürünü değil gösterilen adresi dizine alır.", fix: "Ürün sayfasının canonical etiketi kendi adresini göstermeli.", samples: co.slice(0, 5).map((p) => p.url) });
    const nm = ok.filter((p) => !p.metaDesc);
    if (nm.length) add({ key: "page_no_meta", severity: "warning", title: "Sitedeki ürün sayfalarında meta açıklama çıkmıyor", count: nm.length, total: ok.length, why: "Google arama sonucunda sayfadan rastgele bir parça gösterir; tıklanma düşer. Panelde açıklama yazılı olsa bile sitede basılmıyorsa SEO eklentisi ayarı eksiktir.", fix: "Site > Ayarlar'daki SEO eklentisi seçimini kontrol edin; ardından meta açıklamaları Toplu SEO Editörü ile siteye gönderin.", samples: nm.slice(0, 5).map((p) => p.url) });
    const sc = ok.filter((p) => !p.productSchema);
    if (sc.length) add({ key: "page_schema", severity: "warning", title: "Ürün yapılandırılmış verisi (Product schema) yok", count: sc.length, total: ok.length, why: "Fiyat/stok bilgisi Google'da zengin sonuç olarak çıkmaz, Merchant eşleşmesi zayıflar.", fix: "Tema ya da SEO eklentisinin ürün şemasını açın.", samples: sc.slice(0, 5).map((p) => p.url) });
    const h1 = ok.filter((p) => p.h1 !== 1);
    if (h1.length > ok.length * 0.3) add({ key: "page_h1", severity: "info", title: "Ürün sayfalarında H1 sayısı 1 değil", count: h1.length, total: ok.length, why: "Sayfanın ana başlığı belirsizleşir.", fix: "Temada ürün adı tek H1 olmalı.", samples: h1.slice(0, 3).map((p) => p.url) });
    const avg = ok.length ? Math.round(ok.reduce((a, p) => a + p.ms, 0) / ok.length) : 0;
    if (avg > 2500) add({ key: "page_slow", severity: avg > 5000 ? "critical" : "warning", title: `Ürün sayfaları yavaş açılıyor (ortalama ${(avg / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} sn)`, count: null, total: null, why: "Yavaş sitede Google günde daha az sayfa tarar; on binlerce ürünlük katalogda yeni ürünler aylarca beklenir.", fix: "Sayfa önbelleğini (LiteSpeed vb.) ve barındırma kapasitesini kontrol edin." });
  }

  // Google verisi
  const g = i.google;
  const SP = shownBase(i);
  if (g.shown != null && SP > 0 && pct(g.shown, SP) < 30)
    add({ key: "google_shown", severity: pct(g.shown, SP) < 10 ? "critical" : "warning", title: `Ürünlerin yalnız %${pct(g.shown, SP)}'i son 28 günde Google'da göründü`, count: g.shown, total: SP, why: "Ürünlerin çoğu Google'da hiç çıkmıyor; satış ancak görünen sayfalardan gelir.", fix: "Aşağıdaki dizin ve içerik sorunlarını sırayla çözün.", action: { kind: "link", href: "/seo/indexing", label: "Dizin Durumu" } });
  if (g.unknown > 0) add({ key: "google_unknown", severity: g.inspected && g.unknown > g.inspected * 0.3 ? "critical" : "warning", title: "Google'ın hiç bilmediği ürünler", count: g.unknown, total: g.inspected, why: "Google bu adresleri hiç görmemiş: site haritası okunmuyor ya da ürünlere siteden bağlantı yok.", fix: "Site haritası Google'a gönderilmiş ve güncel olmalı; kategori sayfaları ve blog yazıları bu ürünlere bağlantı vermeli. Yeni ürün çoksa Google'a zaman tanıyın.", action: { kind: "link", href: "/seo/indexing", label: "Ürünleri gör" } });
  if (g.notIndexed > 0) add({ key: "google_not_indexed", severity: "warning", title: "Taranmış ama dizine alınmamış ürünler", count: g.notIndexed, total: g.inspected, why: "Google sayfayı gördü ama zayıf ya da başka ürünlere çok benzer buldu.", fix: "Bu ürünlere özgün ad, açıklama ve meta yazın; Toplu SEO Editörü bunu otomatik yapar.", action: { kind: "seo-editor", key: "not_indexed", label: "Toplu SEO Editörü'ne gönder" } });
  if (g.noindex > 0) add({ key: "google_noindex", severity: "critical", title: "Google noindex etiketi görmüş", count: g.noindex, total: g.inspected, why: "Bu ürünler kendi ayarı yüzünden dizin dışı.", fix: "Ürünlerin SEO ayarında noindex'i kaldırın.", action: { kind: "link", href: "/seo/indexing", label: "Ürünleri gör" } });
  if (g.duplicate > 0) add({ key: "google_duplicate", severity: "warning", title: "Google'ın kopya saydığı ürünler", count: g.duplicate, total: g.inspected, why: "Aynı/çok benzer açıklamalı ürünlerden yalnız biri dizine girer.", fix: "Açıklamaları özgünleştirin.", action: { kind: "link", href: "/seo/indexing", label: "Ürünleri gör" } });
  if (g.notFound > 0) add({ key: "google_404", severity: "info", title: "Google'ın 404 gördüğü ürünler", count: g.notFound, total: g.inspected, why: "Silinmiş ya da adresi değişmiş ürünler.", fix: "Kalıcı silinen ürünler için kategoriye 301 yönlendirme ekleyin." });
  if (g.indexed > 0) add({ key: "google_indexed_no_impr", severity: "info", title: "Dizinde ama hiçbir aramada çıkmayan ürünler", count: g.indexed, total: g.inspected, why: "Ürün adı ve açıklaması insanların aradığı kelimeleri içermiyor olabilir.", fix: "Toplu SEO Editörü ile adları ve açıklamaları aranan kelimelerle güçlendirin.", action: { kind: "seo-editor", key: "indexed_no_impr", label: "Toplu SEO Editörü'ne gönder" } });

  // Panel içeriği
  const c = i.content;
  if (c.noDesc > 0) add({ key: "content_no_desc", severity: pct(c.noDesc, P) > 30 ? "critical" : "warning", title: "Açıklaması olmayan ürünler", count: c.noDesc, total: P, why: "Açıklamasız ürün sayfası Google için 'zayıf içerik'tir; genelde dizine alınmaz.", fix: "Toplu SEO Editörü ile açıklama yazdırın (tedarikçi bilgisinden, uydurmadan).", action: { kind: "seo-editor", key: "no_desc", label: "Toplu SEO Editörü'ne gönder" } });
  if (c.shortDesc > 0) add({ key: "content_short_desc", severity: "warning", title: "Açıklaması çok kısa ürünler (50 kelimeden az)", count: c.shortDesc, total: P, why: "Kısa açıklama başka ürünlerle benzer görünür, dizine alınma şansı düşer.", fix: "Toplu SEO Editörü ile açıklamaları zenginleştirin.", action: { kind: "seo-editor", key: "short_desc", label: "Toplu SEO Editörü'ne gönder" } });
  if (c.noMetaDesc > 0) add({ key: "content_no_meta", severity: "warning", title: "Meta açıklaması boş ürünler", count: c.noMetaDesc, total: P, why: "Arama sonucunda ürünü anlatan iki satır çıkmaz; tıklanma düşer.", fix: "Toplu SEO Editörü ile meta açıklamaları doldurun.", action: { kind: "seo-editor", key: "no_meta_desc", label: "Toplu SEO Editörü'ne gönder" } });
  if (c.dupName > 0) add({ key: "content_dup_name", severity: "warning", title: "Adı başka bir ürünle birebir aynı ürünler", count: c.dupName, total: P, why: "Aynı adlı sayfalardan Google genelde birini seçer, diğerlerini dizine almaz.", fix: "Aynı ürünün kopyasını kapatın (kalan ürüne yönlenir), manuel kartı tedarikçiye bağlayın, farklı ürünlerin adlarına renk/ölçü/model ekleyin.", action: { kind: "link", href: "/seo/duplicates", label: "Grupları gör" } });

  const rank: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity] || (b.count ?? Infinity) - (a.count ?? Infinity) || 0);
}

/** 0–100: kritik −20 (en çok 3 sayılır), uyarı −7, bilgi −2; ayrıca görünürlük oranı puanı aşağı çeker. */
export function healthScore(issues: HealthIssue[], shownRatio: number | null): number {
  let s = 100;
  const crit = issues.filter((x) => x.severity === "critical").length;
  s -= Math.min(crit, 3) * 20;
  s -= issues.filter((x) => x.severity === "warning").length * 7;
  s -= issues.filter((x) => x.severity === "info").length * 2;
  if (shownRatio != null) s = Math.min(s, Math.round(40 + shownRatio * 60));
  return Math.max(0, Math.min(100, s));
}

/** Örnek alınacak ürünler: önce dizinde olmayan/bilinmeyenler, sonra rastgele; en çok n. */
export function pickSample<T extends { url: string | null; status: string }>(rows: T[], n: number, rnd: () => number = Math.random): string[] {
  const withUrl = rows.filter((r) => r.url);
  const pri = withUrl.filter((r) => r.status === "unknown" || r.status === "not_indexed");
  const rest = withUrl.filter((r) => !(r.status === "unknown" || r.status === "not_indexed"));
  const shuffle = (a: T[]) => { const b = [...a]; for (let k = b.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [b[k], b[j]] = [b[j], b[k]]; } return b; };
  const half = Math.ceil(n / 2);
  const sp = shuffle(pri);
  const take = sp.slice(0, half);
  for (const r of shuffle(rest)) { if (take.length >= n) break; take.push(r); }
  for (const r of sp.slice(half)) { if (take.length >= n) break; take.push(r); }
  return take.slice(0, n).map((r) => r.url!);
}
