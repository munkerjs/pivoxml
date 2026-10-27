import { describe, expect, it } from "vitest";
import { compatibleTitleIssues, isCompatibleProductText } from "./merchantPolicy";

describe("Merchant muadil ürün adı kuralı", () => {
  it("OEM markasıyla başlayan muadil başlık reddedilir", () => {
    const r = compatibleTitleIssues("HP 85A / 35A Muadil Toner Siyah CE285A (XBox Seri)");
    expect(r.map((x) => x.code)).toEqual(["oem_first"]);
    expect(compatibleTitleIssues("Brother TN-1040 Muadil Toner")[0].code).toBe("oem_first");
    expect(compatibleTitleIssues("Konica Minolta TN-116 uyumlu toner")[0].code).toBe("oem_first");
  });
  it("Muadil/üretici markasıyla başlayan başlık uygundur", () => {
    expect(compatibleTitleIssues("Muadil Toner HP 85A CE285A Siyah, 1600 Sayfa (XBox)")).toEqual([]);
    expect(compatibleTitleIssues("XBox Muadil Toner HP 85A CE285A")).toEqual([]);
  });
  it("orijinal ifadesi muadilde yasak; muadil olmayan ürüne dokunulmaz", () => {
    expect(compatibleTitleIssues("Muadil Toner HP 85A Orijinal Kalitede").map((x) => x.code)).toEqual(["oem_word"]);
    expect(compatibleTitleIssues("HP 85A Orijinal Toner CE285A")).toEqual([]);
    expect(isCompatibleProductText("Adel Roller Kalem")).toBe(false);
  });
});

import { fixCompatibleTitle } from "./merchantPolicy";
describe("muadil başlık düzeltici", () => {
  it("OEM önekini türden sonraya taşır", () => {
    expect(fixCompatibleTitle("HP 85A / 35A / 36A / Canon 725 Muadil Toner Siyah CE285A (XBox Seri), 1600 Sayfa (HP P1102 Uyumlu)"))
      .toBe("Muadil Toner HP 85A / 35A / 36A / Canon 725 Siyah CE285A (XBox Seri), 1600 Sayfa (HP P1102 Uyumlu)");
    expect(fixCompatibleTitle("HP 154X Muadil Toner Dolum Kiti Siyah W1540X, 5000 Sayfa"))
      .toBe("Muadil Toner Dolum Kiti HP 154X Siyah W1540X, 5000 Sayfa");
    expect(fixCompatibleTitle("Epson ERC-22 Muadil Yazar Kasa Şeridi Mor")).toBe("Muadil Yazar Kasa Şeridi Epson ERC-22 Mor");
  });
  it("uygun başlığa dokunmaz; sonuç her zaman kurala uyar", () => {
    expect(fixCompatibleTitle("Muadil Toner HP 85A")).toBe("Muadil Toner HP 85A");
    for (const t of ["Brother TN-2456 Muadil Toner Siyah, 3000 Sayfa", "Canon 045 uyumlu toner", "HP 85A Orijinal Muadil Toner"]) {
      expect(compatibleTitleIssues(fixCompatibleTitle(t), true)).toEqual([]);
    }
  });
});

import { guardFeedItem } from "./merchantPolicy";
describe("feed Merchant koruması", () => {
  it("PrintPen muadili OEM markasıyla gitmez", () => {
    expect(guardFeedItem({ title: "PRINTPEN KYOCERA TK-5150 Black (200Gr)", siteBrand: "KYOCERA", cardBrand: "PRINTPEN" }))
      .toEqual({ title: "PRINTPEN KYOCERA TK-5150 Black (200Gr)", brand: "PRINTPEN", compatible: true });
    expect(guardFeedItem({ title: "HP 83A / Canon 737 Muadil Toner Siyah CF283A", siteBrand: "HP;CANON", cardBrand: "PRINTPEN" }))
      .toEqual({ title: "PRINTPEN Muadil Toner HP 83A / Canon 737 Siyah CF283A", brand: "PRINTPEN", compatible: true });
  });
  it("orijinal OEM ürününe dokunulmaz; muadilde üretici bilinmiyorsa marka boş", () => {
    expect(guardFeedItem({ title: "HP 85A Orijinal Toner CE285A", siteBrand: "HP", cardBrand: "HP" }).brand).toBe("HP");
    expect(guardFeedItem({ title: "Brother TN-2456 Muadil Toner", siteBrand: "Brother", cardBrand: "" }).brand).toBe("");
    expect(guardFeedItem({ title: "Noname Hp Cf413x Kırmızı Toner", siteBrand: "NONAME", cardBrand: "" }).brand).toBe("");
  });
});

describe("orijinal ürünler muadil sayılmaz (inceleme bulgusu)", () => {
  it("'X uyumlu' geçen OEM ürününe dokunulmaz", () => {
    expect(guardFeedItem({ title: "HP 85A Orijinal Toner - P1102 Uyumlu", siteBrand: "HP", cardBrand: "HP" })).toEqual({ title: "HP 85A Orijinal Toner - P1102 Uyumlu", brand: "HP", compatible: false });
    expect(guardFeedItem({ title: "Samsung 25W Hızlı Şarj Adaptörü USB-C uyumlu", siteBrand: "Samsung", cardBrand: "Samsung" }).brand).toBe("Samsung");
    expect(guardFeedItem({ title: "HP LaserJet Pro M404dn ile uyumlu Orijinal Toner", siteBrand: "HP", cardBrand: "HP" }).compatible).toBe(false);
  });
  it("'Uyumlu Toner' muadil işaretidir", () => {
    expect(isCompatibleProductText("Canon 045 Uyumlu Toner Mavi")).toBe(true);
    expect(isCompatibleProductText("USB-C uyumlu kablo")).toBe(false);
  });
});
