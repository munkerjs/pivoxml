import { describe, it, expect } from "vitest";
import { normalizeBulkOrder, bulkOrderMetaFor, bulkOrderUrlError } from "./schema";

describe("toplu & kurumsal sipariş ayarı", () => {
  it("boş/varsayılan = null, gizle yalnız mod taşır", () => {
    expect(normalizeBulkOrder({})).toBeNull();
    expect(normalizeBulkOrder({ mode: "default", label: "  " })).toBeNull();
    expect(normalizeBulkOrder({ mode: "hide", label: "x" })).toEqual({ mode: "hide" });
  });
  it("alanları temizler, güvensiz adresi atar", () => {
    expect(normalizeBulkOrder({ mode: "show", label: "<b>Kurumsal</b> sipariş", url: "javascript:alert(1)", minQty: "50", wa: "Merhaba {urun}" }))
      .toEqual({ mode: "show", label: "Kurumsal sipariş", minQty: 50, wa: "Merhaba {urun}" });
    expect(normalizeBulkOrder({ url: "mailto:satis@x.com" })).toEqual({ mode: "default", url: "mailto:satis@x.com" });
    expect(bulkOrderUrlError("ftp://x")).toMatch(/https/);
    expect(bulkOrderUrlError("")).toBeNull();
  });
  it("meta yalnız ayar varsa ya da kaldırma bekliyorsa", () => {
    expect(bulkOrderMetaFor({ bulkOrder: null })).toEqual([]);
    expect(bulkOrderMetaFor({ bulkOrder: null }, ["bulkOrder"])).toEqual([{ key: "_pm_bulk", value: "" }]);
    expect(JSON.parse(bulkOrderMetaFor({ bulkOrder: { mode: "hide" } })[0].value)).toEqual({ mode: "hide" });
  });
});
