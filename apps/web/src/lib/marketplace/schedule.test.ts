import { describe, expect, it } from "vitest";
import { mpScheduleDue, mpScheduleNext, mpShouldHold, normalizeMpSchedule, withMpWindow } from "./schedule";
import { mapTrendyolBuybox } from "./storeMirror";

// 2026-11-28 10:30 İstanbul = 07:30 UTC
const NOW = Date.UTC(2026, 10, 28, 7, 30);

describe("gönderim zamanlaması", () => {
  it("normalize: geçersiz → anında; saatler temizlenir; boş saat listesi → 4 saatte bir", () => {
    expect(normalizeMpSchedule(null)).toEqual({ mode: "instant" });
    expect(normalizeMpSchedule({ mode: "interval", everyHours: 5 })).toEqual({ mode: "interval", everyHours: 4 });
    expect(normalizeMpSchedule({ mode: "times", times: ["18:00", "9:00", "09:00", "25:00", "09:00"] })).toEqual({ mode: "times", times: ["09:00", "18:00"] });
    expect(normalizeMpSchedule({ mode: "times", times: [] })).toEqual({ mode: "interval", everyHours: 4 });
  });
  it("aralık: süre dolunca", () => {
    const s = { mode: "interval" as const, everyHours: 2 };
    expect(mpScheduleDue(s, null, NOW)).toBe(true);
    expect(mpScheduleDue(s, new Date(NOW - 3600_000).toISOString(), NOW)).toBe(false);
    expect(mpScheduleDue(s, new Date(NOW - 2 * 3600_000).toISOString(), NOW)).toBe(true);
  });
  it("saatler: İstanbul saatiyle, geçen dilim bir kez", () => {
    const s = { mode: "times" as const, times: ["09:00", "18:00"] };
    // son tur 08:00 İstanbul (05:00 UTC) → 09:00 geçti → zamanı geldi
    expect(mpScheduleDue(s, new Date(Date.UTC(2026, 10, 28, 5, 0)).toISOString(), NOW)).toBe(true);
    // son tur 09:05 İstanbul → 18:00'i bekle
    expect(mpScheduleDue(s, new Date(Date.UTC(2026, 10, 28, 6, 5)).toISOString(), NOW)).toBe(false);
    // gece yarısını geçen: dün 18:00'den önce son tur, bugün 08:00 → dünkü 18:00 kaçmış → gönder
    expect(mpScheduleDue(s, new Date(Date.UTC(2026, 10, 27, 14, 0)).toISOString(), Date.UTC(2026, 10, 28, 5, 0))).toBe(true);
    expect(new Date(mpScheduleNext(s, null, NOW)!).toISOString()).toBe("2026-11-28T15:00:00.000Z");
  });
  it("pencere: zamanlanmış kanalda yalnız pencere açıkken gönderilir", async () => {
    const s = { mode: "interval" as const, everyHours: 4 };
    expect(mpShouldHold({ mode: "instant" }, "c1")).toBe(false);
    expect(mpShouldHold(null, "c1")).toBe(false);
    expect(mpShouldHold(s, "c1")).toBe(true);
    await withMpWindow("c1", async () => { expect(mpShouldHold(s, "c1")).toBe(false); expect(mpShouldHold(s, "c2")).toBe(true); });
    expect(mpShouldHold(s, "c1")).toBe(true);
    expect(mpShouldHold({ mode: "manual" }, "c1")).toBe(true);
  });
});

describe("Trendyol buybox", () => {
  it("yanıt eşlemesi", () => {
    expect(mapTrendyolBuybox({ buyboxInfo: [
      { barcode: "A", buyboxPrice: 734.02, buyboxOrder: 2, hasMultipleSeller: true, secondBuyboxPrice: 829 },
      { barcode: "B", buyboxPrice: 229, buyboxOrder: 1, hasMultipleSeller: false },
      { buyboxOrder: 1 },
    ] })).toEqual([
      { barcode: "A", order: 2, price: 734.02, second: 829, multi: true },
      { barcode: "B", order: 1, price: 229, second: null, multi: false },
    ]);
    expect(mapTrendyolBuybox({})).toEqual([]);
  });
});
