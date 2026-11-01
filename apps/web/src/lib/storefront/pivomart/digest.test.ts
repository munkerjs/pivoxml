import { describe, expect, it } from "vitest";
import { buildDigest, digestText, productScore, type DigestCard } from "./digest";

const card = (id: string, o: Partial<DigestCard> = {}): DigestCard => ({ id, name: `Ürün ${id}`, sku: `S${id}`, brand: "Acme", category: "Bahçe,Ağaçlar", price: 100, stock: 5, imageCount: 1, descLen: 300, ...o });

describe("buildDigest", () => {
  it("kartın kendi kategori yolundan numaralı kategori/marka/ürün üretir", () => {
    const d = buildDigest([
      card("1"), card("2", { brand: "Beta", price: 50 }), card("3", { category: "Bahçe,Tohumlar", stock: 0, imageCount: 0 }), card("4", { category: null, brand: null }),
    ]);
    expect(d.categories.map((c) => [c.ref, c.name, c.count, c.inStock])).toEqual([["C1", "Ağaçlar", 2, 2], ["C2", "Tohumlar", 1, 0]]);
    expect(d.categories[0].path).toBe("Bahçe › Ağaçlar");
    expect(d.brands.map((b) => [b.ref, b.name, b.count])).toEqual([["B1", "Acme", 2], ["B2", "Beta", 1]]);
    expect(d.brands[0].categories).toEqual(["C1", "C2"]);
    expect(d.products.map((p) => p.ref)).toEqual(["P1", "P2", "P3", "P4"]);
    expect(d.products.find((p) => p.id === "4")?.catRef).toBeNull();
    expect(d.stats).toMatchObject({ cards: 4, inStock: 3, withImage: 3, noImage: 1, priceMin: 50, priceMax: 100 });
  });

  it("ağaç verilirse düğümleri kullanır; üst düğüm alt toplamı sayar; ürünler kategoriler arasında dönüşümlü", () => {
    const tree = { nodes: [{ key: "bahce", name: "Bahçe" }, { key: "agac", name: "Ağaçlar", parentKey: "bahce" }, { key: "tohum", name: "Tohumlar", parentKey: "bahce" }, { key: "bos", name: "Boş" }], assign: { a1: "agac", a2: "agac", a3: "agac", t1: "tohum" } };
    const d = buildDigest([card("a1"), card("a2"), card("a3"), card("t1")], { tree, maxProducts: 3 });
    expect(d.categories.map((c) => [c.ref, c.key, c.count, c.parentRef])).toEqual([["C1", "bahce", 4, null], ["C2", "agac", 3, "C1"], ["C3", "tohum", 1, "C1"]]);
    expect(d.categories[1].path).toBe("Bahçe › Ağaçlar");
    // tur 1: agac'tan en güçlü + tohum'dan; tur 2: agac'tan ikinci
    expect(d.products.map((p) => p.catRef)).toEqual(["C2", "C3", "C2"]);
  });

  it("güçlü ürün (stoklu + görselli) öne alınır", () => {
    expect(productScore(card("x", { stock: 0, imageCount: 0 }))).toBeLessThan(productScore(card("y")));
    const d = buildDigest([card("zayif", { stock: 0, imageCount: 0, descLen: 0 }), card("guclu", { stock: 50, imageCount: 4 })], { maxProducts: 1 });
    expect(d.products[0].id).toBe("guclu");
  });

  it("özet metni başvuruları içerir", () => {
    const t = digestText(buildDigest([card("1")]));
    expect(t).toContain("C1 | Ağaçlar");
    expect(t).toContain("B1 | Acme");
    expect(t).toContain("P1 | Ürün 1 | Acme | C1 | 5 | var");
  });
});
