import { describe, it, expect } from "vitest";
import { stripUnallowedLinks } from "./aiLinks";

describe("stripUnallowedLinks", () => {
  it("uydurma adresi kaldırır, metni korur", () => {
    const r = stripUnallowedLinks('<p>Uyumlu <a href="https://www.ornek-site.com/laminasyon-filmleri" target="_blank">laminasyon filmleri</a> ile.</p>', []);
    expect(r.html).toBe("<p>Uyumlu laminasyon filmleri ile.</p>");
    expect(r.removed).toBe(1);
  });
  it("izin verilen adresi korur (sondaki / ve büyük harf farkı önemsiz)", () => {
    const html = '<p><a href="https://faksfotokopi.com/?p=12" target="_blank">X</a> ve <a href="https://kotu.com">Y</a></p>';
    const r = stripUnallowedLinks(html, ["https://faksfotokopi.com/?p=12/"]);
    expect(r.html).toBe('<p><a href="https://faksfotokopi.com/?p=12" target="_blank">X</a> ve Y</p>');
    expect(r.removed).toBe(1);
  });
  it("bağlantısız metne dokunmaz", () => {
    expect(stripUnallowedLinks("<p>düz</p>", []).html).toBe("<p>düz</p>");
  });
});
