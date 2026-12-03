import { describe, expect, it } from "vitest";
import { DEFAULT_HUNTER_SETTINGS as S, fitsPrinter, printCost, suggestedSale, profitOf, normalizeHunterIdeas, normalizeHunterSettings, buildHunterPrompt, ideaFromData, SEARCH_SITES } from "./core";

describe("printHunter core", () => {
  it("A1 hacmine sığma (döndürerek)", () => {
    expect(fitsPrinter({ w: 240, d: 100, h: 50 })).toBe("yes");
    expect(fitsPrinter({ w: 50, d: 100, h: 250 })).toBe("yes");
    expect(fitsPrinter({ w: 300, d: 100, h: 50 })).toBe("no");
    expect(fitsPrinter({ w: 255, d: 100, h: 50 })).toBe("no"); // 5 mm pay
    expect(fitsPrinter(null)).toBe("unknown");
  });

  it("maliyet: filament (fireli) + enerji + yıpranma + ambalaj + işçilik", () => {
    const c = printCost(100, 2, S);
    expect(c.filament).toBeCloseTo((110 / 1000) * 650, 2); // 71.5
    expect(c.energy).toBe(0.67);
    expect(c.wear).toBe(4);
    expect(c.total).toBeCloseTo(71.5 + 0.67 + 4 + 8 + 10, 1);
    // tabla başına 4 adet: enerji/yıpranma bölünür
    expect(printCost(100, 2, S, 4).wear).toBe(1);
  });

  it("önerilen satış …9 ile biter ve hedef marjı sağlar", () => {
    const sale = suggestedSale(50, S);
    expect(sale % 10).toBe(9);
    expect(profitOf(50, sale, 20).pct).toBeGreaterThanOrEqual(60);
    expect(suggestedSale(1, S)).toBe(19);
  });

  it("ayarlar: bozuk değerde varsayılan, virgüllü sayı okunur", () => {
    const s = normalizeHunterSettings({ filamentPerKg: "720,5", wastePct: "x", targetMarginPct: -5 });
    expect(s.filamentPerKg).toBe(720.5);
    expect(s.wastePct).toBe(S.wastePct);
    expect(s.targetMarginPct).toBe(0);
  });

  it("AI yanıtı: geçersiz kaynak/tekrar/boş başlık atılır, malzeme ve sayılar sınırlanır", () => {
    const out = normalizeHunterIdeas({ ideas: [
      { sources: [1], title: "Kağıt Düzenleyici", material: "pla", colors: 9, sizeMm: { w: 200, d: 100, h: 80 }, grams: 120, hours: 4, searchEn: "paper organizer" },
      { sources: [5], title: "Geçersiz kaynak" },
      { sources: [1, 2], title: "kağıt düzenleyici" },
      { sources: [2], title: "Orijinal Makas Tutucu", material: "ABS" },
      { sources: [1], title: "Zaten Var" },
    ] }, 2, ["Zaten var"]);
    expect(out.map((o) => o.title)).toEqual(["Kağıt Düzenleyici", "Makas Tutucu"]);
    expect(out[0].colors).toBe(4);
    expect(out[0].searchEn).toEqual(["paper organizer"]);
    expect(out[1].material).toBe("PLA");
    expect(out[1].sizeMm).toBeNull();
  });

  it("istem kaynakları numaralar, birlikte alınanları ve tekrar listesini içerir", () => {
    const p = buildHunterPrompt([{ name: "El İşi Kağıdı", category: "Kırtasiye", brand: null, description: "", units: 12, coBought: ["Yapıştırıcı"] }], 3, ["Kalemlik"], "çocuklara yönelik");
    expect(p).toContain("1. El İşi Kağıdı");
    expect(p).toContain("Yapıştırıcı");
    expect(p).toContain("- Kalemlik");
    expect(p).toContain("çocuklara yönelik");
  });

  it("kayıtlı veriden fikir + arama linkleri", () => {
    const i = ideaFromData("Stand", { grams: 30, hours: 1 });
    expect(i.grams).toBe(30);
    expect(SEARCH_SITES[0].url("pen holder")).toContain("keyword=pen%20holder");
  });
});
