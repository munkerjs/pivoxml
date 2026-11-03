import { describe, it, expect } from "vitest";
import { buildAffiliateWooPayload, affiliateSku, affiliatePlatformKey, imagesHash, mergeAffiliateVideos, ownVideoEntry, type PayloadInput } from "./publishPayload";
import { amazonCountryCode } from "./amazon";

const base: PayloadInput = {
  product: {
    title: "Philips Café Gaia", externalId: "B000ALVUM6", marketplace: "amazon.de",
    images: ["https://m.media-amazon.com/a.jpg", "https://m.media-amazon.com/b.jpg"],
    videos: [{ url: "https://x/v.mp4" }], specs: [{ name: "Farbe", value: "Schwarz" }],
    scrapedAt: new Date("2026-11-03T12:00:00Z"), updatedAt: new Date("2026-11-03T11:00:00Z"), dataUpdatedAt: new Date("2026-11-03T10:00:00Z"),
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
      _pa_asin: "B000ALVUM6", _pa_marketplace: "amazon.de", _pa_platform: "amazon", _pa_specs: JSON.stringify([{ name: "Farbe", value: "Schwarz" }]),
      _pa_videos: JSON.stringify([{ url: "https://x/v.mp4" }]), _pa_updated: "2026-11-03T10:00:00.000Z", _pa_unavailable: "", _vst_brand: "Philips",
    });
    expect(metaOf(buildAffiliateWooPayload({ ...base, product: { ...base.product, unavailableSince: new Date() } }))._pa_unavailable).toBe("1");
  });
  it("veri tazelenmediyse son güncelleme boş", () => {
    expect(metaOf(buildAffiliateWooPayload({ ...base, product: { ...base.product, dataUpdatedAt: null } }))._pa_updated).toBe("");
  });
  it("güncelleme: açıklamaya dokunmaz; görsel yalnız değiştiyse", () => {
    const b = buildAffiliateWooPayload({ ...base, isUpdate: true, sendImages: false });
    expect(b).not.toHaveProperty("description");
    expect(b).not.toHaveProperty("images");
    expect(b).not.toHaveProperty("status");
    expect(b.name).toBe("Philips Café Gaia");
    expect(buildAffiliateWooPayload({ ...base, isUpdate: true, sendImages: false, forcePublish: true }).status).toBe("publish");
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
  it("AI içerik: ad, açıklama, kısa açıklama, içerik metaları, SEO metaları; PivoSEO izinsizse yazılmaz", () => {
    const content = { name: "Philips Café Gaia 1,3 L", seoTitle: "Café Gaia incelemesi", metaDescription: "Sade filtre kahve makinesi.", verdict: "İyi seçim.",
      bestFor: ["Ofis"], highlights: [{ title: "Lezzet", tone: "positive" as const, text: "Aromalı." }], pros: ["Hızlı"], cons: ["Zamanlayıcı yok"],
      reviewHtml: "<h2>Genel</h2><p>Metin</p>", faq: [{ q: "S?", a: "C." }] };
    const b = buildAffiliateWooPayload({ ...base, content, seoPlugin: "pivomart" });
    expect(b).toMatchObject({ name: "Philips Café Gaia 1,3 L", description: "<h2>Genel</h2><p>Metin</p>", short_description: "İyi seçim." });
    const m = metaOf(b);
    expect(m._pa_verdict).toBe("İyi seçim.");
    expect(JSON.parse(m._pa_highlights)).toEqual(content.highlights);
    expect(m._pm_seo_title).toBe("Café Gaia incelemesi");
    expect(m._pm_seo_desc).toBe("Sade filtre kahve makinesi.");
    const r = buildAffiliateWooPayload({ ...base, content, seoPlugin: "pivomart", isUpdate: true, allowed: ["price"] });
    expect(r).not.toHaveProperty("description");
    expect(metaOf(r)._pa_verdict).toBeUndefined();
    expect(metaOf(r)._pm_seo_title).toBeUndefined();
    expect(metaOf(buildAffiliateWooPayload({ ...base, content, seoPlugin: "none" }))._pm_seo_title).toBeUndefined();
  });
  it("yardımcılar", () => {
    expect(affiliateSku("B0C1234567", "us")).toBe("PA-B0C1234567-US");
    expect(imagesHash(["a", "b"])).toBe(imagesHash(["a", "b"]));
    expect(imagesHash(["a", "b"])).not.toBe(imagesHash(["b", "a"]));
    expect(amazonCountryCode("amazon.co.uk")).toBe("GB");
    expect(amazonCountryCode("amazon.com")).toBe("US");
    expect(amazonCountryCode("amazon.com.mx")).toBe("MX");
    expect(affiliatePlatformKey("amazon.com.tr")).toBe("amazon");
    expect(affiliatePlatformKey("www.etsy.com")).toBe("etsy");
    expect(affiliatePlatformKey("ebay.co.uk")).toBe("ebay");
    expect(affiliatePlatformKey("ornek-magaza.com")).toBe("");
  });
});

describe("PivoXML videoları (0194)", () => {
  const file = { kind: "file" as const, url: "/uploads/videos/v-0123456789abcdef0123456789abcdef.mp4", name: "x.mp4", size: 10, mime: "video/mp4", title: "Tanıtım", poster: "/uploads/videos/p-0123456789abcdef0123456789abcdef.jpg" };
  it("dosya: sitedeki adres hazırsa o; değilse uygulamanın https adresi; kapak uygulamadan", () => {
    expect(ownVideoEntry(file, { siteUrl: "https://site.com/wp-content/uploads/v.mp4", appBase: "https://app.pivoxml.com" })).toEqual({
      url: "https://site.com/wp-content/uploads/v.mp4", thumb: "https://app.pivoxml.com/uploads/videos/p-0123456789abcdef0123456789abcdef.jpg", title: "Tanıtım",
    });
    expect(ownVideoEntry(file, { appBase: "https://app.pivoxml.com/" })?.url).toBe("https://app.pivoxml.com/uploads/videos/v-0123456789abcdef0123456789abcdef.mp4");
  });
  it("https adres kurulamazsa null; YouTube izleme adresi", () => {
    expect(ownVideoEntry(file, { appBase: null })).toBeNull();
    expect(ownVideoEntry(file, { appBase: "http://localhost:3100" })).toBeNull();
    expect(ownVideoEntry({ kind: "youtube", id: "dQw4w9WgXcQ" }, { appBase: null })).toEqual({ url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" });
    expect(ownVideoEntry({ kind: "youtube", id: "kötü" }, { appBase: null })).toBeNull();
  });
  it("_pa_videos: önce PivoXML videoları, sonra platformunkiler, tekrar yok", () => {
    const own = [{ url: "https://app/v.mp4", title: "AI" }, { url: "https://x/v.mp4" }];
    expect(mergeAffiliateVideos(own, [{ url: "https://x/v.mp4" }, { url: "https://y/w.m3u8" }])).toEqual([{ url: "https://app/v.mp4", title: "AI" }, { url: "https://x/v.mp4" }, { url: "https://y/w.m3u8" }]);
    const b = buildAffiliateWooPayload({ ...base, ownVideos: [{ url: "https://app/v.mp4", title: "AI" }] });
    expect(JSON.parse(metaOf(b)._pa_videos)).toEqual([{ url: "https://app/v.mp4", title: "AI" }, { url: "https://x/v.mp4" }]);
    // ownVideos verilmezse eski davranış (yalnız platform videoları).
    expect(metaOf(buildAffiliateWooPayload(base))._pa_videos).toBe(JSON.stringify([{ url: "https://x/v.mp4" }]));
  });
});
