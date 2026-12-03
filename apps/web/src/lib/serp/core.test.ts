import { describe, it, expect } from "vitest";
import { parseSerperResponse, pickProductKeyword, serpPromptContext, serpQueryKey, hostOf } from "./core";

const sample = {
  organic: [
    { position: 1, title: "Rakip A Toner", link: "https://www.rakipa.com/toner", snippet: "Hızlı kargo  ile" },
    { position: 2, title: "Bizim Toner", link: "https://faks.com.tr/urun/x", snippet: "Bizim açıklama" },
    { position: 3, title: "", link: "https://bos.com", snippet: "başlıksız atılır" },
    { position: 4, title: "Rakip B", link: "not a url", snippet: "adres bozuk atılır" },
  ],
  peopleAlsoAsk: [{ question: "Toner kaç sayfa basar?" }, { foo: 1 }],
  relatedSearches: [{ query: "hp 85a toner" }],
};

describe("parseSerperResponse", () => {
  it("geçerli organik sonuçları, soruları ve ilgili aramaları ayıklar", () => {
    const s = parseSerperResponse("toner", sample);
    expect(s.organic.map((o) => o.domain)).toEqual(["rakipa.com", "faks.com.tr"]);
    expect(s.organic[0].snippet).toBe("Hızlı kargo ile");
    expect(s.questions).toEqual(["Toner kaç sayfa basar?"]);
    expect(s.related).toEqual(["hp 85a toner"]);
  });
  it("bozuk yanıtta boş döner", () => {
    expect(parseSerperResponse("x", null)).toEqual({ query: "x", organic: [], questions: [], related: [] });
  });
});

describe("serpPromptContext", () => {
  it("kendi sitemizi rakiplerden ayırır ve sıramızı verir", () => {
    const c = serpPromptContext(parseSerperResponse("toner", sample), ["www.faks.com.tr"]);
    expect(c.ourPosition).toBe(2);
    expect(c.competitors.map((x) => x.domain)).toEqual(["rakipa.com"]);
    expect(c.titleLengthMedian).toBe("Rakip A Toner".length);
  });
  it("alt alan adını da kendi site sayar", () => {
    const c = serpPromptContext({ query: "q", organic: [{ position: 1, title: "t", snippet: "", link: "https://m.faks.com.tr", domain: "m.faks.com.tr" }], questions: [], related: [] }, ["faks.com.tr"]);
    expect(c.competitors).toEqual([]);
    expect(c.snippetLengthMedian).toBeNull();
  });
});

describe("pickProductKeyword", () => {
  it("odak kelime önceliklidir", () => {
    expect(pickProductKeyword({ name: "PRINTPEN Toner", focus: " muadil toner " })).toBe("muadil toner");
  });
  it("ürünle ortak kelimesi olan en çok gösterilen Search Console aramasını seçer", () => {
    expect(pickProductKeyword({ name: "PRINTPEN Muadil Toner HP 85A", brand: "PRINTPEN", searchQueries: [{ q: "ilgisiz arama", i: 900 }, { q: "85a toner", i: 50 }, { q: "printpen toner", i: 120 }] })).toBe("printpen toner");
  });
  it("arama yoksa adın ilk 8 kelimesi (parantez ve stok kodu atılır)", () => {
    expect(pickProductKeyword({ name: "Scrikss Tükenmez Kalem (12 Adet) ABCD123456 Mavi" })).toBe("Scrikss Tükenmez Kalem Mavi");
  });
});

describe("yardımcılar", () => {
  it("serpQueryKey Türkçe küçük harf + boşluk", () => {
    expect(serpQueryKey("  İPEK   Kalem ")).toBe("ipek kalem");
  });
  it("hostOf www atar, bozuk adreste boş", () => {
    expect(hostOf("https://WWW.Ornek.com/a")).toBe("ornek.com");
    expect(hostOf("x")).toBe("");
  });
});
