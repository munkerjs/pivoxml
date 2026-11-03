import { describe, it, expect } from "vitest";
import listing from "./fixtures/etsy-listing.json";
import {
  parseEtsyUrl, isEtsyShortLink, etsyListingUrl, buildAwinUrl, etsyApiKeyCandidates, mapEtsyListing, mapEtsyReviews,
  etsyTaxonomyPath, etsyWhenMade, decodeEntities, etsyLang, type EtsyListingResponse,
} from "./etsy";

describe("Etsy link ayrıştırma", () => {
  it("ilan no + yerel ayar", () => {
    expect(parseEtsyUrl("https://www.etsy.com/listing/1234567890/personalized-leather-wallet?ref=hp")).toEqual({ listingId: "1234567890", locale: null });
    expect(parseEtsyUrl("https://www.etsy.com/de/listing/987654321/x")).toEqual({ listingId: "987654321", locale: "de" });
    expect(parseEtsyUrl("https://etsy.com/de-en/listing/55555555")).toEqual({ listingId: "55555555", locale: "de-en" });
    expect(parseEtsyUrl("https://m.etsy.com/listing/12345678")?.listingId).toBe("12345678");
  });
  it("Etsy olmayan / ilan olmayan linkler", () => {
    expect(parseEtsyUrl("https://www.etsy.com/shop/AtelierLeatherCo")).toBeNull();
    expect(parseEtsyUrl("https://www.etsy.com.evil.com/listing/12345678")).toBeNull();
    expect(parseEtsyUrl("https://notetsy.com/listing/12345678")).toBeNull();
    expect(parseEtsyUrl("javascript:alert(1)")).toBeNull();
    expect(isEtsyShortLink("https://etsy.me/3abcDEF")).toBe(true);
    expect(isEtsyShortLink("https://www.etsy.com/listing/1")).toBe(false);
    expect(etsyListingUrl("42424242")).toBe("https://www.etsy.com/listing/42424242");
  });
});

describe("Awin bağlantısı", () => {
  it("yayıncı + reklamveren kimliğiyle cread.php, ürün adresi kodlu", () => {
    const r = buildAwinUrl("https://www.etsy.com/listing/1234567890", { publisherId: "123456", advertiserId: "6220" });
    expect(r.tagged).toBe(true);
    expect(r.url).toBe("https://www.awin1.com/cread.php?awinmid=6220&awinaffid=123456&ued=https%3A%2F%2Fwww.etsy.com%2Flisting%2F1234567890");
  });
  it("kimlik eksik ya da geçersizse ortaklıksız ürün adresi", () => {
    expect(buildAwinUrl("https://www.etsy.com/listing/1", { publisherId: "123456", advertiserId: "" })).toEqual({ url: "https://www.etsy.com/listing/1", tagged: false });
    expect(buildAwinUrl("https://www.etsy.com/listing/1", { publisherId: "abc", advertiserId: "6220" }).tagged).toBe(false);
  });
});

describe("Etsy API anahtar başlığı", () => {
  it("güncel biçim önce, eski biçim yedek", () => {
    expect(etsyApiKeyCandidates("key123", "sec456")).toEqual(["key123:sec456", "key123"]);
    expect(etsyApiKeyCandidates(" key123 ", "")).toEqual(["key123"]);
    expect(etsyApiKeyCandidates("", "sec")).toEqual([]);
  });
});

describe("Etsy ilan → ürün verisi", () => {
  const { data, listingUrl } = mapEtsyListing(listing as EtsyListingResponse, { taxonomyPath: ["Accessories", "Wallets & Money Clips", "Wallets"] });
  it("başlık/açıklama varlıkları çözülür, fiyat bölenle", () => {
    expect(data.title).toBe("Personalized Leather Wallet 'Classic' & Gift Box, Men's Bifold");
    expect(data.description).toBe('Handmade from full-grain leather.\n\nEach wallet is "hand stitched" in our workshop.');
    expect(data.price).toBe(45.99);
    expect(data.currency).toBe("USD");
    expect(data.rating).toBeNull();
    expect(listingUrl).toBe("https://www.etsy.com/listing/1234567890");
  });
  it("görseller sıralı, yalnız https; video yalnız etkin", () => {
    expect(data.images).toEqual(["https://i.etsystatic.com/x/il_fullxfull.1.jpg", "https://i.etsystatic.com/x/il_fullxfull.2.jpg", "https://i.etsystatic.com/x/il_570xN.3.jpg"]);
    expect(data.videos).toEqual([{ url: "https://v.etsystatic.com/v.mp4", thumb: "https://v.etsystatic.com/t.jpg" }]);
  });
  it("marka = mağaza, kategori yolu, özellikler, dil", () => {
    expect(data.rawBrand).toBe("AtelierLeatherCo");
    expect(data.categoryPath).toEqual(["Accessories", "Wallets & Money Clips", "Wallets"]);
    expect(data.specs).toEqual([
      { name: "Made by", value: "The seller" },
      { name: "Production", value: "Made to order" },
      { name: "Materials", value: "Leather, Waxed thread" },
      { name: "Style", value: "Minimalist" },
      { name: "Dimensions", value: "11.5 × 9 × 1.2 cm" },
      { name: "Weight", value: "120 g" },
      { name: "Personalization", value: "Available" },
      { name: "Shop", value: "AtelierLeatherCo" },
    ]);
    expect(data.lang).toBe("en");
    expect(data.unavailable).toBe(false);
    expect(data.features).toEqual([]);
    expect(data.affiliateUrl).toBeNull();
  });
  it("satılmış / süresi dolmuş / stoksuz ilan unavailable", () => {
    expect(mapEtsyListing({ ...(listing as EtsyListingResponse), state: "sold_out" }).data.unavailable).toBe(true);
    expect(mapEtsyListing({ ...(listing as EtsyListingResponse), quantity: 0 }).data.unavailable).toBe(true);
    expect(mapEtsyListing({ ...(listing as EtsyListingResponse), state: "expired" }).data.availability).toBe("expired");
  });
  it("yardımcılar", () => {
    expect(etsyWhenMade("2020_2025")).toBe("2020–2025");
    expect(etsyWhenMade("before_2006")).toBe("Before 2006");
    expect(etsyWhenMade("1990s")).toBe("1990s");
    expect(decodeEntities("&#x27;a&#39; &lt;b&gt;")).toBe("'a' <b>");
    expect(etsyLang(null, "de-en")).toBe("de");
    expect(etsyLang("fr", "de")).toBe("fr");
    expect(etsyLang(null, null)).toBeNull();
  });
});

describe("Etsy taksonomi + yorumlar", () => {
  const tree = [{ id: 1, name: "Accessories", children: [{ id: 10, name: "Wallets & Money Clips", children: [{ id: 2112, name: "Wallets" }] }] }, { id: 2, name: "Art" }];
  it("ağaçta yol", () => {
    expect(etsyTaxonomyPath(tree, 2112)).toEqual(["Accessories", "Wallets & Money Clips", "Wallets"]);
    expect(etsyTaxonomyPath(tree, 2)).toEqual(["Art"]);
    expect(etsyTaxonomyPath(tree, 999)).toEqual([]);
    expect(etsyTaxonomyPath(tree, null)).toEqual([]);
  });
  it("yorumlar: boş metinsiz ve puansız atılır, tarih ISO", () => {
    const r = mapEtsyReviews([
      { rating: 5, review: "Beautiful &amp; sturdy", transaction_id: 77, created_timestamp: 1767225600, image_url_fullxfull: "https://i.etsystatic.com/r.jpg" },
      { rating: undefined, review: "" },
      { rating: 4, review: null, buyer_user_id: 5, create_timestamp: 1767225600 },
    ]);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ externalId: "etsy-t77", rating: 5, body: "Beautiful & sturdy", reviewDate: "2026-01-01", images: ["https://i.etsystatic.com/r.jpg"] });
    expect(r[1].externalId).toBe("etsy-5-1767225600");
  });
});
