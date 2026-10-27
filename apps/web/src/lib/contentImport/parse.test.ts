import { describe, it, expect } from "vitest";
import { parseContentImport } from "./parse";

const id = "3464e635-3895-44fd-8f05-e8a33a64f473";
describe("içerik içe aktarma doğrulaması", () => {
  it("geçerli kayıt, kırpma ve tekrar", () => {
    const r = parseContentImport(JSON.stringify([
      { mscId: id, name: "  HP 106A Muadil Toner  ", metaTitle: "x".repeat(100), metaKeywords: ["a", 3, "b"], sources: ["https://hp.com/x", "ftp://no"], confidence: "high" },
      { mscId: id, name: "tekrar" },
      { mscId: "bozuk", name: "x" },
      { mscId: "1d9df6b8-82a4-48b5-b9ef-66ab481b8e92", name: "" },
      { mscId: "2d9df6b8-82a4-48b5-b9ef-66ab481b8e92", metaTitle: "yalnız meta" },
    ]));
    expect(r.items).toHaveLength(2);
    expect(r.items[1]).toMatchObject({ name: null, metaTitle: "yalnız meta" });
    expect(r.items[0]).toMatchObject({ name: "HP 106A Muadil Toner", metaKeywords: ["a", "b"], sources: ["https://hp.com/x"], confidence: "high" });
    expect(r.items[0].metaTitle).toHaveLength(70);
    expect(r.errors).toHaveLength(3);
  });
  it("{ items } biçimi ve bozuk JSON", () => {
    expect(parseContentImport(JSON.stringify({ items: [{ mscId: id, name: "A" }] })).items).toHaveLength(1);
    expect(parseContentImport("{bozuk").errors[0]).toMatch(/JSON okunamadı/);
  });
});
