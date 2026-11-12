import { describe, expect, it } from "vitest";
import { fixDotless, parseSeries, seriesGroups } from "./series";

const z = (id: string, tail: string) => ({ id, name: `Zıg Letter Pen Cocoıro Gövde ${tail}`, brand: "Zig", category: "Kalem" });

describe("seri kodu + renk adı önerisi", () => {
  it("Zig Cocoiro gövdeleri tek grup; renk adları düzgün", () => {
    const g = seriesGroups([z("1", "11s Rose Pınk"), z("2", "03s Lemon"), z("3", "06s Sky Blue"), z("4", "14s Jet Black"), z("5", "15s Glıttery Whıte")]);
    expect(g).toHaveLength(1);
    expect(g[0].title).toBe("Zıg Letter Pen Cocoıro Gövde");
    expect(g[0].items.map((i) => [i.card.id, i.color])).toEqual([
      ["2", "Lemon"], ["3", "Sky Blue"], ["1", "Rose Pink"], ["4", "Jet Black"], ["5", "Glittery White"],
    ]);
  });
  it("ölçülü refill ve farklı model adları gruplanmaz", () => {
    const r = (id: string, t: string) => ({ id, name: `Zıg Letter Pen Cocoıro Refıll ${t}`, brand: "Zig", category: "Kalem" });
    const g = seriesGroups([r("1", "R-010s Siyah"), r("2", "R-025s Pembe"), r("3", "R-042s Yeşil"), r("4", "Rb-20s 0.5mm Kırmızı"), r("5", "Rb-25s 0.3mm Pembe")]);
    expect(g).toHaveLength(1);
    expect(g[0].items.map((i) => i.card.id)).toEqual(["1", "2", "3"]);
    const k = (id: string, n: string) => ({ id, name: n, brand: "Kraf", category: "Kalem" });
    expect(seriesGroups([k("1", "Kraf Versatil Kalem Castor 0,7 60 Lı Mp-130"), k("2", "Kraf Versatil Kalem Pollux 0,7 48 Li Mp-140"), k("3", "Kraf Versatil Kalem Vega 0,7 48 Li Mp-115")])).toEqual([]);
  });
  it("renk olmayan farklar (sözlük rengi <2) ve farklı marka/kategori ayrı", () => {
    const f = (id: string, t: string, brand = "Faber") => ({ id, name: `Faber Kurşun Kalem Seri ${t}`, brand, category: "Kalem" });
    expect(seriesGroups([f("1", "2B Grip"), f("2", "3B Jumbo"), f("3", "4B Mini")])).toEqual([]);
    expect(seriesGroups([f("1", "01 Mavi"), f("2", "02 Siyah", "Başka"), f("3", "03 Yeşil")])).toEqual([]);
  });
  it("noktasız ı düzeltmesi Türkçe kelimelere dokunmaz", () => {
    expect(fixDotless("Pınk")).toBe("Pink");
    expect(fixDotless("Kırmızı")).toBe("Kırmızı");
    expect(fixDotless("Açık")).toBe("Açık");
    expect(parseSeries("Zig Kalem 12")).toBeNull();
  });
});
