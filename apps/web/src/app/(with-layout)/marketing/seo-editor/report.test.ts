import { describe, expect, it } from "vitest";
import { csvCell, seoCsv } from "./report";
describe("SEO rapor güvenliği", () => {
  it("formülleri ve boşlukla gizlenen formülleri etkisizleştirir", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe('"\'=HYPERLINK(1)"');
    expect(csvCell("\t +SUM(1)")).toBe('"\'\t +SUM(1)"');
    expect(csvCell("00123")).toBe('"00123"');
  });
  it("alıntıları ve satırları CSV içinde tutar", () => {
    expect(seoCsv([['a"b', "satır\niki", null]])).toBe(
      '\uFEFF"a""b","satır\niki",""'
    );
  });
});
