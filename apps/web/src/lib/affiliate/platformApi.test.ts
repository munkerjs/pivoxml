// Etsy / eBay API istemcileri — sahte fetch ile (canlı çağrı yok). Veritabanı modülü taklit edilir.
import { describe, it, expect, vi, beforeEach } from "vitest";
import listing from "./fixtures/etsy-listing.json";
import item from "./fixtures/ebay-item.json";

vi.mock("@velocity/db", () => ({}));

import { etsyGet, fetchEtsyListing, testEtsyConnection } from "./etsyApi";
import { ebayAppToken, fetchEbayItem, clearEbayTokenCache, testEbayConnection } from "./ebayApi";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
type Call = { url: string; init?: RequestInit };
const header = (c: Call, name: string) => new Headers(c.init?.headers).get(name);

describe("Etsy API istemcisi", () => {
  it("x-api-key önce keystring:secret; 401'de yalnız keystring denenir ve hatırlanır", async () => {
    const calls: Call[] = [];
    const fetchFn = async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return header(calls[calls.length - 1], "x-api-key") === "oldkey" ? json(200, { application_id: 7 }) : json(401, { error: "Invalid API key" });
    };
    const r = await etsyGet("/openapi-ping", { keystring: "oldkey", secret: "s3cret" }, fetchFn);
    expect(r.status).toBe(200);
    expect(calls.map((c) => header(c, "x-api-key"))).toEqual(["oldkey:s3cret", "oldkey"]);
    expect(calls[0].url).toBe("https://api.etsy.com/v3/application/openapi-ping");
    calls.length = 0;
    await etsyGet("/openapi-ping", { keystring: "oldkey", secret: "s3cret" }, fetchFn);
    expect(calls.map((c) => header(c, "x-api-key"))).toEqual(["oldkey"]);
  });

  it("ilan + yorum + taksonomi", async () => {
    const urls: string[] = [];
    const fetchFn = async (url: string) => {
      urls.push(url);
      if (url.includes("/reviews")) return json(200, { count: 1, results: [{ rating: 5, review: "Great", transaction_id: 1 }] });
      if (url.includes("/seller-taxonomy/nodes")) return json(200, { results: [{ id: 1, name: "Accessories", children: [{ id: 2112, name: "Wallets" }] }] });
      return json(200, listing);
    };
    const r = await fetchEtsyListing({ keystring: "newkey", secret: "sec" }, "1234567890", fetchFn);
    expect(r.ok).toBe(true);
    expect(r.listing?.listing_id).toBe(1234567890);
    expect(r.reviews).toHaveLength(1);
    expect(r.taxonomyPath).toEqual(["Accessories", "Wallets"]);
    expect(urls[0]).toBe("https://api.etsy.com/v3/application/listings/1234567890?includes=Images,Shop,Videos");
  });

  it("404 → bulunamadı; anahtar yok → hata; geçersiz no → istek yok", async () => {
    expect(await fetchEtsyListing({ keystring: "k2", secret: null }, "1234567890", async () => json(404, { error: "not found" }))).toMatchObject({ ok: false, notFound: true });
    expect((await fetchEtsyListing({ keystring: null, secret: null }, "1234567890", async () => json(200, {}))).error).toMatch(/kayıtlı değil/);
    const spy = vi.fn();
    expect((await fetchEtsyListing({ keystring: "k", secret: null }, "abc", spy)).ok).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it("bağlantı testi", async () => {
    expect(await testEtsyConnection({ keystring: "k3", secret: "s" }, async () => json(200, { application_id: 42 }))).toEqual({ ok: true, message: "Bağlantı başarılı (uygulama 42)." });
    expect((await testEtsyConnection({ keystring: "k4", secret: "s" }, async () => json(403, { error: "Forbidden" }))).ok).toBe(false);
  });
});

describe("eBay API istemcisi", () => {
  const keys = { clientId: "App-PRD-1", clientSecret: "PRD-secret", campaignId: "5338123456", marketplace: "EBAY_US" };
  beforeEach(() => clearEbayTokenCache());

  it("OAuth client credentials: Basic + scope; token önbelleklenir", async () => {
    const calls: Call[] = [];
    const fetchFn = async (url: string, init?: RequestInit) => { calls.push({ url, init }); return json(200, { access_token: "tok1", expires_in: 7200 }); };
    const t1 = await ebayAppToken(keys, fetchFn, 1_000_000);
    const t2 = await ebayAppToken(keys, fetchFn, 1_000_000 + 3600_000);
    expect(t1.token).toBe("tok1");
    expect(t2.token).toBe("tok1");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.ebay.com/identity/v1/oauth2/token");
    expect(header(calls[0], "authorization")).toBe(`Basic ${Buffer.from("App-PRD-1:PRD-secret").toString("base64")}`);
    expect(String(calls[0].init?.body)).toBe("grant_type=client_credentials&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope");
    // Süre dolmak üzereyken yenilenir.
    await ebayAppToken(keys, fetchFn, 1_000_000 + 7200_000 - 30_000);
    expect(calls).toHaveLength(2);
  });

  it("ilan: pazar + EPN kampanya başlıkları", async () => {
    const calls: Call[] = [];
    const fetchFn = async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return url.includes("oauth2") ? json(200, { access_token: "tok", expires_in: 7200 }) : json(200, item);
    };
    const r = await fetchEbayItem(keys, { itemId: "204123456789", variationId: "503456789012" }, "EBAY_DE", fetchFn);
    expect(r.ok).toBe(true);
    expect(r.item?.legacyItemId).toBe("204123456789");
    const get = calls[1];
    expect(get.url).toBe("https://api.ebay.com/buy/browse/v1/item/get_item_by_legacy_id?legacy_item_id=204123456789&legacy_variation_id=503456789012");
    expect(header(get, "authorization")).toBe("Bearer tok");
    expect(header(get, "x-ebay-c-marketplace-id")).toBe("EBAY_DE");
    expect(header(get, "x-ebay-c-enduserctx")).toBe("affiliateCampaignId=5338123456");
  });

  it("çok varyasyonlu ilan (11006) → grup ucu; 404 → bulunamadı; 401 → token yenilenir", async () => {
    const urls: string[] = [];
    const group = async (url: string) => {
      urls.push(url);
      if (url.includes("oauth2")) return json(200, { access_token: "tok", expires_in: 7200 });
      if (url.includes("get_item_by_legacy_id")) return json(400, { errors: [{ errorId: 11006, message: "item group" }] });
      return json(200, { items: [item], commonDescriptions: [{ description: "<p>Ortak</p>" }] });
    };
    const g = await fetchEbayItem(keys, { itemId: "204123456789" }, "EBAY_DE", group);
    expect(g.ok).toBe(true);
    expect(g.description).toBe("<p>Ortak</p>");
    expect(urls.at(-1)).toBe("https://api.ebay.com/buy/browse/v1/item/get_items_by_item_group?item_group_id=204123456789");

    clearEbayTokenCache();
    const nf = await fetchEbayItem(keys, { itemId: "204123456789" }, "EBAY_US", async (url) => (url.includes("oauth2") ? json(200, { access_token: "t" }) : json(404, { errors: [{ errorId: 11001 }] })));
    expect(nf).toMatchObject({ ok: false, notFound: true });

    clearEbayTokenCache();
    let tokens = 0; let gets = 0;
    const expired = async (url: string) => {
      if (url.includes("oauth2")) { tokens++; return json(200, { access_token: `t${tokens}`, expires_in: 7200 }); }
      gets++;
      return gets === 1 ? json(401, { errors: [{ errorId: 1001 }] }) : json(200, item);
    };
    expect((await fetchEbayItem(keys, { itemId: "204123456789" }, "EBAY_US", expired)).ok).toBe(true);
    expect(tokens).toBe(2);
  });

  it("anahtar yoksa / test", async () => {
    expect((await ebayAppToken({ ...keys, clientSecret: null }, async () => json(200, {}))).error).toMatch(/kayıtlı değil/);
    expect((await testEbayConnection(keys, async () => json(401, { error: "invalid_client", error_description: "client authentication failed" }))).message).toMatch(/client authentication failed/);
    expect((await testEbayConnection({ ...keys, campaignId: "" }, async () => json(200, { access_token: "x", expires_in: 7200 }))).message).toMatch(/EPN kampanya numarası girilmedi/);
  });
});
