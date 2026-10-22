import { describe, it, expect } from "vitest";
import { istanbulClock, shouldRunManualFx } from "./manualFx";

describe("günlük kur zamanlaması", () => {
  it("İstanbul saatine göre (UTC+3)", () => {
    expect(istanbulClock(new Date("2026-10-22T12:59:00Z"))).toEqual({ date: "2026-10-22", hour: 15 });
    expect(istanbulClock(new Date("2026-10-22T21:30:00Z"))).toEqual({ date: "2026-10-23", hour: 0 });
  });
  it("16:00'dan önce çalışmaz, sonra günde bir kez", () => {
    expect(shouldRunManualFx(new Date("2026-10-22T12:59:00Z"), null)).toBe(false);
    expect(shouldRunManualFx(new Date("2026-10-22T13:05:00Z"), null)).toBe(true);
    expect(shouldRunManualFx(new Date("2026-10-22T13:05:00Z"), "2026-10-22")).toBe(false);
    expect(shouldRunManualFx(new Date("2026-10-23T14:00:00Z"), "2026-10-22")).toBe(true);
  });
});
