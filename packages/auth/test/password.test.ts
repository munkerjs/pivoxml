import { expect, test } from "vitest";
import { hashPassword, verifyPassword } from "../src/password";

test("hashPassword produces a verifiable hash", async () => {
  const hash = await hashPassword("s3cret!");
  expect(hash).not.toBe("s3cret!");
  expect(await verifyPassword(hash, "s3cret!")).toBe(true);
});

test("verifyPassword rejects a wrong password", async () => {
  const hash = await hashPassword("s3cret!");
  expect(await verifyPassword(hash, "wrong")).toBe(false);
});
