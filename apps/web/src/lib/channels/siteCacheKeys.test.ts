import { describe, expect, it } from "vitest";
import {
  DEFAULT_ORDERS_QUERY, DEFAULT_PRODUCTS_QUERY, SITE_RESOURCE_TTL_MS, fnv1a, gridVariant, isSiteCacheFresh, relTimeTr,
  resourcesForWrite, siteCacheDataKey, siteCacheGenKey, siteCacheMetaKey, siteResourcesFor, stableStringify,
} from "./siteCacheKeys";

describe("siteCacheKeys — anahtarlar", () => {
  it("tenant + kanal + kaynak + nesil + varyant anahtara girer (kiracılar ayrışır)", () => {
    const a = siteCacheDataKey("t1", "c1", "products", 3, "abcd");
    const b = siteCacheDataKey("t2", "c1", "products", 3, "abcd");
    expect(a).toBe("site-cache:v1:t1:c1:products:g3:abcd");
    expect(a).not.toBe(b);
    expect(siteCacheDataKey("t1", "c1", "products", 4, "abcd")).not.toBe(a); // nesil değişince eski veri okunmaz
    expect(siteCacheGenKey("https://x.com", "categories")).toBe("site-cache-gen:v1:https://x.com:categories");
    expect(siteCacheMetaKey("t1", "c1")).toBe("site-cache-meta:v1:t1:c1");
  });

  it("stableStringify anahtar sırasından bağımsız, boş alanları atar", () => {
    expect(stableStringify({ b: 1, a: "x", c: "", d: undefined })).toBe(stableStringify({ a: "x", b: 1 }));
    expect(stableStringify([{ y: 2, x: 1 }])).toBe('[{"x":1,"y":2}]');
  });

  it("fnv1a kararlı 8 haneli hex", () => {
    expect(fnv1a("abc")).toMatch(/^[0-9a-f]{8}$/);
    expect(fnv1a("abc")).toBe(fnv1a("abc"));
    expect(fnv1a("abc")).not.toBe(fnv1a("abd"));
  });
});

describe("gridVariant", () => {
  it("boş filtreler ve boş arama varsayılan görünümle aynı varyantı verir", () => {
    const grid = gridVariant({ pageIndex: 0, pageSize: 10, search: "", sort: undefined }, { sku: "", status: "", stockStatus: "", minPrice: "", maxPrice: "" });
    expect(grid).toBe(gridVariant(DEFAULT_PRODUCTS_QUERY, {}));
    const orders = gridVariant({ pageIndex: 0, pageSize: 10, search: undefined, sort: { id: "date", desc: true } }, { status: "", from: "", to: "" });
    expect(orders).toBe(gridVariant(DEFAULT_ORDERS_QUERY, {}));
  });
  it("sayfa / arama / sıralama / filtre farklıysa varyant farklı", () => {
    const base = gridVariant({ pageIndex: 0, pageSize: 10 });
    expect(gridVariant({ pageIndex: 1, pageSize: 10 })).not.toBe(base);
    expect(gridVariant({ pageIndex: 0, pageSize: 25 })).not.toBe(base);
    expect(gridVariant({ pageIndex: 0, pageSize: 10, search: "kalem" })).not.toBe(base);
    expect(gridVariant({ pageIndex: 0, pageSize: 10, sort: { id: "price", desc: false } })).not.toBe(gridVariant({ pageIndex: 0, pageSize: 10, sort: { id: "price", desc: true } }));
    expect(gridVariant({ pageIndex: 0, pageSize: 10 }, { status: "draft" })).not.toBe(base);
  });
  it("arama baştaki/sondaki boşluktan etkilenmez; filtre sırası önemsiz", () => {
    expect(gridVariant({ pageIndex: 0, pageSize: 10, search: " kalem " })).toBe(gridVariant({ pageIndex: 0, pageSize: 10, search: "kalem" }));
    expect(gridVariant({ pageIndex: 0, pageSize: 10 }, { a: "1", b: "2" })).toBe(gridVariant({ pageIndex: 0, pageSize: 10 }, { b: "2", a: "1" }));
  });
});

describe("resourcesForWrite — yazma sonrası geçersiz kılma", () => {
  it("okumalar hiçbir şeyi geçersiz kılmaz", () => {
    expect(resourcesForWrite("wc", "/products/categories", "GET")).toEqual([]);
    expect(resourcesForWrite("wp", "/pages", "HEAD")).toEqual([]);
  });
  it("Woo ürün yazmaları → ürünler; taksonomi yazmaları → kendi listesi", () => {
    expect(resourcesForWrite("wc", "/products/123", "PUT")).toEqual(["products"]);
    expect(resourcesForWrite("wc", "/products/batch", "POST")).toEqual(["products"]);
    expect(resourcesForWrite("wc", "/products", "POST")).toEqual(["products"]);
    expect(resourcesForWrite("wc", "/products/12/variations/5", "PUT")).toEqual(["products"]);
    expect(resourcesForWrite("wc", "/products/categories", "POST")).toEqual(["categories"]);
    expect(resourcesForWrite("wc", "/products/categories/9?force=true", "DELETE")).toEqual(["categories"]);
    expect(resourcesForWrite("wc", "/products/brands/3", "PUT")).toEqual(["brands"]);
    expect(resourcesForWrite("wc", "/products/attributes/4/terms", "POST")).toEqual(["attributes"]);
    expect(resourcesForWrite("wc", "/products/tags", "POST")).toEqual([]);
  });
  it("sipariş yazmaları → siparişler", () => {
    expect(resourcesForWrite("wc", "/orders/55", "PUT")).toEqual(["orders"]);
    expect(resourcesForWrite("wc", "/orders/batch", "post")).toEqual(["orders"]);
  });
  it("WP sayfa/yazı/kategori yazmaları", () => {
    expect(resourcesForWrite("wp", "/pages/7", "POST")).toEqual(["pages"]);
    expect(resourcesForWrite("wp", "/posts", "POST")).toEqual(["posts"]);
    expect(resourcesForWrite("wp", "/posts/8?force=true", "DELETE")).toEqual(["posts"]);
    expect(resourcesForWrite("wp", "/categories", "POST")).toEqual(["postCategories"]);
    expect(resourcesForWrite("wp", "/media/3", "DELETE")).toEqual([]);
  });
  it("eklenti uçları: sayfa üreten Pivomart işlemleri → sayfalar; ayar/önbellek → hiçbiri", () => {
    expect(resourcesForWrite("vst", "/pivomart/migrate-pages", "POST")).toEqual(["pages"]);
    expect(resourcesForWrite("vst", "/pivomart/pages", "POST")).toEqual(["pages"]);
    expect(resourcesForWrite("vst", "/pivomart/restore", "POST")).toEqual(["pages"]);
    expect(resourcesForWrite("vst", "/pivomart/settings", "PUT")).toEqual([]);
    expect(resourcesForWrite("vst", "/pivomart/flush", "POST")).toEqual([]);
    expect(resourcesForWrite("vst", "/settings", "POST")).toEqual([]);
    expect(resourcesForWrite("vst", "/growth/posts", "POST")).toEqual(["posts", "pages"]);
  });
});

describe("siteResourcesFor", () => {
  it("e-ticaret Woo sitesi tüm listeleri, affiliate yalnız içerik/kategori, SmartStore ürün+sipariş", () => {
    expect(siteResourcesFor({ type: "woocommerce", purpose: "store" })).toEqual(["products", "orders", "categories", "brands", "attributes", "pages", "posts", "postCategories", "currency"]);
    expect(siteResourcesFor({ type: "woocommerce", purpose: "affiliate" })).toEqual(["categories", "pages", "posts", "postCategories"]);
    expect(siteResourcesFor({ type: "smartstore", purpose: "store" })).toEqual(["products", "orders"]);
  });
});

describe("tazelik ve göreli zaman", () => {
  it("TTL içinde taze, dışında bayat; hiç çekilmemiş bayat", () => {
    const now = 1_000_000_000_000;
    expect(isSiteCacheFresh("orders", now - SITE_RESOURCE_TTL_MS.orders + 1000, now)).toBe(true);
    expect(isSiteCacheFresh("orders", now - SITE_RESOURCE_TTL_MS.orders - 1, now)).toBe(false);
    expect(isSiteCacheFresh("categories", null, now)).toBe(false);
  });
  it("relTimeTr", () => {
    const now = 1_000_000_000_000;
    expect(relTimeTr(null, now)).toBe("hiç");
    expect(relTimeTr(now - 10_000, now)).toBe("az önce");
    expect(relTimeTr(now - 5 * 60_000, now)).toBe("5 dk önce");
    expect(relTimeTr(now - 3 * 3_600_000, now)).toBe("3 sa önce");
    expect(relTimeTr(now - 2 * 86_400_000, now)).toBe("2 gün önce");
  });
});
