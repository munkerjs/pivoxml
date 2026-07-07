import { expect, test } from "vitest";
import type { ChannelCredentials } from "@velocity/db";
import { tyBase, tySellerId } from "./trendyol/client";
import { isMarketplace, getMarketplaceAdapter, MARKETPLACE_PROVIDERS } from "./registry";

const creds = (over: Partial<ChannelCredentials> = {}): ChannelCredentials => ({
  type: "trendyol", authMethod: "rest_api", storeUrl: "", pricesTaxInclusive: true, smartMatchField: "sku",
  consumerKey: "k", consumerSecret: "s", username: null, appPassword: null, sellerId: "2738", testMode: false, ...over,
});

test("tyBase: stage/prod ayrımı", () => {
  expect(tyBase(creds())).toBe("https://apigw.trendyol.com/integration");
  expect(tyBase(creds({ testMode: true }))).toBe("https://stageapigw.trendyol.com/integration");
});

test("tySellerId: boş satıcı ID hata verir", () => {
  expect(tySellerId(creds())).toBe("2738");
  expect(() => tySellerId(creds({ sellerId: "  " }))).toThrow();
});

test("registry: trendyol/hepsiburada/n11 kayıtlı, bilinmeyen tip fırlatır", () => {
  expect(isMarketplace("trendyol")).toBe(true);
  expect(isMarketplace("hepsiburada")).toBe(true);
  expect(isMarketplace("n11")).toBe(true);
  expect(isMarketplace("woocommerce")).toBe(false);
  expect(getMarketplaceAdapter("trendyol").label).toBe("Trendyol");
  expect(getMarketplaceAdapter("hepsiburada").label).toBe("Hepsiburada");
  expect(getMarketplaceAdapter("n11").label).toBe("N11");
  expect(() => getMarketplaceAdapter("gittigidiyor")).toThrow();
  expect(MARKETPLACE_PROVIDERS.find((p) => p.key === "trendyol")?.available).toBe(true);
  expect(MARKETPLACE_PROVIDERS.find((p) => p.key === "hepsiburada")?.available).toBe(true);
  expect(MARKETPLACE_PROVIDERS.find((p) => p.key === "n11")?.available).toBe(true);
});

test("adapter: sipariş durumu etiketleri", () => {
  const a = getMarketplaceAdapter("trendyol");
  expect(a.orderStatusLabel("Delivered").label).toBe("Teslim Edildi");
  expect(a.orderStatusLabel("Bilinmeyen").label).toBe("Bilinmeyen");
});
