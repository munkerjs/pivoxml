import { describe, expect, it } from "vitest";
import { dateWindows } from "./dateWindows";

const D = 86_400_000;
describe("dateWindows", () => {
  it("30 gün → 3 parça, her biri 14 günden kısa, uç uca, yeniden eskiye", () => {
    const end = new Date("2026-11-28T14:00:00Z"), since = new Date(end.getTime() - 30 * D);
    const w = dateWindows(since, end);
    expect(w).toHaveLength(3);
    expect(w[0].end.getTime()).toBe(end.getTime());
    expect(w[w.length - 1].start.getTime()).toBe(since.getTime());
    for (let i = 0; i < w.length; i++) {
      expect(w[i].end.getTime() - w[i].start.getTime()).toBeLessThan(14 * D);
      if (i > 0) expect(w[i].end.getTime()).toBe(w[i - 1].start.getTime());
    }
  });
  it("kısa aralık tek parça", () => {
    const end = new Date("2026-11-28T00:00:00Z");
    expect(dateWindows(new Date(end.getTime() - 2 * D), end)).toHaveLength(1);
  });
  it("boş/ters aralık parça üretmez", () => {
    const t = new Date();
    expect(dateWindows(t, t)).toEqual([]);
  });
});
