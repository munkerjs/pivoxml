import { describe, it, expect } from "vitest";
import * as cheerio from "cheerio";
import {
  readPrice, scrapeDoAmazonUrl, AMAZON_DIRECT_BLOCKED, amazonMarketName, amazonRequestCookie, amazonAcceptLanguage, priceFromParts,
  parseAmazonUrl, isAmazonShortLink, buildAmazonAffiliateUrl, parseAmazonPrice, currencyOf, parseRating, parseCount, parseHelpful,
  fullSizeImage, isAmazonBlocked, parseAmazonHtml, parseAmazonReviews, extractReviewInsights, isAmazonListingUrl, extractListingAsins,
} from "./amazon";

describe("parseAmazonUrl", () => {
  it("dp / gp/product / product-reviews yollarından ASIN çıkarır", () => {
    expect(parseAmazonUrl("https://www.amazon.com.tr/Philips-Airfryer/dp/B0C1234567/ref=sr_1_1?keywords=x")).toEqual({ domain: "amazon.com.tr", asin: "B0C1234567" });
    expect(parseAmazonUrl("https://amazon.de/gp/product/b0c1234567")).toEqual({ domain: "amazon.de", asin: "B0C1234567" });
    expect(parseAmazonUrl("https://www.amazon.com/product-reviews/B0C1234567/")).toEqual({ domain: "amazon.com", asin: "B0C1234567" });
    expect(parseAmazonUrl("https://smile.amazon.co.uk/dp/B0C1234567")).toEqual({ domain: "amazon.co.uk", asin: "B0C1234567" });
  });
  it("Amazon olmayan ya da ASIN'siz linki reddeder", () => {
    expect(parseAmazonUrl("https://www.trendyol.com/dp/B0C1234567")).toBeNull();
    expect(parseAmazonUrl("https://www.amazon.com.tr/s?k=airfryer")).toBeNull();
    expect(parseAmazonUrl("bozuk link")).toBeNull();
  });
  it("dünya pazaryerleri", () => {
    expect(parseAmazonUrl("https://www.amazon.com.mx/dp/B0C1234567")).toEqual({ domain: "amazon.com.mx", asin: "B0C1234567" });
    expect(parseAmazonUrl("https://www.amazon.ca/Some-Book/dp/043935806X")).toEqual({ domain: "amazon.ca", asin: "043935806X" });
    expect(parseAmazonUrl("https://www.amazon.co.jp/-/en/dp/B0C1234567")).toEqual({ domain: "amazon.co.jp", asin: "B0C1234567" });
    expect(parseAmazonUrl("https://www.amazon.com.br/dp/B0C1234567")?.domain).toBe("amazon.com.br");
    expect(parseAmazonUrl("https://www.amazon.ae/dp/B0C1234567")?.domain).toBe("amazon.ae");
    expect(parseAmazonUrl("https://www.amazonx.com/dp/B0C1234567")).toBeNull();
    expect(amazonMarketName("amazon.com.mx")).toBe("Amazon Meksika");
    expect(amazonMarketName("amazon.ca")).toBe("Amazon Kanada");
    expect(amazonRequestCookie("amazon.de")).toBe("i18n-prefs=EUR");
    expect(amazonRequestCookie("amazon.com.mx")).toBe("i18n-prefs=MXN");
    expect(amazonAcceptLanguage("amazon.com.mx")).toBe("es-MX,es;q=0.9,en;q=0.8");
  });
  it("kısa linki tanır", () => {
    expect(isAmazonShortLink("https://amzn.to/3abcDEF")).toBe(true);
    expect(isAmazonShortLink("https://www.amazon.com.tr/dp/B0C1234567")).toBe(false);
  });
  it("affiliate linki kanonik + tag", () => {
    expect(buildAmazonAffiliateUrl({ domain: "amazon.com.tr", asin: "B0C1234567" }, "pivo-21")).toBe("https://www.amazon.com.tr/dp/B0C1234567?tag=pivo-21");
    expect(buildAmazonAffiliateUrl({ domain: "amazon.com.tr", asin: "B0C1234567" }, "")).toBe("https://www.amazon.com.tr/dp/B0C1234567");
  });
});

describe("sayı ayrıştırıcılar", () => {
  it("fiyat: TR / US / DE biçimleri", () => {
    expect(parseAmazonPrice("1.299,00 TL")).toBe(1299);
    expect(parseAmazonPrice("₺549,90")).toBe(549.9);
    expect(parseAmazonPrice("$1,299.99")).toBe(1299.99);
    expect(parseAmazonPrice("1 299,00 €")).toBe(1299);
    expect(parseAmazonPrice("12.499 TL")).toBe(12499);
    expect(parseAmazonPrice("")).toBeNull();
  });
  it("fiyat parçaları ve çok anlamlı $", () => {
    expect(priceFromParts("27", "81")).toBe(27.81);
    expect(priceFromParts("1.299,", "00")).toBe(1299);
    expect(priceFromParts("12,800", "")).toBe(12800);
    expect(parseAmazonPrice("₹1,29,999.00")).toBe(129999);
    expect(parseAmazonPrice("￥12,800")).toBe(12800);
    expect(parseAmazonPrice("١٬٢٩٩٫٠٠ ر.س")).toBe(1299);
    expect(currencyOf("$1,299.00", "amazon.com.mx")).toBe("MXN");
    expect(currencyOf("$19.99", "amazon.ca")).toBe("CAD");
    expect(currencyOf("R$ 199,90", "amazon.com.br")).toBe("BRL");
    expect(currencyOf("TRY 1,559.49", "amazon.de")).toBe("TRY");
    expect(currencyOf("19,99 kr", "amazon.se")).toBe("SEK");
    expect(currencyOf("AED 99.00", "amazon.ae")).toBe("AED");
  });
  it("readPrice: boş ondalık ayraçlı parça + karusel fiyatı alınmaz", () => {
    const $ = cheerio.load(`<div class="carousel"><span class="a-price"><span class="a-offscreen">1€</span></span></div>
      <div id="corePriceDisplay_desktop_feature_div"><span class="a-price priceToPay"><span class="a-offscreen">2781€</span><span aria-hidden="true"><span class="a-price-whole">27<span class="a-price-decimal"></span></span><span class="a-price-fraction">81</span><span class="a-price-symbol">€</span></span></span></div>`);
    expect(readPrice($, ["#corePriceDisplay_desktop_feature_div .priceToPay"])).toEqual({ value: 27.81, text: "€ 2781€" });
    expect(readPrice($, ["#nope"])).toEqual({ value: null, text: "" });
  });
  it("para birimi", () => {
    expect(currencyOf("1.299,00 TL", "amazon.com.tr")).toBe("TRY");
    expect(currencyOf("$19.99", "amazon.com")).toBe("USD");
    expect(currencyOf("19,99 €", "amazon.de")).toBe("EUR");
    expect(currencyOf("", "amazon.com.tr")).toBe("TRY");
  });
  it("puan / sayı / faydalı oy", () => {
    expect(parseRating("4,5 üzerinden 5 yıldız")).toBe(4.5);
    expect(parseRating("4.7 out of 5 stars")).toBe(4.7);
    expect(parseRating("5 yıldız üzerinden 3,8")).toBe(3.8);
    expect(parseRating("5 yıldız üzerinden 5 yıldız")).toBe(5);
    expect(parseCount("12.345 değerlendirme")).toBe(12345);
    expect(parseCount("1,234 ratings")).toBe(1234);
    expect(parseHelpful("Bir kişi bunu faydalı buldu")).toBe(1);
    expect(parseHelpful("One person found this helpful")).toBe(1);
    expect(parseHelpful("A una persona le resultó útil")).toBe(1);
    expect(parseHelpful("Uma pessoa achou isso útil")).toBe(1);
    expect(parseHelpful("1人のお客様がこれが役に立ったと考えています")).toBe(1);
    expect(parseRating("5つ星のうち4.3")).toBe(4.3);
    expect(parseRating("4,3 de 5 estrellas")).toBe(4.3);
    expect(parseHelpful("27 kişi bunu faydalı buldu")).toBe(27);
    expect(parseHelpful("")).toBe(0);
  });
  it("görsel boyut ekini atar", () => {
    expect(fullSizeImage("https://m.media-amazon.com/images/I/71abcXYZ._AC_SX679_.jpg")).toBe("https://m.media-amazon.com/images/I/71abcXYZ.jpg");
    expect(fullSizeImage("https://m.media-amazon.com/images/I/71abcXYZ._SY88.jpg")).toBe("https://m.media-amazon.com/images/I/71abcXYZ.jpg");
  });
});

const PRODUCT_HTML = `
<html><body>
<input type="hidden" id="ASIN" value="B0C1234567">
<div id="wayfinding-breadcrumbs_feature_div"><ul><li><a>Ev ve Mutfak</a></li><li>›</li><li><a> Küçük Ev Aletleri </a></li><li><a>Fritözler</a></li></ul></div>
<span id="productTitle">  Philips Airfryer XXL HD9650/90  </span>
<a id="bylineInfo">PHILIPS Store’u ziyaret edin</a>
<span id="acrPopover" title="4,6 üzerinden 5 yıldız"></span>
<span id="acrCustomerReviewText">2.315 değerlendirme</span>
<div id="corePriceDisplay_desktop_feature_div">
  <span class="a-price priceToPay"><span class="a-offscreen">4.999,00 TL</span></span>
  <span class="basisPrice"><span class="a-price a-text-price"><span class="a-offscreen">6.499,00 TL</span></span></span>
</div>
<div id="availability"><script>P.when("A")</script><span class="a-size-medium a-color-success"> Stokta var. </span></div>
<div id="feature-bullets"><ul>
  <li><span class="a-list-item"> 7,3 L kapasite </span></li>
  <li><span class="a-list-item">Yağsız kızartma</span></li>
</ul></div>
<div id="productDescription"><p>Ailece kullanım için geniş hazne.</p></div>
<table id="productDetails_techSpec_section_1">
  <tr><th>Renk</th><td>&lrm;Siyah</td></tr>
  <tr><th>Güç</th><td>2225 Watt</td></tr>
</table>
<script>
  var data = {
    'colorImages': { 'initial': [{"hiRes":"https://m.media-amazon.com/images/I/61aaa._AC_SL1500_.jpg","large":"https://m.media-amazon.com/images/I/61aaa._AC_.jpg"},{"hiRes":null,"large":"https://m.media-amazon.com/images/I/71bbb._AC_.jpg"}]},
    'colorToAsin': {}
  };
  P.when('A').execute(function(){ var v = {"videos":[{"title":"Airfryer tanıtım","slateUrl":"https:\\/\\/m.media-amazon.com\\/images\\/I\\/slate1.jpg","url":"https:\\/\\/m.media-amazon.com\\/images\\/S\\/vse\\/video1.mp4"}]}; });
</script>
<div data-hook="review" id="R1ABCDEF">
  <span class="a-profile-name">Ayşe K.</span>
  <i data-hook="review-star-rating"><span class="a-icon-alt">5,0 üzerinden 5 yıldız</span></i>
  <a data-hook="review-title"><i><span class="a-icon-alt">5,0 üzerinden 5 yıldız</span></i><span class="a-letter-space"></span><span>Harika ürün</span></a>
  <span data-hook="review-date">Türkiye'de 3 Mart 2025 tarihinde değerlendirildi</span>
  <span data-hook="avp-badge">Doğrulanmış Alışveriş</span>
  <span data-hook="review-body"><span>Çok az yağla çıtır patates. Devamını oku</span></span>
  <span data-hook="helpful-vote-statement">12 kişi bunu faydalı buldu</span>
  <img class="review-image-tile" src="https://m.media-amazon.com/images/I/81ccc._SY88.jpg">
</div>
<div data-hook="review" id="R2XYZ">
  <span class="a-profile-name">Mehmet</span>
  <i data-hook="cmps-review-star-rating"><span class="a-icon-alt">3,0 üzerinden 5 yıldız</span></i>
  <a data-hook="review-title"><span>Fena değil</span></a>
  <span data-hook="review-body"><span>Biraz gürültülü.</span></span>
</div>
<div id="R3NEW" data-hook="review">
  <span class="a-profile-name">Elif</span>
  <i data-hook="review-star-rating"><span class="a-icon-alt">5 yıldız üzerinden 4 yıldız</span></i>
  <a><h5 data-hook="reviewTitle">Çok beğendim</h5></a>
  <span data-hook="review-date">Türkiye’de 6 Temmuz 2026 tarihinde değerlendirildi</span>
  <div data-hook="review-badges"><span data-hook="avp-badge">Doğrulanmış Satın Alma</span></div>
  <div data-hook="reviewText"><div data-hook="reviewRichContentContainer"><p><span>Kanat 25 dk'da mükemmel oldu</span></p></div></div>
  <span data-hook="helpful-vote-statement">2 kişi bunu faydalı buldu</span>
</div>
</body></html>`;

describe("parseAmazonHtml", () => {
  const r = parseAmazonHtml(PRODUCT_HTML, "amazon.com.tr");
  it("ürün alanları", () => {
    expect(r.asin).toBe("B0C1234567");
    expect(r.data?.title).toBe("Philips Airfryer XXL HD9650/90");
    expect(r.data?.price).toBe(4999);
    expect(r.data?.listPrice).toBe(6499);
    expect(r.data?.currency).toBe("TRY");
    expect(r.data?.rating).toBe(4.6);
    expect(r.data?.reviewCount).toBe(2315);
    expect(r.data?.rawBrand).toBe("PHILIPS");
    expect(r.data?.availability).toBe("Stokta var.");
    expect(r.data?.categoryPath).toEqual(["Ev ve Mutfak", "Küçük Ev Aletleri", "Fritözler"]);
    expect(r.data?.features).toEqual(["7,3 L kapasite", "Yağsız kızartma"]);
    expect(r.data?.description).toBe("Ailece kullanım için geniş hazne.");
    expect(r.data?.specs).toEqual([{ name: "Renk", value: "Siyah" }, { name: "Güç", value: "2225 Watt" }]);
  });
  it("galeri (hiRes, yoksa large) ve videolar", () => {
    expect(r.data?.images).toEqual(["https://m.media-amazon.com/images/I/61aaa.jpg", "https://m.media-amazon.com/images/I/71bbb.jpg"]);
    expect(r.data?.videos).toEqual([{ url: "https://m.media-amazon.com/images/S/vse/video1.mp4", title: "Airfryer tanıtım", thumb: "https://m.media-amazon.com/images/I/slate1.jpg" }]);
  });
  it("yorumlar", () => {
    expect(r.reviews).toHaveLength(3);
    expect(r.reviews[2]).toMatchObject({ externalId: "R3NEW", author: "Elif", rating: 4, title: "Çok beğendim", body: "Kanat 25 dk'da mükemmel oldu", verified: true, helpfulVotes: 2 });
    expect(r.reviews[0]).toEqual({
      externalId: "R1ABCDEF", author: "Ayşe K.", rating: 5, title: "Harika ürün", body: "Çok az yağla çıtır patates.",
      reviewDate: "Türkiye'de 3 Mart 2025 tarihinde değerlendirildi", verified: true, helpfulVotes: 12,
      images: ["https://m.media-amazon.com/images/I/81ccc.jpg"],
    });
    expect(r.reviews[1]).toMatchObject({ externalId: "R2XYZ", rating: 3, title: "Fena değil", verified: false, helpfulVotes: 0 });
  });
  it("başlıksız sayfa (yalnız yorumlar) → data null, yorumlar gelir", () => {
    const only = parseAmazonHtml(`<div data-hook="review" id="R9"><a data-hook="review-title"><span>İyi</span></a><span data-hook="review-body">Güzel</span></div>`, "amazon.com.tr");
    expect(only.data).toBeNull();
    expect(parseAmazonReviews(`<div data-hook="review" id="R9"><span data-hook="review-body">Güzel</span></div>`)).toHaveLength(1);
  });
  it("satışta değil", () => {
    expect(r.data?.unavailable).toBe(false);
    const u = parseAmazonHtml(`<span id="productTitle">X</span><div id="availability"><span class="a-color-price">Şu anda mevcut değil.</span></div>`, "amazon.com.tr");
    expect(u.data?.unavailable).toBe(true);
    expect(parseAmazonHtml(`<span id="productTitle">X</span><div id="outOfStock">x</div>`, "amazon.com").data?.unavailable).toBe(true);
  });
  it("robot sayfasını tanır", () => {
    expect(isAmazonBlocked(`<form action="/errors/validateCaptcha">`)).toBe(true);
    expect(isAmazonBlocked(PRODUCT_HTML)).toBe(false);
  });
});

describe("extractReviewInsights (Customers say)", () => {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64");
  const html = `<!-- k-injected k+b64 ${b64({ "k-component": "SummaryFragments-x", "k-data": { fragments: [{ inertText: "Müşteriler kahveyi " }, { inertText: "lezzetli buluyor." }] } })} -->
    <!-- k-injected k+b64 ${b64({ "k-component": "MainView-y", "k-data": { aspectsFlattened: [
      { label: "Kahve kalitesi", sentiment: "positive", mentions: 120, sentimentMentions: 110, mentionsPercentage: 92, summary: "Lezzetli ve sıcak.",
        snippets: [{ text: { fragments: [{ text: "Kahvesi " }, { semanticContent: { strong: true, content: { text: "çok güzel" } } }] } }], images: [] },
      { label: "Gürültü", sentiment: "negative", mentions: 30, sentimentMentions: 5, mentionsPercentage: 17, summary: "Biraz sesli.", snippets: [] },
    ] } })} -->`;
  it("gömülü veriden genel özet + başlıklar", () => {
    const r = extractReviewInsights(cheerio.load(html), html);
    expect(r?.summary).toBe("Müşteriler kahveyi lezzetli buluyor.");
    expect(r?.aspects).toEqual([
      { label: "Kahve kalitesi", sentiment: "positive", mentions: 120, positive: 110, percent: 92, summary: "Lezzetli ve sıcak.", snippets: ["Kahvesi çok güzel"], images: [] },
      { label: "Gürültü", sentiment: "negative", mentions: 30, positive: 5, percent: 17, summary: "Biraz sesli.", snippets: [], images: [] },
    ]);
  });
  it("gömülü veri yoksa görünen özet; hiçbiri yoksa null", () => {
    const v = `<div data-testid="overall-summary"><span>Customers like the sound.</span></div>`;
    expect(extractReviewInsights(cheerio.load(v), v)).toEqual({ summary: "Customers like the sound.", aspects: [] });
    expect(extractReviewInsights(cheerio.load("<p>x</p>"), "<p>x</p>")).toBeNull();
  });
});

describe("scrape.do Amazon isteği", () => {
  it("ZIP düzeyindeki pazaryerinde posta kodu + para birimi", () => {
    const u = new URL(scrapeDoAmazonUrl("TOKEN123", { domain: "amazon.com", asin: "B0C7BKZ883" })!);
    expect(u.origin + u.pathname).toBe("https://api.scrape.do/plugin/amazon/");
    expect(Object.fromEntries(u.searchParams)).toEqual({ token: "TOKEN123", url: "https://www.amazon.com/dp/B0C7BKZ883", geocode: "us", zipcode: "10001", currency: "USD" });
  });
  it("liste sayfasında süre sınırı (timeout, ms) geçer", () => {
    const u = new URL(scrapeDoAmazonUrl("T", { domain: "amazon.com", asin: "" }, false, "https://www.amazon.com/s?k=yoga+mat", 45000)!);
    expect(u.searchParams.get("url")).toBe("https://www.amazon.com/s?k=yoga+mat");
    expect(u.searchParams.get("timeout")).toBe("45000");
    expect(new URL(scrapeDoAmazonUrl("T", { domain: "amazon.com", asin: "B0C7BKZ883" })!).searchParams.has("timeout")).toBe(false);
  });
  it("ülke düzeyinde konum yok; super isteğe bağlı", () => {
    const u = new URL(scrapeDoAmazonUrl("T", { domain: "amazon.com.mx", asin: "B0C7BKZ883" }, true)!);
    expect(u.searchParams.get("geocode")).toBe("mx");
    expect(u.searchParams.has("zipcode")).toBe(false);
    expect(u.searchParams.get("currency")).toBe("MXN");
    expect(u.searchParams.get("super")).toBe("true");
    expect(scrapeDoAmazonUrl("T", { domain: "amazon.cn", asin: "B0C7BKZ883" })).toBeNull();
    expect([...AMAZON_DIRECT_BLOCKED].sort()).toEqual(["amazon.ca", "amazon.com", "amazon.com.br", "amazon.com.mx"]);
  });
});

describe("liste sayfaları", () => {
  it("liste linkini tanır, ürün linkini değil", () => {
    expect(isAmazonListingUrl("https://www.amazon.com/s?k=coffee+maker")).toBe(true);
    expect(isAmazonListingUrl("https://www.amazon.de/gp/bestsellers/kitchen/3169481")).toBe(true);
    expect(isAmazonListingUrl("https://www.amazon.com.tr/b?node=12466496031")).toBe(true);
    expect(isAmazonListingUrl("https://www.amazon.com/dp/B0C1234567")).toBe(false);
    expect(isAmazonListingUrl("https://example.com/s?k=x")).toBe(false);
  });
  it("arama sonuçlarından ASIN (sponsorlu hariç), çok satanlardan ASIN, yedek /dp/ taraması", () => {
    const search = `<div data-component-type="s-search-result" data-asin="B0AAAAAAA1"></div>
      <div data-component-type="s-search-result" data-asin="B0AAAAAAA2"><span class="puis-sponsored-label-text">Sponsored</span></div>
      <div data-component-type="s-search-result" data-asin="B0AAAAAAA3"></div><div data-component-type="s-search-result" data-asin=""></div>`;
    expect(extractListingAsins(search)).toEqual(["B0AAAAAAA1", "B0AAAAAAA3"]);
    expect(extractListingAsins(`<div id="gridItemRoot"><div data-asin="B0BBBBBBB1"></div></div><div id="gridItemRoot"><div data-asin="B0BBBBBBB2"></div></div>`)).toEqual(["B0BBBBBBB1", "B0BBBBBBB2"]);
    expect(extractListingAsins(`<a href="/x/dp/B0CCCCCCC1/ref=1">a</a><a href="/dp/B0CCCCCCC1">b</a><a href="/dp/B0CCCCCCC2?th=1">c</a>`, 1)).toEqual(["B0CCCCCCC1"]);
  });
});
