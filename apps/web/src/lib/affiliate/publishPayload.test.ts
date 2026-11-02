import { describe, it, expect } from "vitest";
import { buildAffiliateWooPayload, affiliateSku, imagesHash, type PayloadInput } from "./publishPayload";
import { amazonCountryCode } from "./amazon";

const base: PayloadInput = {
  product: {
    title: "Philips Café Gaia", externalId: "B000ALVUM6", marketplace: "amazon.de",
    images: ["https://m.media-amazon.com/a.jpg", "https://m.media-amazon.com/b.jpg"],
    videos: [{ url: "https://x/v.mp4" }], specs: [{ name: "Farbe", value: "Schwarz" }],
    scrapedAt: new Date("2026-11-03T10:00:00Z"), updatedAt: new Date("2026-11-03T11:00:00Z"),
  },
  affiliateUrl: "https://www.amazon.de/dp/B000ALVUM6?tag=magazam-21",
  country: "DE", brandName: "Philips", wooCategoryId: 42, allowed: null, isUpdate: false, sendImages: true, pivoseoSkip: null,
};
const metaOf = (b: Record<string, unknown>) => Object.fromEntries((b.meta_data as { key: string; value: string }[]).map((m) => [m.key, m.value]));

describe("buildAffiliateWooPayload", () => {
  it("oluşturma: harici ürün, fiyatsız, açıklamasız, görselli, metalar", () => {
    const b = buildAffiliateWooPayload(base);
    expect(b).toMatchObject({
      type: "external", status: "publish", external_url: base.affiliateUrl, regular_price: "", sale_price: "",
      sku: "PA-B000ALVUM6-DE", name: "Philips Café Gaia", description: "", short_description: "", categories: [{ id: 42 }],
    });
    expect(b.images).toEqual([{ src: "https://m.media-amazon.com/a.jpg", alt: "Philips Café Gaia" }, { src: "https://m.media-amazon.com/b.jpg", alt: "" }]);
    expect(metaOf(b)).toEqual({
      _pa_asin: "B000ALVUM6", _pa_marketplace: "amazon.de", _pa_specs: JSON.stringify([{ name: "Farbe", value: "Schwarz" }]),
      _pa_videos: JSON.stringify([{ url: "https://x/v.mp4" }]), _pa_updated: "2026-11-03T10:00:00.000Z", _vst_brand: "Philips",
    });
  });
  it("güncelleme: açıklamaya dokunmaz; görsel yalnız değiştiyse", () => {
    const b = buildAffiliateWooPayload({ ...base, isUpdate: true, sendImages: false });
    expect(b).not.toHaveProperty("description");
    expect(b).not.toHaveProperty("images");
    expect(b.name).toBe("Philips Café Gaia");
  });
  it("PivoSEO kısıtı yalnız güncellemede: izinsiz ad/görsel/kategori/marka yazılmaz, link yine gider", () => {
    const b = buildAffiliateWooPayload({ ...base, isUpdate: true, allowed: ["price", "stock"], pivoseoSkip: "" });
    expect(b).not.toHaveProperty("name");
    expect(b).not.toHaveProperty("images");
    expect(b).not.toHaveProperty("categories");
    expect(metaOf(b)._vst_brand).toBeUndefined();
    expect(metaOf(b)._pivoseo_skip).toBe("");
    expect(b.external_url).toBe(base.affiliateUrl);
    expect(buildAffiliateWooPayload({ ...base, allowed: ["price"] }).name).toBe("Philips Café Gaia");
  });
  it("yardımcılar", () => {
    expect(affiliateSku("B0C1234567", "us")).toBe("PA-B0C1234567-US");
    expect(imagesHash(["a", "b"])).toBe(imagesHash(["a", "b"]));
    expect(imagesHash(["a", "b"])).not.toBe(imagesHash(["b", "a"]));
    expect(amazonCountryCode("amazon.co.uk")).toBe("GB");
    expect(amazonCountryCode("amazon.com")).toBe("US");
    expect(amazonCountryCode("amazon.com.mx")).toBe("MX");
  });
});
