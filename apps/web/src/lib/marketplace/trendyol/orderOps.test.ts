import { describe, expect, it } from "vitest";
import { buildMultipart, checkInvoiceMeta, checkSplit } from "./orderOps";

describe("orderOps", () => {
  it("fatura no / tarih", () => {
    expect(checkInvoiceMeta("TY41234567890123", undefined)).toBeNull();
    expect(checkInvoiceMeta("TY4123", undefined)).toMatch(/16 karakter/);
    expect(checkInvoiceMeta(undefined, new Date(Date.now() + 86_400_000))).toMatch(/ileri/);
  });
  it("bölme kuralları", () => {
    expect(checkSplit([1], [1, 2], "Picking")).toBeNull();
    expect(checkSplit([1, 2], [1, 2], "Picking")).toMatch(/Tüm kalemler/);
    expect(checkSplit([], [1, 2], "Created")).toMatch(/en az bir/);
    expect(checkSplit([1], [1, 2], "Shipped")).toMatch(/yalnız/);
    expect(checkSplit([9], [1, 2], "Created")).toMatch(/değil/);
  });
  it("multipart", () => {
    const b = buildMultipart({ shipmentPackageId: "5" }, { name: "f.pdf", type: "application/pdf", data: Buffer.from("PDF") }, "XX").toString();
    expect(b).toContain('name="shipmentPackageId"\r\n\r\n5\r\n');
    expect(b).toContain('filename="f.pdf"\r\nContent-Type: application/pdf\r\n\r\nPDF\r\n--XX--');
  });
});
