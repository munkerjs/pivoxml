import { describe, it, expect } from "vitest";
import { parsePerplexity, parseGemini } from "./engines";

describe("parsePerplexity", () => {
  it("içerik + citations çıkarır", () => {
    const j = { choices: [{ message: { content: "Acme iyidir" } }], citations: ["https://acme.com"] };
    expect(parsePerplexity(j)).toEqual({ text: "Acme iyidir", citations: ["https://acme.com"] });
  });
  it("citations yoksa boş dizi", () => {
    expect(parsePerplexity({ choices: [{ message: { content: "x" } }] })).toEqual({ text: "x", citations: [] });
  });
  it("boş/eksik yanıt güvenli", () => {
    expect(parsePerplexity({})).toEqual({ text: "", citations: [] });
  });
});

describe("parseGemini", () => {
  it("metin + grounding uri'leri çıkarır", () => {
    const j = { candidates: [{ content: { parts: [{ text: "Acme" }] }, groundingMetadata: { groundingChunks: [{ web: { uri: "https://acme.com" } }, { web: { uri: "https://x.com" } }] } }] };
    expect(parseGemini(j)).toEqual({ text: "Acme", citations: ["https://acme.com", "https://x.com"] });
  });
  it("grounding yoksa boş citations", () => {
    expect(parseGemini({ candidates: [{ content: { parts: [{ text: "x" }] } }] })).toEqual({ text: "x", citations: [] });
  });
  it("çok parçalı metni birleştirir", () => {
    expect(parseGemini({ candidates: [{ content: { parts: [{ text: "a" }, { text: "b" }] } }] })).toEqual({ text: "ab", citations: [] });
  });
});
