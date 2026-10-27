import { describe, expect, it } from "vitest";
import { buildCategoryPaths, wooToRow, validGtin, type WooJson } from "./mapWoo";
import { buildPlatformFeed, payloadOf, ruleStats, ruleMatchList, type PlatformFeedSpec } from "./build";
import { sanitizeFilters, sanitizeRules, sanitizeSettings, filterReason, matches, roundPrice, type FeedFilters, type FeedRule, type FeedSettings } from "./platform";
import { xmlText, stripHtml } from "./xml";
import type { SiteFeedConfig } from "./types";

const cats = buildCategoryPaths([{ id: 1, name: "Tüketim", parent: 0 }, { id: 2, name: "Toner &amp; Kartuş", parent: 1 }]);
const cfg: SiteFeedConfig = { siteName: "Lider Kırtasiye", siteUrl: "https://lider.test/", pricesTaxInclusive: true, taxRates: { "": 20 }, siteFreeShippingMin: 0, currency: "TRY" };
const spec = (platform: "google" | "meta" | "akakce", o: { settings?: FeedSettings; filters?: FeedFilters; rules?: Partial<FeedRule>[] } = {}): PlatformFeedSpec =>
  ({ platform, settings: sanitizeSettings(o.settings), filters: sanitizeFilters(o.filters), rules: sanitizeRules(o.rules ?? []) });
const G = spec("google", { settings: { googleCategory: "356" } });
const A = spec("akakce", { settings: { shippingFreeMin: 2000, shippingCost: 115 } });
const simple: WooJson = {
  id: 61743, type: "simple", status: "publish", catalog_visibility: "visible", purchasable: true, sku: "11995", global_unique_id: "8680272119956",
  name: "HP 106A Muadil Toner", description: "<p>Açıklama &nbsp;<b>kalın</b> [shortcode x=1]</p>", permalink: "https://lider.test/urun/hp-106a/",
  images: [{ src: "https://lider.test/a.jpg" }, { src: "https://lider.test/b.jpg" }], regular_price: "390.52", sale_price: "350", on_sale: true,
  tax_class: "", stock_status: "instock", stock_quantity: 7, categories: [{ id: 2, name: "Toner &amp; Kartuş" }], brands: [{ name: "Printpen" }],
  meta_data: [{ key: "_vt_delivery_days", value: "3" }], date_modified_gmt: "2026-10-14T10:00:00",
};

describe("Woo → ayna satırı", () => {
  it("alanları eşler; açıklamadaki HTML/kısa kod temizlenir; kategori yolu kurulur", () => {
    const r = wooToRow(simple, cats);
    expect(r).toMatchObject({ kind: "simple", sku: "11995", gtin: "8680272119956", brand: "Printpen", image: "https://lider.test/a.jpg", gallery: ["https://lider.test/b.jpg"], regularPrice: 390.52, salePrice: 350, deliveryDays: 3, categoryPaths: ["Tüketim > Toner & Kartuş"] });
    expect(r.description).toBe("Açıklama kalın");
    expect(r.modifiedAt).toBe("2026-10-14T10:00:00.000Z");
  });
  it("GTIN yalnız 8/12/13/14 hane; marka niteliği/meta yedeği", () => {
    expect(validGtin("8680-27211995-6")).toBe("8680272119956");
    expect(validGtin("12345")).toBeNull();
    expect(wooToRow({ id: 1, attributes: [{ name: "Marka", options: ["Faber, X"] }] }, cats).brand).toBe("Faber");
    expect(wooToRow({ id: 1, meta_data: [{ key: "_vst_brand", value: "Kraf" }] }, cats).brand).toBe("Kraf");
  });
});

describe("feed üretimi (eklentiyle aynı kurallar)", () => {
  const row = wooToRow(simple, cats);
  it("g:id = SKU, KDV dahil fiyat, indirim, stok, marka, gtin", () => {
    expect(payloadOf(row, null, cfg)).toMatchObject({ id: "11995", regular: 390.52, sale: 350, availability: "in_stock", brand: "Printpen", gtin: "8680272119956", quantity: 7, deliveryDays: 3 });
    const x = buildPlatformFeed([row], cfg, G).xml;
    expect(x).toContain("<g:price>390.52 TRY</g:price>");
    expect(x).toContain("<g:sale_price>350.00 TRY</g:sale_price>");
    expect(x).toContain("<g:google_product_category>356</g:google_product_category>");
  });
  it("fiyatlar KDV hariç girilmişse vergi sınıfının oranı eklenir", () => {
    const x = buildPlatformFeed([row], { ...cfg, pricesTaxInclusive: false }, G).xml;
    expect(x).toContain("<g:price>468.62 TRY</g:price>");
    expect(x).toContain("<g:sale_price>420.00 TRY</g:sale_price>");
  });
  it("atlama nedenleri: fiyat yok, gizli, satın alınamaz, yayında değil; görselsiz Google'da atlanır", () => {
    expect(payloadOf({ ...row, regularPrice: null, salePrice: null }, null, cfg)).toBe("no_price");
    expect(payloadOf({ ...row, visible: false }, null, cfg)).toBe("hidden");
    expect(payloadOf({ ...row, purchasable: false }, null, cfg)).toBe("not_purchasable");
    expect(payloadOf({ ...row, status: "draft" }, null, cfg)).toBe("not_published");
    expect(buildPlatformFeed([{ ...row, image: null, gallery: [] }], cfg, G).skipped).toEqual({ no_image: 1 });
    // Akakçe'de "yalnız görseli olanlar" kapatılırsa görselsiz de girer.
    expect(buildPlatformFeed([{ ...row, image: null, gallery: [] }], cfg, spec("akakce", { filters: { requireImage: false } })).items).toBe(1);
  });
  it("varyasyonlar ayrı item + item_group_id; ana ürün çıkmaz; marka/görsel/kategori üst üründen; GTIN miras alınmaz", () => {
    const parent = wooToRow({ ...simple, id: 500, type: "variable", sku: "TS", global_unique_id: "8680272119956" }, cats);
    const v = wooToRow({ id: 501, parent_id: 500, status: "publish", purchasable: true, sku: "TS-K", image: null, regular_price: "100", stock_status: "outofstock", attributes: [{ name: "Renk", option: "Kırmızı" }] }, cats, "variation");
    const out = buildPlatformFeed([parent, v], cfg, G);
    expect(out.items).toBe(1);
    expect(out.xml).toContain("<g:id>TS-K</g:id>");
    expect(out.xml).toContain("<g:title>Printpen Muadil Toner HP 106A - Kırmızı</g:title>"); // Merchant: muadil başlık üretici markası + Muadil ile başlar
    expect(out.xml).toContain("<g:item_group_id>500</g:item_group_id>");
    expect(out.xml).toContain("<g:image_link>https://lider.test/a.jpg</g:image_link>");
    expect(out.xml).toContain("<g:availability>out_of_stock</g:availability>");
    expect(out.xml).not.toContain("<g:gtin>");
    expect(out.xml).toContain("<g:identifier_exists>no</g:identifier_exists>");
  });
  it("marka yoksa pivoxml kartı, o da yoksa ayar; site adı marka YAZILMAZ (Merchant)", () => {
    const r = { ...row, brand: null };
    expect(buildPlatformFeed([r], cfg, G, new Map([[61743, { brand: "PRINTPEN", gtin: null }]])).xml).toContain("<g:brand>PRINTPEN</g:brand>");
    expect(buildPlatformFeed([r], cfg, spec("google", { settings: { brandFallback: "Lider" } })).xml).toContain("<g:brand>Lider</g:brand>");
    expect(buildPlatformFeed([r], cfg, G).xml).not.toContain("<g:brand>");
  });
  it("ücretsiz kargo (pivoxml kartı): eşik altında bile Akakçe shipPrice 0, Google kargo 0; kart kapalıysa eşik kuralı", () => {
    const row = wooToRow(simple, cats);
    const free = new Map([[61743, { brand: null, gtin: null, freeShipping: true }]]);
    expect(buildPlatformFeed([row], cfg, A, free).xml).toContain("<shipPrice>0.00</shipPrice>");
    expect(buildPlatformFeed([row], cfg, spec("google", { settings: { shippingFreeMin: 2000, shippingCost: 115 } }), free).xml).toContain("<g:price>0.00 TRY</g:price>\n\t\t</g:shipping>");
    expect(buildPlatformFeed([row], cfg, A, new Map([[61743, { brand: null, gtin: null, freeShipping: false }]])).xml).toContain("<shipPrice>115.00</shipPrice>");
    // Feedde ücret yoksa sitenin kargo ücreti; ücretsiz kargolu üründe yine 0.
    const siteCost = { ...cfg, siteFreeShippingMin: 2000, siteShippingCost: 99.9 };
    expect(buildPlatformFeed([row], siteCost, spec("akakce")).xml).toContain("<shipPrice>99.90</shipPrice>");
    expect(buildPlatformFeed([row], siteCost, spec("akakce"), free).xml).toContain("<shipPrice>0.00</shipPrice>");
    expect(buildPlatformFeed([row], siteCost, A).xml).toContain("<shipPrice>115.00</shipPrice>");
    // Varyasyon üst ürünün bayrağını miras alır.
    expect(payloadOf({ ...row, wooId: 2, parentId: 61743, kind: "variation" }, row, cfg, free)).toMatchObject({ freeShipping: true });
  });
  it("Akakçe: eşik altı kargo ücreti, CDATA açıklama, kategori; XML kaçışlama", () => {
    const out = buildPlatformFeed([row], cfg, A).xml;
    expect(out).toContain("<shipPrice>115.00</shipPrice>");
    expect(out).toContain("<price>350.00</price>");
    expect(out).toContain("<productCategory>Toner &amp; Kartuş</productCategory>");
    expect(out).toContain("<description><![CDATA[Açıklama kalın]]></description>");
    expect(buildPlatformFeed([{ ...row, regularPrice: 2500, onSale: false }], cfg, A).xml).toContain("<shipPrice>0.00</shipPrice>");
    expect(buildPlatformFeed([row], cfg, G).xml).toContain("<g:product_type>Tüketim &gt; Toner &amp; Kartuş</g:product_type>");
    expect(xmlText("A & B <c> 'd' \u0001")).toBe("A &amp; B &lt;c&gt; &apos;d&apos; ");
    const amp = buildPlatformFeed([wooToRow({ ...simple, name: "Fine&amp;Brush", description: "" }, cats)], cfg, A).xml;
    expect(amp).toContain("<description><![CDATA[Fine&Brush]]></description>");
    expect(stripHtml("<style>x</style><p>a&nbsp;b</p>")).toBe("a b");
  });
});

describe("platform feed filtreleri", () => {
  const row = wooToRow(simple, cats); // stok 7, fiyat 350 (indirimli), marka Printpen, 2 görsel, GTIN var
  const run = (filters: FeedFilters, rows = [row]) => buildPlatformFeed(rows, cfg, spec("google", { filters }));
  it("stok: en az N (stoğu 5'in üstündekiler), yalnız stoktakiler", () => {
    expect(run({ minStock: 5 }).items).toBe(1);
    expect(run({ minStock: 8 }).skipped).toEqual({ f_stock: 1 });
    expect(run({ onlyInStock: true }, [{ ...row, stockStatus: "outofstock", stockQuantity: 0 }]).skipped).toEqual({ f_stock: 1 });
    expect(run({}, [{ ...row, stockStatus: "outofstock", stockQuantity: 0 }]).items).toBe(1); // varsayılan: stok dışı da gider (out_of_stock)
  });
  it("görsel sayısı, barkod, fiyat aralığı, indirim", () => {
    expect(run({ minImages: 3 }).skipped).toEqual({ f_images: 1 });
    expect(run({ requireGtin: true }, [{ ...row, gtin: null }]).skipped).toEqual({ f_gtin: 1 });
    expect(run({ priceMin: 360 }).skipped).toEqual({ f_price: 1 }); // indirimli fiyat 350
    expect(run({ priceMax: 400, onlyOnSale: true }).items).toBe(1);
  });
  it("kategori (üst kategori alt kategorileri kapsar), marka, SKU listeleri, kaynak", () => {
    expect(run({ categoriesInclude: ["Tüketim"] }).items).toBe(1);
    expect(run({ categoriesExclude: ["tüketim > toner & kartuş"] }).skipped).toEqual({ f_category: 1 });
    expect(run({ brandsInclude: ["printpen"] }).items).toBe(1);
    expect(run({ brandsExclude: ["Printpen"] }).skipped).toEqual({ f_brand_list: 1 });
    expect(run({ skuExclude: ["11995"] }).skipped).toEqual({ f_sku: 1 });
    expect(run({ source: "pivoxml" }).skipped).toEqual({ f_source: 1 });
    expect(buildPlatformFeed([row], cfg, spec("google", { filters: { source: "pivoxml" } }), new Map([[61743, { brand: null, gtin: null }]])).items).toBe(1);
  });
  it("özel koşullar: ve/veya, sayısal karşılaştırma, kategori çok-değerli", () => {
    expect(run({ conditions: [{ field: "title", operator: "contains", value: "toner" }, { field: "stock", operator: "gt", value: "5" }] }).items).toBe(1);
    expect(run({ conditions: [{ field: "title", operator: "contains", value: "kalem" }, { field: "stock", operator: "gt", value: "5" }] }).items).toBe(0);
    expect(run({ logic: "or", conditions: [{ field: "title", operator: "contains", value: "kalem" }, { field: "category", operator: "contains", value: "kartuş" }] }).items).toBe(1);
    expect(run({ conditions: [{ field: "discount_percent", operator: "gte", value: "10" }] }).items).toBe(1); // 390.52→350 ≈ %10.4
  });
});

describe("platform feed kuralları + ayarlar", () => {
  const row = wooToRow(simple, cats);
  const run = (rules: Partial<FeedRule>[], settings: FeedSettings = {}, platform: "google" | "akakce" = "google") => buildPlatformFeed([row], cfg, spec(platform, { rules, settings }));
  it("koşullu atla; pasif kural uygulanmaz; sıra önemli", () => {
    expect(run([{ name: "x", conditions: [{ field: "brand", operator: "eq", value: "printpen" }], action: { type: "skip" } }]).skipped).toEqual({ rule_skip: 1 });
    expect(run([{ name: "x", enabled: false, conditions: [], action: { type: "skip" } }]).items).toBe(1);
    const x = run([{ action: { type: "set_field", target: "title", value: "{marka} {ad}" } }, { action: { type: "suffix_title", value: "- {sku}" } }]).xml;
    expect(x).toContain("<g:title>Printpen HP 106A Muadil Toner - 11995</g:title>");
  });
  it("fiyat %/tutar, yuvarlama, genel % ayar", () => {
    // Google/Meta: feed fiyatı açılış sayfasıyla aynı kalır (Merchant) → fiyat kuralı/ayarı uygulanmaz.
    expect(run([{ action: { type: "price_percent", value: "10" } }]).xml).toContain("<g:price>390.52 TRY</g:price>");
    expect(run([], { priceAdjustPercent: 10, priceRounding: "integer" }).xml).toContain("<g:price>390.52 TRY</g:price>");
    // Diğer platformlarda (Akakçe) uygulanır.
    expect(run([{ action: { type: "price_percent", value: "10" } }], {}, "akakce").xml).toContain("<price>385.00</price>");
    expect(run([{ action: { type: "price_amount", value: "-50" } }], {}, "akakce").xml).toContain("<price>300.00</price>");
    expect(run([], { priceAdjustPercent: 10, priceRounding: "integer" }, "akakce").xml).toContain("<price>385.00</price>");
    expect(roundPrice(123.45, "x90")).toBe(123.9);
    expect(roundPrice(123.95, "x90")).toBe(124.9);
    expect(roundPrice(123.9, "x90")).toBe(123.9);
  });
  it("özel etiket, google kategorisi, kargo, stok sınırı, utm, ürün sınırı", () => {
    const x = run([{ action: { type: "set_field", target: "custom_label_0", value: "toner" } }, { action: { type: "set_field", target: "google_category", value: "5555" } }], { shippingCost: 49.9, shippingFreeMin: 1000, linkQuery: "utm_source=google" }).xml;
    expect(x).toContain("<g:custom_label_0>toner</g:custom_label_0>");
    expect(x).toContain("<g:google_product_category>5555</g:google_product_category>");
    expect(x).toContain("<g:price>49.90 TRY</g:price>\n\t\t</g:shipping>");
    expect(x).toContain("<g:link>https://lider.test/urun/hp-106a/?utm_source=google</g:link>");
    expect(run([{ action: { type: "cap_stock", value: "3" } }], {}, "akakce").xml).toContain("<quantity>3</quantity>");
    expect(buildPlatformFeed([row, { ...row, wooId: 2, sku: "2" }], cfg, spec("google", { settings: { maxItems: 1 } })).skipped).toEqual({ max_items: 1 });
  });
  it("önizleme kararları + geçersiz girdinin temizlenmesi", () => {
    const out = buildPlatformFeed([row, { ...row, wooId: 9, sku: "9", stockQuantity: 1 }], cfg, spec("google", { filters: { minStock: 5 } }), undefined, true);
    expect(out.decisions?.map((d) => [d.id, d.included, d.reason])).toEqual([["11995", true, undefined], ["9", false, "f_stock"]]);
    expect(sanitizeRules([{ action: { type: "hack" } }, { action: { type: "skip" }, conditions: [{ field: "x", operator: "eq", value: 1 }] }])).toEqual([{ id: "r0", name: "Kural 1", enabled: true, logic: "and", conditions: [], action: { type: "skip", value: "" } }]);
    expect(sanitizeFilters({ minStock: "5" as unknown as number }).minStock).toBe(5);
    expect(matches({ title: "a" } as never, [])).toBe(true);
    expect(filterReason({ imageCount: 0 } as never, {})).toBe("no_image");
  });
});

describe("pivoxml alanları: adet artışı + ağırlık + kural sayaçları", () => {
  const rows = [
    wooToRow({ ...simple, id: 1, sku: "A" }, cats),
    wooToRow({ ...simple, id: 2, sku: "B" }, cats),
    wooToRow({ ...simple, id: 3, sku: "C" }, cats), // pivoxml'de yok → adet/ağırlık boş
  ];
  const enrich = new Map([[1, { brand: null, gtin: null, orderStep: 10, weight: 0.5 }], [2, { brand: null, gtin: null, orderStep: 1, weight: 2.4 }]]);
  const skipStep = { id: "s", name: "x", conditions: [{ field: "order_step" as const, operator: "gt" as const, value: "1" }], action: { type: "skip" as const } };
  it("adet artışı 1'den fazla olan atlanır; pivoxml'de olmayan (boş) atlanmaz", () => {
    const out = buildPlatformFeed(rows, cfg, spec("akakce", { rules: [skipStep] }), enrich);
    expect(out.items).toBe(2);
    expect(out.skipReasons).toEqual({ A: "rule_skip" });
  });
  it("ağırlık koşulu ve paket fiyatı (fiyat × adet)", () => {
    expect(buildPlatformFeed(rows, cfg, spec("akakce", { rules: [{ conditions: [{ field: "weight", operator: "gt", value: "1" }], action: { type: "skip" } }] }), enrich).skipReasons).toEqual({ B: "rule_skip" });
    const x = buildPlatformFeed(rows.slice(0, 1), cfg, spec("akakce", { rules: [{ conditions: [{ field: "order_step", operator: "gt", value: "1" }], action: { type: "price_times_step" } }, { action: { type: "suffix_title", value: "({adet} Adet)" } }] }), enrich).xml;
    expect(x).toContain("<price>3500.00</price>");
    expect(x).toContain("HP 106A Muadil Toner (10 Adet)</name>");
  });
  it("Google: 10'lu satılan üründe (ayar açıksa) fiyat paket toplamı + g:multipack (kural varsa tekrar çarpılmaz)", () => {
    expect(buildPlatformFeed(rows.slice(0, 1), cfg, spec("google"), enrich).xml).not.toContain("<g:multipack>"); // varsayılan kapalı
    const x = buildPlatformFeed(rows.slice(0, 1), cfg, spec("google", { settings: { autoMultipack: true } }), enrich).xml;
    expect(x).toContain("<g:price>3905.20 TRY</g:price>");
    expect(x).toContain("<g:sale_price>3500.00 TRY</g:sale_price>");
    expect(x).toContain("<g:multipack>10</g:multipack>");
    const y = buildPlatformFeed(rows.slice(0, 1), cfg, spec("google", { rules: [{ action: { type: "price_times_step" } }] }), enrich).xml;
    expect(y).toContain("<g:price>3905.20 TRY</g:price>");
  });
  it("kural sayaçları: filtrelerden geçenler içinde uyan sayısı", () => {
    const st = ruleStats(rows, cfg, spec("akakce", { rules: [skipStep, { id: "w", conditions: [{ field: "weight", operator: "gte", value: "0.5" }], action: { type: "skip" } }] }), enrich);
    expect(st).toEqual({ eligible: 3, rules: [{ id: "s", matched: 1 }, { id: "w", matched: 2 }] });
  });
});

describe("kurala uyan / uymayan liste", () => {
  it("uyanlar ve uymayanlar ayrı listelenir; pivoxml alanları taşınır", () => {
    const rows = [wooToRow({ ...simple, id: 1, sku: "A" }, cats), wooToRow({ ...simple, id: 2, sku: "B" }, cats)];
    const enrich = new Map([[1, { brand: null, gtin: null, orderStep: 10, weight: 0.5 }]]);
    const sp = spec("akakce", { rules: [{ id: "s", conditions: [{ field: "order_step", operator: "gt", value: "1" }], action: { type: "skip" } }] });
    expect(ruleMatchList(rows, cfg, sp, "s", true, enrich).map((x) => [x.id, x.orderStep, x.source])).toEqual([["A", 10, "pivoxml"]]);
    expect(ruleMatchList(rows, cfg, sp, "s", false, enrich).map((x) => [x.id, x.orderStep, x.source])).toEqual([["B", null, "site"]]);
    expect(ruleMatchList(rows, cfg, sp, "yok", true, enrich)).toEqual([]);
  });
});
