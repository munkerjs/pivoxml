import { expect, it } from "vitest";
import { seoPlanTiming } from "./planTiming";
import { config } from "../../../../lib/seo/testFixtures";
const schedule = {
  ...config.schedule,
  startAt: "2026-09-18T00:00:00Z",
  endAt: "2026-09-21T00:00:00Z",
  timezone: "Europe/Istanbul",
  workStartHour: 9,
  workEndHour: 18,
};
const now = new Date("2026-09-18T05:50:00Z");
it("uses actual due time and work window", () => {
  expect(
    seoPlanTiming(
      "running",
      schedule,
      { nextDueAt: "2026-09-18T05:00:00Z" },
      now
    )
  ).toContain("10 dk");
  expect(
    seoPlanTiming(
      "running",
      schedule,
      { nextDueAt: "2026-09-18T06:30:00Z" },
      now
    )
  ).toContain("40 dk");
});
it("distinguishes queue wait, active work and pause", () => {
  expect(
    seoPlanTiming(
      "running",
      schedule,
      { nextDueAt: now.toISOString() },
      new Date("2026-09-18T07:00:00Z")
    )
  ).toBe("Sırada · çalışma bekleniyor");
  expect(seoPlanTiming("running", schedule, { activeItems: 1 }, now)).toBe(
    "Ürün işleniyor"
  );
  expect(seoPlanTiming("paused", schedule, {}, now)).toBe("Duraklatıldı");
});
it("shows actual completion in plan timezone, never planned end or stale finish for retry", () => {
  const progress = { finishedAt: "2026-09-19T12:34:00Z" };
  expect(seoPlanTiming("completed", schedule, progress, now)).toContain(
    "19.09.2026 15:34"
  );
  expect(seoPlanTiming("completed", schedule, {}, now)).toBe("Tamamlandı");
  expect(seoPlanTiming("running", schedule, progress, now)).not.toContain(
    "Tamamlandı"
  );
});
