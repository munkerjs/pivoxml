import { describe, expect, it } from "vitest";
import { feedFileName, looksLikeXml } from "./feedFile";

const enc = (s: string) => new TextEncoder().encode(s);

describe("feedFileName", () => {
  it("yüklenen feed dosyasını tanır", () => {
    expect(feedFileName("https://pivoxml.com/uploads/feeds/f-0123456789abcdef0123456789abcdef.xml")).toBe("f-0123456789abcdef0123456789abcdef.xml");
  });
  it("başka adresleri tanımaz", () => {
    expect(feedFileName("https://tedarikci.com/feed.xml")).toBeNull();
    expect(feedFileName("https://pivoxml.com/uploads/feeds/../x.xml")).toBeNull();
    expect(feedFileName("")).toBeNull();
  });
});

describe("looksLikeXml", () => {
  it("XML başlangıcını kabul eder", () => {
    expect(looksLikeXml(enc('<?xml version="1.0"?><a/>'))).toBe(true);
    expect(looksLikeXml(enc("\n  <urunler>"))).toBe(true);
    expect(looksLikeXml(new Uint8Array([0xef, 0xbb, 0xbf, 0x3c]))).toBe(true);
  });
  it("XML olmayanı reddeder", () => {
    expect(looksLikeXml(enc("PK\u0003\u0004"))).toBe(false);
    expect(looksLikeXml(enc("ad;fiyat;stok"))).toBe(false);
  });
});
