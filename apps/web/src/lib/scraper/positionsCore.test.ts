import { describe, expect, it } from "vitest";
import { classifyChange, lostDigest, positionFromPrices } from "./positionsCore";

describe("positionsCore", () => {
  it("sıra ve birinci rakip; eşitlikte birinciyiz", () => {
    expect(positionFromPrices("sites", 10, [{ name: "A", price: 11 }, { name: "B", price: 10 }])).toMatchObject({ isFirst: true, rank: 1, leaderName: "B" });
    expect(positionFromPrices("sites", 10, [{ name: "A", price: 9 }, { name: "B", price: 9.5 }])).toMatchObject({ isFirst: false, rank: 3, leaderName: "A", leaderPrice: 9 });
    expect(positionFromPrices("sites", null, [{ name: "A", price: 9 }])).toBeNull();
    expect(positionFromPrices("sites", 10, [{ name: "A", price: 0 }])).toBeNull();
  });
  it("yalnız geçişler", () => {
    const first = { scope: "s", isFirst: true, rank: 1, leaderName: "A", leaderPrice: 11, ourPrice: 10 };
    const behind = { ...first, isFirst: false, rank: 2, leaderPrice: 9 };
    expect(classifyChange(null, behind)).toBeNull();
    expect(classifyChange(first, behind)).toBe("lost");
    expect(classifyChange(behind, first)).toBe("won");
    expect(classifyChange(behind, behind)).toBeNull();
  });
  it("özet bildirim", () => {
    const next = { scope: "x", isFirst: false, rank: 2, leaderName: "Ofiseal.com", leaderPrice: 5.9, ourPrice: 6.18 };
    const d = lostDigest([{ mscId: "m", name: "Kraf İp", platform: "Akakçe", prev: null, next }])!;
    expect(d.title).toBe("Rakip öne geçti (Akakçe)");
    expect(d.body).toContain("Ofiseal.com öne geçti — Kraf İp: rakip 5,90 ₺, siz 6,18 ₺ (2. sıradasınız)");
    expect(lostDigest([])).toBeNull();
    const many = Array.from({ length: 7 }, (_, i) => ({ mscId: `m${i}`, name: `Ü${i}`, platform: "Rakip siteler", prev: null, next }));
    expect(lostDigest(many)!.body).toContain("… ve 2 ürün daha");
  });
});
