// Kaynak: AI-Video-Factory packages/media-gateway/test/spoken.test.ts (MIT).
import { describe, expect, it } from "vitest";
import { englishNumber, spokenText, turkishNumber, turkishOrdinal } from "./spoken";

describe("seslendirilen metin (yerel motor)", () => {
  it("Türkçe: kesme işaretli ek, yüzde, sıra sayısı, ondalık, binlik, tırnak ve durak işareti", () => {
    expect(spokenText("1990'larda Türkiye'nin %30'u değişti.", "tr")).toBe("bin dokuz yüz doksanlarda Türkiyenin yüzde otuzu değişti.");
    expect(spokenText("19. yüzyılda 3,5 milyon kişi yaşıyordu.", "tr")).toBe("on dokuzuncu yüzyılda üç virgül beş milyon kişi yaşıyordu.");
    expect(spokenText("Yıl 1453.", "tr")).toBe("Yıl bin dört yüz elli üç.");
    expect(spokenText("1.000.000 yıl önce", "tr")).toBe("bir milyon yıl önce");
    expect(spokenText("“Ammonit” dedi || yavaşça", undefined)).toBe("Ammonit dedi yavaşça");
    expect(spokenText("6. ve 1. sırada; 4. bölüm, 100. yıl, 3. kez", "tr-TR")).toBe("altıncı ve birinci sırada; dördüncü bölüm, yüzüncü yıl, üçüncü kez");
    expect(spokenText("0,05 oranında 007", "tr")).toBe("sıfır virgül sıfır beş oranında yedi");
    expect(spokenText("Satır\n\nikinci  boşluk", "tr")).toBe("Satır\n\nikinci boşluk");
  });

  it("Türkçe sayılar ve sıra ekleri", () => {
    expect(turkishNumber("0")).toBe("sıfır");
    expect(turkishNumber("1000")).toBe("bin");
    expect(turkishNumber("1001")).toBe("bin bir");
    expect(turkishNumber("2100")).toBe("iki bin yüz");
    expect(turkishNumber("1000000")).toBe("bir milyon");
    expect(turkishNumber("66000000")).toBe("altmış altı milyon");
    expect(turkishNumber("1000001000")).toBe("bir milyar bin");
    expect(turkishNumber("1234567890123456789")).toBe("bir iki üç dört beş altı yedi sekiz dokuz sıfır bir iki üç dört beş altı yedi sekiz dokuz");
    const ord = (n: string) => turkishOrdinal(turkishNumber(n));
    expect(["2", "5", "7", "8", "9", "10", "20", "30", "40", "50", "60", "70", "80", "90", "1000", "1000000", "1000000000"].map(ord)).toEqual([
      "ikinci", "beşinci", "yedinci", "sekizinci", "dokuzuncu", "onuncu", "yirminci", "otuzuncu", "kırkıncı", "ellinci",
      "altmışıncı", "yetmişinci", "sekseninci", "doksanıncı", "bininci", "bir milyonuncu", "bir milyarıncı",
    ]);
  });

  it("İngilizce ve diğer diller: yüzde sonda, binlik virgül, ondalık nokta, yıl okunuşu; kesme işareti kalır", () => {
    expect(spokenText("In 1990, 30% of 1,000 people.", "en")).toBe("In nineteen ninety, thirty percent of one thousand people.");
    expect(spokenText("It's 3.5 m, year 2024 and 1905.", "en")).toBe("It's three point five m, year twenty twenty-four and nineteen oh five.");
    expect(spokenText("\"Quote\" 2000 and 1900", "de")).toBe("Quote two thousand and one thousand nine hundred");
    expect(englishNumber("0")).toBe("zero");
    expect(englishNumber("115")).toBe("one hundred fifteen");
    expect(englishNumber("2000001")).toBe("two million one");
    expect(englishNumber("2050")).toBe("twenty fifty");
    expect(englishNumber("1234567890123456789")).toMatch(/^one two three/);
    expect(englishNumber("0102")).toBe("one hundred two");
  });
});

describe("seslendirilen metin: tarih, saat, eksi, büyük harfli sıra, yumuşama, İngilizce ekler", () => {
  it("Türkçe", () => {
    expect(spokenText("1. Dünya Savaşı 3. Selim döneminde değil.", "tr")).toBe("birinci Dünya Savaşı üçüncü Selim döneminde değil.");
    expect(spokenText("2.5 kat, %2.5 ve 12.5.2020 tarihinde", "tr")).toBe("iki virgül beş kat, yüzde iki virgül beş ve on iki mayıs iki bin yirmi tarihinde");
    // Geçersiz ay tarih sayılmaz.
    expect(spokenText("1.13.2020 ve sürüm 3.2.1", "tr")).toBe("bir on üç iki bin yirmi ve sürüm üç iki bir");
    expect(spokenText("4'ün yarısı 4'e bölünür, 3,14'ü", "tr")).toBe("dördün yarısı dörde bölünür, üç virgül bir dördü");
    expect(spokenText("-5 derece, saat 14:30 ve 09:00 (-2)", "tr")).toBe("eksi beş derece, saat on dört otuz ve dokuz (eksi iki)");
    expect(spokenText("1980'lerin sonunda 10.000'den fazla", "tr")).toBe("bin dokuz yüz seksenlerin sonunda on binden fazla");
    expect(spokenText("Yıl 1990. Sonra", "tr")).toBe("Yıl bin dokuz yüz doksan. Sonra");
    expect(spokenText("１２ kişi; 1453. Sonra 145. Kanun", "tr")).toBe("on iki kişi; bin dört yüz elli üç. Sonra yüz kırk beş. Kanun");
    expect(spokenText("Ankara'nın 4'ü", "tr")).toBe("Ankaranın dördü");
  });

  it("İngilizce", () => {
    expect(spokenText("1st, 2nd, 3rd, 4th, 21st, 20th, 12th, 5th, 8th, 9th", "en")).toBe("first, second, third, fourth, twenty-first, twentieth, twelfth, fifth, eighth, ninth");
    expect(spokenText("In the 1980s and 90s, 1920's", "en")).toBe("In the nineteen eighties and nineties, nineteen twenties");
    expect(spokenText("1,234 people and 1,5 million", "en")).toBe("one thousand two hundred thirty-four people and one point five million");
    expect(spokenText("-3 at 14:30 and 9:00", "en")).toBe("minus three at fourteen thirty and nine o'clock");
    expect(spokenText("100th and 7s", "en")).toBe("one hundredth and sevens");
  });
});
