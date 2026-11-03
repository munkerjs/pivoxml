import { describe, it, expect } from "vitest";
import { signClickToken, verifyClickToken, isBotAgent, deviceOf } from "./clickToken";

const ids = { tenantId: "1d9df6b8-82a4-48b5-b9ef-66ab481b8e92", productId: "d8437068-a904-4792-a2f3-bafd2465b62e", channelId: "44b0dcec-6655-4a5b-9fd9-ffeb0720bd69" };

describe("tıklama token'ı", () => {
  it("imzalar ve geri çözer", () => {
    const t = signClickToken(ids, "s3cret");
    expect(t).toMatch(/^[0-9a-f]{96}\.[A-Za-z0-9_-]{22}$/);
    // Eski biçim (3 kimlik): teklif = ürünün kendisi → sitelerdeki mevcut adresler geçerli kalır.
    expect(verifyClickToken(t, "s3cret")).toEqual({ ...ids, offerId: ids.productId });
    expect(signClickToken({ ...ids, offerId: ids.productId }, "s3cret")).toBe(t);
  });
  it("teklif kimliği (4. uuid) imzalanır ve çözülür", () => {
    const offerId = "0f6f2b8a-2c1e-4a8b-9d5e-7a1b2c3d4e5f";
    const t = signClickToken({ ...ids, offerId }, "s3cret");
    expect(t).toMatch(/^[0-9a-f]{128}\.[A-Za-z0-9_-]{22}$/);
    expect(verifyClickToken(t, "s3cret")).toEqual({ ...ids, offerId });
    expect(verifyClickToken(t.slice(0, 96) + t.slice(128), "s3cret")).toBeNull();
    expect(() => signClickToken({ ...ids, offerId: "x" }, "s3cret")).toThrow();
  });
  it("başka anahtar / değiştirilmiş kimlik / bozuk biçim reddedilir", () => {
    const t = signClickToken(ids, "s3cret");
    expect(verifyClickToken(t, "baska")).toBeNull();
    expect(verifyClickToken("0" + t.slice(1), "s3cret")).toBeNull();
    expect(verifyClickToken("x", "s3cret")).toBeNull();
    expect(() => signClickToken({ ...ids, productId: "x" }, "s3cret")).toThrow();
  });
  it("bot ve cihaz", () => {
    expect(isBotAgent("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isBotAgent("")).toBe(true);
    expect(isBotAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1")).toBe(false);
    expect(deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)")).toBe("m");
    expect(deviceOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("d");
  });
});
