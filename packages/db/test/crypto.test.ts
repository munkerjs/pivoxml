import { beforeAll, expect, test } from "vitest";

beforeAll(() => {
  // 32 bytes, base64
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
});

test("encrypt then decrypt round-trips", async () => {
  const { encryptSecret, decryptSecret } = await import("../src/crypto");
  const blob = encryptSecret("sk-secret-123");
  expect(blob).not.toContain("sk-secret-123");
  expect(decryptSecret(blob)).toBe("sk-secret-123");
});

test("each encryption uses a fresh IV (different ciphertext)", async () => {
  const { encryptSecret } = await import("../src/crypto");
  expect(encryptSecret("x")).not.toBe(encryptSecret("x"));
});

test("tampered blob fails to decrypt", async () => {
  const { encryptSecret, decryptSecret } = await import("../src/crypto");
  const blob = encryptSecret("hello");
  const parts = blob.split(":");
  parts[2] = Buffer.from("tampered").toString("base64");
  expect(() => decryptSecret(parts.join(":"))).toThrow();
});
