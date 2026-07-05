import { describe, it, expect } from "vitest";
import { analyzeResponse, hostMatches, textMentions } from "./analyze";

describe("hostMatches", () => {
  it("tam eşleşme", () => expect(hostMatches("https://acme.com/x", "acme.com")).toBe(true));
  it("www öneki", () => expect(hostMatches("https://www.acme.com", "acme.com")).toBe(true));
  it("subdomain", () => expect(hostMatches("https://blog.acme.com/a", "acme.com")).toBe(true));
  it("farklı domain", () => expect(hostMatches("https://acme.co/x", "acme.com")).toBe(false));
  it("bozuk url", () => expect(hostMatches("not a url", "acme.com")).toBe(false));
});

describe("textMentions", () => {
  it("kelime-sınırlı eşleşir", () => expect(textMentions("En iyi seçenek Acme Store'dur.", ["Acme Store"])).toBe(true));
  it("jenerik alt-dizi false-positive vermez", () => expect(textMentions("acmeleştirme diye bir şey yok", ["acme"])).toBe(false));
  it("case + TR duyarsız", () => expect(textMentions("ACME STORE önerilir", ["Acme Store"])).toBe(true));
  it("boş alias yok sayılır", () => expect(textMentions("herhangi metin", ["", "  "])).toBe(false));
});

describe("analyzeResponse", () => {
  const domain = "acme.com";
  const aliases = ["Acme", "Acme Store"];
  it("mention bulur", () => {
    expect(analyzeResponse({ text: "Acme iyidir", citations: [] }, aliases, domain).mentioned).toBe(true);
  });
  it("citation host eşleşince cited=true + matched döner", () => {
    const r = analyzeResponse({ text: "kaynaklara bakın", citations: ["https://www.acme.com/p", "https://x.com"] }, aliases, domain);
    expect(r.cited).toBe(true);
    expect(r.matchedCitations).toEqual(["https://www.acme.com/p"]);
  });
  it("citation yoksa cited=false", () => {
    expect(analyzeResponse({ text: "Acme iyidir", citations: [] }, aliases, domain).cited).toBe(false);
  });
  it("domain boşsa citation eşleşmez", () => {
    expect(analyzeResponse({ text: "x", citations: ["https://acme.com"] }, aliases, "").cited).toBe(false);
  });
});
