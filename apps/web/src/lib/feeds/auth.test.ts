import { expect, test, describe } from "vitest";
import { buildFeedFetchHeaders } from "./auth";

// Feed "Kimlik Doğrulama" — fake senaryolarla başlık kurulumu (Basic auth + özel header + UA).
const decode = (h: string) => Buffer.from(h.replace(/^Basic /, ""), "base64").toString("utf8");

describe("buildFeedFetchHeaders", () => {
  test("kimlik yoksa yalnız önbellek-kapatma başlıkları (her okumada taze XML)", () => {
    const fresh = { "Cache-Control": "no-cache, no-store, max-age=0", Pragma: "no-cache" };
    expect(buildFeedFetchHeaders({})).toEqual(fresh);
    expect(buildFeedFetchHeaders({ authUsername: null, userAgent: null, authHeaders: null })).toEqual(fresh);
  });

  test("Basic auth — kullanıcı + parola", () => {
    const h = buildFeedFetchHeaders({ authUsername: "user" }, "pass");
    expect(decode(h.Authorization)).toBe("user:pass");
  });

  test("parola boş/null → user: (parolasız Basic)", () => {
    expect(decode(buildFeedFetchHeaders({ authUsername: "u" }).Authorization)).toBe("u:");
    expect(decode(buildFeedFetchHeaders({ authUsername: "u" }, null).Authorization)).toBe("u:");
    expect(decode(buildFeedFetchHeaders({ authUsername: "u" }, "").Authorization)).toBe("u:");
  });

  test("özel parola karakterleri (Türkçe/simge) doğru kodlanır", () => {
    const h = buildFeedFetchHeaders({ authUsername: "müşteri" }, "P@ss:wörd/çğ");
    expect(decode(h.Authorization)).toBe("müşteri:P@ss:wörd/çğ");
  });

  test("özel başlıklar korunur + Basic ile birleşir", () => {
    const h = buildFeedFetchHeaders({ authHeaders: { "X-Api-Key": "k123", Accept: "application/xml" }, authUsername: "u" }, "p");
    expect(h["X-Api-Key"]).toBe("k123");
    expect(h.Accept).toBe("application/xml");
    expect(decode(h.Authorization)).toBe("u:p");
  });

  test("User-Agent set edilir", () => {
    expect(buildFeedFetchHeaders({ userAgent: "Googlebot" })["User-Agent"]).toBe("Googlebot");
  });

  test("Basic, aynı adlı özel Authorization başlığını EZER (öncelik Basic)", () => {
    const h = buildFeedFetchHeaders({ authHeaders: { Authorization: "Bearer eski" }, authUsername: "u" }, "p");
    expect(decode(h.Authorization)).toBe("u:p");
  });

  test("yalnız özel header (Bearer token) — Basic yoksa korunur", () => {
    const h = buildFeedFetchHeaders({ authHeaders: { Authorization: "Bearer tok123" } });
    expect(h.Authorization).toBe("Bearer tok123");
  });

  test("kaynak nesne mutasyona uğramaz (authHeaders kopyalanır)", () => {
    const src = { "X-A": "1" };
    const h = buildFeedFetchHeaders({ authHeaders: src, userAgent: "UA" });
    expect(h["User-Agent"]).toBe("UA");
    expect(src).toEqual({ "X-A": "1" }); // orijinal değişmedi
  });
});
