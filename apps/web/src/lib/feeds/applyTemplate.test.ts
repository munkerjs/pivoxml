import { expect, test } from "vitest";
import { applyTemplate } from "@velocity/db";

test("şablonsuz → ham değer", () => {
  expect(applyTemplate(null, "24 ay")).toBe("24 ay");
  expect(applyTemplate("  ", "24 ay")).toBe("24 ay");
});
test("{deger} yer tutucusu değerle değişir", () => {
  expect(applyTemplate("Garanti {deger} olarak sunulur.", "24 ay")).toBe("Garanti 24 ay olarak sunulur.");
});
test("{value} da desteklenir + çoklu yer tutucu", () => {
  expect(applyTemplate("{deger} — {value}", "X")).toBe("X — X");
});
