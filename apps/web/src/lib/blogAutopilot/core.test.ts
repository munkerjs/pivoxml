import { describe, expect, it } from "vitest";
import { blogAutopilotDueToday, isoWeekday, normalizeBlogAutopilotInput, postingWeekdays } from "./core";

describe("blog otopilot kuralları", () => {
  it("haftalık sayı gün listesine yayılır ve sınırlanır", () => {
    expect(postingWeekdays(2)).toEqual([2, 5]);
    expect(postingWeekdays(0)).toHaveLength(1);
    expect(postingWeekdays(20)).toHaveLength(7);
  });
  it("ISO hafta günü", () => {
    expect(isoWeekday("2026-12-03")).toBe(4); // Perşembe
    expect(isoWeekday("2026-12-06")).toBe(7); // Pazar
  });
  it("yazı günü + saat 09:00 İstanbul", () => {
    expect(blogAutopilotDueToday(2, "2026-12-01", new Date("2026-12-01T07:00:00Z"))).toBe(true); // Salı 10:00
    expect(blogAutopilotDueToday(2, "2026-12-01", new Date("2026-12-01T05:00:00Z"))).toBe(false); // 08:00
    expect(blogAutopilotDueToday(2, "2026-12-03", new Date("2026-12-03T10:00:00Z"))).toBe(false); // Perşembe yazı günü değil
  });
  it("ayar doğrulama", () => {
    expect(normalizeBlogAutopilotInput({ enabled: true, postsPerWeek: 3, targetStatus: "x", lengthKey: "?", categoryIds: [4, "4", -1, 7] }))
      .toEqual({ enabled: true, postsPerWeek: 3, targetStatus: "draft", lengthKey: "normal", categoryIds: [4, 7] });
    expect(() => normalizeBlogAutopilotInput({ postsPerWeek: 9 })).toThrow();
  });
});
