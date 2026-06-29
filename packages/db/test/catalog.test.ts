import { expect, test } from "vitest";
import { MODULES, LIMITS, type ModuleKey, type LimitKey } from "../src/catalog";

test("modules catalog has expected keys", () => {
  const keys = MODULES.map((m) => m.key);
  expect(keys).toEqual(["suppliers", "imports", "rules", "matching", "products", "channels"]);
  MODULES.forEach((m) => expect(typeof m.label).toBe("string"));
});

test("limits catalog has expected keys", () => {
  const keys = LIMITS.map((l) => l.key);
  expect(keys).toContain("maxSuppliers");
  expect(keys).toContain("maxProducts");
  expect(keys).toContain("maxChannels");
});

test("types narrow", () => {
  const m: ModuleKey = "suppliers";
  const l: LimitKey = "maxProducts";
  expect(m).toBe("suppliers");
  expect(l).toBe("maxProducts");
});
