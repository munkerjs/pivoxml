import { describe, expect, it } from "vitest";
import { classify, modelCodes, suggestCompat, type CompatCard } from "./engine";

const c = (id: string, name: string, extra: Partial<CompatCard> = {}): CompatCard => ({ id, name, stock: 5, ...extra });

describe("tür tespiti", () => {
  it("cihaz ve sarfı ayırır", () => {
    expect(classify(c("1", "Canon Lbp6030bk Mono Lazer Yazıcı"))).toEqual({ role: "device", kind: "printer" });
    expect(classify(c("2", "HP 83A / Canon 737 Muadil Toner Siyah CF283A"))).toEqual({ role: "supply", kind: "printer" });
    expect(classify(c("3", "Casio Xr-12Bu1 Yazıcı Etiketi Mavi Üzeri Siyah 12 mm"))).toEqual({ role: "supply", kind: "label" });
    expect(classify(c("4", "Dymo Turbo Elektronik Etiket Yazıcısı Lw550"))).toEqual({ role: "device", kind: "label" });
    expect(classify(c("5", "Kraf Laminasyon Makinesi A3 Lm-1015pk Pembe"))).toEqual({ role: "device", kind: "laminator" });
    expect(classify(c("6", "Bigpoint Laminasyon Filmi A4 125 Mikron 100'lü Kutu"))).toEqual({ role: "supply", kind: "laminator" });
    expect(classify(c("7", "Asus Zendrive Sdrw-08u5s-u Harici Dvdrw Slim Dvd Yazıcı"))).toBeNull();
    expect(classify(c("8", "Pilot V Board Master Beyaz Tahta Kalemi Siyah"))).toEqual({ role: "device", kind: "marker" });
    expect(classify(c("9", "Pilot V Board Master Tahta Kalemi Mürekkebi Siyah"))).toEqual({ role: "supply", kind: "marker" });
    expect(classify(c("10", "PRINTPEN BROTHER P-Touch TZE-M931 MAT GÜMÜS ETIKETE SIYAH (12mm x 8m)"))).toEqual({ role: "supply", kind: "label" });
    for (const n of ["HP Yazıcı Kağıdı A4 500 Yaprak", "Usb Yazıcı Kablosu 3 Mt", "Yazıcı Standı Tekerlekli", "Fiş Yazıcı Rulosu 80mm", "Stanley Şerit Metre 5 m"]) expect(classify(c("x", n))).toBeNull();
    expect(classify(c("12", "Dymo Label Writer Çok Amaçlı Etiket 1000 Li 24x12 Mm 11353 S0722530"))).toEqual({ role: "supply", kind: "label" });
    expect(classify(c("13", "Casio Xr-9Rd1 Etiket Yazıcısı Kartuşu Kırmızı Zemin Üzerine Siyah Baskı 9 mm 8 Metre"))).toEqual({ role: "supply", kind: "label" });
    expect(classify(c("11", "Brother P-Touch PT-H110 Etiket Makinesi 12 mm"))).toEqual({ role: "device", kind: "label" });
  });
  it("model kodu çıkarımı tireli serileri parçalar", () => {
    expect(modelCodes("Brother Lc675xlm Kartuş Mfc-j2320-j2720")).toEqual(expect.arrayContaining(["j2320", "j2720", "lc675xlm"]));
    expect(modelCodes("203 dpi usb2 A4")).not.toEqual(expect.arrayContaining(["203dpi", "usb2", "a4"]));
  });
});

describe("öneriler", () => {
  it("yazıcı ↔ toner model kodu + harf ekli varyant + marka şartı", () => {
    const cards = [
      c("p1", "HP LaserJet Pro M125nw Çok Fonksiyonlu Lazer Yazıcı", { brand: "HP" }),
      c("t1", "HP 83A / Canon 737 Muadil Toner Siyah CF283A, 1500 Sayfa (HP M125 / M127 / M201 / M225 / Canon MF211 Uyumlu)", { brand: "PRINTPEN" }),
      c("t2", "Kyocera TK-1250 Toner"),
      c("p2", "Brother MFC-J2320 Mürekkep Püskürtmeli Yazıcı", { brand: "Brother" }),
      c("k1", "Brother Lc675xlm Magenta Kırmızı 1.200 Sayfa Kartuş Mfc-j2320-j2720", { brand: "Brother" }),
      c("p3", "Samsung M125 Yazıcı", { brand: "Samsung" }), // aynı kod, başka marka → eşleşmez
    ];
    const s = suggestCompat(cards);
    const p1 = s.find((x) => x.anchorId === "p1")!;
    expect(p1.items.map((i) => i.targetId)).toEqual(["t1"]);
    expect(p1.items[0].reason).toContain("M125");
    expect(s.find((x) => x.anchorId === "p2")!.items.map((i) => i.targetId)).toEqual(["k1"]);
    expect(s.find((x) => x.anchorId === "p3")).toBeUndefined();
  });
  it("etiket makinesi ↔ aile", () => {
    const s = suggestCompat([
      c("m1", "Dymo Etiket Makinesi Lm 160p Promosyon Set", { brand: "Dymo" }),
      c("e1", "Dymo Muadil Şerit D1 19mm X 7mt Beyaz/siyah 720830 45803"),
      c("e2", "Dymo Letratag Muadil Kağıt Şerit Etiket Beyaz 12mmx4 Metre"),
      c("e3", "Brother TZe-231 Etiket Şeridi 12mm"),
    ]);
    expect(s.find((x) => x.anchorId === "m1")!.items.map((i) => i.targetId)).toEqual(["e1"]);
  });
  it("ek atılmış eşleşme başka varyantın sarfını almaz", () => {
    const s = suggestCompat([
      c("d", "Kyocera Ecosys Ma4000x Mono Lazer Yazıcı", { brand: "Kyocera" }),
      c("mono", "Kyocera TK-1270 Toner (Ecosys MA4000x / MA4000)"),
      c("renk", "Kyocera TK-5380 Toner (Ecosys MA4000cix / MA4000)"),
    ]);
    expect(s.find((x) => x.anchorId === "d")!.items.map((i) => i.targetId)).toEqual(["mono"]);
  });
  it("etiket makinesi şerit genişliği sınırı", () => {
    const s = suggestCompat([
      c("m", "Brother P-Touch PT-H110 Etiket Makinesi 12 mm", { brand: "Brother" }),
      c("t12", "Brother TZe-231 Etiket 12 mm"),
      c("t36", "Brother Tze-661 36mm Sarı Üzeri Siyah Etiket"),
    ]);
    expect(s.find((x) => x.anchorId === "m")!.items.map((i) => i.targetId)).toEqual(["t12"]);
  });
  it("laminasyon: boyut ve mikron", () => {
    const s = suggestCompat([
      c("l1", "Kraf Laminasyon Makinesi A4 125 mic", { brand: "Kraf" }),
      c("f1", "Kraf Laminasyon Filmi Parlak A5 125 Mic. 100 Lü"),
      c("f2", "Gbc Laminasyon Filmi A3 125 Mıc. 100 Lü"),
      c("f3", "Bigpoint Laminasyon Filmi A4 250 Mikron"),
      c("f4", "Kraf Laminasyon Filmi 78x102 Mm 125 Mic. 100 Lü"),
      c("f5", "Kraf Laminasyon Filmi 303x426 Mm 125 Mic"), // A3 ölçüsü → A4 makineye girmez
    ]);
    const ids = s.find((x) => x.anchorId === "l1")!.items.map((i) => i.targetId).sort();
    expect(ids).toEqual(["f1", "f4"]); // A3 film A4 makineye girmez; 250 mic sınırı aşar
  });
});
