import { describe, it, expect } from "vitest";
import {
  DEFAULT_AUTOPILOT_SETTINGS as D, normalizeAutopilotSettings, nextRunAt, discoveryDue, rotate, candidateScore,
  excludeHit, bestTrendChild, defaultAutopilotMarket, parsePlan, categoryPath, parseScreen, itemFailure, isQuotaError, runWasBad, pickBlogTarget, pinBoardDecision, MAX_AUTO_BOARDS,
  istanbulDayStart, istanbulMonthStart, nextIstanbulMonthStart, preselectKeywordIdeas, keywordSeeds, parseKeywordScreen, discoveryKeywords, keywordForSource, nextBlogKeyword, type AutopilotPlan,
} from "./autopilot";

const day = 86400_000;
const t0 = new Date("2026-11-01T12:00:00Z");
const after = (d: number) => new Date(t0.getTime() + d * day);

describe("ayarlar", () => {
  it("eksik ya da geçersiz değerde varsayılana döner, aralığı aşmaz", () => {
    expect(normalizeAutopilotSettings(null)).toEqual(D);
    const s = normalizeAutopilotSettings({ articlesPerHour: 999, minRating: "x", productsPerHour: -1 });
    expect(s.articlesPerHour).toBe(10); expect(s.minRating).toBe(D.minRating); expect(s.productsPerHour).toBe(0);
  });
});

describe("yavaş başlangıç", () => {
  it("sonraki çalışma yaklaşık bir saat sonra", () => {
    expect(nextRunAt(t0, 0).getTime() - t0.getTime()).toBeCloseTo(0.95 * 3600_000);
    expect(nextRunAt(t0, 1).getTime() - t0.getTime()).toBeCloseTo(1.05 * 3600_000);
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
  it("az ürünle de yazar: 3'ten azsa rehber, DIY tek ürünle olur", () => {
    expect(pickBlogTarget(it3("Mats", 2), 0)).toMatchObject({ kind: "guide" });
    expect(pickBlogTarget(it3("Mats", 1), 0, "diy")).toMatchObject({ kind: "project" });
  });
  it("kullanılmış ürünler yalnız yeni kelime varsa yeniden kullanılır, kullanılmamış önce gelir", () => {
    const used = it3("Mats", 2, 1);
    expect(pickBlogTarget(used, 0, "diy")).toBeNull();
    expect(pickBlogTarget(used, 0, "diy", true)).toMatchObject({ kind: "project" });
    expect(pickBlogTarget([...it3("Mats", 3, 2), ...it3("Blocks", 1)], 0, "diy", true)).toMatchObject({ category: "Blocks" });
  });
});

describe("anahtar kelimeler", () => {
  const idea = (text: string, v: number | null, c: string | null = "LOW") => ({ text, avgMonthlySearches: v, competition: c });
  const plan: AutopilotPlan = { keywords: ["yoga mat"], categories: [], exclude: [], departments: [], trendNodes: [], seoKeywords: [
    { text: "best yoga mat", volume: 900, competition: "LOW", type: "product" }, { text: "diy yoga mat holder", volume: 200, competition: "LOW", type: "info" }, { text: "yoga corner ideas", volume: 300, competition: "LOW", type: "info" },
  ] };
  it("hacimsiz, tek kelimelik, tekrar eden ve hariç tutulanı atar", () => {
    const r = preselectKeywordIdeas([idea("yoga", 9000), idea("yoga mat bag", 500), idea("Yoga Mat Bag", 400), idea("yoga book deals", 900), idea("yoga wall art", 10), idea("yoga mat strap", null)], ["book"]);
    expect(r.map((x) => x.text)).toEqual(["yoga mat bag"]);
  });
  it("AI yanıtında olmayan ve türü geçersiz kelime alınmaz", () => {
    const ideas = [idea("a b", 100), idea("c d", 100), idea("e f", 100)];
    const r = parseKeywordScreen({ items: [{ n: 1, type: "info" }, { n: 2, type: "x" }, { n: 9, type: "product" }] }, ideas);
    expect(r.map((k) => k.text)).toEqual(["a b"]);
    expect(parseKeywordScreen(null, ideas)).toEqual([]);
  });
  it("keşif ürün kelimelerini kullanır, Planlayıcı yoksa plana döner", () => {
    expect(discoveryKeywords(plan)).toEqual(["best yoga mat"]);
    expect(discoveryKeywords({ ...plan, seoKeywords: undefined })).toEqual(["yoga mat"]);
  });
  it("ürünün hedef kelimesini kaynağından bulur", () => {
    expect(keywordForSource("Arama: best yoga mat", plan)).toBe("best yoga mat");
    expect(keywordForSource("Çok Satanlar: x", plan)).toBeNull();
  });
  it("blog kelimesi bilgi amaçlıyı öne alır, kullanılanı tekrar etmez", () => {
    expect(nextBlogKeyword(plan, [])).toEqual({ text: "diy yoga mat holder", related: ["best yoga mat", "yoga corner ideas"] });
    expect(nextBlogKeyword(plan, ["diy yoga mat holder"])?.text).toBe("yoga corner ideas");
    expect(nextBlogKeyword(plan, ["best yoga mat", "diy yoga mat holder", "yoga corner ideas"])).toBeNull();
  });
  it("DIY türünde blog proje olur", () => {
    expect(pickBlogTarget(Array.from({ length: 5 }, () => ({ niche: ["Mats"], articleCount: 0 })), 0, "diy")).toMatchObject({ kind: "project" });
  });
});

describe("Pinterest pano kararı", () => {
  const boards = [{ id: "1", name: "Wall Shelves" }, { id: "2", name: "baby nursery" }, { id: "3", name: "Home DIY" }];
  it("aynı adlı panoyu kullanır (büyük harf ve çoğul farkı önemsiz)", () => {
    expect(pinBoardDecision("WALL SHELVE", "home diy", boards, 0)).toMatchObject({ boardId: "1" });
  });
  it("benzemeyen konuda ilgisiz panoya pinlemez, yenisini açar", () => {
    expect(pinBoardDecision("Baby Toys", "home diy", boards, 0)).toMatchObject({ create: "Baby Toys" });
  });
  it("üst sınırda yeni pano açmaz, konunun panosuna düşer", () => {
    expect(pinBoardDecision("Rugs", "home diy", boards, MAX_AUTO_BOARDS)).toMatchObject({ boardId: "3" });
  });
});

describe("DIY anahtar kelimeleri", () => {
  const idea = (text: string, v: number) => ({ text, avgMonthlySearches: v, competition: "LOW" });
  it("listenin yarısı proje aramalarına ayrılır", () => {
    const ideas = [...Array.from({ length: 10 }, (_, i) => idea(`tool box model ${i}`, 90000)), idea("diy shelf ideas", 100), idea("how to build a bench", 90)];
    const r = preselectKeywordIdeas(ideas, [], 4).map((i) => i.text);
    expect(r).toContain("diy shelf ideas");
    expect(r).toContain("how to build a bench");
    expect(r).toHaveLength(4);
  });
  it("DIY sitede proje tohumları eklenir, diğerinde değişmez", () => {
    expect(keywordSeeds(["a"], "home diy", "diy")).toEqual(["diy home", "home ideas", "easy home projects", "how to make home", "a"]);
    expect(keywordSeeds(["a"], "yoga", "mixed")).toEqual(["a"]);
  });
  it("DIY blog ürün kelimesine düşmez", () => {
    const plan = { seoKeywords: [{ text: "snap on tool box", volume: 1, competition: null, type: "product" as const }] } as AutopilotPlan;
    expect(nextBlogKeyword(plan, [], true)).toBeNull();
    expect(nextBlogKeyword(plan, [])?.text).toBe("snap on tool box");
  });
});
