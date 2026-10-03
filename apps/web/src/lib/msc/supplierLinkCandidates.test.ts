import { describe, expect, it } from "vitest";
import { freezeBulkSupplierLinkSelection, partitionSupplierLinkCandidates } from "./supplierLinkCandidates";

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

describe("freezeBulkSupplierLinkSelection", () => {
  it("keeps the dialog's initial selected IDs independent from later grid changes", () => {
    const gridSelection = ["msc-1", "msc-2", "msc-1"];
    const dialogSelection = freezeBulkSupplierLinkSelection(gridSelection);
    gridSelection.splice(0, gridSelection.length);
    expect(dialogSelection).toEqual(["msc-1", "msc-2"]);
  });
});
