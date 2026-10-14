import { describe, expect, it } from "vitest";
import { buildCategoryPaths, wooToRow, validGtin, type WooJson } from "./mapWoo";
import { buildFeeds, payloadOf } from "./build";
import { xmlText, stripHtml } from "./xml";
import type { SiteFeedConfig } from "./types";

const cats = buildCategoryPaths([{ id: 1, name: "Tüketim", parent: 0 }, { id: 2, name: "Toner &amp; Kartuş", parent: 1 }]);
const cfg: SiteFeedConfig = { siteName: "Lider Kırtasiye", siteUrl: "https://lider.test/", pricesTaxInclusive: true, taxRates: { "": 20 }, brandFallback: "", googleCategory: "356", akakceFreeMin: 2000, akakceFlatCost: 115, currency: "TRY" };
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
    const d = payloadOf(row, null, cfg);
    expect(d).toMatchObject({ id: "11995", price: "390.52", salePrice: "350.00", availability: "in_stock", brand: "Printpen", gtin: "8680272119956", quantity: 7, deliveryDays: 3 });
  });
  it("fiyatlar KDV hariç girilmişse vergi sınıfının oranı eklenir", () => {
    expect(payloadOf(row, null, { ...cfg, pricesTaxInclusive: false })).toMatchObject({ price: "468.62", salePrice: "420.00" });
  });
  it("atlama nedenleri: fiyat/görsel yok, gizli, satın alınamaz, yayında değil", () => {
    expect(payloadOf({ ...row, regularPrice: null, salePrice: null }, null, cfg)).toBe("no_price");
    expect(payloadOf({ ...row, image: null }, null, cfg)).toBe("no_image");
    expect(payloadOf({ ...row, visible: false }, null, cfg)).toBe("hidden");
    expect(payloadOf({ ...row, purchasable: false }, null, cfg)).toBe("not_purchasable");
    expect(payloadOf({ ...row, status: "draft" }, null, cfg)).toBe("not_published");
  });
  it("varyasyonlar ayrı item + item_group_id; ana ürün çıkmaz; marka/görsel/kategori üst üründen; GTIN miras alınmaz", () => {
    const parent = wooToRow({ ...simple, id: 500, type: "variable", sku: "TS", global_unique_id: "8680272119956" }, cats);
    const v = wooToRow({ id: 501, parent_id: 500, status: "publish", purchasable: true, sku: "TS-K", image: null, regular_price: "100", stock_status: "outofstock", attributes: [{ name: "Renk", option: "Kırmızı" }] }, cats, "variation");
    const out = buildFeeds([parent, v], cfg);
    expect(out.items).toBe(1);
    expect(out.google).toContain("<g:id>TS-K</g:id>");
    expect(out.google).toContain("<g:title>HP 106A Muadil Toner - Kırmızı</g:title>");
    expect(out.google).toContain("<g:item_group_id>500</g:item_group_id>");
    expect(out.google).toContain("<g:image_link>https://lider.test/a.jpg</g:image_link>");
    expect(out.google).toContain("<g:availability>out_of_stock</g:availability>");
    expect(out.google).not.toContain("<g:gtin>");
    expect(out.google).toContain("<g:identifier_exists>no</g:identifier_exists>");
  });
  it("marka yoksa pivoxml kartı, o da yoksa ayar, o da yoksa site adı", () => {
    const r = { ...row, brand: null };
    expect((payloadOf(r, null, cfg, new Map([[61743, { brand: "PRINTPEN", gtin: null }]])) as { brand: string }).brand).toBe("PRINTPEN");
    expect((payloadOf(r, null, { ...cfg, brandFallback: "Lider" }) as { brand: string }).brand).toBe("Lider");
    expect((payloadOf(r, null, cfg) as { brand: string }).brand).toBe("Lider Kırtasiye");
  });
  it("Akakçe: eşik altı kargo ücreti, CDATA açıklama, kategori; XML kaçışlama", () => {
    const out = buildFeeds([row], cfg);
    expect(out.akakce).toContain("<shipPrice>115.00</shipPrice>");
    expect(out.akakce).toContain("<productCategory>Toner &amp; Kartuş</productCategory>");
    expect(out.akakce).toContain("<description><![CDATA[Açıklama kalın]]></description>");
    expect(buildFeeds([{ ...row, regularPrice: 2500 }], cfg).akakce).toContain("<shipPrice>0.00</shipPrice>");
    expect(out.google).toContain("<g:product_type>Tüketim &gt; Toner &amp; Kartuş</g:product_type>");
    expect(xmlText("A & B <c> 'd' \u0001")).toBe("A &amp; B &lt;c&gt; &apos;d&apos; ");
    // Woo adı "&amp;" ile gelse de Akakçe CDATA'da düz "&" olur.
    const amp = buildFeeds([wooToRow({ ...simple, name: "Fine&amp;Brush", description: "" }, cats)], cfg).akakce;
    expect(amp).toContain("<description><![CDATA[Fine&Brush]]></description>");
    expect(stripHtml("<style>x</style><p>a&nbsp;b</p>")).toBe("a b");
  });
});
