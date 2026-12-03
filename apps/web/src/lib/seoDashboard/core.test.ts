import { describe, expect, it } from "vitest";
import { describedPct, historyDelta, pctChange, positionGain } from "./core";

const pt = (day: string, noDesc: number) => ({ day, shown: 1, base: 10, published: 100, noDesc, indexed: 1 });

describe("seo gösterge yardımcıları", () => {
  it("yüzde değişim", () => {
    expect(pctChange(150, 100)).toBe(50);
    expect(pctChange(5, 0)).toBeNull();
    expect(pctChange(196, 206)).toBe(-4.9);
  });
  it("sıra iyileşmesi pozitif", () => {
    expect(positionGain(12.3, 13.9)).toBe(1.6);
    expect(positionGain(null, 3)).toBeNull();
  });
  it("30 gün önceki nokta, yoksa en eski", () => {
    const h = [pt("2026-10-01", 90), pt("2026-11-02", 80), pt("2026-12-03", 60)];
    expect(historyDelta(h)?.from.day).toBe("2026-11-02");
    expect(historyDelta([pt("2026-12-01", 5), pt("2026-12-03", 4)])?.from.day).toBe("2026-12-01");
    expect(historyDelta([pt("2026-12-03", 4)])).toBeNull();
  });
  it("açıklamalı oran", () => expect(describedPct({ published: 200, noDesc: 50 })).toBe(75));
});
