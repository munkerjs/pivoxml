import { expect, test } from "vitest";
import { channelSeoPlugin } from "./seoPlugin";

test("rankmath seçiliyse rankmath döner", () => {
  expect(channelSeoPlugin({ settings: { seo: { plugin: "rankmath" } } })).toBe("rankmath");
});
test("seopress seçiliyse seopress döner", () => {
  expect(channelSeoPlugin({ settings: { seo: { plugin: "seopress" } } })).toBe("seopress");
});
test("none ise null döner", () => {
  expect(channelSeoPlugin({ settings: { seo: { plugin: "none" } } })).toBeNull();
});
test("ayar yoksa null döner", () => {
  expect(channelSeoPlugin({ settings: {} })).toBeNull();
});
