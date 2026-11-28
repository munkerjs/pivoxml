import { describe, expect, it } from "vitest";
import { mapTrendyolPackage } from "./orderDetail";

describe("mapTrendyolPackage", () => {
  it("adres, kalem ve geçmişi okur", () => {
    const d = mapTrendyolPackage({
      id: 1, orderNumber: "11", shipmentPackageStatus: "Shipped", orderDate: 1764000000000,
      customerFirstName: "A", customerLastName: "B", totalPrice: 100, grossAmount: 120, totalDiscount: 20,
      shipmentAddress: { firstName: "A", lastName: "B", fullAddress: "Sk. 1", city: "İstanbul", district: "Kadıköy" },
      invoiceAddress: { fullName: "Firma", company: "X Ltd", taxNumber: "123" },
      lines: [{ productName: "Kalem", barcode: "869", quantity: 2, price: 50, discount: 10 }],
      packageHistories: [{ status: "Shipped", createdDate: 1764000200000 }, { status: "Created", createdDate: 1764000100000 }],
    });
    expect(d.customerName).toBe("A B");
    expect(d.shipment?.name).toBe("A B");
    expect(d.invoice?.company).toBe("X Ltd");
    expect(d.lines[0]).toMatchObject({ name: "Kalem", quantity: 2, discount: 10 });
    expect(d.history.map((h) => h.status)).toEqual(["Created", "Shipped"]);
  });
  it("eksik alanlarda çökmez", () => {
    const d = mapTrendyolPackage({});
    expect(d.lines).toEqual([]);
    expect(d.shipment).toBeNull();
  });
});
