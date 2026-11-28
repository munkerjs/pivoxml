import { describe, expect, it } from "vitest";
import { compareSite, compareSites, siteSummary } from "./siteCompare";

const X = { channelId: "X", name: "X", price: 100, base: 100 };
const Z = { channelId: "Z", name: "Z", price: 80, base: 80 };

describe("compareSite", () => {
  it("yalnız siteye bağlı rakiplerle kıyaslar", () => {
    const offers = [
      { linkId: "a", channelIds: ["X"], price: 90, pack: 1 },
      { linkId: "b", channelIds: ["Z"], price: 70, pack: 1 },
    ];
    const x = compareSite(X, offers, 1);
    expect(x.bestLinkId).toBe("a");
    expect(x.status).toBe("expensive");
    expect(x.rank).toBe(2);
    expect(x.competitors).toBe(1);
  });
  it("rakip yoksa nodata", () => {
    expect(compareSite(X, [], 1).status).toBe("nodata");
  });
  it("otomatik fiyat işaretlenir", () => {
    expect(compareSite({ ...X, base: 110 }, [], 1).repriced).toBe(true);
  });
});

describe("compareSites", () => {
  it("en az bir sitede ucuzsak satır o siteyi gösterir", () => {
    const offers = [{ linkId: "a", channelIds: [], price: 90, pack: 1 }];
    const r = compareSites([X, Z], offers, 1);
    expect(r.pick?.channelId).toBe("Z");
    expect(r.pick?.status).toBe("cheaper");
    expect(siteSummary(r.perSite)).toBe("2 sitenin 1'inde en ucuz");
  });
  it("hiç kıyas yoksa ilk site, özet yok", () => {
    const r = compareSites([X], [], 1);
    expect(r.pick?.channelId).toBe("X");
    expect(siteSummary(r.perSite)).toBeNull();
  });
});
