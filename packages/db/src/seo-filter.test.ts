import { describe, it, expect } from "vitest";
import {
  matchesSeoFilter,
  validateSeoFilter,
  unionSeoSelection,
} from "./seo-filter";
import type { SeoFilter } from "./seo-types";
describe("SEO filtre sözleşmesi", () => {
  it("Türkçe büyük/küçük harf ve jokerleri gerçek metin sayar", () => {
    expect(
      matchesSeoFilter(
        { name: "IŞIK %_ İstanbul" },
        { kind: "condition", field: "name", op: "contains", value: "ışık %_" },
      ),
    ).toBe(true);
    expect(
      matchesSeoFilter(
        { name: "IŞIK abc" },
        { kind: "condition", field: "name", op: "contains", value: "%_" },
      ),
    ).toBe(false);
  });
  it("HTML boşluğunu ve anahtar kelime listesini boş sayar", () => {
    expect(
      matchesSeoFilter(
        { longDescription: "<p>&nbsp; <br></p>" },
        { kind: "condition", field: "longDescription", op: "empty" },
      ),
    ).toBe(true);
    expect(
      matchesSeoFilter(
        { metaKeywords: [] },
        { kind: "condition", field: "metaKeywords", op: "empty" },
      ),
    ).toBe(true);
  });
  it("iç içe gruplar", () => {
    const f: SeoFilter = {
      kind: "group",
      op: "and",
      children: [
        { kind: "condition", field: "brand", op: "eq", value: "Kraf" },
        {
          kind: "group",
          op: "or",
          children: [
            { kind: "condition", field: "stock", op: "gt", value: 0 },
            { kind: "condition", field: "sku", op: "eq", value: "001" },
          ],
        },
      ],
    };
    expect(matchesSeoFilter({ brand: "KRAF", stock: 0, sku: "001" }, f)).toBe(
      true,
    );
    expect(matchesSeoFilter({ brand: "KRAF", stock: 0, sku: "1" }, f)).toBe(
      false,
    );
  });
  it("aynı yayın kaydı ve site any/all", () => {
    const p = {
      targets: [
        { channelId: "a", status: "published" },
        { channelId: "b", status: "draft" },
      ],
    };
    expect(
      matchesSeoFilter(p, {
        kind: "publication",
        channelIds: ["a", "b"],
        match: "any",
        status: "published",
      }),
    ).toBe(true);
    expect(
      matchesSeoFilter(p, {
        kind: "publication",
        channelIds: ["a", "b"],
        match: "all",
        status: "published",
      }),
    ).toBe(false);
    expect(
      matchesSeoFilter(p, {
        kind: "publication",
        channelIds: ["b"],
        match: "any",
        status: "published",
      }),
    ).toBe(false);
  });
  it("birleşim tekilleştirir ve hariç tutmayı en son yapar", () =>
    expect(unionSeoSelection(["a", "b"], ["b", "c"], ["b"])).toEqual([
      "a",
      "c",
    ]));
  it("bilinmeyen alan ve uyumsuz operatörü reddeder", () => {
    expect(() =>
      validateSeoFilter({
        kind: "condition",
        field: "password",
        op: "eq",
        value: "x",
      }),
    ).toThrow();
    expect(() =>
      validateSeoFilter({
        kind: "condition",
        field: "stock",
        op: "contains",
        value: "1",
      }),
    ).toThrow();
  });
});
