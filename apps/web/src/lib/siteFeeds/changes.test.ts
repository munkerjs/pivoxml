import { describe, expect, it } from "vitest";
import { diffSnapshots, REMOVED_SITE, type Snapshot } from "./changes";
import { buildPlatformFeed } from "./build";
import { wooToRow, buildCategoryPaths } from "./mapWoo";
import { sanitizeFilters, sanitizeRules, sanitizeSettings } from "./platform";

const snap = (items: Snapshot["items"]): Snapshot => ({ v: 1, items });

describe("feed değişiklik günlüğü (fark)", () => {
  it("eklenen / kaldırılan / fiyat / stok / durum; değişmeyen yazılmaz", () => {
    const prev = snap({ A: [1, "A", 100, 5, "in_stock"], B: [2, "B", 50, 3, "in_stock"], C: [3, "C", 10, 1, "in_stock"], D: [4, "D", 20, 2, "in_stock"] });
    const next = snap({ A: [1, "A", 110, 5, "in_stock"], B: [2, "B", 50, 0, "out_of_stock"], D: [4, "D", 20.001, 2, "in_stock"], E: [5, "E", 9.9, 7, "in_stock"] });
    const d = diffSnapshots(prev, next, { C: "f_stock" });
    expect(d.map((x) => [x.itemId, x.kinds])).toEqual([["A", ["price"]], ["B", ["stock", "availability"]], ["E", ["added"]], ["C", ["removed"]]]);
    expect(d[0]).toMatchObject({ oldPrice: 100, newPrice: 110 });
    expect(d[3]).toMatchObject({ reason: "f_stock", oldPrice: 10, newPrice: null });
    expect(diffSnapshots(prev, snap({}), {}).every((x) => x.reason === REMOVED_SITE)).toBe(true);
  });
  it("üretim özeti: girenler kimlikle, girmeyenin nedeni kayıtlı", () => {
    const cats = buildCategoryPaths([]);
    const row = wooToRow({ id: 7, type: "simple", status: "publish", sku: "S7", name: "Ürün", images: [{ src: "https://x/a.jpg" }], regular_price: "100", sale_price: "90", on_sale: true, stock_status: "instock", stock_quantity: 4 }, cats);
    const cfg = { siteName: "X", siteUrl: "https://x", pricesTaxInclusive: true, taxRates: {}, siteFreeShippingMin: 0, currency: "TRY" };
    const spec = (minStock: number | null) => ({ platform: "akakce" as const, settings: sanitizeSettings({}), filters: sanitizeFilters({ minStock }), rules: sanitizeRules([]) });
    expect(buildPlatformFeed([row], cfg, spec(null)).snapshot.items).toEqual({ S7: [7, "Ürün", 90, 4, "in_stock"] });
    expect(buildPlatformFeed([row], cfg, spec(5)).skipReasons).toEqual({ S7: "f_stock" });
  });
});
