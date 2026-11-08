import { describe, it, expect } from "vitest";
import {
  DEFAULT_AUTOPILOT_SETTINGS as D, normalizeAutopilotSettings, dailyProductCap, runProductQuota, nextRunAt, discoveryDue, articleDue, rotate, candidateScore,
  excludeHit, bestTrendChild, defaultAutopilotMarket, parsePlan, categoryPath, parseScreen, itemFailure, isQuotaError, runWasBad, pickBlogTarget,
  istanbulDayStart, istanbulMonthStart, nextIstanbulMonthStart,
} from "./autopilot";

const day = 86400_000;
const t0 = new Date("2026-11-01T12:00:00Z");
const after = (d: number) => new Date(t0.getTime() + d * day);

describe("ayarlar", () => {
  it("eksik ya da geçersiz değerde varsayılana döner, aralığı aşmaz", () => {
    expect(normalizeAutopilotSettings(null)).toEqual(D);
    const s = normalizeAutopilotSettings({ dailyMax: 999, minRating: "x", runEveryHours: 0 });
    expect(s.dailyMax).toBe(30); expect(s.minRating).toBe(D.minRating); expect(s.runEveryHours).toBe(1);
  });
});

describe("yavaş başlangıç", () => {
  it("haftalık artar, tavanı geçmez", () => {
    expect([0, 6, 7, 14, 21, 28, 90].map((d) => dailyProductCap(D, t0, after(d)))).toEqual([2, 2, 4, 6, 8, 10, 10]);
  });
  it("günlük hak bitince çalışma kotası sıfırdır, hak güne yayılır", () => {
    expect(runProductQuota(D, 10, 10)).toBe(0);
    expect(runProductQuota(D, 10, 0)).toBe(3);
    expect(runProductQuota(D, 2, 1)).toBe(1);
  });
  it("sonraki çalışma aralığın ±%20'sinde", () => {
    expect(nextRunAt(D, t0, 0).getTime() - t0.getTime()).toBeCloseTo(4.8 * 3600_000);
    expect(nextRunAt(D, t0, 1).getTime() - t0.getTime()).toBeCloseTo(7.2 * 3600_000);
  });
});

describe("zaman", () => {
  it("İstanbul günü ve ayı UTC+3 ile hesaplanır", () => {
    const n = new Date("2026-10-31T22:30:00Z"); // İstanbul: 1 Kasım 01:30
    expect(istanbulDayStart(n).toISOString()).toBe("2026-10-31T21:00:00.000Z");
    expect(istanbulMonthStart(n).toISOString()).toBe("2026-10-31T21:00:00.000Z");
    expect(nextIstanbulMonthStart(n).toISOString()).toBe("2026-11-30T21:00:00.000Z");
  });
});

describe("zamanlama", () => {
  it("keşif: ilk çalışmada, aralık dolunca ya da havuz azalınca; havuz doluysa yok", () => {
    expect(discoveryDue(D, {}, 0, t0)).toBe(true);
    const state = { lastDiscoverAt: t0.toISOString() };
    expect(discoveryDue(D, state, 50, after(1))).toBe(false);
    expect(discoveryDue(D, state, 50, after(2))).toBe(true);
    expect(discoveryDue(D, state, 5, after(0.3))).toBe(true);
    expect(discoveryDue(D, state, 200, after(30))).toBe(false);
  });
  it("blog: ilk iki hafta seyrek, hata sonrası bekler", () => {
    expect(articleDue(D, {}, t0, after(2))).toBe(false);
    expect(articleDue(D, {}, t0, after(3))).toBe(true);
    expect(articleDue(D, { lastArticleAt: after(3).toISOString() }, t0, after(9))).toBe(false);
    expect(articleDue(D, { lastArticleAt: after(3).toISOString() }, t0, after(11))).toBe(true);
    expect(articleDue(D, { lastArticleAt: after(14).toISOString() }, t0, after(18))).toBe(true);
    expect(articleDue(D, { articleRetryAt: after(5).toISOString() }, t0, after(4))).toBe(false);
  });
  it("kelimeler sırayla döner", () => {
    expect(rotate(["a", "b", "c"], 2, 2)).toEqual({ picked: ["c", "a"], cursor: 1 });
    expect(rotate([], 5, 2)).toEqual({ picked: [], cursor: 0 });
  });
});

describe("eleme", () => {
  it("ilgi puanı satın alma ve rozeti öne alır, bilinmeyen puan getirmez", () => {
    expect(candidateScore({})).toBe(0);
    expect(candidateScore({ bought: 5000, ratings: 100 })).toBeGreaterThan(candidateScore({ ratings: 100 }));
  });
  it("hariç tutma tam kelime eşleşir", () => {
    expect(excludeHit("Yoga Book for Beginners", ["book"])).toBe("book");
    expect(excludeHit("Lenovo Yoga Laptop 14", ["laptop", "lenovo yoga"])).toBe("laptop");
    expect(excludeHit("Facebook Portal Stand", ["book"])).toBeNull();
    expect(excludeHit("Non-slip Yoga Mat", [])).toBeNull();
  });
  it("trend ağacında konuya uyan düğümü seçer, uymuyorsa null", () => {
    const kids = [{ slug: "a/1", name: "Running" }, { slug: "a/2", name: "Yoga" }, { slug: "a/3", name: "Women" }];
    expect(bestTrendChild(kids, "yoga", ["yoga mat", "yoga mat for women"])?.slug).toBe("a/2");
    expect(bestTrendChild([{ slug: "a/1", name: "Running" }], "yoga", ["yoga mat"])).toBeNull();
  });
  it("sitenin kimliğinden ya da dilinden pazaryeri bulur", () => {
    expect(defaultAutopilotMarket({ affiliate: { tags: { "amazon.de": "x" } } })).toEqual({ marketplace: "amazon.de", lang: "de" });
    expect(defaultAutopilotMarket({ affiliate: { lang: "tr" } })).toEqual({ marketplace: "amazon.com.tr", lang: "tr" });
    expect(defaultAutopilotMarket(null)).toEqual({ marketplace: "amazon.com", lang: "en" });
  });
});

describe("plan", () => {
  const deps = [{ slug: "sporting-goods" }];
  it("doğrular: tekrar, bilinmeyen üst kategori ve departman atılır", () => {
    const p = parsePlan({
      keywords: ["yoga mat", "Yoga Mat", "yoga block"], categories: [{ name: "Mats", parent: "Yok" }, { name: "Gear", parent: null }, { name: "Blocks", parent: "Gear" }],
      exclude: ["book"], departments: ["sporting-goods", "evil"],
    }, deps)!;
    expect(p.keywords).toEqual(["yoga mat", "yoga block"]);
    expect(p.categories[0].parent).toBeNull();
    expect(categoryPath(p, 2)).toEqual(["Gear", "Blocks"]);
    expect(p.departments).toEqual(["sporting-goods"]);
  });
  it("kelime ya da kategori yoksa geçersiz", () => {
    expect(parsePlan({ keywords: [], categories: [{ name: "A1" }] }, deps)).toBeNull();
    expect(parsePlan("bozuk", deps)).toBeNull();
  });
});

describe("uygunluk kararı (şüphede ret)", () => {
  it("güven düşükse ret, yanıtta olmayan ürün karar almaz, aralık dışı numara yok sayılır", () => {
    const m = parseScreen({ items: [
      { n: 1, ok: true, confidence: 0.9, category: 2, reason: "mat" },
      { n: 2, ok: true, confidence: 0.5 },
      { n: 9, ok: true, confidence: 1 },
    ] }, 3, 2);
    expect(m.get(0)).toEqual({ ok: true, category: 1, reason: "mat" });
    expect(m.get(1)?.ok).toBe(false);
    expect(m.has(2)).toBe(false);
    expect(m.size).toBe(2);
  });
  it("güven yazılmamışsa kabul edilmez, bozuk yanıt boş döner", () => {
    expect(parseScreen({ items: [{ n: 1, ok: true }] }, 1, 1).get(0)?.ok).toBe(false);
    expect(parseScreen(null, 1, 1).size).toBe(0);
  });
});

describe("hata yönetimi", () => {
  it("3. denemede kalıcı hata", () => {
    expect(itemFailure(0, t0)).toMatchObject({ attempts: 1, final: false });
    expect(itemFailure(1, t0).nextAttemptAt!.getTime()).toBe(t0.getTime() + 24 * 3600_000);
    expect(itemFailure(2, t0)).toEqual({ attempts: 3, final: true, nextAttemptAt: null });
  });
  it("kota hatasını tanır, kötü çalışmayı ayırır", () => {
    expect(isQuotaError("Aylık AI istek kotanız doldu (100).")).toBe(true);
    expect(isQuotaError("HTTP 500")).toBe(false);
    expect(runWasBad({ failures: 3, successes: 1 })).toBe(true);
    expect(runWasBad({ failures: 2, successes: 0 })).toBe(false);
    expect(runWasBad({ failures: 3, successes: 3 })).toBe(false);
  });
});

describe("blog seçimi", () => {
  const it3 = (niche: string, n: number, used = 0) => Array.from({ length: n }, () => ({ niche: ["Gear", niche], articleCount: used }));
  it("yazıya girmemiş en kalabalık nişi seçer, tür sırayla değişir", () => {
    const items = [...it3("Mats", 8), ...it3("Blocks", 3), ...it3("Straps", 9, 1)];
    expect(pickBlogTarget(items, 0)).toMatchObject({ kind: "roundup", category: "Mats" });
    expect(pickBlogTarget(items, 0)!.items).toHaveLength(7);
    expect(pickBlogTarget(items, 1)!.items).toHaveLength(5);
    expect(pickBlogTarget(items, 1)!.kind).toBe("guide");
  });
  it("3 ürün yoksa yazı yok", () => {
    expect(pickBlogTarget(it3("Mats", 2), 0)).toBeNull();
  });
});
