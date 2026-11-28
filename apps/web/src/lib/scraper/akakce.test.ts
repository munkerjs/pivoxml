import { describe, expect, it } from "vitest";
import { akakcePosition, isAkakceProductUrl, normalizeSeller, ourSellerSet, parseAkakcePage } from "./akakce";

// Akakçe sayfasındaki yapının küçültülmüş eşi (devalue: [0, değer], [1, dizi]).
const pg = (name: string, code: number, price: number, ship?: number, badge?: string) => [0, {
  vdName: [0, name], vdCode: [0, code], price: [0, price], pgName: [0, "Kraf Kart Askı İpi"],
  ...(ship != null ? { shipPrice: [0, ship] } : {}), ...(badge ? { badge: [0, badge] } : {}),
  stock: [0, 255], lastUpdateTime: [0, "2026-11-28T11:13:00+03:00"],
}];
const props = {
  initialPgList: [1, [pg("Ofiseal.com", 5138, 6.2, 115), pg("Faksfotokopi.com", 125, 6.18, 115, "Yetkili Satıcı En Ucuz"), pg("Ofis26.com", 270, 7.5), pg("Markalarofisi.com", 9, 8, 109)]],
  metadata: [0, { name: [0, "Kraf Kart Askı Ipi Metal Klips Siyah 510g"], ctName: [0, "Yaka Kartı İpi"], lowestPrice1M: [0, 6.15] }],
  initialFilter: [0, { info: [0, { prCode: [0, 1132399316], totalPgCount: [0, 4] }] }],
};
const attr = JSON.stringify(props).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
const html = `<html><body><astro-island uid="x" component-export="PgViewContent" renderer-url="r.js" props="${attr}" ssr></astro-island></body></html>`;

describe("akakce", () => {
  it("satıcıları fiyata göre okur, bizi işaretler", () => {
    const p = parseAkakcePage(html, ourSellerSet(["https://faksfotokopi.com/"]))!;
    expect(p.name).toBe("Kraf Kart Askı Ipi Metal Klips Siyah 510g");
    expect(p.totalSellers).toBe(4);
    expect(p.offers.map((o) => o.seller)).toEqual(["Faksfotokopi.com", "Ofiseal.com", "Ofis26.com", "Markalarofisi.com"]);
    expect(p.offers[0]).toMatchObject({ us: true, price: 6.18, ship: 115, badge: "Yetkili Satıcı En Ucuz" });
    expect(p.offers[2].ship).toBeNull();
    const pos = akakcePosition(p);
    expect(pos).toMatchObject({ ourRank: 1, ourPrice: 6.18, sellerCount: 4 });
    expect(pos.leader?.seller).toBe("Ofiseal.com");
  });
  it("rakip ucuzsa sıramız düşer; listede yoksak sıra yok", () => {
    const p = parseAkakcePage(html, ourSellerSet(["Ofis26.com"]))!;
    expect(akakcePosition(p)).toMatchObject({ ourRank: 3, ourPrice: 7.5 });
    expect(akakcePosition(p).leader?.seller).toBe("Faksfotokopi.com");
    expect(akakcePosition(parseAkakcePage(html)!).ourRank).toBeNull();
  });
  it("yapı yoksa null", () => {
    expect(parseAkakcePage("<html>Erişim engellendi</html>")).toBeNull();
  });
  it("adres ve satıcı adı sadeleştirme", () => {
    expect(isAkakceProductUrl("https://www.akakce.com/yaka-karti-ipi/en-ucuz-kraf-kart-fiyati,1132399316.html")).toBe(true);
    expect(isAkakceProductUrl("https://www.akakce.com/yaka-karti-ipi.html")).toBe(false);
    expect(isAkakceProductUrl("https://akakce.com.evil.io/x,1.html")).toBe(false);
    expect(normalizeSeller("www.Faksfotokopi.com")).toBe(normalizeSeller("faksfotokopi.com.tr"));
    expect([...ourSellerSet(["Faks, Ofis26.com\nab"])]).toEqual(["faks", "ofis26"]);
  });
});
