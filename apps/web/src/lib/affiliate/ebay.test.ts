import { describe, it, expect } from "vitest";
import item from "./fixtures/ebay-item.json";
import {
  parseEbayUrl, isEbayShortLink, ebayMarketForHost, ebayMarketForDomain, ebayItemUrl, buildEpnUrl, ebayAffiliateUrl, mapEbayItem,
  ebayDescriptionText, ebayErrorId, pickEbayGroupItem, EBAY_MARKETS, type EbayItemResponse,
} from "./ebay";

describe("eBay link ayrıştırma", () => {
  it("ilan no, varyasyon, pazar", () => {
    expect(parseEbayUrl("https://www.ebay.com/itm/204123456789")).toEqual({ itemId: "204123456789", variationId: null, marketId: "EBAY_US" });
    expect(parseEbayUrl("https://www.ebay.de/itm/Philips-Cafe-Gaia/204123456789?hash=item2f&var=503456789012")).toEqual({ itemId: "204123456789", variationId: "503456789012", marketId: "EBAY_DE" });
    expect(parseEbayUrl("https://www.ebay.co.uk/itm/123456789012?_trkparms=x")?.marketId).toBe("EBAY_GB");
    expect(parseEbayUrl("https://www.befr.ebay.be/itm/123456789012")?.marketId).toBe("EBAY_BE");
    expect(parseEbayUrl("https://cgi.ebay.com/ws/eBayISAPI.dll?ViewItem&item=123456789012")?.itemId).toBe("123456789012");
    expect(parseEbayUrl("https://rover.ebay.com/rover/1/711-53200-19255-0/1?mpre=https%3A%2F%2Fwww.ebay.com%2Fitm%2F123456789012")?.itemId).toBe("123456789012");
  });
  it("tanınmayan eBay alan adında pazar null, eBay olmayan link null", () => {
    expect(parseEbayUrl("https://www.ebay.com.sg/itm/123456789012")).toEqual({ itemId: "123456789012", variationId: null, marketId: null });
    expect(parseEbayUrl("https://www.ebay.com/p/123456789")).toBeNull();
    expect(parseEbayUrl("https://www.ebay.evil.com/itm/123456789012")).toBeNull();
    expect(parseEbayUrl("https://notebay.com/itm/123456789012")).toBeNull();
    expect(isEbayShortLink("https://ebay.us/m/AbC123")).toBe(true);
    expect(isEbayShortLink("https://www.ebay.com/itm/1")).toBe(false);
  });
  it("pazar eşlemesi", () => {
    expect(ebayMarketForHost("www.ebay.com.au")).toBe("EBAY_AU");
    expect(ebayMarketForHost("amazon.de")).toBeNull();
    expect(ebayMarketForDomain("ebay.fr")).toBe("EBAY_FR");
    expect(ebayMarketForDomain("etsy.com")).toBeNull();
    expect(ebayItemUrl("123456789012", "EBAY_DE")).toBe("https://www.ebay.de/itm/123456789012");
    // Her pazarın rotation id'si "<n>-<n>-19255-0" biçiminde.
    for (const m of Object.values(EBAY_MARKETS)) expect(m.rotation).toMatch(/^\d+-\d+-19255-0$/);
  });
});

describe("EPN bağlantısı", () => {
  it("ilan adresine EPN parametreleri", () => {
    const u = new URL(buildEpnUrl("https://www.ebay.de/itm/204123456789", "EBAY_DE", "5338123456")!);
    expect(u.origin + u.pathname).toBe("https://www.ebay.de/itm/204123456789");
    expect(Object.fromEntries(u.searchParams)).toEqual({ mkcid: "1", mkrid: "707-53477-19255-0", campid: "5338123456", toolid: "10001", mkevt: "1" });
    expect(buildEpnUrl("https://www.ebay.com/itm/1", "EBAY_US", "abc")).toBeNull();
    expect(buildEpnUrl("https://www.ebay.com/itm/1", "EBAY_XX", "5338123456")).toBeNull();
  });
  it("API'nin bağlantısı yalnız şu anki kampanyayı taşıyorsa kullanılır", () => {
    const stored = item.itemAffiliateWebUrl;
    expect(ebayAffiliateUrl({ stored, itemUrl: "https://www.ebay.de/itm/204123456789", marketId: "EBAY_DE", campaignId: "5338000000" })).toEqual({ url: stored, tagged: true });
    const other = ebayAffiliateUrl({ stored, itemUrl: "https://www.ebay.de/itm/204123456789", marketId: "EBAY_DE", campaignId: "5338999999" });
    expect(other.tagged).toBe(true);
    expect(other.url).toContain("campid=5338999999");
    expect(ebayAffiliateUrl({ stored, itemUrl: "https://www.ebay.de/itm/204123456789", marketId: "EBAY_DE", campaignId: "" })).toEqual({ url: "https://www.ebay.de/itm/204123456789", tagged: false });
  });
});

describe("Browse API ilanı → ürün verisi", () => {
  const now = new Date("2026-11-03T12:00:00Z");
  const { data, itemUrl } = mapEbayItem(item as EbayItemResponse, { marketId: "EBAY_DE", legacyId: "204123456789", now });
  it("temel alanlar", () => {
    expect(data.title).toBe("Philips Café Gaia HD7546/20 Filterkaffeemaschine Schwarz");
    expect(data.price).toBe(39.99);
    expect(data.listPrice).toBe(49.99);
    expect(data.currency).toBe("EUR");
    expect(data.rating).toBe(4.6);
    expect(data.reviewCount).toBe(87);
    expect(data.rawBrand).toBe("Philips");
    expect(data.categoryPath).toEqual(["Haushaltsgeräte", "Kaffee & Espresso", "Filterkaffeemaschinen"]);
    expect(data.images).toEqual(["https://i.ebayimg.com/images/g/AAA/s-l1600.jpg", "https://i.ebayimg.com/images/g/BBB/s-l1600.jpg"]);
    expect(data.affiliateUrl).toBe(item.itemAffiliateWebUrl);
    expect(data.lang).toBe("de");
    expect(data.unavailable).toBe(false);
    expect(itemUrl).toBe("https://www.ebay.de/itm/204123456789");
  });
  it("özellikler: tekrar eden ad bir kez, durum + MPN eklenir", () => {
    expect(data.specs).toEqual([
      { name: "Marke", value: "Philips" }, { name: "Farbe", value: "Schwarz" }, { name: "Fassungsvermögen", value: "1,2 l" },
      { name: "Condition", value: "Neu" }, { name: "MPN", value: "HD7546/20" },
    ]);
  });
  it("açıklama düz metin (betik/stil atılır) — yalnız AI girdisi", () => {
    expect(data.description).toBe("Kaffeemaschine mit Glaskanne, 1,2 l.\n\nNeu & OVP.\nVersand am selben Tag!");
    expect(ebayDescriptionText("<b>a</b>&nbsp;&#65;")).toBe("a A");
  });
  it("stok yok ya da ilan bitti → unavailable", () => {
    expect(mapEbayItem({ ...(item as EbayItemResponse), estimatedAvailabilities: [{ estimatedAvailabilityStatus: "OUT_OF_STOCK" }] }, { marketId: "EBAY_DE", legacyId: "1", now }).data.unavailable).toBe(true);
    expect(mapEbayItem({ ...(item as EbayItemResponse), itemEndDate: "2026-10-01T00:00:00Z" }, { marketId: "EBAY_DE", legacyId: "1", now }).data.unavailable).toBe(true);
  });
  it("hata kimliği ve grup yanıtı", () => {
    expect(ebayErrorId({ errors: [{ errorId: 11006, message: "x" }] })).toBe(11006);
    expect(ebayErrorId({})).toBeNull();
    const g = pickEbayGroupItem({ items: [item as EbayItemResponse], commonDescriptions: [{ description: "<p>Ortak</p>", itemIds: ["v1|1|2"] }] });
    expect(g.item?.legacyItemId).toBe("204123456789");
    expect(g.description).toBe("<p>Ortak</p>");
  });
});
