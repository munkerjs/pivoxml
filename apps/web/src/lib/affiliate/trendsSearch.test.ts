import { describe, it, expect } from "vitest";
import {
  childNodes, filterTrendItems, normalizeSearchParams, normalizeTrendFilters, normalizeTrendQuery, parseBoughtPastMonth, parseCompactNumber,
  searchCacheKey, searchPath, sortTrendItems, EMPTY_TREND_FILTERS, type TrendFilters, type TrendItem,
} from "./trends";
import { parseSearchPage, parseTrendPage } from "./trendsParse";

// Elle yazılmış, sadeleştirilmiş Amazon arama sonuç kartları (2025-2026 düzeni). Gerçek sayfa repoya KONMAZ.
const SEARCH = `
<div class="s-main-slot s-result-list s-search-results">
  <div data-component-type="s-search-result" data-asin="B0AAAAAAA1" data-index="2" class="s-result-item">
    <img class="s-image" src="https://m.media-amazon.com/images/I/71abc._AC_UL320_.jpg" alt="Philips Espresso">
    <div data-cy="title-recipe">
      <div class="a-row"><span class="a-size-base-plus a-color-base">Philips</span></div>
      <h2 aria-label="Philips 3200 Serisi Tam Otomatik Espresso Makinesi" class="a-size-base-plus"><span>Philips 3200 Serisi Tam Otomatik Espresso Makinesi</span></h2>
    </div>
    <div data-cy="reviews-block">
      <span class="a-declarative"><a href="#"><i class="a-icon a-icon-star-small a-star-small-4-5"><span class="a-icon-alt">5 yıldız üzerinden 4,5</span></i></a></span>
      <a href="/dp/B0AAAAAAA1#customerReviews" aria-label="12.345 değerlendirme"><span class="a-size-base s-underline-text">(12,3 B)</span></a>
      <div class="a-row a-size-base"><span class="a-size-base a-color-secondary">Geçen ay 1 B+ adet satın alındı</span></div>
    </div>
    <span id="B0AAAAAAA1-best-seller-label"><span class="a-badge-text">Çok Satan</span></span>
    <div data-cy="price-recipe">
      <span class="a-price"><span class="a-offscreen">14.999,00 TL</span><span class="a-price-whole">14.999<span class="a-price-decimal">,</span></span><span class="a-price-fraction">00</span><span class="a-price-symbol">TL</span></span>
      <span class="a-price a-text-price"><span class="a-offscreen">19.999,00 TL</span></span>
    </div>
    <i class="a-icon a-icon-prime" aria-label="Amazon Prime"></i>
  </div>
  <div data-component-type="s-search-result" data-asin="B0AAAAAAA2" data-index="3" class="s-result-item AdHolder">
    <img class="s-image" src="https://m.media-amazon.com/images/I/61def._AC_UL320_.jpg" alt="">
    <h2 aria-label="Sponsorlu Reklam – Tefal Filtre Kahve Makinesi"><span>Tefal Filtre Kahve Makinesi</span></h2>
    <span class="puis-label-popover-default"><span class="puis-sponsored-label-text">Sponsorlu</span></span>
    <i class="a-icon a-icon-star-small"><span class="a-icon-alt">5 yıldız üzerinden 3,9</span></i>
    <a href="/dp/B0AAAAAAA2#customerReviews"><span class="a-size-base s-underline-text">87</span></a>
    <span class="a-price"><span class="a-offscreen">1.299,90 TL</span></span>
  </div>
  <div data-component-type="s-search-result" data-asin="B0AAAAAAA3" class="s-result-item">
    <h2><span>Stanley Quencher Termos 1,18 L</span></h2>
    <span class="a-badge-label-inner"><span class="a-badge-text">Amazon'un Seçimi</span></span>
  </div>
  <div data-component-type="s-search-result" data-asin="" class="s-widget"><h2>Daha fazla sonuç</h2></div>
</div>
<span class="s-pagination-strip"><a class="s-pagination-item s-pagination-next" href="/s?k=x&page=2">Sonraki</a></span>`;

const SEARCH_US = `
<div class="s-result-list">
  <div data-component-type="s-search-result" data-asin="B0BBBBBBB1">
    <h2 aria-label="Sponsored Ad - Ninja Air Fryer"><span>Ninja Air Fryer</span></h2>
    <span class="a-price"><span class="a-offscreen">$89.99</span></span>
    <a href="/dp/B0BBBBBBB1#customerReviews" aria-label="4.7 out of 5 stars, rating details"><span class="s-underline-text">(52.1K)</span></a>
    <span class="a-size-base a-color-secondary">10K+ bought in past month</span>
  </div>
</div>
<span class="s-pagination-item s-pagination-next s-pagination-disabled">Next</span>`;

describe("arama sonuç sayfası ayrıştırıcı", () => {
  it("kartlar: ASIN, başlık, marka, fiyat + liste fiyatı, puan, yorum, geçen ay, rozet, Prime, sponsorlu", () => {
    const r = parseSearchPage(SEARCH, "amazon.com.tr");
    expect(r.recognized).toBe(true);
    expect(r.hasNext).toBe(true);
    expect(r.items.map((i) => [i.rank, i.asin])).toEqual([[1, "B0AAAAAAA1"], [2, "B0AAAAAAA2"], [3, "B0AAAAAAA3"]]);
    const [a, b, c] = r.items;
    expect(a.title).toBe("Philips 3200 Serisi Tam Otomatik Espresso Makinesi");
    expect(a.brand).toBe("Philips");
    expect(a.price).toBe(14999);
    expect(a.currency).toBe("TRY");
    expect(a.listPrice).toBe(19999);
    expect(a.rating).toBe(4.5);
    expect(a.ratings).toBe(12345); // aria-label tam sayısı kısaltmadan önce
    expect(a.bought).toBe(1000);
    expect(a.bestSeller).toBe(true);
    expect(a.amazonsChoice).toBe(false);
    expect(a.prime).toBe(true);
    expect(a.sponsored).toBe(false);
    expect(a.image).toBe("https://m.media-amazon.com/images/I/71abc._AC_UL400_.jpg");

    expect(b.sponsored).toBe(true);
    expect(b.title).toBe("Tefal Filtre Kahve Makinesi"); // "Sponsorlu Reklam –" öneki atılır
    expect(b.price).toBe(1299.9);
    expect(b.rating).toBe(3.9);
    expect(b.ratings).toBe(87);
    expect(b.prime).toBe(false);

    expect(c.amazonsChoice).toBe(true);
    expect(c.price ?? null).toBeNull();
    expect(c.ratings).toBeNull();
  });

  it("ABD düzeni: 'Sponsored Ad -' öneki, kısaltılmış yorum (52.1K), '10K+ bought', son sayfa", () => {
    const r = parseSearchPage(SEARCH_US, "amazon.com", 48);
    expect(r.hasNext).toBe(false);
    const [x] = r.items;
    expect(x.rank).toBe(49);
    expect(x.sponsored).toBe(true);
    expect(x.title).toBe("Ninja Air Fryer");
    expect(x.price).toBe(89.99);
    expect(x.currency).toBe("USD");
    expect(x.ratings).toBe(52100);
    expect(x.rating).toBe(4.7);
    expect(x.bought).toBe(10000);
  });

  it("tanınmayan sayfa / sonuçsuz sayfa", () => {
    expect(parseSearchPage("<html><body>Merhaba</body></html>", "amazon.de").recognized).toBe(false);
    const empty = parseSearchPage(`<div class="s-result-list s-search-results"></div><div class="s-no-results-filler"></div>`, "amazon.de");
    expect(empty.recognized).toBe(true);
    expect(empty.empty).toBe(true);
  });
});

describe("liste kartı fiyat + puan", () => {
  it("Çok Satanlar kartından fiyat (aralıkta ilki), para birimi ve puan", () => {
    const html = `<div data-asin="B0CCCCCCC1"><div id="gridItemRoot">
      <span class="zg-bdg-text">#1</span>
      <div class="zg-grid-general-faceout"><div id="B0CCCCCCC1" class="p13n-sc-uncoverable-faceout">
        <img alt="Kupa" src="https://images-eu.ssl-images-amazon.com/images/I/5.jpg">
        <div class="_cDEzb_p13n-sc-css-line-clamp-3_g3dy1">Kupa Seti</div>
        <div class="a-icon-row"><a aria-label="5 yıldız üzerinden 4,6, 2.310 puan" href="/product-reviews/B0CCCCCCC1"><span class="a-size-small">2.310</span></a></div>
        <span class="_cDEzb_p13n-sc-price_3mJ9Z">249,90 TL - 399,90 TL</span>
      </div></div>
    </div></div>`;
    const [i] = parseTrendPage(html, "bestsellers", "kitchen", "amazon.com.tr").items;
    expect(i.price).toBe(249.9);
    expect(i.currency).toBe("TRY");
    expect(i.rating).toBe(4.6);
    expect(i.ratings).toBe(2310);
  });
});

describe("sayı metinleri", () => {
  it("kısaltılmış sayılar", () => {
    expect(parseCompactNumber("(12.3K)")).toBe(12300);
    expect(parseCompactNumber("(1.072)")).toBe(1072);
    expect(parseCompactNumber("12,345")).toBe(12345);
    expect(parseCompactNumber("1,2 B")).toBe(1200);
    expect(parseCompactNumber("2,5 Tsd.")).toBe(2500);
    expect(parseCompactNumber("1M")).toBe(1_000_000);
    expect(parseCompactNumber("yok")).toBeNull();
  });
  it("geçen ay satın alındı (çok dilli)", () => {
    expect(parseBoughtPastMonth("50+ bought in past month")).toBe(50);
    expect(parseBoughtPastMonth("1K+ bought in past month")).toBe(1000);
    expect(parseBoughtPastMonth("Geçen ay 100+ adet satın alındı")).toBe(100);
    expect(parseBoughtPastMonth("Mehr als 1.000 im letzten Monat gekauft")).toBe(1000);
    expect(parseBoughtPastMonth("Plus de 1 k achetés au cours du mois dernier")).toBe(1000);
    expect(parseBoughtPastMonth("Más de 1 mil comprados el mes pasado")).toBe(1000);
    expect(parseBoughtPastMonth("過去1か月で1000点以上購入されました")).toBe(1000);
    expect(parseBoughtPastMonth("Ships to Turkey")).toBeNull();
    expect(parseBoughtPastMonth("4,5 out of 5 stars")).toBeNull();
  });
});

describe("arama adresi + önbellek anahtarı", () => {
  it("kelime + kategori düğümü + sıralama + fiyat + sayfa", () => {
    const p = normalizeSearchParams({ keyword: "  espresso   makinesi ", category: "kitchen/13511256031", sort: "review-rank", pages: 9, priceMin: "100", priceMax: 2500.5 })!;
    expect(p.pages).toBe(3);
    const u = new URL(`https://www.amazon.com.tr${searchPath(p, 2)}`);
    expect(u.pathname).toBe("/s");
    expect(u.searchParams.get("k")).toBe("espresso makinesi");
    expect(u.searchParams.get("i")).toBe("kitchen");
    expect(u.searchParams.get("rh")).toBe("n:13511256031,p_36:10000-250050");
    expect(u.searchParams.get("s")).toBe("review-rank");
    expect(u.searchParams.get("page")).toBe("2");
    expect(searchCacheKey(p, 2)).toBe("k=espresso makinesi|c=kitchen/13511256031|s=review-rank|pr=100-2500.5|p=2");
  });
  it("bilinmeyen sıralama, kısa kelime, güvensiz kategori", () => {
    expect(normalizeSearchParams({ keyword: "a" })).toBeNull();
    const p = normalizeSearchParams({ keyword: "yoga mat", sort: "hack", category: "../x" })!;
    expect(p.sort).toBe("");
    expect(p.category).toBe("");
    expect(searchPath(p, 1)).toBe("/s?k=yoga+mat");
    expect(searchPath({ ...p, category: "books" }, 1)).toBe("/s?k=yoga+mat&i=stripbooks");
  });
});

const item = (asin: string, rank: number, x: Partial<TrendItem> = {}): TrendItem => ({ asin, rank, title: null, image: null, ratings: null, pctChange: null, section: null, ...x });
const F = (x: Partial<TrendFilters>): TrendFilters => ({ ...EMPTY_TREND_FILTERS, ...x });

describe("süzgeçler + sıralama", () => {
  const items = [
    item("A000000001", 1, { title: "Philips Kahve Makinesi", brand: "Philips", price: 100, ratings: 5000, rating: 4.6, bought: 1000, bestSeller: true, prime: true }),
    item("A000000002", 2, { title: "Tefal Kahve Makinesi Yedek Parça", price: 20, listPrice: 30, ratings: 40, rating: 3.8, sponsored: true }),
    item("A000000003", 3, { title: "Generic Termos", price: null, ratings: null, amazonsChoice: true, pctChange: 250 }),
    item("A000000004", 4, { title: "Ninja Kahve Öğütücü", brand: "Ninja", price: 60, ratings: 900, rating: 4.4, bought: 50 }),
  ];
  const ctx = { existing: { A000000004: "uuid-4" } as Record<string, string>, newAsins: new Set(["A000000003"]) };
  const ids = (f: Partial<TrendFilters>) => filterTrendItems(items, F(f), ctx).map((i) => i.asin.slice(-1));

  it("sayısal aralıklar (bilinmeyen değer sınırı sağlamaz)", () => {
    expect(ids({ reviewsMin: 100 })).toEqual(["1", "4"]);
    expect(ids({ reviewsMax: 1000 })).toEqual(["2", "4"]);
    expect(ids({ priceMin: 50, priceMax: 100 })).toEqual(["1", "4"]);
    expect(ids({ ratingMin: 4.5 })).toEqual(["1"]);
    expect(ids({ boughtMin: 100 })).toEqual(["1"]);
    expect(ids({ rankMin: 2, rankMax: 3 })).toEqual(["2", "3"]);
    expect(ids({ pctMin: 100 })).toEqual(["3"]);
  });
  it("rozet / sponsorlu / Prime / indirim / fiyat / yeni / ürünlerimde", () => {
    expect(ids({ bestSeller: true })).toEqual(["1"]);
    expect(ids({ amazonsChoice: true })).toEqual(["3"]);
    expect(ids({ anyBadge: true })).toEqual(["1", "3"]);
    expect(ids({ excludeSponsored: true })).toEqual(["1", "3", "4"]);
    expect(ids({ primeOnly: true })).toEqual(["1"]);
    expect(ids({ dealOnly: true })).toEqual(["2"]);
    expect(ids({ hasPrice: true })).toEqual(["1", "2", "4"]);
    expect(ids({ newOnly: true })).toEqual(["3"]);
    expect(ids({ existing: "hide" })).toEqual(["1", "2", "3"]);
    expect(ids({ existing: "only" })).toEqual(["4"]);
  });
  it("marka / başlık terimleri (virgüllü, büyük-küçük + Türkçe karakter duyarsız)", () => {
    expect(ids({ brandInclude: "philips, NINJA" })).toEqual(["1", "4"]);
    expect(ids({ brandExclude: "generic" })).toEqual(["1", "2", "4"]); // markasız üründe başlığa bakılır
    expect(ids({ titleInclude: "kahve" })).toEqual(["1", "2", "4"]);
    expect(ids({ titleInclude: "kahve", titleExclude: "yedek parça, öğütücü" })).toEqual(["1"]);
    expect(ids({ titleInclude: "ogutucu" })).toEqual(["4"]);
  });
  it("ham süzgeç güvenli biçime gelir", () => {
    const f = normalizeTrendFilters({ reviewsMin: "100", priceMax: "12,5", ratingMin: "-1", primeOnly: "true", existing: "drop", evil: 1 });
    expect(f.reviewsMin).toBe(100);
    expect(f.priceMax).toBe(12.5);
    expect(f.ratingMin).toBeNull();
    expect(f.primeOnly).toBe(true);
    expect(f.existing).toBe("");
    expect("evil" in f).toBe(false);
    expect(normalizeTrendFilters(null)).toEqual(EMPTY_TREND_FILTERS);
  });
  it("çoklu sıralama; bilinmeyen değer yönden bağımsız sonda", () => {
    expect(sortTrendItems(items, [{ id: "reviews", desc: true }]).map((i) => i.asin.slice(-1))).toEqual(["1", "4", "2", "3"]);
    expect(sortTrendItems(items, [{ id: "price", desc: false }]).map((i) => i.asin.slice(-1))).toEqual(["2", "4", "1", "3"]);
    expect(sortTrendItems(items, [{ id: "bought", desc: true }]).map((i) => i.asin.slice(-1))).toEqual(["1", "4", "2", "3"]);
    expect(sortTrendItems(items, [{ id: "discount", desc: true }]).map((i) => i.asin.slice(-1))[0]).toBe("2");
    expect(sortTrendItems(items, []).map((i) => i.rank)).toEqual([1, 2, 3, 4]);
  });
});

describe("kategori ağacı + kayıtlı sorgu", () => {
  const roots = [{ slug: "kitchen", name: "Mutfak" }, { slug: "electronics", name: "Elektronik" }];
  it("departman düzeyi: yalnız kendi alt düğümleri", () => {
    const links = [...roots, { slug: "kitchen/1001", name: "Çay ve Kahve" }, { slug: "kitchen/1002", name: "Küçük Aletler" }];
    expect(childNodes(links, ["kitchen"], roots).map((x) => x.slug)).toEqual(["kitchen/1001", "kitchen/1002"]);
  });
  it("ara düğüm: yoldakiler atılır; yaprak düğüm kardeşleri gösterirse boş", () => {
    const parentKids = [{ slug: "kitchen/1001", name: "Çay ve Kahve" }, { slug: "kitchen/1002", name: "Küçük Aletler" }];
    const nodeLinks = [{ slug: "kitchen", name: "Mutfak" }, { slug: "kitchen/2001", name: "Espresso" }, { slug: "kitchen/2002", name: "Filtre" }];
    expect(childNodes(nodeLinks, ["kitchen", "kitchen/1001"], parentKids).map((x) => x.slug)).toEqual(["kitchen/2001", "kitchen/2002"]);
    const leafLinks = [{ slug: "kitchen", name: "Mutfak" }, { slug: "kitchen/1002", name: "Küçük Aletler" }];
    expect(childNodes(leafLinks, ["kitchen", "kitchen/1001"], parentKids)).toEqual([]);
  });
  it("kayıtlı sorgu normalize", () => {
    const q = normalizeTrendQuery({ mode: "list", list: "x", categoryPath: [{ slug: "kitchen", name: "Mutfak" }, { slug: "../bad" }], pages: 7, sort: "review-rank" }, "amazon.de");
    expect(q).toEqual({ mode: "list", marketplace: "amazon.de", list: "bestsellers", categoryPath: [{ slug: "kitchen", name: "Mutfak" }], keyword: "", sort: "review-rank", pages: 3, priceToAmazon: false });
  });
});
