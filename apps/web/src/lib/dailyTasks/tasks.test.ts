import { describe, it, expect } from "vitest";
import type { DailyTaskCounts } from "@velocity/db";
import { buildDailyTasks } from "./tasks";

const counts = (history: [number, number][], pending = { competitionPairs: 50, competitionAiReview: 0, suggestions: 40, strongSuggestions: 10 }): DailyTaskCounts => ({
  history: history.map(([competition, suggestions], i) => ({ day: `2026-10-${String(10 + i).padStart(2, "0")}`, competition, suggestions })),
  pending,
  opportunities: { cheaperCards: 0, cheaperSaving: 0, backupCards: 0, boxOffers: 0, competitorTargets: 0, targetsNeverDiscovered: 0, targetsWatchOff: 0, activeRepriceRules: 0, trackedProducts: 0 },
});

describe("Günlük Görevler", () => {
  it("bugünkü ilerleme ve durum", () => {
    const { tasks } = buildDailyTasks(counts([[0, 0], [12, 3]]));
    expect(tasks.find((t) => t.key === "competition")).toMatchObject({ doneToday: 12, status: "done" });
    expect(tasks.find((t) => t.key === "suggestions")).toMatchObject({ doneToday: 3, status: "todo" });
  });
  it("bekleyen iş yoksa görev boş sayılır ve seriyi bozmaz", () => {
    const { tasks, streak } = buildDailyTasks(counts([[10, 0], [11, 0], [10, 0]], { competitionPairs: 5, competitionAiReview: 0, suggestions: 0, strongSuggestions: 0 }));
    expect(tasks.find((t) => t.key === "suggestions")?.status).toBe("empty");
    expect(streak).toBe(3);
  });
  it("bekleyen yoksa Rekabet görevi AI kararlarını gözden geçirmeye döner", () => {
    const { tasks } = buildDailyTasks(counts([[4, 0]], { competitionPairs: 0, competitionAiReview: 513, suggestions: 3, strongSuggestions: 0 }));
    expect(tasks.find((t) => t.key === "competition")).toMatchObject({ title: "Rekabet Analizi: AI kararlarını gözden geçir", pending: 513, status: "todo", href: "/msc/competition?view=pending&mode=ai_yes" });
  });
  it("seri: bugün bitmediyse dünden sayılır, kopan gün durdurur", () => {
    expect(buildDailyTasks(counts([[10, 10], [3, 1], [10, 12], [10, 10], [2, 0]])).streak).toBe(2);
    expect(buildDailyTasks(counts([[10, 10], [10, 10], [10, 10]])).streak).toBe(3);
  });
});
