import { describe, expect, it } from "vitest";
import { carouselShortcodeFrom, carouselWidget } from "./elementor";

describe("ana sayfa ürün vitrini kaynak eşlemesi", () => {
  it("En Beğenilenler ve kategori vitrini çok satanlara düşmez", () => {
    expect(carouselShortcodeFrom({ heading: "En Beğenilenler", shortcode: '[top_rated_products limit="8" columns="4"]' })).toContain('source="top_rated"');
    const cat = carouselShortcodeFrom({ heading: "Toner", shortcode: '[product_category category="lazer-toner" limit="10"]' });
    expect(cat).toContain('source="category"');
    expect(cat).toContain('category="lazer-toner"');
    expect(cat).toContain('limit="10"');
  });
  it("diğer kaynaklar ve varsayılan", () => {
    expect(carouselShortcodeFrom({ heading: "Yeni", shortcode: '[recent_products limit="8"]' })).toContain('source="recent"');
    expect(carouselShortcodeFrom({ heading: "İndirim", shortcode: "[sale_products]" })).toContain('source="sale"');
    expect(carouselShortcodeFrom({ heading: "X", shortcode: "" })).toContain('source="best_selling"');
  });
});

describe("carouselWidget (native Ürün Vitrini)", () => {
  it("shortcode ile aynı kaynak/limit/kategori/id'leri widget ayarlarına taşır", () => {
    const w = carouselWidget({ heading: "Toner", shortcode: '[product_category category="lazer-toner" limit="10"]' });
    expect(w.widgetType).toBe("velocity-products");
    expect(w.settings).toMatchObject({ title: "Toner", source: "category", category: "lazer-toner", limit: 10, layout: "carousel", columns: 6, columns_tablet: 3, columns_mobile: 2 });
    const ids = carouselWidget({ heading: "Seçtiklerimiz", shortcode: "", productIds: ["12", "44"] });
    expect(ids.settings).toMatchObject({ source: "ids", ids: "12,44" });
    expect(carouselWidget({ heading: 'A "B" [C]', shortcode: "" }).settings.title).toBe("A B C");
  });
});
