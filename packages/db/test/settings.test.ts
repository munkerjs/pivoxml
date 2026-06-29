import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
  h = await startTestDb();
}, 120_000);
afterAll(async () => { await h.stop(); });

test("getPlatformSettings creates the singleton with defaults", async () => {
  const { getPlatformSettings } = await import("../src/settings");
  const s = await getPlatformSettings(h.db);
  expect(s.siteName).toBe("Velocity");
  expect(s.registrationOpen).toBe(true);
  expect(s.defaultCurrency).toBe("TRY");
  expect(s.anthropicKeySet).toBe(false);
});

test("update stores plain fields and encrypts secrets; flags reflect it", async () => {
  const { updatePlatformSettings, getPlatformSettings, getDecryptedSecret } = await import("../src/settings");
  await updatePlatformSettings({ siteName: "Velocity Co", registrationOpen: false, anthropicApiKey: "sk-abc" }, h.db);
  const s = await getPlatformSettings(h.db);
  expect(s.siteName).toBe("Velocity Co");
  expect(s.registrationOpen).toBe(false);
  expect(s.anthropicKeySet).toBe(true);
  expect(await getDecryptedSecret("anthropicApiKey", h.db)).toBe("sk-abc");
});

test("blank secret keeps the existing one", async () => {
  const { updatePlatformSettings, getDecryptedSecret } = await import("../src/settings");
  await updatePlatformSettings({ anthropicApiKey: "" }, h.db);
  expect(await getDecryptedSecret("anthropicApiKey", h.db)).toBe("sk-abc");
});

test("google + payment fields: plain stored, secrets encrypted, flags set", async () => {
  const { updatePlatformSettings, getPlatformSettings, getDecryptedSecret } = await import("../src/settings");
  await updatePlatformSettings({
    gaMeasurementId: "G-123",
    recaptchaSiteKey: "site-key",
    recaptchaSecretKey: "recap-secret",
    paymentProvider: "iyzico",
    paymentPublicKey: "pub-1",
    paymentSecretKey: "pay-secret",
  }, h.db);
  const s = await getPlatformSettings(h.db);
  expect(s.gaMeasurementId).toBe("G-123");
  expect(s.recaptchaSiteKey).toBe("site-key");
  expect(s.paymentProvider).toBe("iyzico");
  expect(s.paymentPublicKey).toBe("pub-1");
  expect(s.recaptchaSecretSet).toBe(true);
  expect(s.paymentSecretSet).toBe(true);
  expect(await getDecryptedSecret("recaptchaSecret", h.db)).toBe("recap-secret");
  expect(await getDecryptedSecret("paymentSecret", h.db)).toBe("pay-secret");
});

test("theme colors default and persist", async () => {
  const { getPlatformSettings, updatePlatformSettings } = await import("../src/settings");
  const before = await getPlatformSettings(h.db);
  expect(before.themePrimary).toBe("#4f46e5");
  expect(before.themeSecondary).toBe("#64748b");
  await updatePlatformSettings({ themePrimary: "#16a34a", themeSecondary: "#0ea5e9" }, h.db);
  const after = await getPlatformSettings(h.db);
  expect(after.themePrimary).toBe("#16a34a");
  expect(after.themeSecondary).toBe("#0ea5e9");
});
