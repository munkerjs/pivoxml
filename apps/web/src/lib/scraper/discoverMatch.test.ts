import { describe, it, expect } from "vitest";
import { matchCompetitorUrls, verifyWithPage } from "./discoverMatch";
import { slugTitle } from "./discoverParse";

const ours = [
  { id: "kartkabi", name: "Sarff Kart Kabı Muhafaza Yatay Siyah 15323012", brand: "Sarff", barcode: "8698534227257", modelNo: null },
  { id: "casio", name: "Casio Fx-991es Plus Bilimsel Hesap Makinesi", brand: "Casio", barcode: null, modelNo: null },
  { id: "defter", name: "Gıpta Defter Pastoral 17x24 Spiralli Pp Kapak 96 Yp", brand: "Gıpta", barcode: null, modelNo: null },
];
const item = (url: string) => ({ url, title: slugTitle(url) });

describe("rakip URL eşleştirme", () => {
  it("model kodu ve ad URL'den bulunur; farklı ebat/ürün eşleşmez", () => {
    const r = matchCompetitorUrls(ours, [
      item("https://r.com/sarff-kart-kabi-siyah-15323012"),
      item("https://r.com/urun/casio-fx-991es-plus-bilimsel-hesap-makinesi.html"),
      item("https://r.com/gipta-defter-pastoral-a4-spiralli"),
      item("https://r.com/casio-fx-82ms-hesap-makinesi"),
    ]);
    const by = new Map(r.map((s) => [s.mscId, s]));
    expect(by.get("kartkabi")?.method).toBe("model");
    expect(by.get("casio")?.url).toBe("https://r.com/urun/casio-fx-991es-plus-bilimsel-hesap-makinesi.html");
    expect(by.has("defter")).toBe(false); // 17x24 ↔ A4: ebat yok / farklı ürün
    expect(r.some((s) => s.url.includes("fx-82ms"))).toBe(false);
  });
  it("barkod URL'de geçiyorsa bulunur", () => {
    const r = matchCompetitorUrls(ours, [item("https://r.com/kart-kabi-8698534227257")]);
    expect(r[0]?.mscId).toBe("kartkabi");
  });
  it("sayfa doğrulama: barkod kesin, farklı ürün elenir", () => {
    expect(verifyWithPage(ours[0], { name: "Başka ad", gtin: "8698534227257", brand: null, mpn: null, sku: null })?.method).toBe("gtin");
    expect(verifyWithPage(ours[1], { name: "Casio FX-82MS Hesap Makinesi", gtin: null, brand: "Casio", mpn: null, sku: null })).toBeNull();
  });
});
