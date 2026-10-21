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
  it("'N'li' özellik anlamını paket sanmaz (2'li priz, 3'lü grup priz, 4'lü çekmece)", () => {
    expect(detectPackaging("Mutlusan Rı-tech 2li 1mt Topraklı Grup Priz")).toBeNull();
    expect(detectPackaging("Viko 3'lü Grup Priz Beyaz")).toBeNull();
    expect(detectPackaging("Plastik 4'lü Çekmeceli Dolap")).toBeNull();
    expect(detectPackaging("Ark 10'lu Usb Çoklayıcı")).toBeNull();
    expect(detectPackaging("Paşabahçe 6'lı Su Bardağı Seti")).toMatchObject({ qty: 6, kind: "set" });
    expect(detectPackaging("Faber 12'li Kurşun Kalem")).toMatchObject({ qty: 12 });
    expect(detectPackaging("Silgi 4'lü Paket")).toMatchObject({ qty: 4, kind: "paket" });
    expect(detectPackaging("Tuncmatık Powerstrıp5 5 Li 1,5m Iec Standartı anahtarlı Grup Priz")).toBeNull();
    // Kırtasiyede küçük sayılı "N Li" paket anlamına gelir.
    expect(detectPackaging("Uni Roller Kalem Eye Ub-157 0.7 Bordo 5 Li")).toMatchObject({ qty: 5 });
    expect(detectPackaging("Varta Şarjlı 3000mh 2'li D Boy")).toMatchObject({ qty: 2 });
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
