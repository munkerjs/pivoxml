import { describe, expect, it } from "vitest";
import { buildBlogBrief } from "./blogBrief";

describe("blog ön dolgusu", () => {
  it("gerçek aramalardan konu/odak kelime/sorular", () => {
    const b = buildBlogBrief({
      name: "Kırmızı Kalem", path: "/urun/kırmızı-kalem", storeUrl: "https://ornek.com/", siteName: "Ornek",
      queries: [
        { query: "kalem", impressions: 300, position: 8 },
        { query: "kırmızı kalem nasıl seçilir", impressions: 120, position: 14 },
        { query: "ornek", impressions: 500, position: 1 },
        { query: "12", impressions: 50, position: 30 },
      ],
    });
    expect(b.focusKeyword).toBe("kalem");
    expect(b.keywords).toEqual(["kalem", "kırmızı kalem nasıl seçilir"]);
    expect(b.questions).toEqual(["kırmızı kalem nasıl seçilir"]);
    expect(b.productUrl).toBe("https://ornek.com/urun/k%C4%B1rm%C4%B1z%C4%B1-kalem/");
    expect(b.topic).toContain("kalem");
  });
  it("araması olmayan ürün için genel rehber konusu", () => {
    const b = buildBlogBrief({ name: "Silgi", path: "/urun/silgi", storeUrl: "https://ornek.com", queries: [] });
    expect(b.focusKeyword).toBe("");
    expect(b.topic).toContain("Silgi");
  });
});
