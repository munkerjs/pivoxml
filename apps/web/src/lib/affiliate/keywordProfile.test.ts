import { describe, it, expect } from "vitest";
import { historicalRange, matchesKeywordProfile, normalizeKeywordProfile as P, profileSignature, volumeChanges } from "./keywordProfile";

const k = (x: object = {}) => ({ text: "diy shelf ideas", avgMonthlySearches: 500, competition: "MEDIUM", competitionIndex: 50, change3m: 25, changeYoy: 0, lowBid: 1, highBid: 3, avgCpc: 2, ...x });

describe("kelime profili", () => {
  it("boş profil her kelimeyi geçirir ve imzası boştur", () => {
    expect(profileSignature(P(null))).toBe("");
    expect(matchesKeywordProfile(k({ avgMonthlySearches: null }), P(null))).toBe(true);
  });
  it("örnek profil: 10-1000 arama, orta rekabet, 3 ayda en az %20", () => {
    const p = P({ volume: { min: 10, max: 1000 }, competition: ["MEDIUM"], change3m: { min: 20 } });
    expect(matchesKeywordProfile(k(), p)).toBe(true);
    expect(matchesKeywordProfile(k({ avgMonthlySearches: 1001 }), p)).toBe(false);
    expect(matchesKeywordProfile(k({ competition: "HIGH" }), p)).toBe(false);
    expect(matchesKeywordProfile(k({ change3m: 19 }), p)).toBe(false);
  });
  it("değeri bilinmeyen kelime dolu aralığı sağlamaz", () => {
    expect(matchesKeywordProfile(k({ change3m: null }), P({ change3m: { min: 0 } }))).toBe(false);
  });
  it("içermeli, içermemeli, kelime sayısı", () => {
    expect(matchesKeywordProfile(k(), P({ include: "bench, shelf" }))).toBe(true);
    expect(matchesKeywordProfile(k(), P({ include: "bench" }))).toBe(false);
    expect(matchesKeywordProfile(k(), P({ exclude: "shelf" }))).toBe(false);
    expect(matchesKeywordProfile(k(), P({ words: { max: 2 } }))).toBe(false);
  });
  it("0 geçerli sınırdır, geçersiz değer yok sayılır", () => {
    expect(P({ changeYoy: { min: 0, max: "x" } }).changeYoy).toEqual({ min: 0, max: null });
    expect(P({ competition: ["LOW", "X"] }).competition).toEqual(["LOW"]);
  });
});

describe("değişim sütunları", () => {
  const months = ["SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER", "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER"];
  const rows = months.map((month, i) => ({ month, year: i < 4 ? 2025 : 2026, monthlySearches: 100 + i * 10 }));
  it("3 aylık ve yıllık değişimi hesaplar", () => {
    expect(volumeChanges(rows)).toEqual({ change3m: Math.round(((220 - 200) / 200) * 100), changeYoy: 120 });
  });
  it("eksik veride null döner, sıfır tabanda bölmez", () => {
    expect(volumeChanges([])).toEqual({ change3m: null, changeYoy: null });
    expect(volumeChanges(rows.slice(-3).map((r, i) => ({ ...r, monthlySearches: i === 0 ? 0 : 10 })))).toEqual({ change3m: null, changeYoy: null });
  });
  it("yıl değişiminde doğru pencereyi ister", () => {
    expect(historicalRange(new Date("2026-02-15T00:00:00Z"))).toEqual({ start: { year: 2024, month: "NOVEMBER" }, end: { year: 2026, month: "JANUARY" } });
  });
});
