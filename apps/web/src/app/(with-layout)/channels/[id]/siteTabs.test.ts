import { describe, expect, it } from "vitest";
import { AFFILIATE_TABS, resolveSiteTab, siteTabKeys } from "./siteTabs";

const store = { type: "woocommerce", purpose: "store" };
const affiliate = { type: "woocommerce", purpose: "affiliate" };
const smart = { type: "smartstore", purpose: "store" };

describe("site detayı sol menü", () => {
  it("e-ticaret Woo sitesi eski yatay sekmelerin HEPSİNİ aynı anahtarlarla içerir", () => {
    expect(new Set(siteTabKeys(store))).toEqual(new Set([
      "products", "orders", "sync", "categories", "brands", "attributes", "pages", "blog",
      "reconcile", "orphans", "design", "apiload", "feeds", "settings", "permissions", "push",
    ]));
  });
  it("affiliate site yalnız kendi 7 bölümünü görür", () => {
    expect(siteTabKeys(affiliate)).toEqual(AFFILIATE_TABS);
    expect(siteTabKeys(affiliate)).toEqual(["categories", "pages", "blog", "design", "apiload", "settings", "permissions"]);
  });
  it("SmartStore: ürün/sipariş/senkron + ayarlar/izinler", () => {
    expect(siteTabKeys(smart)).toEqual(["products", "orders", "sync", "settings", "permissions"]);
  });
});

describe("?tab= çözümü (derin bağlantılar)", () => {
  it("geçerli anahtarlar korunur", () => {
    for (const t of ["orphans", "settings", "blog", "design", "feeds"]) expect(resolveSiteTab(t, store)).toBe(t);
    expect(resolveSiteTab("blog", affiliate)).toBe("blog");
  });
  it("bilinmeyen/kanalda olmayan → varsayılan", () => {
    expect(resolveSiteTab(null, store)).toBe("products");
    expect(resolveSiteTab("yok", store)).toBe("products");
    expect(resolveSiteTab("products", affiliate)).toBe("design");
    expect(resolveSiteTab("orphans", affiliate)).toBe("design");
    expect(resolveSiteTab("design", smart)).toBe("products");
  });
});
