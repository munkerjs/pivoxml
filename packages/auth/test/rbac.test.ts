import { expect, test } from "vitest";
import { can } from "../src/rbac";

test("owner can manage users", () => {
  expect(can("owner", "users:manage")).toBe(true);
});

test("operator can approve matching but not manage channels", () => {
  expect(can("operator", "matching:approve")).toBe(true);
  expect(can("operator", "channels:manage")).toBe(false);
});

test("viewer can only read products", () => {
  expect(can("viewer", "products:read")).toBe(true);
  expect(can("viewer", "rules:manage")).toBe(false);
});
