import { describe, expect, it } from "vitest";
import { isAutoAdoptDue, normalizeEveryHours, normalizeHour, normalizeMaxPerRun } from "./autoSchedule";

const now = new Date("2026-12-03T10:00:00Z");

describe("otomatik devralma zamanlaması", () => {
  it("kapalıysa asla", () => {
    expect(isAutoAdoptDue({ enabled: false }, now, "2026-12-03", 13, null)).toBe(false);
  });
  it("günde bir: saat gelmeden çalışmaz, gelince günde bir kez", () => {
    const s = { enabled: true, everyHours: 24, hour: 14 };
    expect(isAutoAdoptDue(s, now, "2026-12-03", 13, null)).toBe(false);
    expect(isAutoAdoptDue(s, now, "2026-12-03", 14, "2026-12-02")).toBe(true);
    expect(isAutoAdoptDue(s, now, "2026-12-03", 22, "2026-12-03")).toBe(false);
  });
  it("N saatte bir: hiç çalışmadıysa hemen, sonra N saat bekler", () => {
    expect(isAutoAdoptDue({ enabled: true, everyHours: 6 }, now, "2026-12-03", 13, null)).toBe(true);
    expect(isAutoAdoptDue({ enabled: true, everyHours: 6, lastRunAt: "2026-12-03T05:00:00Z" }, now, "2026-12-03", 13, null)).toBe(false);
    expect(isAutoAdoptDue({ enabled: true, everyHours: 6, lastRunAt: "2026-12-03T04:00:00Z" }, now, "2026-12-03", 13, null)).toBe(true);
  });
  it("geçersiz değerler güvenli varsayılana döner", () => {
    expect(normalizeEveryHours(5)).toBe(24);
    expect(normalizeHour(30)).toBe(3);
    expect(normalizeMaxPerRun(0)).toBe(300);
    expect(normalizeMaxPerRun(99999)).toBe(2000);
  });
});
