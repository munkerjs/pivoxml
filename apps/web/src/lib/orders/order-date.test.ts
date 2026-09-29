import { expect, test } from "vitest";
import { wooOrderDateString } from "./order-date";
test("uses Woo UTC timestamp, never interprets unzoned shop local time as server time", () => {
  expect(wooOrderDateString({ date_created_gmt: "2026-09-29T10:00:00", date_created: "2026-09-29T13:00:00" })).toBe("2026-09-29T10:00:00.000Z");
  expect(wooOrderDateString({ date_created: "2026-09-29T13:00:00" })).toBe("");
});
test("accepts explicitly zoned fallbacks and rejects invalid dates", () => {
  expect(wooOrderDateString({ date_created: "2026-09-29T13:00:00+03:00" })).toBe("2026-09-29T10:00:00.000Z");
  expect(wooOrderDateString({ date_created_gmt: "invalid" })).toBe("");
});
