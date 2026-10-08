import { expect, it, vi } from "vitest";
vi.mock("@velocity/db", () => ({}));
vi.mock("../woo/client", () => ({}));
import { seoWooPatch, seoWooMatches } from "./sync";
it("SEO payload never writes price stock image or name", () => {
  const patch = seoWooPatch(
    { longDescription: "<p>x</p>", metaTitle: "Başlık" },
    "rankmath"
  );
  expect(Object.keys(patch)).toEqual(["description", "meta_data"]);
  expect(patch.meta_data).toEqual([
    { key: "rank_math_title", value: "Başlık" },
  ]);
});
it("HTTP success body without actual metadata is not verified", () => {
  const patch = seoWooPatch({ metaDescription: "test" }, "seopress");
  expect(seoWooMatches({ id: 1, meta_data: [] }, patch)).toBe(false);
  expect(
    seoWooMatches(
      { id: 1, meta_data: [{ key: "_seopress_titles_desc", value: "test" }] },
      patch
    )
  ).toBe(true);
});
it("unsupported SEO plugin fails instead of pretending metadata was applied", () => {
  expect(() => seoWooPatch({ metaTitle: "x" }, null)).toThrow();
  expect(seoWooPatch({ longDescription: "x" }, null)).toEqual({
    description: "x",
  });
});
it("ürün adı seçildiyse Woo'ya name olarak gider; HTML varlıklarıyla dönen ad doğrulanır", () => {
  const patch = seoWooPatch({ name: "Faber-Castell Kurşun Kalem & Silgi Seti – 12'li" }, null);
  expect(patch).toEqual({ name: "Faber-Castell Kurşun Kalem & Silgi Seti – 12'li" });
  expect(seoWooMatches({ name: "Faber-Castell Kurşun Kalem &amp; Silgi Seti &#8211; 12&#039;li" }, patch)).toBe(true);
  expect(seoWooMatches({ name: "Eski Ad" }, patch)).toBe(false);
});
