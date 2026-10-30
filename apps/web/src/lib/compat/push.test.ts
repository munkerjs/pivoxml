import { describe, expect, it, vi } from "vitest";
vi.mock("@velocity/db", () => ({}));
vi.mock("../woo/client", () => ({}));
import { mergeRelated } from "./push";

const ours = [{ kind: "printer", label: "Bu yazıcıyla uyumlu kartuş ve tonerler", reverseLabel: "Uyumlu yazıcılar", skus: ["A1", "B2"], ids: [101, 102] }];

describe("_pm_related birleştirme", () => {
  it("elle eklenen grubu korur, eski pivoxml grubunu değiştirir", () => {
    const cur = JSON.stringify([
      { key: "sarf", label: "eski", skus: ["X"], source: "pivoxml" },
      { key: "ozel", label: "Yöneticinin grubu", skus: ["M1"], source: "manual" },
    ]);
    const out = JSON.parse(mergeRelated(cur, ours));
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ key: "sarf", skus: ["A1", "B2"], source: "pivoxml", reverse_label: "Uyumlu yazıcılar", ids: [101, 102] });
    expect(out[1]).toMatchObject({ key: "ozel", source: "manual", skus: ["M1"] });
  });
  it("PivoXML grubu kalmayınca yalnız elle grup kalır; hiçbiri yoksa boş", () => {
    expect(JSON.parse(mergeRelated(JSON.stringify([{ key: "ozel", source: "manual", skus: ["M"] }]), []))).toHaveLength(1);
    expect(mergeRelated(JSON.stringify([{ key: "sarf", source: "pivoxml", skus: ["X"] }]), [])).toBe("");
    expect(mergeRelated(undefined, [])).toBe("");
  });
  it("elle grupla aynı key'i ezmez", () => {
    const out = JSON.parse(mergeRelated([{ key: "sarf", source: "manual", skus: ["M"] }], ours));
    expect(out.map((g: { key: string }) => g.key)).toEqual(["pivoxml-sarf", "sarf"]);
  });
});
