import { describe, expect, it } from "vitest";
import { candidates, guessColor, label, suggestSiblings, swatchHex } from "./match";

const c = (id: string, name: string) => ({ id, name });

describe("renk varyantı önerisi (tema kuralıyla aynı)", () => {
  it("Kraf 770 ailesi; 776 ve farklı model dışarıda", () => {
    const s = suggestSiblings(c("1", "Kraf Beyaz Tahta Kalemi Doldurulabilir 770 Mavi"), [
      c("2", "Kraf Beyaz Tahta Kalemi Doldurulabilir 770 Yeşil"),
      c("3", "Kraf Beyaz Tahta Kalemi Doldurulabilir 770 Kırmızı"),
      c("4", "Kraf Beyaz Tahta Kalemi Kartuşlu 776 Siyah"),
      c("5", "Kraf Beyaz Tahta Kalemi Yedek Kartuş 776r Mavi"),
    ]);
    expect(s?.selfColor).toBe("Mavi");
    expect(s?.items.map((i) => [i.card.id, i.color])).toEqual([["3", "Kırmızı"], ["2", "Yeşil"]]);
  });
  it("aynı renkten iki aday atılır; renk dışında 2 kelime şartı", () => {
    const s = suggestSiblings(c("1", "Kraf Kalem 770 Mavi"), [c("2", "Kraf Kalem 770 Siyah"), c("3", "Kraf Kalem 770 Siyah"), c("4", "Kraf Kalem 770 Sarı")]);
    expect(s?.items.map((i) => i.card.id)).toEqual(["4"]);
    expect(candidates("Kalem Mavi")).toEqual([]);
  });
  it("tonlu / bileşik / büyük harf / kalıplar", () => {
    expect(guessColor("KRAF DOSYA A4 KOYU MAVİ")).toBe("Koyu Mavi");
    expect(guessColor("Kraf Dosya A4 Siyah-Kırmızı")).toBe("Siyah-Kırmızı");
    expect(guessColor("Kraf Klasör Geniş Fıstık Yeşili")).toBe("Fıstık Yeşili");
    expect(candidates("Siyah Beyaz Lazer Yazıcı")).toEqual([]);
    expect(candidates("Yeşil Çay 20 Poşet")).toEqual([]);
    expect(label("ıŞık mavi")).toBe("Işık Mavi");
  });
  it("kutucuk rengi", () => {
    expect(swatchHex("Mavi")).toBe("#1f5fd1");
    expect(swatchHex("Koyu Mavi")).toBe("#1f5fd1");
    expect(swatchHex("Mat")).toBeNull();
  });
});
