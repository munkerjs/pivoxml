import { describe, it, expect } from "vitest";
import { normalizeBlogTitle } from "@velocity/db";
import { excerptFromHtml, slugify, insertImagesIntoContent } from "./generate";

describe("normalizeBlogTitle (dedup)", () => {
  it("küçük harf + noktalama/boşluk normalize eder", () => {
    expect(normalizeBlogTitle("  Pencere   Kenarı:  Nasıl?  ")).toBe("pencere kenarı nasıl");
  });
  it("yalnız noktalama farkı olan başlıkları eşitler", () => {
    expect(normalizeBlogTitle("Silikon Nasıl Uygulanır!")).toBe(normalizeBlogTitle("silikon nasıl uygulanır"));
  });
  it("gerçekten farklı başlıkları ayırır", () => {
    expect(normalizeBlogTitle("Kışın Yalıtım")).not.toBe(normalizeBlogTitle("Yazın Yalıtım"));
  });
});

describe("excerptFromHtml", () => {
  it("HTML etiketlerini atar ve kısaltır", () => {
    const html = "<h2>Başlık</h2><p>Bu bir <strong>test</strong> paragrafıdır.</p>";
    expect(excerptFromHtml(html, 100)).toBe("Başlık Bu bir test paragrafıdır.");
  });
  it("uzun metni kelime sınırında keser ve … ekler", () => {
    const out = excerptFromHtml("<p>" + "kelime ".repeat(60) + "</p>", 40);
    expect(out.endsWith("…")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(42);
  });
});

describe("slugify", () => {
  it("Türkçe karakterleri ve boşlukları slug'a çevirir", () => {
    expect(slugify("Kışın Pencere Yalıtımı!")).toBe("kisin-pencere-yalitimi");
  });
});

describe("insertImagesIntoContent", () => {
  it("görseli eşleşen başlığın hemen ardına ekler", () => {
    const html = "<h2>Giriş</h2><p>metin</p><h2>Uygulama</h2><p>metin2</p>";
    const out = insertImagesIntoContent(html, [{ heading: "Uygulama", url: "http://x/a.jpg", alt: "a" }]);
    expect(out).toContain('<h2>Uygulama</h2>\n<img src="http://x/a.jpg" alt="a" />');
  });
  it("başlık eşleşmezse veya null ise sona ekler", () => {
    const out = insertImagesIntoContent("<h2>Giriş</h2>", [{ heading: null, url: "http://x/b.jpg", alt: "b" }]);
    expect(out.endsWith('<img src="http://x/b.jpg" alt="b" />')).toBe(true);
  });
});
