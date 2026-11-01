import { describe, expect, it } from "vitest";
import { matchTreeNode, pathSegments } from "./strayCats";

const nodes = [
  { key: "root", name: "Ciltleme Ürünleri" },
  { key: "mak", name: "Ciltleme Makinası", parentKey: "root" },
  { key: "lam", name: "Laminasyon Makinası", parentKey: "mak" },
  { key: "mlz", name: "Ciltleme Malzemeleri", parentKey: "root" },
  { key: "lam2", name: "Laminasyon Makinası", parentKey: "mlz" },
];

describe("strayCats", () => {
  it("yolu böler", () => {
    expect(pathSegments("Ciltleme Ürünleri,Ciltleme Makinası, Laminasyon Makinası")).toEqual(["ciltleme ürünleri", "ciltleme makinası", "laminasyon makinası"]);
    expect(pathSegments("A > B")).toEqual(["a", "b"]);
  });
  it("son ad + üst adlarla en iyi düğüm", () => {
    expect(matchTreeNode("Ciltleme Ürünleri,Ciltleme Makinası,Laminasyon Makinası", nodes)).toBe("lam");
    expect(matchTreeNode("Ciltleme Malzemeleri,Laminasyon Makinası", nodes)).toBe("lam2");
  });
  it("tek ad: ilk eşleşen düğüm", () => {
    expect(matchTreeNode("Laminasyon Makinası", nodes)).toBe("lam");
    expect(matchTreeNode("LAMİNASYON MAKİNASI", nodes)).toBe("lam");
  });
  it("eşleşme yoksa null", () => {
    expect(matchTreeNode("Kırtasiye,Kalem", nodes)).toBeNull();
    expect(matchTreeNode("", nodes)).toBeNull();
  });
});
