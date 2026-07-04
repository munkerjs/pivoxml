import { expect, test } from "vitest";
import { wooSeoMeta } from "./seoMeta";

test("Rank Math tam giriş → 3 anahtar", () => {
  expect(wooSeoMeta("rankmath", { title: "T", description: "D", focusKeyword: "K" })).toEqual([
    { key: "rank_math_title", value: "T" },
    { key: "rank_math_description", value: "D" },
    { key: "rank_math_focus_keyword", value: "K" },
  ]);
});
test("SEOPress tam giriş → 3 anahtar", () => {
  expect(wooSeoMeta("seopress", { title: "T", description: "D", focusKeyword: "K" })).toEqual([
    { key: "_seopress_titles_title", value: "T" },
    { key: "_seopress_titles_desc", value: "D" },
    { key: "_seopress_analysis_target_kw", value: "K" },
  ]);
});
test("Boş/whitespace değerler atlanır", () => {
  expect(wooSeoMeta("rankmath", { title: "T", description: "  ", focusKeyword: null })).toEqual([
    { key: "rank_math_title", value: "T" },
  ]);
});
test("Hepsi boşsa boş dizi", () => {
  expect(wooSeoMeta("seopress", { title: "", description: null, focusKeyword: undefined as unknown as null })).toEqual([]);
});
