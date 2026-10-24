import { describe, it, expect } from "vitest";
import { brandNorm, extractTerms, conflictOf, scorePair, netCost, fold, packOf, unitCost } from "./match";
import { buildGroups } from "./group";

const P = (name: string, brand = "Casio", gtin = "", cost: number | null = 100, mpn: string | null = null) =>
  ({ terms: extractTerms(name, { brand, mpn }), brand: brandNorm(brand), gtin, netCost: cost });

describe("normalizasyon", () => {
  it("Türkçe katlama ve marka", () => {
    expect(fold("CASİO Işık Şeffaf")).toBe("casio isik seffaf");
    expect(brandNorm("CASİO")).toBe(brandNorm("Casıo"));
    expect(brandNorm("Casio")).toBe("casio");
  });
  it("model kodu ayraçsız, adet/ölçü çıkarımı", () => {
    const t = extractTerms("Casio Dx-120st 12 Hane Oynar Başlıklı Hesap Makinesi", { brand: "Casio" });
    expect(t.codes).toContain("f:dx120st");
    expect(t.nums.hane).toBe("12");
    expect(t.tokens).not.toContain("casio");
    const k = extractTerms("Kraf Kids Pastel Boya 12 Li Çantalı Kk530", { brand: "Kraf" });
    expect(k.nums.pack).toBe("12");
    expect(k.codes).toContain("f:kk530");
    expect(k.codes.some((c) => c.includes("12li"))).toBe(false);
  });
});

describe("eşleştirme", () => {
  it("barkod: baştaki 0 farkı dahil kesin", () => {
    const r = scorePair({ a: P("Ürün A", "X", "0196068029999"), b: P("Tamamen başka ad", "Y", "196068029999") });
    expect(r?.method).toBe("gtin"); expect(r?.verdict).toBe("accept");
  });
  it("barkod aynı ama ad tamamen farklı + fiyat 3 kat → barkod hatası şüphesi, AI'a", () => {
    const bag = P("U.s Polo Sırt Çantası Plcan25079", "U.S. Polo", "8682520381979", 1918.9);
    const cpu = P("Amd Ryzen 5 7500f Tray 3.70 Ghz 6 Çekirdek Kutusuz İşlemci", "AMD", "8682520381979", 5789.66);
    expect(scorePair({ a: bag, b: cpu })?.verdict).toBe("ai");
    // Ad farklı ama fiyat yakın → yine kesin (kısaltmalı/İngilizce adlar).
    expect(scorePair({ a: P("Koh Noor Set Of Graphite Pencils", "Kohinoor", "8593539123456", 100), b: P("Kohinoor Set Graphite Kalem", "Sudor", "8593539123456", 110) })?.verdict).toBe("accept");
  });
  it("Casio DX-120ST farklı adlarla: model kodu + marka", () => {
    const r = scorePair({ a: P("Casio Dx-120st 12 Hane Oynar Başlıklı Masa Üstü Hesap Makinesi", "CASIO"), b: P("Casıo Hesap Makinesi Masaüstü Dx-120st 12 Hane", "Casio") });
    expect(r?.method).toBe("model"); expect(r?.verdict).toBe("accept");
  });
  it("DX-120B ile DX-120ST eşleşmez (farklı model kodu)", () => {
    expect(scorePair({ a: P("Casio Dx-120b 12 Hane Masa Üstü Hesap Makinesi"), b: P("Casio Dx-120st 12 Hane Masa Üstü Hesap Makinesi") })).toBeNull();
  });
  it("12'li ↔ 24'lü reddedilir", () => {
    const a = P("Kraf Kids Pastel Boya 12 Li", "Kraf"), b = P("Kraf Kids Pastel Boya 24 Lü", "Kraf");
    expect(conflictOf(a.terms, b.terms)).toMatch(/Adet/);
    expect(scorePair({ a, b })?.verdict).toBe("reject");
  });
  it("0.5 mm ↔ 0.7 mm reddedilir, renk farkı reddedilir", () => {
    expect(scorePair({ a: P("Rotring Tikky Versatil Kalem 0.5 mm", "Rotring"), b: P("Rotring Tikky Versatil Kalem 0.7 mm", "Rotring") })?.verdict).toBe("reject");
    expect(scorePair({ a: P("Faber Keçeli Kalem Kırmızı", "Faber"), b: P("Faber Keçeli Kalem Mavi", "Faber") })?.verdict).toBe("reject");
  });
  it("isim: yüksek benzerlik kabul, orta AI, fiyat 3 kat → AI", () => {
    const hi = scorePair({ a: P("Faber Castell Grip 2001 Kurşun Kalem HB", "Faber"), b: P("Faber Castell Kurşun Kalem Grip 2001 HB", "Faber") });
    expect(hi?.verdict).toBe("accept");
    const pr = scorePair({ a: P("Pritt Stick Yapıştırıcı 43 g", "Pritt", "", 50), b: P("Pritt Stick Yapıştırıcı 43 g", "Pritt", "", 400) });
    expect(pr?.verdict).toBe("reject"); // yalnız isim + fiyat 8 kat → farklı paket sayılır
    expect(scorePair({ a: P("Stabilo Fosforlu Kalem Swing Cool Set 6 Lı", "Stabilo"), b: P("Stabilo Fosforlu Kalem Swing Cool", "Stabilo") })?.verdict).toBe("reject");
    expect(scorePair({ a: P("Faber Roller Free Ink 07 Siyah 5020348199", "Faber"), b: P("Faber Roller Free Ink 07 Siyah 5020348199000", "Faber") })?.verdict).toBe("accept");
  });
  it("aynı seri farklı varyant eki reddedilir (renk kodu)", () => {
    expect(scorePair({ a: P("Casio Ms-20uc-bu 12 Hane Masaüstü"), b: P("Casio Ms-20uc-gn 12 Hane Masaüstü") })?.verdict).toBe("reject");
    expect(scorePair({ a: P("Staedtler Kurşun Kalem Mars Lumograph 100b-2b", "Staedtler"), b: P("Staedtler Kurşun Kalem Mars Lumograph 100b-4b", "Staedtler") })?.verdict).toBe("reject");
  });
  it("kodun bir yanı eksiz → AI'a sorulur", () => {
    expect(scorePair({ a: P("Casio Ms-20uc-bu 12 Hane"), b: P("Casio Ms-20uc 12 Hane Masa Tipi") })?.verdict).toBe("ai");
  });
  it("model no ve birimsiz ölçü farkı reddedilir; aynı üretici no güçlü", () => {
    expect(scorePair({ a: P("Rotring Versatil Kalem 600 0.7 Siyah", "Rotring"), b: P("Rotring Versatil Kalem 800 0.7 Siyah", "Rotring") })?.verdict).toBe("reject");
    expect(scorePair({ a: P("Rotring Versatil Kalem Tıkky 0.5 Siyah", "Rotring"), b: P("Rotring Versatil Kalem Tikky 0.9 Siyah", "Rotring") })?.verdict).toBe("reject");
    const r = scorePair({ a: P("Rotring Kurşun Kalem Sınav 2b 2090068", "Rotring"), b: P("Rotring Sınav Kalemi 2B 2090068", "Rotring") });
    expect(r?.method).toBe("model"); expect(r?.verdict).toBe("accept");
  });
  it("ebat (17x24) model kodu sayılmaz; farklı defterler eşleşmez, farklı ebat reddedilir", () => {
    const t = extractTerms("Gıpta Defter Pastoral 17x24 Spiralli Pp Kapak 96 Yp", { brand: "Gıpta" });
    expect(t.nums.dim).toBe("17x24");
    expect(t.codes.some((c) => c.includes("17x24"))).toBe(false);
    expect(extractTerms("Keskin 16,5*22,5 80 Yp Defter", { brand: "Keskin" }).nums.dim).toBe("16.5x22.5");
    expect(extractTerms("Panda Kağıt Tahta 90 x 120 cm", { brand: "Panda" }).nums.dim).toBe("90x120");
    const a = P("Gıpta Defter Metal Notes 17x24 Spiralli Pp Kapak", "Gıpta"), b = P("Gıpta Ticari Ajanda Dikişli Sert Kapaklı 17x24", "Gıpta");
    expect(scorePair({ a, b })?.verdict ?? null).not.toBe("accept");
    expect(scorePair({ a: P("Buket Bayrak 20x30 Bkt-101", "Buket"), b: P("Buket Bayrak 70x105 Bkt-101", "Buket") })?.verdict).toBe("reject");
    expect(scorePair({ a: P("Buket Bayrak 20x30 Bkt-101", "Buket"), b: P("Buket Masa Bayrağı Bkt-101 20 x 30", "Buket") })?.verdict).toBe("accept");
  });
  it("paket farkı birim fiyatla kıyaslanır: 50'li ₺220 ↔ tekli ₺5 şüpheli değil", () => {
    const one = P("Sarff Kart Kabı Muhafaza Yatay Siyah 15323012", "Sarff", "", 5);
    const fifty = P("Sarff Kart Kabı Siyah 50 Li 15323012", "Sarff", "", 220);
    expect(packOf(fifty.terms.nums)).toBe(50);
    expect(unitCost(220, 50)).toBe(4.4);
    expect(scorePair({ a: one, b: fifty })?.verdict).toBe("accept");
    expect(scorePair({ a: one, b: P("Sarff Kart Kabı Siyah 50 Li 15323012", "Sarff", "", 2000) })?.verdict).toBe("ai"); // adet ₺40 ↔ ₺5
  });
  it("ortak renk bağlamdır; ebat birimli yazılsa da tanınır; farklı ürün kodu ve tek kelimelik ad kesin sayılmaz", () => {
    expect(scorePair({ a: P("Edding Beyaz Tahta Kalemi E-360xl Kırmızı", "Edding"), b: P("Edding Beyaz Tahta Kalemi Cap Off E-360xl Mavi", "Edding") })?.verdict).toBe("reject");
    expect(scorePair({ a: P("Edding Beyaz Tahta Kalemi E-360xl Siyah", "Edding"), b: P("Edding Beyaz Tahta Kalemi E-360xl Siyah Cap Off", "Edding") })?.verdict).toBe("accept");
    expect(extractTerms("Vege Çift Taraflı Bant 18 mm x 25 m", { brand: "Vege" }).nums.dim).toBe("18x25");
    expect(extractTerms("Dymo Kabartma Şerit 9 Mmx3 Mt", { brand: "Dymo" }).nums.dim).toBe("9x3");
    expect(scorePair({ a: P("Vege Çift Taraflı Bant 12x25", "Vege"), b: P("Vege Çift Taraflı Bant 18 mm x 25 m", "Vege") })?.verdict).toBe("reject");
    expect(scorePair({ a: P("Sırdaş Numaratör 9mm 10 Hane 15910", "Sırdaş"), b: P("Sırdaş Numaratör 5830", "Sırdaş") })?.verdict ?? "reject").toBe("reject");
    expect(scorePair({ a: P("Kraf Numaratör", "Kraf"), b: P("Kraf Numaratör", "Kraf") })?.verdict).toBe("ai");
    expect(scorePair({ a: P("Pritt Yapıştırıcı Pen Sıvı 40 Ml", "Pritt"), b: P("Pritt Pen Sıvı Yapıştırıcı 55 g", "Pritt") })?.verdict).toBe("ai");
    expect(extractTerms("Kingston Datatraveler 200mb-s Flash", { brand: "Kingston" }).codes.some((c) => c.includes("200mb"))).toBe(false);
  });
  it("marka farklıysa isimden eşleşmez", () => {
    expect(scorePair({ a: P("Kurşun Kalem HB", "Faber"), b: P("Kurşun Kalem HB", "Staedtler") })).toBeNull();
  });
});

describe("net maliyet ve gruplama", () => {
  it("iskonto yalnız açıksa uygulanır", () => {
    expect(netCost(609.12, [45], true)).toBe(335.02);
    expect(netCost(609.12, [45], false)).toBe(609.12);
    expect(netCost(0, [], true)).toBeNull();
  });
  it("zincir hatası: çelişen üyeler zayıf kenarla bağlanmışsa bölünür", () => {
    const n = (id: string, s: string, name: string) => ({ id, supplierId: s, terms: extractTerms(name, { brand: "Kraf" }) });
    const nodes = [n("a", "s1", "Pastel Boya 12 Li"), n("b", "s2", "Pastel Boya 12 Li Set"), n("c", "s3", "Pastel Boya 24 Lü")];
    const groups = buildGroups(nodes, [{ a: "a", b: "b", strong: true }, { a: "b", b: "c", strong: false }]);
    expect(groups.map((g) => g.members.sort())).toEqual([["a", "b"]]);
  });
  it("tek tedarikçili bileşen grup olmaz", () => {
    const n = (id: string) => ({ id, supplierId: "s1", terms: extractTerms("X 100", {}) });
    expect(buildGroups([n("a"), n("b")], [{ a: "a", b: "b", strong: true }])).toEqual([]);
  });
});

import { nameCandidates } from "./candidates";
describe("isim adayları (bellekte)", () => {
  const it2 = (id: string, sup: string, brand: string, name: string) => ({ id, supplierKey: sup, brand, tokens: name.split(" ") });
  it("yalnız aynı marka + farklı tedarikçi, benzerlik eşiği", () => {
    const pairs = nameCandidates([
      it2("1", "s1", "faber", "kursun kalem grip hb"), it2("2", "s2", "faber", "grip kursun kalem hb"),
      it2("3", "s1", "faber", "grip kursun kalem hb siyah"), it2("4", "s2", "staedtler", "kursun kalem grip hb"),
      it2("5", "s2", "faber", "silgi beyaz"),
    ], null);
    const keys = pairs.map((p) => `${p.a}-${p.b}`).sort();
    expect(keys).toEqual(["1-2", "2-3"]);
  });
  it("kapsam verilince yalnız o ürünlerin adayları", () => {
    const items = [it2("1", "s1", "x", "a b c"), it2("2", "s2", "x", "a b c"), it2("3", "s3", "x", "a b c")];
    expect(nameCandidates(items, new Set(["1"])).every((p) => p.a === "1" || p.b === "1")).toBe(true);
  });
});
