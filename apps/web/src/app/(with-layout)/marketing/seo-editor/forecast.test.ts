import { describe, it, expect } from "vitest";
import { seoForecast } from "./forecast";
const schedule = {
  startAt: "2026-09-18T06:00:00Z",
  endAt: "2026-09-20T15:00:00Z",
  timezone: "Europe/Istanbul",
  workStartHour: 9,
  workEndHour: 18,
};
const progress = {
  total: 100,
  completed: 20,
  failed: 5,
  review: 0,
  skipped: 0,
  unknown: 0,
  generated: 20,
  verifiedTargets: 10,
};
describe("Kalıcı SEO ilerlemesinden bitiş tahmini", () => {
  it("hataları başarıya dönüştürmeden kalan işlemi hesaplar", () => {
    const result = seoForecast(
      progress,
      schedule,
      "running",
      new Date("2026-09-18T07:00:00Z")
    );
    expect(result.remaining).toBe(75);
    expect(result.processed).toBe(25);
    expect(result.estimatedAt).toBe("2026-09-18T10:00:00.000Z");
  });
  it("işlem yokken veya duraklatılmışken tahmin uydurmaz", () => {
    expect(
      seoForecast({ ...progress, completed: 0, failed: 0 }, schedule, "running")
        .estimatedAt
    ).toBeNull();
    expect(seoForecast(progress, schedule, "paused").estimatedAt).toBeNull();
  });
  it("hedef tarihi geçmiş kalan işi gecikmiş gösterir", () => {
    const result = seoForecast(
      progress,
      schedule,
      "running",
      new Date("2026-09-21T06:00:00Z")
    );
    expect(result.delayed).toBe(true);
  });
  it("mesai dışındaki tahmini sonraki çalışma penceresine taşır", () => {
    const result = seoForecast(
      progress,
      schedule,
      "running",
      new Date("2026-09-18T09:00:00Z")
    );
    expect(result.estimatedAt).toBe("2026-09-19T06:00:00.000Z");
  });
});
