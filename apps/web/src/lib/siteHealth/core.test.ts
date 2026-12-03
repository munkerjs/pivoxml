import { describe, it, expect } from "vitest";
import { analyzePage, buildIssues, healthScore, parseRobots, parseSitemap, pickSample, sitemapKind, type HealthInput } from "./core";

describe("parseRobots", () => {
  it("tüm siteyi kapatan kuralı ve site haritalarını bulur", () => {
    const r = parseRobots("User-agent: *\nDisallow: /\nSitemap: https://a.com/s.xml");
    expect(r).toEqual({ found: true, blocksAll: true, blocksProducts: false, sitemaps: ["https://a.com/s.xml"] });
  });
  it("sorgu parametreli Disallow ürünleri kapatmış sayılmaz; başka bot grubu yok sayılır", () => {
    const r = parseRobots("User-agent: Bingbot\nDisallow: /\n\nUser-agent: *\nDisallow: /*?*orderby=\nDisallow: /wp-admin/");
    expect(r.blocksAll).toBe(false);
    expect(r.blocksProducts).toBe(false);
  });
  it("/urun/ kuralı ürünleri kapatır; robots yoksa found=false", () => {
    expect(parseRobots("User-agent: *\nDisallow: /urun/").blocksProducts).toBe(true);
    expect(parseRobots(null).found).toBe(false);
  });
});

describe("site haritası", () => {
  it("index ve urlset ayrımı + tür", () => {
    expect(parseSitemap("<sitemapindex><sitemap><loc>https://a.com/product-sitemap1.xml</loc></sitemap></sitemapindex>")).toEqual({ kind: "index", locs: ["https://a.com/product-sitemap1.xml"] });
    expect(parseSitemap("<urlset><url><loc><![CDATA[https://a.com/u?a=1&amp;b=2]]></loc></url></urlset>").locs).toEqual(["https://a.com/u?a=1&b=2"]);
    expect(sitemapKind("https://a.com/product_cat-sitemap.xml")).toBe("product_cat");
    expect(sitemapKind("https://a.com/product-sitemap3.xml")).toBe("product");
    expect(sitemapKind("https://a.com/category-sitemap1.xml")).toBe("other");
  });
});

describe("analyzePage", () => {
  const html = `<html><head><title>Kalem &amp; Defter</title><meta name="robots" content="index, follow"><link rel="canonical" href="https://www.a.com/urun/x/"></head><body><h1>X</h1><script type="application/ld+json">{"@type":"Product"}</script></body></html>`;
  it("başlık, canonical, şema, meta açıklama eksikliği", () => {
    const p = analyzePage("https://a.com/urun/x", 200, 900, html);
    expect(p.title).toBe("Kalem & Defter");
    expect(p.canonicalOther).toBe(false);
    expect(p.noindex).toBe(false);
    expect(p.metaDesc).toBe("");
    expect(p.h1).toBe(1);
    expect(p.productSchema).toBe(true);
  });
  it("X-Robots-Tag noindex ve başka adrese canonical", () => {
    const p = analyzePage("https://a.com/urun/y/", 200, 100, html, "noindex");
    expect(p.noindex).toBe(true);
    expect(p.canonicalOther).toBe(true);
  });
});

const base: HealthInput = {
  siteUrl: "https://a.com/",
  robots: { found: true, blocksAll: false, blocksProducts: false, sitemaps: ["https://a.com/sitemaps.xml"] },
  sitemap: { found: true, url: "https://a.com/sitemaps.xml", productUrls: 1000, productCatUrls: 20 },
  gscSitemaps: [{ path: "https://a.com/sitemaps.xml", errors: 0, warnings: 0, lastDownloaded: new Date().toISOString(), isPending: false }],
  pages: [],
  content: { published: 1000, noDesc: 0, shortDesc: 0, noMetaDesc: 0, dupName: 0 },
  google: { shown: 800, inspected: 0, indexed: 0, unknown: 0, notIndexed: 0, excluded: 0, noindex: 0, notFound: 0, duplicate: 0 },
};

describe("buildIssues", () => {
  it("sağlıklı sitede sorun yok, puan 100", () => {
    const is = buildIssues(base);
    expect(is).toEqual([]);
    expect(healthScore(is, 0.8)).toBe(88);
  });
  it("Lider benzeri durum: kategoriler haritada yok, harita GSC'ye gönderilmemiş, görünürlük düşük, meta yok", () => {
    const is = buildIssues({
      ...base,
      sitemap: { ...base.sitemap, productCatUrls: 0 },
      gscSitemaps: [],
      pages: [analyzePage("https://a.com/urun/x/", 200, 1200, `<title>x</title><link rel="canonical" href="https://a.com/urun/x/"><h1>x</h1>"@type":"Product"`)],
      content: { published: 1000, noDesc: 400, shortDesc: 100, noMetaDesc: 900, dupName: 0 },
      google: { shown: 20, inspected: 500, indexed: 100, unknown: 300, notIndexed: 80, excluded: 10, noindex: 5, notFound: 5, duplicate: 0 },
    });
    const keys = is.map((x) => x.key);
    expect(keys.slice(0, 2)).toContain("gsc_sitemap_none");
    expect(keys).toEqual(expect.arrayContaining(["sitemap_categories", "google_shown", "google_unknown", "page_no_meta", "content_no_desc", "content_no_meta"]));
    expect(is.find((x) => x.key === "content_no_desc")?.action).toMatchObject({ kind: "seo-editor", key: "no_desc" });
    // kritikler önce
    const firstWarn = is.findIndex((x) => x.severity !== "critical");
    expect(is.slice(firstWarn).every((x) => x.severity !== "critical")).toBe(true);
    expect(healthScore(is, 0.02)).toBeLessThan(45);
  });
  it("haritadaki ürün sayısı yayındakinin %90'ından azsa kritik", () => {
    const is = buildIssues({ ...base, sitemap: { ...base.sitemap, productUrls: 500 } });
    expect(is[0]).toMatchObject({ key: "sitemap_products", severity: "critical", count: 500 });
  });
});

describe("pickSample", () => {
  it("önce dizinde olmayanlar, tekrar yok, adressizler atlanır", () => {
    const rows = [
      ...Array.from({ length: 10 }, (_, k) => ({ url: `u${k}`, status: "unknown" })),
      ...Array.from({ length: 10 }, (_, k) => ({ url: `i${k}`, status: "indexed" })),
      { url: null, status: "unknown" },
    ];
    const s = pickSample(rows, 8, () => 0.5);
    expect(s).toHaveLength(8);
    expect(new Set(s).size).toBe(8);
    expect(s.filter((x) => x.startsWith("u"))).toHaveLength(4);
  });
});

describe("Google oranı paydası + geçmiş", () => {
  it("panele bağsız ürünler gösterim alınca oran %100'ü aşmaz", async () => {
    const { shownBase } = await import("./core");
    const g = { shown: 34, siteProducts: 56, inspected: 0, indexed: 0, unknown: 0, notIndexed: 0, excluded: 0, noindex: 0, notFound: 0, duplicate: 0 };
    expect(shownBase({ content: { published: 6, noDesc: 0, shortDesc: 0, noMetaDesc: 0, dupName: 0 }, google: g })).toBe(56);
    expect(shownBase({ content: { published: 6, noDesc: 0, shortDesc: 0, noMetaDesc: 0, dupName: 0 }, google: { ...g, siteProducts: null } })).toBe(34);
  });
  it("geçmiş aynı günü üzerine yazar, sıralı ve sınırlı tutar", async () => {
    const { appendHistory } = await import("./core");
    const p = (day: string, shown: number) => ({ day, shown, base: 10, published: 10, noDesc: 0, indexed: 0 });
    const h = appendHistory([p("2026-12-02", 1), p("2026-12-01", 2), p("2026-12-03", 3)], p("2026-12-03", 9), 2);
    expect(h.map((x) => [x.day, x.shown])).toEqual([["2026-12-02", 1], ["2026-12-03", 9]]);
    expect(appendHistory(null, p("2026-12-03", 1))).toHaveLength(1);
  });
});

describe("robots.txt ekleri / llms.txt / PageSpeed", () => {
  it("AI arama botu engeli uyarı, eğitim botu bilgi; tarama tuzağı açık", async () => {
    const { robotsExtra } = await import("./core");
    const x = robotsExtra("User-agent: *\nDisallow: /sepet/\n\nUser-agent: GPTBot\nDisallow: /\n\nUser-agent: PerplexityBot\nDisallow: /\n");
    expect(x).toEqual({ answerBlocked: ["PerplexityBot"], trainingBlocked: ["GPTBot"], crawlTrapOpen: true });
    expect(robotsExtra("User-agent: *\nDisallow: /*?add-to-cart=\n")?.crawlTrapOpen).toBe(false);
    expect(robotsExtra(null)).toBeNull();
  });
  it("llms.txt: HTML 200 yok sayılır, bağlantılar sayılır", async () => {
    const { llmsInfo } = await import("./core");
    expect(llmsInfo(200, "<!doctype html><html>", "a.com")).toEqual({ found: false, links: 0 });
    expect(llmsInfo(404, "", "a.com").found).toBe(false);
    expect(llmsInfo(200, "# Mağaza\n- [Kalemler](https://a.com/kalem/)\n- https://www.a.com/iade\n- [Dış](https://b.com/x)", "a.com")).toEqual({ found: true, links: 2 });
  });
  it("PageSpeed yanıtını ayrıştırır", async () => {
    const { parsePsi } = await import("./core");
    const json = {
      lighthouseResult: {
        categories: { performance: { score: 0.42 }, seo: { score: 0.83, auditRefs: [{ id: "meta-description" }, { id: "document-title" }] }, accessibility: { score: 0.9 }, "best-practices": { score: 1 } },
        audits: {
          "largest-contentful-paint": { numericValue: 5200, score: 0.1, title: "LCP" },
          "cumulative-layout-shift": { numericValue: 0.02, score: 1, title: "CLS" },
          "total-blocking-time": { numericValue: 800, score: 0.2, title: "TBT" },
          "render-blocking-resources": { score: 0.3, title: "Oluşturmayı engelleyen kaynakları kaldırın", details: { type: "opportunity", overallSavingsMs: 1500 } },
          "uses-webp-images": { score: 0.5, title: "Görselleri yeni nesil biçimlerde sunun", metricSavings: { LCP: 600, FCP: 0 } },
          "meta-description": { score: 0, title: "Dokümanda meta açıklama yok" },
          "document-title": { score: 1, title: "Başlık var" },
        },
      },
      originLoadingExperience: { metrics: { LARGEST_CONTENTFUL_PAINT_MS: { percentile: 3900, category: "SLOW" }, CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 5, category: "FAST" } } },
    };
    const r = parsePsi(json, "https://a.com/urun/x/", "product");
    expect(r.page.scores).toEqual({ performance: 42, seo: 83, accessibility: 90, bestPractices: 100 });
    expect(r.page.lab).toEqual({ lcpMs: 5200, cls: 0.02, tbtMs: 800 });
    expect(r.page.opportunities.map((o) => o.title)).toEqual(["Oluşturmayı engelleyen kaynakları kaldırın", "Görselleri yeni nesil biçimlerde sunun"]);
    expect(r.page.seoFails).toEqual(["Dokümanda meta açıklama yok"]);
    expect(r.field).toEqual({ lcp: { p: 3900, cat: "SLOW" }, inp: null, cls: { p: 5, cat: "FAST" } });
  });
  it("sorun listesine yansır", () => {
    const before = buildIssues({ ...base });
    const keys = buildIssues({
      ...{ ...base },
      robotsExtra: { answerBlocked: ["OAI-SearchBot"], trainingBlocked: [], crawlTrapOpen: true },
      llms: { found: false, links: 0 },
      pagespeed: { pages: [{ url: "u", kind: "product", scores: { performance: 40, seo: 80, accessibility: 90, bestPractices: 90 }, lab: { lcpMs: 1, cls: 0, tbtMs: 1 }, opportunities: [{ title: "T", savingsMs: 900 }], seoFails: ["S"] }], field: { lcp: { p: 4100, cat: "SLOW" }, inp: null, cls: null } },
    }).map((x) => x.key).filter((k) => !before.some((b) => b.key === k));
    expect(keys.sort()).toEqual(["llms_missing", "psi_field", "psi_perf", "psi_seo", "robots_ai_answer", "robots_crawl_trap"].sort());
    expect(buildIssues({ ...{ ...base }, pagespeed: "no_key" }).some((x) => x.key === "psi_no_key")).toBe(true);
  });
});
