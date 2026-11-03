import { describe, it, expect } from "vitest";
import { affiliateKindOf, affiliateLinkFor, affiliateSkuFor, buildOffersMeta, offerMetaFor, MAX_OFFERS, type OfferMeta } from "./links";
import { buildAffiliateWooPayload } from "./publishPayload";

const cfg = { amazonTag: "magazam-21", awinPublisherId: "123456", awinEtsyMid: "6220", ebayCampaignId: "5338123456" };

describe("platform + ortaklık bağlantısı", () => {
  it("platform türü", () => {
    expect(affiliateKindOf("amazon.com.tr")).toBe("amazon");
    expect(affiliateKindOf("etsy.com")).toBe("etsy");
    expect(affiliateKindOf("www.ebay.co.uk")).toBe("ebay");
  });
  it("Amazon: tag", () => {
    expect(affiliateLinkFor({ marketplace: "amazon.de", externalId: "B000ALVUM6" }, cfg)).toEqual({ url: "https://www.amazon.de/dp/B000ALVUM6?tag=magazam-21", tagged: true, warning: null });
    const r = affiliateLinkFor({ marketplace: "amazon.de", externalId: "B000ALVUM6" }, { ...cfg, amazonTag: "" });
    expect(r.tagged).toBe(false);
    expect(r.warning).toMatch(/Amazon Ortaklık kimliği/);
  });
  it("Etsy: Awin; kimlik yoksa ortaklıksız + uyarı", () => {
    const r = affiliateLinkFor({ marketplace: "etsy.com", externalId: "1234567890" }, cfg);
    expect(r.url).toBe("https://www.awin1.com/cread.php?awinmid=6220&awinaffid=123456&ued=https%3A%2F%2Fwww.etsy.com%2Flisting%2F1234567890");
    const n = affiliateLinkFor({ marketplace: "etsy.com", externalId: "1234567890" }, { ...cfg, awinEtsyMid: "" });
    expect(n).toMatchObject({ url: "https://www.etsy.com/listing/1234567890", tagged: false });
    expect(n.warning).toMatch(/Awin/);
  });
  it("eBay: API bağlantısı (aynı kampanya) ya da EPN parametreleri", () => {
    const stored = "https://www.ebay.de/itm/204123456789?mkcid=1&mkrid=707-53477-19255-0&campid=5338123456&toolid=10001&mkevt=1";
    expect(affiliateLinkFor({ marketplace: "ebay.de", externalId: "204123456789", affiliateUrl: stored }, cfg).url).toBe(stored);
    const built = affiliateLinkFor({ marketplace: "ebay.com", externalId: "204123456789" }, cfg);
    expect(built.url).toBe("https://www.ebay.com/itm/204123456789?mkcid=1&mkrid=711-53200-19255-0&campid=5338123456&toolid=10001&mkevt=1");
    const none = affiliateLinkFor({ marketplace: "ebay.com", externalId: "204123456789" }, { ...cfg, ebayCampaignId: "" });
    expect(none).toMatchObject({ url: "https://www.ebay.com/itm/204123456789", tagged: false });
    expect(none.warning).toMatch(/eBay Partner Network/);
  });
  it("SKU: Amazon biçimi değişmedi", () => {
    expect(affiliateSkuFor({ marketplace: "amazon.co.uk", externalId: "B0C1234567" })).toBe("PA-B0C1234567-GB");
    expect(affiliateSkuFor({ marketplace: "etsy.com", externalId: "1234567890" })).toBe("PA-ETSY-1234567890");
    expect(affiliateSkuFor({ marketplace: "ebay.de", externalId: "204123456789" })).toBe("PA-EBAY-204123456789");
  });
});

describe("teklif listesi (_pa_offers)", () => {
  const amazon = offerMetaFor({ marketplace: "www.amazon.com", externalId: "B0C1234567" }, affiliateLinkFor({ marketplace: "amazon.com", externalId: "B0C1234567" }, cfg), "https://app.pivoxml.com/api/affiliate/click?t=a");
  const etsy = offerMetaFor({ marketplace: "etsy.com", externalId: "1234567890", unavailableSince: new Date() }, affiliateLinkFor({ marketplace: "etsy.com", externalId: "1234567890" }, cfg), null);
  it("ana teklif ilk, platform etiketi, tıklama yalnız https, mevcut değil işareti", () => {
    const list = buildOffersMeta(amazon, [etsy, { ...etsy }, { ...etsy, url: "http://insecure.example/x" }]);
    expect(list).toHaveLength(2);
    expect(list[0]).toEqual({ platform: "amazon", label: "Amazon", marketplace: "amazon.com", url: "https://www.amazon.com/dp/B0C1234567?tag=magazam-21", click: "https://app.pivoxml.com/api/affiliate/click?t=a" });
    expect(list[1]).toMatchObject({ platform: "etsy", label: "Etsy", unavailable: true });
    expect(list[1]).not.toHaveProperty("click");
  });
  it("en çok MAX_OFFERS", () => {
    const many: OfferMeta[] = Array.from({ length: 20 }, (_, i) => ({ ...etsy, url: `https://www.etsy.com/listing/${i}` }));
    expect(buildOffersMeta(amazon, many)).toHaveLength(MAX_OFFERS);
  });
  it("Woo gövdesinde _pa_offers + platforma göre SKU; external_url ana teklif", () => {
    const offers = buildOffersMeta(amazon, [etsy]);
    const b = buildAffiliateWooPayload({
      product: { title: "Cüzdan", externalId: "1234567890", marketplace: "etsy.com", images: [], videos: [], specs: [], scrapedAt: null, updatedAt: new Date() },
      affiliateUrl: etsy.url, country: "", sku: "PA-ETSY-1234567890", brandName: null, wooCategoryId: null, allowed: null, isUpdate: true,
      sendImages: false, pivoseoSkip: null, offers,
    });
    const meta = Object.fromEntries((b.meta_data as { key: string; value: string }[]).map((m) => [m.key, m.value]));
    expect(b.sku).toBe("PA-ETSY-1234567890");
    expect(b.external_url).toBe(etsy.url);
    expect(meta._pa_platform).toBe("etsy");
    expect(JSON.parse(meta._pa_offers)).toEqual(offers);
  });
});
