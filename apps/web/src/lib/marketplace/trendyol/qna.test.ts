import { describe, expect, it } from "vitest";
import { checkAnswer, mapTrendyolQuestion, qnaPrompt } from "./qna";

describe("checkAnswer", () => {
  it("uzunluk ve iletişim bilgisi kuralları", () => {
    expect(checkAnswer("kısa")).toMatch(/10/);
    expect(checkAnswer("Merhaba, bizi 0532 123 45 67 numaradan arayın.")).toMatch(/telefon/);
    expect(checkAnswer("Merhaba, info@ornek.com adresine yazın lütfen.")).toMatch(/e-posta/);
    expect(checkAnswer("Merhaba, www.ornek.com sitemizde detaylar var.")).toMatch(/web/);
    expect(checkAnswer("Merhaba, ürün 12 adet kalem içerir. İyi alışverişler dileriz.")).toBeNull();
  });
});

describe("mapTrendyolQuestion", () => {
  it("cevap ve kullanıcı adı gizliliği", () => {
    const q = mapTrendyolQuestion({ id: 5, text: "Kaç adet?", userName: "A***", showUserName: false, creationDate: 1764000000000, productName: "Kalem", answer: { text: "12 adet", creationDate: 1764000100000 } });
    expect(q.userName).toBeNull();
    expect(q.answer).toBe("12 adet");
    expect(q.id).toBe("5");
  });
});

describe("qnaPrompt", () => {
  it("ürün bilgisini ve kuralları içerir", () => {
    const p = qnaPrompt({ text: "Mavi mi?", productName: "Kalem" }, { brand: "Edding", stock: 0, description: "<p>Mavi mürekkep</p>" });
    expect(p.user).toContain("Edding");
    expect(p.user).toContain("stokta yok");
    expect(p.user).toContain("Mavi mürekkep");
    expect(p.system).toMatch(/Telefon/);
  });
});
