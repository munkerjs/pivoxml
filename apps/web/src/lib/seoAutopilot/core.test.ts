import { describe, expect, it } from "vitest";
import { autopilotStep, fitCountToBudget, istanbulDay, normalizeAutopilotInput, autopilotPlanName, type AutopilotState } from "./core";

const base: AutopilotState = { enabled: true, dailyLimit: 300, trialPlanId: null, trialApproved: false, trialStatus: null, lastStatus: null, remainingUsd: 20, freeModel: false };

describe("autopilotStep", () => {
  it("kapalıyken bekler", () => expect(autopilotStep({ ...base, enabled: false }).kind).toBe("wait"));
  it("ilk turda 20 ürünlük deneme kurar", () => expect(autopilotStep(base)).toEqual({ kind: "trial", count: 20 }));
  it("deneme sürerken ve onaysızken bekler", () => {
    const s = { ...base, trialPlanId: "t", lastStatus: "running", trialStatus: "running" };
    expect(autopilotStep(s)).toEqual({ kind: "wait", reason: "Önceki plan hâlâ sürüyor." });
    const done = { ...s, lastStatus: "completed", trialStatus: "completed" };
    expect(autopilotStep(done)).toEqual({ kind: "wait", reason: "Deneme sonuçları onayınızı bekliyor." });
  });
  it("onaydan sonra günlük adet kadar plan kurar (sınırlar içinde)", () => {
    const s = { ...base, trialPlanId: "t", trialApproved: true, lastStatus: "completed" };
    expect(autopilotStep(s)).toEqual({ kind: "daily", count: 300 });
    expect(autopilotStep({ ...s, dailyLimit: 5000 })).toEqual({ kind: "daily", count: 1000 });
  });
  it("açık plan (duraklatılmış/bütçe) yeni planı engeller", () => {
    for (const st of ["paused", "budget_paused", "draft"]) expect(autopilotStep({ ...base, trialPlanId: "t", trialApproved: true, lastStatus: st }).kind).toBe("wait");
  });
  it("bütçe bitince bekler; ücretsiz modelde bütçe sınırı yok", () => {
    const s = { ...base, trialPlanId: "t", trialApproved: true, lastStatus: "completed", remainingUsd: 0.01 };
    expect(autopilotStep(s).kind).toBe("wait");
    expect(autopilotStep({ ...s, freeModel: true }).kind).toBe("daily");
  });
});

describe("fitCountToBudget", () => {
  it("bütçeye sığıyorsa aynen", () => expect(fitCountToBudget(300, 3, 10)).toBe(300));
  it("aşıyorsa orantılı küçültür", () => expect(fitCountToBudget(300, 6, 2)).toBe(95));
  it("bütçe yoksa 0, ücretsiz (0 maliyet) aynen", () => {
    expect(fitCountToBudget(300, 6, 0)).toBe(0);
    expect(fitCountToBudget(300, 0, 0)).toBe(300);
  });
});

describe("yardımcılar", () => {
  it("İstanbul günü UTC gece yarısından önce ertesi gün olur", () => expect(istanbulDay(new Date("2026-12-03T22:30:00Z"))).toBe("2026-12-04"));
  it("girdi doğrulama", () => {
    expect(normalizeAutopilotInput({ enabled: true, dailyLimit: "300", monthlyBudgetUsd: "12.345" })).toEqual({ enabled: true, dailyLimit: 300, monthlyBudgetUsd: 12.35 });
    expect(() => normalizeAutopilotInput({ dailyLimit: 5, monthlyBudgetUsd: 1 })).toThrow();
    expect(() => normalizeAutopilotInput({ dailyLimit: 100, monthlyBudgetUsd: -1 })).toThrow();
  });
  it("plan adı", () => expect(autopilotPlanName("trial", "2026-12-04", "Lider")).toBe("SEO Otopilot · Lider · 2026-12-04 · deneme"));
});
