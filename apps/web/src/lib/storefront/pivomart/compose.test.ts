import { describe, expect, it } from "vitest";
import { composePackage, type ComposeCtx } from "./compose";
import { parsePlan, presetPlan } from "./plan";
import { CATALOG, DIGEST } from "./fixtures";

const raw = JSON.stringify({
  preset: "market", storeName: "Fidan Evi", tagline: "Bahçeniz için", colors: { primary: "#2e7d32", secondary: "#ea580c", text: "#222222" },
  header: "compact", card: "classic", archive: "top", footer: "columns", announcement: "{ucretsiz_kargo_esigi} üzeri kargo bedava", footerAbout: "Fidan uzmanı",
  lists: [{ slug: "yeni-urunler", title: "Yeni Ürünler", type: "new", text: "Yeni gelenler" }],
  sections: [
    { id: "hero", items: [{ id: "h1", c: "promo-banner", v: "hero", p: { title: "Ağaçlar", source: { type: "category", term: "C1", limit: 3 }, link: { ref: "C1", label: "Ağaçlar" } }, imagePrompt: "trees" }] },
    { id: "slider", items: [{ id: "sl", c: "hero-slider", v: "full", p: { slides: [{ title: "Bahar", link: { list: "yeni-urunler" }, imagePrompt: "spring" }, { title: "Yaz" }] } }] },
    { id: "vitrin", items: [{ id: "s1", c: "product-showcase", v: "carousel", p: { title: "Seçtiklerimiz", source: { type: "ids", ids: ["P1", "P3"] } } }] },
    { id: "marka", items: [{ id: "m", c: "promo-banner", v: "card", p: { title: "Beta", source: { type: "brand", term: "B2" } } }] },
    { id: "kapali", enabled: false, items: [{ id: "x", c: "brand-strip", v: "names", p: { title: "Markalar" } }] },
  ],
  faq: [{ q: "Kargo?", a: "<p>{kargo_ucreti}</p>" }],
});
const { plan } = parsePlan(raw, CATALOG, DIGEST, { niche: "fidan", handlingDays: 2 });
const ctx: ComposeCtx = {
  digest: DIGEST, catalog: CATALOG, catSlug: { C1: "agaclar", C2: "tohumlar" }, brandSlug: { B1: "acme" },
  images: { "hero/h1": "https://img.test/h1.jpg", "slider/sl/0": "https://img.test/s0.jpg", logo: "https://img.test/logo.png", "yok/yok": "https://img.test/x.jpg" },
  facts: { hazirlikGunu: 2, iadeSuresi: 14, iadeKargo: "Satıcı", kesimSaati: "25:00", whatsapp: "+90 555 111 22 33" },
  social: [{ icon: "brand-instagram", url: "https://instagram.com/fidan" }],
  pages: [{ slug: "iletisim", title: "İletişim" }, { slug: "yardim", title: "Yardım" }, { slug: "siparis-takip", title: "Sipariş Takip" }, { slug: "gizlilik-politikasi", title: "Gizlilik", legal: true }],
  maintenance: true,
};
const { pkg, missing } = composePackage(plan, ctx);

describe("composePackage", () => {
  it("ayarlar: renk, varyant, liste, mağaza kuralları, sosyal, logo, bakım", () => {
    expect(pkg.settings).toMatchObject({
      "tokens.primary": "#2e7d32", "header.variant": "compact", "card.variant": "classic", "archive.variant": "top",
      "announcement.props.text": "{ucretsiz_kargo_esigi} üzeri kargo bedava", "footer.props.about": "Fidan uzmanı",
      "archive.lists": [{ slug: "yeni-urunler", title: "Yeni Ürünler", type: "new", text: "Yeni gelenler" }],
      "facts.hazirlik_gunu": "2", "facts.iade_suresi": 14, "facts.iade_kargo": "Satıcı", "facts.whatsapp": "905551112233",
      "brand.logo": "@img:logo", "maintenance.enabled": true,
    });
    expect(pkg.settings["facts.kesim_saati"]).toBeUndefined();
    expect(pkg.settings["footer.props.social"]).toEqual([{ icon: "brand-instagram", url: { url: "https://instagram.com/fidan", label: "", new_tab: true } }]);
  });
  it("anasayfa: başvurular çevrilir, kapalı bölüm çıkar, görseller bağlanır", () => {
    const home = pkg.layouts.home;
    expect(home.sections.map((s) => s.id)).toEqual(["hero", "slider", "vitrin", "marka"]);
    expect(home.sections[0].items[0].p).toEqual({ title: "Ağaçlar", source: { type: "category", term: "@cat:agaclar", limit: 3 }, link: { url: "@catlink:agaclar", label: "Ağaçlar", new_tab: false }, image: "@img:hero-h1" });
    expect(home.sections[1].items[0].p).toEqual({ slides: [{ title: "Bahar", link: { url: "@listlink:yeni-urunler", label: "", new_tab: false }, image: "@img:slider-sl-0" }, { title: "Yaz" }] });
    expect(home.sections[2].items[0].p?.source).toEqual({ type: "ids", ids: ["@sku:SKU-a1", "@sku:SKU-a2"], limit: 10 });
    expect(home.sections[3].items[0].p?.source).toEqual({ type: "best_selling", limit: 10 });
    expect(missing).toEqual(["B2"]);
  });
  it("yalnız kullanılan görseller + logo pakette", () => {
    expect(pkg.images).toEqual({ "hero-h1": "https://img.test/h1.jpg", "slider-sl-0": "https://img.test/s0.jpg", logo: "https://img.test/logo.png" });
  });
  it("iç sayfa düzenleri yalnız oluşan sayfalara; footer şablondan", () => {
    expect(Object.keys(pkg.layouts).sort()).toEqual(["footer", "home", "page:@iletisim", "page:@siparis-takip", "page:@yardim"]);
    expect(pkg.layouts["page:@yardim"].sections[0].items[0].p).toMatchObject({ items: [{ q: "Kargo?", a: "<p>{kargo_ucreti}</p>" }] });
  });
  it("menüler: kategori ağacı + liste + üst şerit + yasal", () => {
    const main = pkg.menus.find((m) => m.location === "main")!;
    expect(main.items.map((i) => i.title)).toEqual(["Ağaçlar", "Tohumlar", "Yeni Ürünler"]);
    expect(main.items[0]).toEqual({ title: "Ağaçlar", cat: "agaclar" });
    expect(pkg.menus.find((m) => m.location === "topbar")!.items.map((i) => i.page)).toEqual(["siparis-takip", "yardim", "iletisim"]);
    expect(pkg.menus.find((m) => m.location === "legal")!.items).toEqual([{ title: "Gizlilik", page: "gizlilik-politikasi" }]);
    expect(pkg.site).toEqual({ name: "Fidan Evi", tagline: "Bahçeniz için" });
  });
  it("blog sayfası kurulduysa üst şeritte Blog bağlantısı", () => {
    const withBlog = composePackage(plan, { ...ctx, pages: [...ctx.pages, { slug: "blog", title: "Blog" }] }).pkg;
    expect(withBlog.menus.find((m) => m.location === "topbar")!.items.map((i) => i.page)).toEqual(["siparis-takip", "blog", "yardim", "iletisim"]);
  });
});

describe("Hızlı Demo (şablon planı)", () => {
  it("şablon anasayfası ve yer tutucuları korunur", () => {
    const cat = { ...CATALOG, presets: [{ ...CATALOG.presets[0], settings: { tokens: { primary: "#16a34a" }, header: { variant: "two-row" }, archive: { lists: [{ slug: "cok-satanlar", title: "Çok Satanlar", type: "best" }] } },
      layouts: { home: { schema: 1, sections: [{ id: "best", items: [{ id: "b", c: "product-showcase", v: "carousel", p: { title: "Çok satanlar", source: { type: "category", term: "@cat1", limit: 8 } } }] }] } } }] };
    const plan = presetPlan(cat, "market", "Demo Mağaza");
    expect(plan).toMatchObject({ preset: "market", storeName: "Demo Mağaza", header: "two-row", colors: { primary: "#16a34a" }, lists: [{ slug: "cok-satanlar", type: "best" }] });
    const { pkg, missing } = composePackage(plan, { ...ctx, catalog: cat, images: {} });
    expect(pkg.layouts.home.sections[0].items[0].p?.source).toEqual({ type: "category", term: "@cat1", limit: 8 });
    expect(missing).toEqual([]);
  });
});
