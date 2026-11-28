import { describe, expect, it } from "vitest";
import { explainRunError, setupSteps } from "./explain";
import { pickCategoryNames } from "@velocity/db";

describe("explainRunError", () => {
  it("prod'daki gerçek hata (soru yok) sade cümleye döner", () => {
    expect(explainRunError("aktif prompt yok").title).toBe("Ölçülecek soru yok");
  });
  it("anahtar / kota / yetki ayrımı", () => {
    expect(explainRunError("Perplexity/Gemini anahtarı yok").title).toContain("anahtarı yok");
    expect(explainRunError("Gemini 429: RESOURCE_EXHAUSTED quota").title).toContain("kotası");
    expect(explainRunError("Gemini 403: API key not valid").title).toContain("reddedildi");
    expect(explainRunError("garip hata").fix).toContain("garip hata");
    expect(explainRunError(null).title).toBe("Ölçüm tamamlanamadı");
  });
});

describe("setupSteps", () => {
  it("adımlar sırayla ve durumla gelir", () => {
    const s = setupSteps({ hasTarget: true, hasEngineKey: true, enabledPrompts: 0, hasSuccessRun: false });
    expect(s.map((x) => x.key)).toEqual(["key", "target", "prompts", "run"]);
    expect(s.map((x) => x.done)).toEqual([true, true, false, false]);
  });
});

describe("pickCategoryNames", () => {
  it("ikinci düzey kategori adlarını sayıya göre toplar", () => {
    expect(pickCategoryNames([
      { path: "Sanatsal Malzemeler,Boya,Akrilik Boya", n: 1528 },
      { path: "Kağıt Ürünleri,Etiketleme Ürünleri,Sticker", n: 1440 },
      { path: "Sanatsal Malzemeler,Boya,Kuru Boya", n: 427 },
      { path: "Yazı Gereçleri > Kalem > Versatil", n: 387 },
      { path: "Oyuncak", n: 5 },
    ], 4)).toEqual(["Boya", "Etiketleme Ürünleri", "Kalem", "Oyuncak"]);
  });
});

describe("kredi bitti", () => {
  it("Gemini 402", () => {
    const r = explainRunError('tüm sağlayıcı çağrıları başarısız — Gemini 402: { "error": { "code": 402, "message": "Your prepayment credits are depleted." } }');
    expect(r.title).toBe("Gemini hesabınızın kredisi bitmiş");
  });
});
