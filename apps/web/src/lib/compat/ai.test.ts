import { describe, expect, it } from "vitest";
import { cleanLabel, normalizeKindKey, parseMapPairs, parseScanPicks, pickCandidates, scanHash, type AiCard } from "./ai";

const card = (id: string, name: string, brand: string | null = null, category = "Sarf"): AiCard => ({ id, name, brand, category, sku: id });

describe("normalizeKindKey", () => {
  it("bilinen tema anahtarlarını kural türlerine bağlar", () => {
    expect(normalizeKindKey("etiket")).toBe("label");
    expect(normalizeKindKey("sarf")).toBe("printer");
    expect(normalizeKindKey("laminasyon")).toBe("laminator");
    expect(normalizeKindKey("Mürekkep")).toBe("marker");
  });
  it("yeni türleri ai- önekli slug yapar", () => {
    expect(normalizeKindKey("Süpürge Torbası")).toBe("ai-supurge-torbasi");
    expect(normalizeKindKey("")).toBe("ai-uyumlu");
  });
});

describe("cleanLabel", () => {
  it("abartı/OEM iddialarını söker, 80 karakterle sınırlar", () => {
    expect(cleanLabel("Orijinal uyumlu filtreler")).toBe("Uyumlu filtreler");
    expect(cleanLabel("%100 uyumlu en iyi torbalar")).toBe("Uyumlu torbalar");
    expect(cleanLabel("En ucuz kılıflar")).toBe("Kılıflar");
    expect(cleanLabel("x".repeat(120)).length).toBe(80);
    expect(cleanLabel("   ")).toBe("");
  });
});

describe("parseMapPairs", () => {
  const cats = ["Etiket Makineleri", "Etiket Şeritleri", "Süpürgeler", "Süpürge Torbaları"];
  it("geçerli çiftleri döner, geçersizleri atar", () => {
    const raw = JSON.stringify({ pairs: [
      { d: 0, s: 1, key: "etiket", label: "Bu makineyle uyumlu etiketler", rev: "Bu etiketle uyumlu makineler" },
      { d: 2, s: 3, key: "torba", label: "Orijinal uyumlu torbalar", rev: "Uyumlu süpürgeler" },
      { d: 0, s: 1, key: "etiket", label: "tekrar", rev: "tekrar" },
      { d: 1, s: 1, key: "x", label: "a", rev: "b" },
      { d: 9, s: 1, key: "x", label: "a", rev: "b" },
    ] });
    const r = parseMapPairs(raw, cats);
    expect(r).toEqual([
      { device: "Etiket Makineleri", supply: "Etiket Şeritleri", kindKey: "label", label: "Bu makineyle uyumlu etiketler", reverseLabel: "Bu etiketle uyumlu makineler" },
      { device: "Süpürgeler", supply: "Süpürge Torbaları", kindKey: "ai-torba", label: "Uyumlu torbalar", reverseLabel: "Uyumlu süpürgeler" },
    ]);
  });
  it("boş başlıklara varsayılan verir", () => {
    const r = parseMapPairs(JSON.stringify({ pairs: [{ d: 2, s: 3, key: "torba", label: "", rev: "" }] }), cats);
    expect(r[0].label).toBe("Uyumlu ürünler");
    expect(r[0].reverseLabel).toBe("Uyumlu cihazlar");
  });
});

describe("pickCandidates", () => {
  const dev = card("d", "Dymo LabelManager 160 Etiket Makinesi", "Dymo", "Etiket Makineleri");
  it("küçük havuzda hepsini döner (cihazın kendisi hariç)", () => {
    const pool = [card("a", "Dymo D1 12mm Şerit", "Dymo"), card("b", "Brother TZe-231", "Brother"), dev];
    expect(pickCandidates(dev, pool, 40).map((c) => c.id)).toEqual(["a", "b"]);
  });
  it("büyük havuzda marka ve kod eşleşenleri öne alır, ilgisizleri eler", () => {
    const pool = [
      card("x1", "Casio XR-12 Şerit", "Casio"),
      card("a", "Dymo D1 Etiket 12mm x 7m Siyah/Beyaz", "Dymo"),
      card("b", "LabelManager 160 için D1 şerit", "Muadil"),
      card("y", "Brother DK-11201", "Brother"),
    ];
    const r = pickCandidates(dev, pool, 2).map((c) => c.id);
    expect(r).toHaveLength(2);
    expect(r).toContain("a");
    expect(r).toContain("b");
  });
});

describe("parseScanPicks", () => {
  it("yalnız listedeki, yeterince emin seçimleri döner", () => {
    const raw = JSON.stringify({ picks: [
      { i: 0, reason: "D1 şerit kullanır", confidence: 90 },
      { i: 0, reason: "tekrar", confidence: 90 },
      { i: 1, reason: "emin değil", confidence: 40 },
      { i: 7, reason: "listede yok", confidence: 99 },
      { i: 2, reason: "x".repeat(300) },
    ] });
    const r = parseScanPicks(raw, 3);
    expect(r.map((p) => p.i)).toEqual([0, 2]);
    expect(r[0]).toEqual({ i: 0, reason: "D1 şerit kullanır", confidence: 90 });
    expect(r[1].reason.length).toBe(200);
    expect(r[1].confidence).toBe(70);
  });
  it("bozuk yanıtta boş döner", () => {
    expect(parseScanPicks("{}", 3)).toEqual([]);
  });
});

describe("scanHash", () => {
  const dev = card("d", "Dymo LabelManager 160", "Dymo", "Etiket Makineleri");
  it("aday sırasından bağımsız, küme değişince farklı", () => {
    expect(scanHash(dev, ["a", "b"])).toBe(scanHash(dev, ["b", "a"]));
    expect(scanHash(dev, ["a", "b"])).not.toBe(scanHash(dev, ["a", "c"]));
    expect(scanHash({ ...dev, name: "Dymo LabelManager 210D" }, ["a", "b"])).not.toBe(scanHash(dev, ["a", "b"]));
  });
});
