import { describe, expect, it } from "vitest";
import { detectPackaging, packagingDirection } from "./aiCatalog";

describe("paket algılama", () => {
  it("ürün adındaki adet/koli ifadeleri", () => {
    expect(detectPackaging("Kraf Telli Dosya 1000 Sarı 50 Li")).toMatchObject({ qty: 50, kind: "paket" });
    expect(detectPackaging("Kraf Laminasyon Filmi Parlak A4 100 Mic. 100 LÜ 2120")).toMatchObject({ qty: 100 });
    expect(detectPackaging("Faber Kurşun Kalem 24'lü Koli")).toMatchObject({ qty: 24, kind: "koli" });
    expect(detectPackaging("Silgi 12 Adet Kutulu")).toMatchObject({ qty: 12, kind: "kutu" });
    expect(detectPackaging("A4 Fotokopi Kağıdı Koli İçi 5")).toMatchObject({ qty: 5, kind: "koli" });
    expect(detectPackaging("Zarf Düzine")).toMatchObject({ qty: 12 });
  });
  it("A4/mm/mikron gibi sayıları paket sanmaz; adet artışı yedek", () => {
    expect(detectPackaging("Kraf Laminasyon Filmi 65x95 MM 125 Mic.")).toBeNull();
    expect(detectPackaging("Panther Pt-189 Usb Şarjlı Para Kontrol Cihazı")).toBeNull();
    expect(detectPackaging("Tükenmez Kalem Mavi", 10)).toMatchObject({ qty: 10, kind: "paket" });
    expect(detectPackaging("Tükenmez Kalem Mavi", 1)).toBeNull();
  });
  it("koli tarifi kolinin açık olduğunu ve adedi söyler", () => {
    expect(packagingDirection({ qty: 24, kind: "koli", label: "" })).toMatch(/24 units.*carton/);
  });
});
