import { describe, expect, it } from "vitest";
import { carouselShortcodeFrom } from "./elementor";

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
