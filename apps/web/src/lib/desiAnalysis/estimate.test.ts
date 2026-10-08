import { describe, expect, it, vi } from "vitest";
import { aiEstimateBatch, basisHash, DEFAULT_BULKY_KEYWORDS, isBulky, needsAi, parseAiDims, type EstimateInput } from "./estimate";

const p = (o: Partial<EstimateInput> = {}): EstimateInput => ({ mscId: "a", name: "Kalem", category: "Kırtasiye", brand: null, weight: null, en: null, boy: null, yukseklik: null, ...o });

describe("needsAi", () => {
  it("kart ölçüsü tamsa ya da elle girilmişse AI'a gitmez", () => {
    expect(needsAi(p({ en: 10, boy: 10, yukseklik: 5 }), null, DEFAULT_BULKY_KEYWORDS)).toBe(false);
    expect(needsAi(p(), { source: "manual", basisHash: null }, DEFAULT_BULKY_KEYWORDS)).toBe(false);
  });
  it("ağırlığı olan hacimsiz ürün ağırlıkla hesaplanır; hacimli ya da ağırlıksız → AI", () => {
    expect(needsAi(p({ weight: 0.2 }), null, DEFAULT_BULKY_KEYWORDS)).toBe(false);
    expect(needsAi(p({ name: "ATX Bilgisayar Kasası", weight: 6 }), null, DEFAULT_BULKY_KEYWORDS)).toBe(true);
    expect(needsAi(p({ name: "Kalem" }), null, DEFAULT_BULKY_KEYWORDS)).toBe(true);
  });
  it("aynı veriye dayalı AI tahmini varsa tekrar gitmez; ad değişince gider", () => {
    const prod = p({ name: "Kablo Kanalı 40x40" });
    expect(needsAi(prod, { source: "ai", basisHash: basisHash(prod) }, DEFAULT_BULKY_KEYWORDS)).toBe(false);
    expect(needsAi({ ...prod, name: "Kablo Kanalı 60x60" }, { source: "ai", basisHash: basisHash(prod) }, DEFAULT_BULKY_KEYWORDS)).toBe(true);
  });
  it("Türkçe büyük/küçük harf duyarsız", () => {
    expect(isBulky({ name: "MONİTÖR 27\"", category: null }, ["monitör"])).toBe(true);
  });
});

describe("AI cevabı", () => {
  const items = [p({ mscId: "x" }), p({ mscId: "y" }), p({ mscId: "z" })];
  it("geçerli öğeleri alır, uç/eksik değerleri atar", () => {
    const m = parseAiDims('```json\n{"items":[{"i":0,"en":60,"boy":50,"yukseklik":40,"weightKg":8,"confidence":0.8},{"i":1,"en":9999,"boy":1,"yukseklik":1},{"i":2,"en":20,"boy":10}]}\n```', items);
    expect([...m.keys()]).toEqual(["x"]);
    expect(m.get("x")).toEqual({ en: 60, boy: 50, yukseklik: 40, weight: 8, confidence: 0.8 });
    expect(parseAiDims("bozuk", items).size).toBe(0);
  });
  it("kota/özellik etiketiyle çağrılır (kota generateText içinde kontrol edilir)", async () => {
    const gen = vi.fn().mockResolvedValue('{"items":[{"i":0,"en":30,"boy":20,"yukseklik":10}]}');
    const m = await aiEstimateBatch({ provider: "anthropic", modelId: "m", apiKey: "k", tenantId: "t" } as never, [items[0]], gen);
    expect(m.get("x")?.en).toBe(30);
    expect(gen.mock.calls[0][4]).toMatchObject({ json: true, feature: "desi-estimate" });
    expect(gen.mock.calls[0][4].quotaReserved).toBeUndefined();
  });
});
