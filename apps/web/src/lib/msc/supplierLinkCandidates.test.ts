import { describe, expect, it } from "vitest";
import { freezeBulkSupplierLinkSelection, isExactDuplicateCard, partitionSupplierLinkCandidates } from "./supplierLinkCandidates";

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

describe("isExactDuplicateCard", () => {
  const base = { sku: "77948", name: "Pensan Tükenmez Kalem My-tech 0.7 2240 Siyah", barcode: null };

  it("matches normalized SKU and name while ignoring price and stock", () => {
    expect(isExactDuplicateCard(base, { sku: " 77948 ", name: "PENSAN TÜKENMEZ KALEM MY-TECH 0.7 2240 SİYAH", barcode: null })).toBe(true);
  });

  it("does not match when a primary identifier differs or is missing", () => {
    expect(isExactDuplicateCard(base, { ...base, sku: "77949" })).toBe(false);
    expect(isExactDuplicateCard(base, { ...base, name: "Pensan Tükenmez Kalem" })).toBe(false);
    expect(isExactDuplicateCard({ ...base, sku: null }, base)).toBe(false);
  });

  it("requires matching optional barcodes when either card has one", () => {
    expect(isExactDuplicateCard({ ...base, barcode: "8690001" }, base)).toBe(false);
    expect(isExactDuplicateCard({ ...base, barcode: "8690001" }, { ...base, barcode: " 8690001 " })).toBe(true);
  });
});
