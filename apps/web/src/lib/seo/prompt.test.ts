import { expect, it } from "vitest";
import {
  DEFAULT_SEO_PROMPT,
  effectiveSeoPrompt,
  normalizeSeoPrompt,
} from "./prompt";
it("blank instructions freeze the ready prompt without stale template provenance", () => {
  expect(
    normalizeSeoPrompt({ text: " \n ", templateId: "old", version: 5 })
  ).toEqual({ text: DEFAULT_SEO_PROMPT, version: 1 });
  expect(effectiveSeoPrompt("")).toBe(DEFAULT_SEO_PROMPT);
});
it("custom editorial instructions and template provenance are preserved", () => {
  const prompt = { text: "Kısa anlat", templateId: "custom", version: 3 };
  expect(normalizeSeoPrompt(prompt)).toEqual(prompt);
});
