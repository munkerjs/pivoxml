import { describe, expect, it } from "vitest";
import { exportRowToJson, exportRowToSheet, tableToContentList } from "./table";
import { parseContentImport, parseContentList } from "./parse";

const id = "3464e635-3895-44fd-8f05-e8a33a64f473";
const row = {
  id, name: "XBOX CE285A", sku: "X1", barcode: "0123", brand: "XBox", category: "Toner", metaTitle: null, metaDescription: null,
  metaKeywords: ["toner", "hp 85a"], shortDescription: "<p>kısa</p>", longDescription: null, sefUrl: "xbox-ce285a", image: null,
  supplier: "Aksel", supplierProductName: "XBOX CE285A SİYAH", siteUrl: null, lockedFields: [],
};

describe("içerik tablo biçimi", () => {
  it("dışa aktarılan Excel aynen geri okunur (bağlam kolonları yok sayılır)", () => {
    const rec = exportRowToSheet(row, { descriptions: true });
    const headers = Object.keys(rec);
    const cells = headers.map((h) => String(rec[h] ?? ""));
    const { list, error } = tableToContentList(headers, [cells]);
    expect(error).toBeUndefined();
    const { items } = parseContentList(list);
    expect(items[0]).toMatchObject({ mscId: id, name: "XBOX CE285A", metaKeywords: ["toner", "hp 85a"], shortDescription: "<p>kısa</p>", longDescription: null, metaTitle: null });
  });

  it("Türkçe başlık eşleri, liste ayraçları ve güven etiketi", () => {
    const { list } = tableToContentList(
      ["kart id", "Yeni Ürün Adı", "Uyumlu Yazıcılar", "Kaynaklar", "Güven", "Anahtar Kelimeler"],
      [[id, "HP 85A Muadil", "HP P1102, M1132; Canon LBP6000", "https://a.com\nhttps://b.com", "Yüksek", "a, b; c"]],
    );
    expect(list[0]).toEqual({ mscId: id, name: "HP 85A Muadil", compatiblePrinters: ["HP P1102, M1132", "Canon LBP6000"], sources: ["https://a.com", "https://b.com"], confidence: "high", metaKeywords: ["a", "b", "c"] });
  });

  it("Kart ID kolonu yoksa hata; içeriksiz satır atlanır", () => {
    expect(tableToContentList(["Ürün Adı"], [["x"]]).error).toMatch(/Kart ID/);
    const { list } = tableToContentList(["Kart ID", "Ürün Adı"], [[id, ""]]);
    expect(parseContentList(list).errors[0]).toMatch(/değiştirilecek içerik yok/);
  });

  it("JSON dışa aktarımı içe aktarmayla uyumlu", () => {
    const { items, errors } = parseContentImport(JSON.stringify([exportRowToJson(row, { descriptions: false })]));
    expect(errors).toEqual([]);
    expect(items[0].shortDescription).toBeNull();
    expect(items[0].name).toBe("XBOX CE285A");
  });
});
