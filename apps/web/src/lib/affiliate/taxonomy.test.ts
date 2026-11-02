import { describe, it, expect } from "vitest";
import { categoryPathLabels, descendantIds } from "./taxonomy";

const rows = [
  { id: "a", parentId: null, name: "Ev ve Mutfak" },
  { id: "b", parentId: "a", name: "Küçük Ev Aletleri" },
  { id: "c", parentId: "b", name: "Fritözler" },
  { id: "d", parentId: null, name: "Ofis" },
];

describe("taxonomy", () => {
  it("tam yol etiketleri", () => {
    const m = categoryPathLabels(rows);
    expect(m.get("c")).toBe("Ev ve Mutfak › Küçük Ev Aletleri › Fritözler");
    expect(m.get("d")).toBe("Ofis");
  });
  it("alt dallar (kendisi dahil)", () => {
    expect([...descendantIds(rows, "a")].sort()).toEqual(["a", "b", "c"]);
    expect([...descendantIds(rows, "d")]).toEqual(["d"]);
  });
  it("döngülü veride takılmaz", () => {
    const loop = [{ id: "x", parentId: "y", name: "X" }, { id: "y", parentId: "x", name: "Y" }];
    expect(categoryPathLabels(loop).get("x")?.split(" › ").length).toBe(10);
  });
});
