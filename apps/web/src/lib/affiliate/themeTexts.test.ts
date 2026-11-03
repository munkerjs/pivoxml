import { describe, it, expect } from "vitest";
import { textChunks, validTranslations, THEME_TEXTS_EN } from "./themeTexts";

describe("tema metinleri çevirisi", () => {
  it("paket yüklü ve parçalara bölünür (sıra sabit)", () => {
    expect(THEME_TEXTS_EN.pa_buy).toBe("Buy on {platform}");
    expect(THEME_TEXTS_EN.pa_disclosure_amazon).toBe("As an Amazon Associate we earn from qualifying purchases.");
    // Kaynak paket yalnız temanın kendi metinleri (Pivomart anahtarları yok).
    expect(Object.keys(THEME_TEXTS_EN).some((k) => k.startsWith("cart_") || k.startsWith("hdr_"))).toBe(false);
    const chunks = textChunks(THEME_TEXTS_EN, 50);
    expect(chunks.reduce((n, c) => n + Object.keys(c).length, 0)).toBe(Object.keys(THEME_TEXTS_EN).length);
    expect(textChunks(THEME_TEXTS_EN, 50)[0]).toEqual(chunks[0]);
  });
  it("platform yer tutucusu korunmalı", () => {
    const src = { pa_buy: "Buy on {platform}" };
    expect(validTranslations(src, { pa_buy: "Bei {platform} kaufen" })).toEqual({ pa_buy: "Bei {platform} kaufen" });
    expect(validTranslations(src, { pa_buy: "Bei Amazon kaufen" })).toEqual({});
  });
  it("yer tutucu kaybı, bilinmeyen anahtar, boş ve şüpheli çeviri reddedilir", () => {
    const src = { pa_updated: "Last updated: {tarih}", pa_buy: "Buy on Amazon", cat_more_info: "Showing {gosterilen} of {toplam} products" };
    expect(validTranslations(src, {
      pa_updated: "Zuletzt aktualisiert: {tarih}", pa_buy: "Bei Amazon kaufen", cat_more_info: "{gosterilen} Produkte", foo: "x",
    })).toEqual({ pa_updated: "Zuletzt aktualisiert: {tarih}", pa_buy: "Bei Amazon kaufen" });
    expect(validTranslations(src, { pa_buy: "" })).toEqual({});
    expect(validTranslations(src, { pa_buy: "<script>x</script>" })).toEqual({});
    expect(validTranslations(src, ["x"])).toEqual({});
  });
});
