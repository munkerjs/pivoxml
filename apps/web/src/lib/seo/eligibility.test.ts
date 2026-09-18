import { expect, it } from "vitest";
import { seoTargetEligibility } from "./eligibility";
import { product, config } from "./testFixtures";
const target = {
  publicationId: "pub",
  channelId: "c",
  channelName: "Site",
  type: "woocommerce",
  wooProductId: 12,
  externalSku: null,
  settings: {},
  status: "published",
  contentEnabled: true,
};
it("rejects a target allowing some but not all actual generated fields", () => {
  expect(
    seoTargetEligibility(product, config, {
      ...target,
      updateFields: ["longDescription"],
    })
  ).toMatchObject({
    eligible: false,
    blockedFields: ["metaDescription"],
    selectedFields: ["longDescription", "metaDescription"],
  });
});
it("ignores filled fill_empty fields when checking update permissions", () => {
  expect(
    seoTargetEligibility(product, config, {
      ...target,
      updateFields: ["longDescription", "metaDescription"],
    })
  ).toMatchObject({ eligible: true, blockedFields: [] });
});
it("empty HTML in fill_empty still requires permission", () => {
  expect(
    seoTargetEligibility({ ...product, metaTitle: "<p>&nbsp;</p>" }, config, {
      ...target,
      updateFields: ["longDescription", "metaDescription"],
    })
  ).toMatchObject({ eligible: false, blockedFields: ["metaTitle"] });
});
it("unrestricted fields are eligible but unsupported and missing publications are skipped", () => {
  expect(
    seoTargetEligibility(product, config, { ...target, updateFields: null })
      .eligible
  ).toBe(true);
  expect(
    seoTargetEligibility(product, config, { ...target, type: "trendyol" })
      .eligible
  ).toBe(false);
  expect(
    seoTargetEligibility(product, config, { ...target, wooProductId: null })
      .eligible
  ).toBe(false);
});
