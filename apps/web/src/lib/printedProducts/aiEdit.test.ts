import { describe, expect, it } from "vitest";
import { buildPrintedEditPrompt, normalizePrintedEdit } from "./ai";

describe("normalizePrintedEdit", () => {
  it("izinsiz etiketleri ve riskli ifadeleri atar", () => {
    const out = normalizePrintedEdit({ html: '<p style="x">Orijinal ürün, <a href="//x">tıkla</a> en ucuz!</p><script>a()</script>' }, "long");
    expect(out).toBe("<p> ürün, tıkla !</p>");
  });
  it("kısa açıklamada başlıkları paragrafa çevirir", () => {
    expect(normalizePrintedEdit({ html: "<h2>Başlık</h2><p>Metin</p>" }, "short")).toBe("<p>Başlık</p><p>Metin</p>");
  });
  it("bozuk yanıtta boş döner", () => {
    expect(normalizePrintedEdit(null, "long")).toBe("");
  });
  it("istem alanı ve talimatı içerir", () => {
    const p = buildPrintedEditPrompt({ field: "short", html: "<p>a</p>", instruction: "Kısalt", name: "Saksı" });
    expect(p).toContain("Kısa açıklama"); expect(p).toContain("TALİMAT: Kısalt"); expect(p).toContain("ÜRÜN ADI: Saksı");
  });
});
