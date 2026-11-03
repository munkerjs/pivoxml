import { describe, expect, it } from "vitest";
import { buildTermFillPrompt, clampWords, cleanTermDescription, normalizeTermFill, SEO_DESC_MAX, SEO_TITLE_MAX } from "./termFill";
import { aiFieldsFor, applyTermFill, fieldsToFill, filledFields, isBlankValue, SEO_FILL_FIELDS, type TermFillField } from "./termFillPlan";

const ALL: TermFillField[] = ["description", ...SEO_FILL_FIELDS];

describe("termFillPlan", () => {
  it("boş HTML boş sayılır", () => {
    expect(isBlankValue("<p></p>")).toBe(true);
    expect(isBlankValue("<p>&nbsp;</p>")).toBe(true);
    expect(isBlankValue(undefined)).toBe(true);
    expect(isBlankValue("<p>Kalem</p>")).toBe(false);
  });

  it("dolu alanları bulur", () => {
    expect(filledFields({ description: "<p></p>", seoTitle: "Kalemler", focus: " " }, ALL)).toEqual(["seoTitle"]);
  });

  it("üzerine yaz = penceredeki tüm alanlar; AI'dan OG istenmez", () => {
    const t = fieldsToFill({ seoTitle: "x" }, ALL, "overwrite");
    expect(t).toEqual(ALL);
    expect(aiFieldsFor(t)).toEqual(["description", "seoTitle", "seoDescription", "focus"]);
  });

  it("yalnız boşlar: dolu alan ve kaynağı dolu OG alanı doldurulmaz", () => {
    const t = fieldsToFill({ description: "<p>Var</p>", seoTitle: "Var", ogDescription: "Var" }, ALL, "empty");
    expect(t).toEqual(["seoDescription", "focus"]);
    expect(aiFieldsFor(t)).toEqual(["seoDescription", "focus"]);
  });

  it("SEO yoksa (yeni terim/eklenti yok) yalnız açıklama", () => {
    expect(aiFieldsFor(fieldsToFill({}, ["description"], "overwrite"))).toEqual(["description"]);
  });

  it("yanıtı hedeflere dağıtır; OG meta değerinden; boş yanıt mevcut değeri silmez", () => {
    const out = applyTermFill({ seoTitle: "Kalemler", seoDescription: "", focus: "kalem" }, ["seoTitle", "seoDescription", "focus", "ogTitle", "ogDescription"]);
    expect(out).toEqual({ seoTitle: "Kalemler", focus: "kalem", ogTitle: "Kalemler" });
  });

  it("hedef olmayan alan yanıtta olsa da yazılmaz", () => {
    expect(applyTermFill({ description: "<p>a</p>", seoTitle: "b" }, ["seoTitle"])).toEqual({ seoTitle: "b" });
  });
});

describe("termFill istemi", () => {
  it("yalnız istenen anahtarlar + Merchant kuralları", () => {
    const { system, user } = buildTermFillPrompt({ kind: "category", name: "Kalemler", fields: ["seoTitle", "focus"] });
    expect(system).toContain("YALNIZ JSON");
    expect(system).toContain('"seoTitle"');
    expect(system).toContain('"focus"');
    expect(system).not.toContain('"description"');
    expect(system).toContain("en ucuz");
    expect(system).not.toContain("MUADİL");
    expect(user).toContain("Kalemler");
  });

  it("muadil grupta OEM kuralı istemde", () => {
    const { system } = buildTermFillPrompt({ kind: "category", name: "HP Muadil Toner", parent: "Toner", fields: ["description"] });
    expect(system).toContain("MUADİL");
    expect(system).toContain("OEM");
  });

  it("marka sayfasında yetkili satıcı imasını yasaklar", () => {
    expect(buildTermFillPrompt({ kind: "brand", name: "Faber-Castell", fields: ["description"] }).system).toContain("yetkili satıcısı olduğunu ima etme");
  });
});

describe("termFill yanıt doğrulaması", () => {
  it("yalnız istenen alanlar, uzunluk sınırı, tırnak", () => {
    const longTitle = "Okul ve Ofis İçin Kaliteli Tükenmez Kalemler Jel Kalemler ve Kurşun Kalemler Seçkisi";
    const out = normalizeTermFill({ seoTitle: `"${longTitle}"`, seoDescription: "a ".repeat(200), focus: "Tükenmez Kalem.", description: "<p>x</p>" }, { kind: "category", name: "Kalemler", fields: ["seoTitle", "seoDescription", "focus"] });
    expect(out.description).toBeUndefined();
    expect(out.seoTitle!.length).toBeLessThanOrEqual(SEO_TITLE_MAX);
    expect(out.seoTitle!.startsWith('"')).toBe(false);
    expect(out.seoDescription!.length).toBeLessThanOrEqual(SEO_DESC_MAX);
    expect(out.focus).toBe("tükenmez kalem");
  });

  it("uydurma iddialar temizlenir", () => {
    const out = normalizeTermFill({ seoTitle: "En ucuz kalemler", seoDescription: "Koşulsuz iade ve 7/24 destek ile orijinal ürünler." }, { kind: "category", name: "Kalemler", fields: ["seoTitle", "seoDescription"] });
    expect(out.seoTitle!.toLocaleLowerCase("tr")).not.toContain("en ucuz");
    expect(out.seoDescription).not.toMatch(/koşulsuz|7\/24|orijinal/i);
  });

  it("muadil grupta meta başlık OEM markasıyla başlamaz", () => {
    const out = normalizeTermFill({ seoTitle: "HP 85A Muadil Toner Çeşitleri" }, { kind: "category", name: "HP Muadil Toner", fields: ["seoTitle"] });
    expect(out.seoTitle!.toLowerCase().startsWith("hp")).toBe(false);
    expect(out.seoTitle!.toLowerCase().startsWith("muadil")).toBe(true);
  });

  it("açıklama HTML'i: izinli etiketler, öznitelik/betik yok", () => {
    const h = cleanTermDescription('<p onclick="x()">Merhaba <a href="javascript:1">bağ</a></p><script>alert(1)</script><ul><li>Bir</li></ul><img src=x onerror=alert(1)>');
    expect(h).toContain("<p>Merhaba bağ</p>");
    expect(h).toContain("<li>Bir</li>");
    expect(h).not.toMatch(/script|onclick|onerror|<a|<img/i);
  });

  it("düz metin açıklama paragraflara bölünür", () => {
    expect(cleanTermDescription("Birinci.\n\nİkinci.")).toBe("<p>Birinci.</p><p>İkinci.</p>");
  });

  it("geçersiz/boş yanıt boş nesne", () => {
    expect(normalizeTermFill(null, { kind: "brand", name: "X", fields: ["description"] })).toEqual({});
    expect(normalizeTermFill([1], { kind: "brand", name: "X", fields: ["description"] })).toEqual({});
    expect(normalizeTermFill({ description: "<p> </p>" }, { kind: "brand", name: "X", fields: ["description"] })).toEqual({});
  });

  it("kelime sınırında kısaltır", () => {
    expect(clampWords("bir iki üç dört", 9)).toBe("bir iki");
    expect(clampWords("kısa", 10)).toBe("kısa");
  });
});
