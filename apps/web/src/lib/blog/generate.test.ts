import { describe, it, expect } from "vitest";
import { normalizeBlogTitle } from "@velocity/db";
import { excerptFromHtml } from "./generate";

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
