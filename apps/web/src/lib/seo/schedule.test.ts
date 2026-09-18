import { expect, it } from "vitest";
import { seoDueDates } from "./schedule";
const schedule = {
  startAt: "2026-09-19T00:00:00Z",
  endAt: "2026-09-22T00:00:00Z",
  timezone: "Europe/Istanbul",
  workStartHour: 9,
  workEndHour: 18,
};
it("distributes9 products equally over3 local workdays", () => {
  const d = seoDueDates(9, schedule);
  expect(d).toHaveLength(9);
  const days = d.map(x => x.slice(0, 10));
  expect(new Set(days).size).toBe(3);
  for (const x of d)
    expect(new Date(x).getUTCHours()).toBeGreaterThanOrEqual(6);
  expect(d.every(x => new Date(x).getUTCHours() < 15)).toBe(true);
});
it("refuses invalid or empty windows instead of executing immediately", () => {
  expect(() =>
    seoDueDates(1, { ...schedule, workStartHour: 18, workEndHour: 9 })
  ).toThrow();
  expect(() =>
    seoDueDates(1, { ...schedule, endAt: schedule.startAt })
  ).toThrow();
});
