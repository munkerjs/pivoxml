import { describe, expect, it } from "vitest";
import { buildGroups, classifyGroup, type DupCard } from "./core";

const card = (p: Partial<DupCard> & { mscId: string }): DupCard => ({
  name: "Pilot Pıntor Kalem", sku: null, barcode: null, manual: false, supplier: "Güçlü", feedProductId: "fp-" + p.mscId,
  stock: 5, wooId: 1, impressions: 0, createdAt: "2026-01-01", ...p,
});

describe("classifyGroup", () => {
  it("manuel + tedarikçi aynı barkod → merge, manuel kalır", () => {
    const r = classifyGroup([card({ mscId: "f", barcode: "0869" }), card({ mscId: "m", manual: true, feedProductId: null, supplier: null, barcode: "869" })]);
    expect(r).toMatchObject({ kind: "merge", keepId: "m", closeIds: ["f"] });
  });
  it("farklı barkodlar → distinct", () => {
    expect(classifyGroup([card({ mscId: "a", barcode: "1" }), card({ mscId: "b", barcode: "2" })]).kind).toBe("distinct");
  });
  it("biri barkodsuz, aynı tedarikçi → twin; gösterimli kalır", () => {
    const r = classifyGroup([card({ mscId: "a", barcode: "1", sku: "x" }), card({ mscId: "b", sku: "y", impressions: 40 })]);
    expect(r).toMatchObject({ kind: "twin", keepId: "b", closeIds: ["a"] });
  });
  it("gösterim eşitse barkodlu kalır", () => {
    expect(classifyGroup([card({ mscId: "a" }), card({ mscId: "b", barcode: "5" })]).keepId).toBe("b");
  });
  it("farklı barkod + eksik → review", () => {
    expect(classifyGroup([card({ mscId: "a", barcode: "1" }), card({ mscId: "b", barcode: "2" }), card({ mscId: "c" })]).kind).toBe("review");
  });
  it("farklı tedarikçi, farklı stok kodu, barkodsuz → review", () => {
    expect(classifyGroup([card({ mscId: "a", sku: "1", supplier: "A" }), card({ mscId: "b", sku: "2", supplier: "B" })]).kind).toBe("review");
  });
});

describe("buildGroups", () => {
  it("ad büyük/küçük harf ve boşluk farkını birleştirir, tekleri atar, merge önce gelir", () => {
    const g = buildGroups([
      card({ mscId: "1", name: "Kalem  A" }), card({ mscId: "2", name: "kalem a" }),
      card({ mscId: "3", name: "Defter", barcode: "9" }), card({ mscId: "4", name: "DEFTER", manual: true, feedProductId: null, barcode: "9" }),
      card({ mscId: "5", name: "Tek" }),
    ]);
    expect(g.map((x) => x.kind)).toEqual(["merge", "twin"]);
    expect(g[1].cards).toHaveLength(2);
  });
});
