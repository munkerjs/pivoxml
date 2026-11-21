import { describe, expect, it } from "vitest";
import {
  istanbulToday, addDays, daysBetween, lastNDays, thisMonth, normalizeRange, previousRange, rangeBounds,
  fillDaily, bucketSeries, marginPct, changePct,
} from "./salesRange";
import { PRODUCT_STATUS_TABS, productStatusTab, productStatusHref, redirectForOldReport } from "./productStatusTabs";

describe("salesRange", () => {
  it("İstanbul günü UTC gece yarısından 3 saat önce döner", () => {
    expect(istanbulToday(new Date("2026-11-20T20:59:00Z"))).toBe("2026-11-20");
    expect(istanbulToday(new Date("2026-11-20T21:01:00Z"))).toBe("2026-11-21");
  });
  it("gün aritmetiği ay/yıl sınırını aşar", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(daysBetween({ from: "2026-11-01", to: "2026-11-30" })).toBe(30);
  });
  it("son 30 gün bugünü dahil eder", () => {
    const r = lastNDays(30, new Date("2026-11-21T10:00:00Z"));
    expect(r).toEqual({ from: "2026-10-23", to: "2026-11-21" });
    expect(daysBetween(r)).toBe(30);
    expect(thisMonth(new Date("2026-11-21T10:00:00Z"))).toEqual({ from: "2026-11-01", to: "2026-11-21" });
  });
  it("bozuk aralık son 30 güne, ters aralık düzelir, 3 yıl sınırı", () => {
    const now = new Date("2026-11-21T10:00:00Z");
    expect(normalizeRange("x", "2026-01-01", now)).toEqual(lastNDays(30, now));
    expect(normalizeRange(undefined, undefined, now)).toEqual(lastNDays(30, now));
    expect(normalizeRange("2026-11-10", "2026-11-01", now)).toEqual({ from: "2026-11-01", to: "2026-11-10" });
    expect(daysBetween(normalizeRange("2010-01-01", "2026-11-21", now))).toBe(1096);
  });
  it("önceki dönem aynı uzunlukta ve hemen öncesinde", () => {
    expect(previousRange({ from: "2026-11-01", to: "2026-11-30" })).toEqual({ from: "2026-10-02", to: "2026-10-31" });
  });
  it("sorgu sınırları İstanbul saatine göre", () => {
    const b = rangeBounds({ from: "2026-11-01", to: "2026-11-02" });
    expect(b.from.toISOString()).toBe("2026-10-31T21:00:00.000Z");
    expect(b.to.toISOString()).toBe("2026-11-02T20:59:59.999Z");
  });
  it("günlük seri boş günleri sıfırla doldurur", () => {
    const pts = fillDaily([{ day: "2026-11-02", v: 5 }], { from: "2026-11-01", to: "2026-11-03" }, (day) => ({ day, v: 0 }));
    expect(pts).toEqual([{ day: "2026-11-01", v: 0 }, { day: "2026-11-02", v: 5 }, { day: "2026-11-03", v: 0 }]);
  });
  it("uzun seri haftalık/aylık kovalanır", () => {
    const days = fillDaily([], { from: "2026-01-01", to: "2026-06-30" }, (day) => ({ day, v: 1 }));
    const w = bucketSeries(days, (a, b) => ({ day: a.day, v: a.v + b.v }));
    expect(w.bucket).toBe("week");
    expect(w.points.reduce((s, p) => s + p.v, 0)).toBe(days.length);
    expect(w.points[0].day).toBe("2025-12-29"); // 1 Ocak 2026 perşembe → haftanın pazartesisi
    const short = bucketSeries(days.slice(0, 30), (a, b) => ({ day: a.day, v: a.v + b.v }));
    expect(short.bucket).toBe("day");
    const long = fillDaily([], { from: "2024-01-01", to: "2026-01-01" }, (day) => ({ day, v: 1 }));
    expect(bucketSeries(long, (a, b) => ({ day: a.day, v: a.v + b.v })).bucket).toBe("month");
  });
  it("marj ve değişim", () => {
    expect(marginPct(25, 100)).toBe(25);
    expect(marginPct(null, 100)).toBeNull();
    expect(marginPct(10, 0)).toBeNull();
    expect(changePct(150, 100)).toBe(50);
    expect(changePct(5, 0)).toBeNull();
  });
});

describe("productStatusTabs", () => {
  it("bilinmeyen sekme ilk sekmeye düşer", () => {
    expect(productStatusTab("removed")).toBe("removed");
    expect(productStatusTab(["404"])).toBe("404");
    expect(productStatusTab("yok")).toBe("new");
    expect(productStatusTab(undefined)).toBe("new");
  });
  it("her eski adresin tekil sekmesi var", () => {
    const keys = PRODUCT_STATUS_TABS.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(PRODUCT_STATUS_TABS.find((t) => t.oldPath === "/reports/unlinked")?.key).toBe("unlinked");
  });
  it("yönlendirme eski sorgu parametrelerini korur, tab'ı ezdirmez", () => {
    expect(productStatusHref("suspicious", { check: "noImage" })).toBe("/reports/products?tab=suspicious&check=noImage");
    expect(redirectForOldReport("removed", { tab: "x", q: ["kalem"] })).toBe("/reports/products?tab=removed&q=kalem");
  });
});
