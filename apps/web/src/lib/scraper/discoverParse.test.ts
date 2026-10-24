import { describe, it, expect } from "vitest";
import { parseRobots, robotsAllows, parseLlms, parseSitemap, isLikelyProductUrl, slugTitle, parseJsonLdProduct, parsePageProduct } from "./discoverParse";

describe("robots.txt", () => {
  const txt = `User-agent: *
Disallow: /sepet
Allow: /sepet/ok

User-agent: GPTBot
User-agent: CCBot
Disallow: /

User-agent: PerplexityBot
Disallow: /hesabim
Sitemap: https://rakip.com/sitemap_index.xml`;
  it("sitemap ve AI bot izinleri", () => {
    const r = parseRobots(txt);
    expect(r.sitemaps).toEqual(["https://rakip.com/sitemap_index.xml"]);
    expect(r.aiBots.GPTBot).toEqual({ access: "blocked", explicit: true });
    expect(r.aiBots.CCBot.access).toBe("blocked");
    expect(r.aiBots.PerplexityBot).toEqual({ access: "partial", explicit: true });
    expect(r.aiBots.ClaudeBot).toEqual({ access: "allowed", explicit: false }); // "*" grubundaki /sepet yasağı kısıt sayılmaz
    expect(parseRobots("User-agent: *\nDisallow: /").aiBots.GPTBot.access).toBe("blocked");
  });
  it("genel kurallara göre yol", () => {
    const g = parseRobots(txt).general;
    expect(robotsAllows(g, "/urun/kalem")).toBe(true);
    expect(robotsAllows(g, "/sepet/1")).toBe(false);
    expect(robotsAllows(g, "/sepet/ok")).toBe(true);
  });
});

describe("llms.txt", () => {
  it("yalnız aynı alan adındaki bağlantılar", () => {
    const r = parseLlms(`# Rakip\n- [Sarff Kart Kabı](https://www.rakip.com/sarff-kart-kabi-50-li)\n- https://rakip.com/casio-fx-991\n- [Dış](https://baska.com/x)`, "rakip.com");
    expect(r.map((x) => x.url)).toEqual(["https://www.rakip.com/sarff-kart-kabi-50-li", "https://rakip.com/casio-fx-991"]);
    expect(r[0].title).toBe("Sarff Kart Kabı");
  });
});

describe("sitemap", () => {
  it("index ve urlset (+ image:title, CDATA)", () => {
    const idx = parseSitemap(`<?xml version="1.0"?><sitemapindex xmlns="x"><sitemap><loc>https://r.com/product-sitemap.xml</loc><lastmod>2026-10-01</lastmod></sitemap></sitemapindex>`);
    expect(idx.kind).toBe("index");
    expect(idx.entries[0].loc).toBe("https://r.com/product-sitemap.xml");
    const set = parseSitemap(`<urlset><url><loc><![CDATA[https://r.com/urun/sarff-kart-kabi?a=1&amp;b=2]]></loc><image:image><image:loc>https://r.com/i.jpg</image:loc><image:title>Sarff Kart Kabı 50'li</image:title></image:image></url></urlset>`);
    expect(set.kind).toBe("urlset");
    expect(set.entries[0]).toEqual({ loc: "https://r.com/urun/sarff-kart-kabi?a=1&b=2", lastmod: null, imageTitle: "Sarff Kart Kabı 50'li" });
  });
  it("ürün URL'si sezgisi ve URL başlığı", () => {
    expect(isLikelyProductUrl("https://r.com/kategori/kalemler", false)).toBe(false);
    expect(isLikelyProductUrl("https://r.com/sarff-kart-kabi-siyah-50-li-15323012", false)).toBe(true);
    expect(isLikelyProductUrl("https://r.com/blog/yeni-sezon", false)).toBe(false);
    expect(slugTitle("https://r.com/urun/sarff-kart-kabi-siyah-50-li-15323012.html")).toBe("sarff kart kabi siyah 50 li 15323012");
    expect(slugTitle("https://r.com/casio-fx-991es-plus/12345")).toBe("casio fx 991es plus");
    expect(slugTitle("https://www.ofix.com/0202-aycicegi-karnavali-ciltli-p-133361")).toBe("0202 aycicegi karnavali ciltli");
    expect(slugTitle("https://r.com/uni-roller-kalem-eye-ub-150-1-0-mavi")).toBe("uni roller kalem eye ub 150 1.0 mavi");
    expect(slugTitle("https://r.com/rotring-versatil-600-0-7-siyah")).toBe("rotring versatil 600 0.7 siyah");
  });
});

describe("JSON-LD Product", () => {
  it("@graph içinden ad, barkod, marka, fiyat, stok", () => {
    const html = `<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage"},{"@type":"Product","name":"Sarff Kart Kabı 50 Li","sku":"SR-1","gtin13":"8698534227257","brand":{"@type":"Brand","name":"Sarff"},"image":["https://r.com/a.jpg"],"offers":{"@type":"Offer","price":"219.90","priceCurrency":"TRY","availability":"https://schema.org/InStock"}}]}</script>`;
    expect(parseJsonLdProduct(html)).toEqual({ name: "Sarff Kart Kabı 50 Li", sku: "SR-1", mpn: null, gtin: "8698534227257", brand: "Sarff", price: 219.9, currency: "TRY", inStock: true, image: "https://r.com/a.jpg" });
    expect(parseJsonLdProduct("<html></html>")).toBeNull();
  });
});

describe("microdata + og (Ideasoft)", () => {
  it("itemprop ile ad, SKU, barkod, marka, indirimli fiyat, stok, görsel", () => {
    const html = `<meta property='og:image' content='https://r.com/og.jpg' /><h1 itemprop="name">KRAF DELGEÇ 180G</h1><span itemprop="sku">181952</span>
      <meta itemprop="gtin13" content="8680454916823"/><div itemprop="brand" itemscope><meta itemprop="name" content="Kraf" /></div>
      <img itemprop="image" src="//r.com/p.jpg" /><div itemprop='offers'><meta itemprop='priceCurrency' content="TRY" /><meta itemprop='price' content="664.85" />
      <div itemprop="priceSpecification"><meta itemprop="price" content="738.72" /></div><link itemprop='availability' href='https://schema.org/InStock'></div>`;
    expect(parsePageProduct(html)).toEqual({ name: "KRAF DELGEÇ 180G", sku: "181952", mpn: null, gtin: "8680454916823", brand: "Kraf", price: 664.85, currency: "TRY", inStock: true, image: "https://r.com/p.jpg" });
  });
  it("yalnız og varsa görsel ve ad", () => {
    expect(parsePageProduct(`<meta property="og:title" content="Kalem &amp; Silgi"><meta property="og:image" content="//cdn.r.com/a.jpg">`)).toMatchObject({ name: "Kalem & Silgi", image: "https://cdn.r.com/a.jpg" });
  });
});
