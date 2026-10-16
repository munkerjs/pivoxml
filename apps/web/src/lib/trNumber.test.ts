import { describe, expect, it } from "vitest";
import { parseTrNumber } from "./trNumber";

describe("parseTrNumber", () => {
  it("binlik noktalı Türkçe yazımı okur", () => {
    expect(parseTrNumber("1.500")).toBe(1500);
    expect(parseTrNumber("12.345.678")).toBe(12345678);
    expect(parseTrNumber("1.500,50")).toBe(1500.5);
  });
  it("virgüllü ve noktalı ondalığı okur", () => {
    expect(parseTrNumber("12,5")).toBe(12.5);
    expect(parseTrNumber("1500.5")).toBe(1500.5);
    expect(parseTrNumber("0.25")).toBe(0.25);
  });
  it("düz sayı, ₺ ve boşluk", () => {
    expect(parseTrNumber("50")).toBe(50);
    expect(parseTrNumber(" ₺ 250 ")).toBe(250);
  });
  it("boş ve bozuk girişte undefined", () => {
    expect(parseTrNumber("")).toBeUndefined();
    expect(parseTrNumber("abc")).toBeUndefined();
    expect(parseTrNumber("1,2,3")).toBeUndefined();
  });
});
