import { describe, expect, it } from "vitest";
import { partitionSupplierLinkCandidates } from "./supplierLinkCandidates";

describe("partitionSupplierLinkCandidates", () => {
  it("separates free feed rows from rows already owned by another card", () => {
    const result = partitionSupplierLinkCandidates([
      { id: "free" },
      { id: "owned", linkedMscId: "msc-1" },
      { id: "empty-owner", linkedMscId: null },
    ]);

    expect(result.directlyLinkable.map((hit) => hit.id)).toEqual(["free", "empty-owner"]);
    expect(result.needsResolution.map((hit) => hit.id)).toEqual(["owned"]);
  });
});
