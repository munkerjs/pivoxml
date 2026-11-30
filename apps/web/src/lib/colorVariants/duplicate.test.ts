import { describe, expect, it } from "vitest";
import { colorCopyName, colorCopySku, colorLabel, colorSkuSuffix } from "./duplicate";

describe("renk olarak çoğalt", () => {
  it("addaki kendi rengini yeni renkle değiştirir", () => {
    expect(colorCopyName("Uni Posca Kalem Mavi", "Mavi", "kırmızı")).toBe("Uni Posca Kalem Kırmızı");
    expect(colorCopyName("Kalem Mavi 0.7", "mavi", "Siyah")).toBe("Kalem Siyah 0.7");
  });
  it("renk adda yoksa sona ekler", () => {
    expect(colorCopyName("Defter A4", "", "Kırmızı")).toBe("Defter A4 - Kırmızı");
    expect(colorCopyName("Defter A4", "Mavi", "Kırmızı")).toBe("Defter A4 - Kırmızı");
  });
  it("kelime içinde geçeni değiştirmez", () => {
    expect(colorCopyName("Mavimsi Kutu", "Mavi", "Yeşil")).toBe("Mavimsi Kutu - Yeşil");
  });
  it("renk etiketi ve SKU eki", () => {
    expect(colorLabel("koyu  mavi")).toBe("Koyu Mavi");
    expect(colorSkuSuffix("Açık Yeşil")).toBe("ACIK-YESIL");
    expect(colorSkuSuffix("Pembe/Beyaz")).toBe("PEMBE-BEYAZ");
    expect(colorCopySku("UNI-123", "Kırmızı")).toBe("UNI-123-KIRMIZI");
    expect(colorCopySku(null, "Kırmızı")).toBeNull();
  });
});
