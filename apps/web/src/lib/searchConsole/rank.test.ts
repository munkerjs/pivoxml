import { describe, expect, it } from "vitest";
import { bucketCounts, bucketOf, mergeRanks, pagePath, queryRanks, type PageAgg, type ProductPage } from "./rank";

const agg = (page: string, impressions: number, pos: number, clicks = 0, topQuery = "q"): PageAgg => ({ page, clicks, impressions, posSum: pos * impressions, queries: 1, topQuery, topQueryImpr: impressions, topQueryPos: pos });
const P = (wooId: number, url: string, name = `Ürün ${wooId}`): ProductPage => ({ wooId, path: pagePath(url), name, sku: `S${wooId}`, mscId: null });

describe("sıralama takibi", () => {
  it("adres anahtarı", () => {
    expect(pagePath("https://www.ornek.com/urun/kirmizi-kalem/?utm=1#x")).toBe("/urun/kirmizi-kalem");
    expect(pagePath("https://ornek.com/urun/k%C4%B1rm%C4%B1z%C4%B1/")).toBe("/urun/kırmızı");
    expect(pagePath("https://ornek.com/Urun/A")).toBe("/urun/a");
    expect(pagePath("https://ornek.com/")).toBe("/");
  });
  it("kovalar", () => {
    expect(bucketOf(2.9, 10)).toBe("top3");
    expect(bucketOf(10, 10)).toBe("top10");
    expect(bucketOf(15, 10)).toBe("top20");
    expect(bucketOf(35, 10)).toBe("top50");
    expect(bucketOf(70, 10)).toBe("deep");
    expect(bucketOf(5, 0)).toBe("none");
    expect(bucketOf(null, 0)).toBe("none");
  });
  it("birleştirme: www/http varyantları toplanır, hareket hesaplanır, görünmeyen 'none'", () => {
    const products = [P(1, "https://ornek.com/urun/a/"), P(2, "https://ornek.com/urun/b/"), P(3, "https://ornek.com/urun/c/")];
    const cur = [agg("https://ornek.com/urun/a/", 100, 5, 4), agg("https://www.ornek.com/urun/a", 100, 7, 1, "z"), agg("https://ornek.com/urun/b/", 50, 30)];
    const prev = [agg("https://ornek.com/urun/a/", 100, 9), agg("https://ornek.com/urun/b/", 50, 25)];
    const r = mergeRanks(products, cur, prev);
    expect(r[0]).toMatchObject({ impressions: 200, clicks: 5, position: 6, prevPosition: 9, change: 3, bucket: "top10" });
    expect(r[1]).toMatchObject({ position: 30, change: -5, bucket: "top50" });
    expect(r[2]).toMatchObject({ impressions: 0, position: null, change: null, bucket: "none" });
    expect(bucketCounts(r)).toMatchObject({ top10: 1, top50: 1, none: 1 });
  });
  it("süzme, sıralama, sayfalama", () => {
    const products = [P(1, "/a", "Kalem"), P(2, "/b", "Defter"), P(3, "/c", "Silgi")];
    const r = mergeRanks(products, [agg("/a", 10, 2), agg("/b", 100, 40)], [agg("/a", 10, 6), agg("/b", 100, 20)]);
    const q = (o: Partial<Parameters<typeof queryRanks>[1]>) => queryRanks(r, { filter: "all", search: "", sort: [], pageIndex: 0, pageSize: 10, ...o });
    expect(q({}).rows.map((x) => x.wooId)).toEqual([2, 1, 3]);
    expect(q({ filter: "weak" }).rows.map((x) => x.wooId)).toEqual([2, 3]);
    expect(q({ filter: "up" }).rows.map((x) => x.wooId)).toEqual([1]);
    expect(q({ filter: "down" }).rows.map((x) => x.wooId)).toEqual([2]);
    expect(q({ search: "kal" }).rows.map((x) => x.wooId)).toEqual([1]);
    expect(q({ sort: [{ id: "position", desc: false }] }).rows.map((x) => x.wooId)).toEqual([1, 2, 3]);
    expect(q({ sort: [{ id: "position", desc: true }] }).rows.map((x) => x.wooId)).toEqual([2, 1, 3]);
    expect(q({ pageSize: 2, pageIndex: 1 })).toMatchObject({ total: 3, rows: [{ wooId: 3 }] });
  });
});

describe("ürün arama özeti", () => {
  it("varyant adresleri birleşir, aramalar gösterime göre sıralanır", async () => {
    const { productStats } = await import("./rank");
    const s = productStats([{ wooId: 1, path: "/urun/a" }, { wooId: 2, path: "/urun/b" }], [
      { page: "https://ornek.com/urun/a/", query: "kalem", clicks: 2, impressions: 100, posSum: 500 },
      { page: "https://www.ornek.com/urun/a", query: "kalem", clicks: 1, impressions: 100, posSum: 700 },
      { page: "https://ornek.com/urun/a/", query: "mavi kalem", clicks: 0, impressions: 50, posSum: 1000 },
      { page: "https://ornek.com/baska", query: "x", clicks: 9, impressions: 9, posSum: 9 },
    ]);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ wooId: 1, impressions: 250, clicks: 3, position: 8.8 });
    expect(s[0].topQueries).toEqual([{ q: "kalem", i: 200, c: 3, p: 6 }, { q: "mavi kalem", i: 50, c: 0, p: 20 }]);
  });
});
