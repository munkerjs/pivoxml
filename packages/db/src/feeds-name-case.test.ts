import { describe, expect, it } from "vitest";
import { capitalizeWordsTR, titleWordTR, alignNameToBrand, applyNameWordFixes, suggestIFix, foldTR } from "./feeds-name-case";
import { applyTransform } from "./feeds-transforms";

describe("capitalizeWordsTR — yabancı kelimede I → i", () => {
  it.each([
    ["SCRIKSS DOLMA KALEM 419 YEŞİL", "Scrikss Dolma Kalem 419 Yeşil"],
    ["EDDING 3000 PERMANENT MARKER", "Edding 3000 Permanent Marker"],
    ["CASIO FX-991 HESAP MAKINESI", "Casio Fx-991 Hesap Makinesi"], // ünlü uyumu (E → i)
    ["SCRIKSS OFFICE VERSATIL KALEM TWIST 0.7", "Scrikss Office Versatıl Kalem Twist 0.7"],
    ["ÖNDER SUNUM DOSYASI PP A4 RAINBOW COLORS 30 LU SARI", "Önder Sunum Dosyası Pp A4 Rainbow Colors 30 Lu Sarı"],
    ["ROLLER KALEM REFILI HERITAGE 1.0 SIYAH", "Roller Kalem Refili Heritage 1.0 Sıyah"],
  ])("%s", (inp, out) => {
    // Not: VERSATIL/SIYAH kaynakta "İ" ile yazılmalıydı; ipucu yoksa düz "I" Türkçe sayılır.
    expect(capitalizeWordsTR(inp)).toBe(out);
  });

  it("Türkçe kelimelerde ı korunur", () => {
    expect(capitalizeWordsTR("KIRMIZI SARI KALIN KAPAKLI KUTU DOSYASI YARI KIRK")).toBe("Kırmızı Sarı Kalın Kapaklı Kutu Dosyası Yarı Kırk");
  });

  it("kaynakta İ kullanan Türkçe kelimeler doğru", () => {
    expect(capitalizeWordsTR("SİYAH İNCE UÇLU KALEM 12'Lİ")).toBe("Siyah İnce Uçlu Kalem 12'li");
    expect(capitalizeWordsTR("KIRTASİYE ÜRÜNLERİ")).toBe("Kırtasiye Ürünleri");
  });

  it("sözlük ve rakamlı kodlar", () => {
    expect(capitalizeWordsTR("PILOT BIC STABILO KINGSTON")).toBe("Pilot Bic Stabilo Kingston");
    expect(capitalizeWordsTR("SH712 3IN1 GI-490Y 4GD3P8CDIL")).toBe("Sh712 3in1 Gi-490y 4gd3p8cdil");
    // Rakamdan sonraki kısa ek Türkçedir: kaynak "li" için "Lİ" yazar, düz "LI" = "lı".
    expect(capitalizeWordsTR("DS-2CD1663G2-LIZSU PIN-200/5P RO-RK05-SARI")).toBe("Ds-2cd1663g2-lizsu Pin-200/5p Ro-rk05-sarı");
    expect(capitalizeWordsTR("6LI 30LU 12'Lİ 2LIK")).toBe("6lı 30lu 12'li 2lık");
  });

  it("kelime bütünü tutarlı (yarım düzeltme yok)", () => {
    expect(titleWordTR("TITANIUM")).toBe("Titanium");
    expect(titleWordTR("WI-FI")).toBe("Wi-fi");
    expect(titleWordTR("TARAYICI-FOT.-FAX")).toBe("Tarayıcı-fot.-fax");
    expect(titleWordTR("UHS-II")).toBe("Uhs-II");
    expect(titleWordTR("FUDEBIYORI")).toBe("Fudebiyori");
    expect(titleWordTR("MI-TEINTES")).toBe("Mi-teintes");
    expect(titleWordTR("KIRMIZI-SİYAH")).toBe("Kırmızı-siyah");
  });

  it("Türkçe kelime + rakam / birleşik kelime Türkçe kalır", () => {
    expect(capitalizeWordsTR("CANLILARI-1 AYICIK-4 AYI-6 6-LI 60`LI ALTIGEN AYDINGER")).toBe("Canlıları-1 Ayıcık-4 Ayı-6 6-lı 60`lı Altıgen Aydınger");
  });

  it("Roma rakamı büyük kalır", () => {
    expect(capitalizeWordsTR("SERİ II IV")).toBe("Seri II IV");
  });

  it("feeds-transforms capitalize_words_tr yeni kuralı kullanır", () => {
    expect(applyTransform("EDDING KIRMIZI", "capitalize_words_tr")).toBe("Edding Kırmızı");
  });
});

describe("alignNameToBrand", () => {
  it("markanın yazımına hizalar", () => {
    expect(alignNameToBrand("Scrıkss Dolma Kalem", "Scrikss")).toBe("Scrikss Dolma Kalem");
    expect(alignNameToBrand("Pılot Kalem", "Pilot")).toBe("Pilot Kalem");
  });
  it("tümü büyük harf marka / eşleşmeyen kelime → dokunmaz", () => {
    expect(alignNameToBrand("Scrıkss Kalem", "SCRIKSS")).toBe("Scrıkss Kalem");
    expect(alignNameToBrand("Kırmızı Kalem", "Pilot")).toBe("Kırmızı Kalem");
    expect(alignNameToBrand("Kalem", null)).toBe("Kalem");
  });
});

describe("applyNameWordFixes", () => {
  it("onaylı düzeltmeleri büyük/küçük koruyarak uygular", () => {
    const fixes = { "pılot": "pilot", "offıce": "office" };
    expect(applyNameWordFixes("Pılot Offıce Kalem PILOT", fixes)).toBe("Pilot Office Kalem PILOT");
    expect(applyNameWordFixes("Kırmızı", fixes)).toBe("Kırmızı");
    expect(applyNameWordFixes("Pılot", undefined)).toBe("Pılot");
  });
});

describe("suggestIFix", () => {
  it.each([
    ["Scrıkss", "Scrikss"], ["Eddıng", "Edding"], ["Casıo", "Casio"], ["Offıce", "Office"], ["Twıst", "Twist"], ["Herıtage", "Heritage"],
  ])("%s → %s", (a, b) => expect(suggestIFix(a)).toBe(b));
  it("Türkçe kelimeye öneri yok", () => {
    for (const w of ["Kırmızı", "Sarı", "Dosyası", "Kalın", "Yarı"]) expect(suggestIFix(w)).toBeNull();
  });
  it("foldTR i/ı farkını yok sayar", () => {
    expect(foldTR("Scrıkss")).toBe(foldTR("SCRIKSS"));
  });
});

import { buildNameCaseSuggestions } from "./name-case";

describe("buildNameCaseSuggestions", () => {
  const cards = [
    { name: "Eddıng Markör Kırmızı", brand: "Edding", published: true },
    { name: "Eddıng Kalem Sarı", brand: null, published: false },
    { name: "Kalem Sarı Uçlu", brand: null, published: false },
    { name: "Pılot Kalem", brand: null, published: true },
    { name: "Pilot V5 Roller Kalem Kırmızı", brand: null, published: false },
    { name: "Pilot G2 Jel Kalem Siyah Uçlu", brand: null, published: false },
    { name: "Pilot Frixion Silinebilir Kalem Yeşil", brand: null, published: false },
    // Türkçe harfsiz yazılmış adlar kanıt sayılmaz ("Sari" → "Sarı"yı bozmasın)
    { name: "Sari Kalem", brand: null, published: false }, { name: "Sari Dosya", brand: null, published: false }, { name: "Sari Kutu", brand: null, published: false },
    // İki gerçek kelime (Dış / Diş): "i"li yazım 3 kat yaygın değilse önerilmez
    { name: "Dış Mekan Kamerası", brand: null, published: false }, { name: "Diş Fırçası Yumuşak", brand: null, published: false },
    { name: "Scrıkss Dolma Kalem", brand: null, published: false },
  ];
  it("kelime bazında gruplar, Türkçe kelimeyi önermez", () => {
    const s = buildNameCaseSuggestions(cards, [], { fixes: {}, ignored: [] });
    const by = Object.fromEntries(s.map((x) => [x.word, x]));
    expect(by["eddıng"]).toMatchObject({ suggestion: "Edding", cards: 2, published: 1 });
    expect(by["eddıng"].reasons).toContain("brand");
    expect(by["pılot"]).toMatchObject({ suggestion: "Pilot", cards: 1 });
    expect(by["pılot"].reasons).toContain("corpus");
    expect(by["scrıkss"].reasons).toEqual(["rule"]);
    expect(by["kırmızı"]).toBeUndefined();
    expect(by["sarı"]).toBeUndefined();
    expect(by["dış"]).toBeUndefined();
  });
  it("kanıttaki İ'yi korur (Içın → İçin)", () => {
    const list = [{ name: "Kalem Içın Kılıf", brand: null, published: false },
      ...Array.from({ length: 4 }, () => ({ name: "İçin Şık Kutu", brand: null, published: false }))];
    const s = buildNameCaseSuggestions(list, [], { fixes: {}, ignored: [] });
    expect(s.find((x) => x.display === "Içın")?.suggestion).toBe("İçin");
    expect(applyNameWordFixes("Kalem Içın Kılıf", { "ıçın": "için" })).toBe("Kalem İçin Kılıf");
  });

  it("yoksayılan kelime listelenmez", () => {
    const s = buildNameCaseSuggestions(cards, [], { fixes: {}, ignored: ["eddıng"] });
    expect(s.find((x) => x.word === "eddıng")).toBeUndefined();
  });
});
