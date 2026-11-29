import { describe, expect, it } from "vitest";
import { clampInspectCap, explainIndex, indexCounts, indexStatusOf, needsInspection, parseInspection, queryIndex, type IndexRow, type IndexRowInput } from "./inspect";

const base: IndexRowInput = { impressions: 0, inspectedAt: "2026-11-20T00:00:00Z", verdict: null, coverage: null, state: null, fetch: null, robots: null, googleCanonical: null, userCanonical: null, error: null };

describe("parseInspection", () => {
  it("Google yanıtını ayrıştırır", () => {
    const r = parseInspection({ inspectionResult: { indexStatusResult: { verdict: "PASS", coverageState: "Submitted and indexed", lastCrawlTime: "2026-11-01T10:00:00Z", sitemap: ["https://x/s.xml"], indexingState: "INDEXING_ALLOWED" } } });
    expect(r.verdict).toBe("PASS");
    expect(r.lastCrawlTime).toBe("2026-11-01T10:00:00.000Z");
    expect(r.inSitemap).toBe(true);
  });
  it("boş yanıtta çökmez", () => {
    expect(parseInspection(null).verdict).toBe("");
    expect(parseInspection(null).inSitemap).toBeNull();
  });
});

describe("indexStatusOf", () => {
  it("gösterim alan ürün denetimsiz de görünüyor sayılır", () => expect(indexStatusOf({ ...base, impressions: 3, inspectedAt: null })).toBe("seen"));
  it("denetlenmemiş = sırada", () => expect(indexStatusOf({ ...base, inspectedAt: null })).toBe("pending"));
  it("PASS = dizinde", () => expect(indexStatusOf({ ...base, verdict: "PASS", coverage: "Submitted and indexed" })).toBe("indexed"));
  it("taranmış ama dizinde değil", () => expect(indexStatusOf({ ...base, verdict: "NEUTRAL", coverage: "Crawled - currently not indexed" })).toBe("not_indexed"));
  it("keşfedildi", () => expect(indexStatusOf({ ...base, verdict: "NEUTRAL", coverage: "Discovered - currently not indexed" })).toBe("not_indexed"));
  it("Google bilmiyor", () => expect(indexStatusOf({ ...base, verdict: "NEUTRAL", coverage: "URL is unknown to Google" })).toBe("unknown"));
  it("noindex / kopya = hariç", () => {
    expect(indexStatusOf({ ...base, verdict: "NEUTRAL", coverage: "Excluded by ‘noindex’ tag" })).toBe("excluded");
    expect(indexStatusOf({ ...base, verdict: "NEUTRAL", coverage: "Duplicate, Google chose different canonical than user" })).toBe("excluded");
  });
  it("hata", () => expect(indexStatusOf({ ...base, error: "HTTP 500" })).toBe("error"));
});

describe("explainIndex", () => {
  it("kopya sayfada Google'ın seçtiği adresi söyler", () => {
    const e = explainIndex({ ...base, verdict: "NEUTRAL", coverage: "Duplicate, Google chose different canonical than user", googleCanonical: "https://a/x", userCanonical: "https://a/y" });
    expect(e.reason).toContain("https://a/x");
  });
  it("dizinde ama gösterimsiz → SEO önerisi", () => expect(explainIndex({ ...base, verdict: "PASS" }).advice).toContain("Toplu SEO"));
});

describe("needsInspection", () => {
  const now = Date.parse("2026-11-29T00:00:00Z");
  it("gösterim alan atlanır", () => expect(needsInspection({ impressions: 1, inspectedAt: null, verdict: null, error: null }, now)).toBe(false));
  it("hiç denetlenmemiş", () => expect(needsInspection({ impressions: 0, inspectedAt: null, verdict: null, error: null }, now)).toBe(true));
  it("dizindeki 30 gün bekler", () => {
    expect(needsInspection({ impressions: 0, inspectedAt: "2026-11-10T00:00:00Z", verdict: "PASS", error: null }, now)).toBe(false);
    expect(needsInspection({ impressions: 0, inspectedAt: "2026-10-20T00:00:00Z", verdict: "PASS", error: null }, now)).toBe(true);
  });
  it("dizinde olmayan 7 gün", () => expect(needsInspection({ impressions: 0, inspectedAt: "2026-11-20T00:00:00Z", verdict: "NEUTRAL", error: null }, now)).toBe(true));
});

it("clampInspectCap", () => {
  expect(clampInspectCap(5000)).toBe(1800);
  expect(clampInspectCap(-3)).toBe(0);
  expect(clampInspectCap("x")).toBe(1000);
});

describe("queryIndex", () => {
  const row = (wooId: number, status: IndexRow["status"], name = `Ürün ${wooId}`): IndexRow => ({ wooId, mscId: null, name, sku: null, url: null, path: `/p/${wooId}`, impressions: 0, status, reason: "", advice: "", coverage: null, lastCrawl: null, inspectedAt: null, inSitemap: null });
  const rows = [row(1, "seen"), row(2, "not_indexed"), row(3, "pending"), row(4, "unknown", "Kalem")];
  it("sorunlular süzgeci", () => expect(queryIndex(rows, { filter: "problem", search: "", sort: [], pageIndex: 0, pageSize: 10 }).rows.map((r) => r.wooId)).toEqual([2, 4]));
  it("varsayılan sıra: sorunlu önce", () => expect(queryIndex(rows, { filter: "all", search: "", sort: [], pageIndex: 0, pageSize: 10 }).rows[0].wooId).toBe(2));
  it("arama", () => expect(queryIndex(rows, { filter: "all", search: "kalem", sort: [], pageIndex: 0, pageSize: 10 }).total).toBe(1));
  it("sayımlar", () => expect(indexCounts(rows).pending).toBe(1));
});
