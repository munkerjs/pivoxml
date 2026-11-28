import { describe, expect, it } from "vitest";
import { mapTrendyolClaim } from "./claims";

describe("mapTrendyolClaim", () => {
  it("kalemler + aksiyon bekleyenler", () => {
    const c = mapTrendyolClaim({
      id: "c1", orderNumber: 123, claimDate: 1793296661019, customerFirstName: "A", customerLastName: "B", cargoTrackingNumber: 7260038454282085,
      items: [{ orderLine: { productName: "Kartuş", barcode: "078", price: 1624 }, claimItems: [
        { id: "i1", claimItemStatus: { name: "WaitingInAction" }, customerClaimItemReason: { name: "Beğenmedim", code: "DISLIKE" }, autoApproveDate: 1794311752934 },
        { id: "i2", claimItemStatus: { name: "Accepted" } },
      ] }],
    });
    expect(c.orderNumber).toBe("123");
    expect(c.customer).toBe("A B");
    expect(c.actionable).toEqual(["i1"]);
    expect(c.lines[0].items[0]).toMatchObject({ customerReason: "Beğenmedim", customerReasonCode: "DISLIKE" });
    expect(c.lines[0].items[0].autoApproveAt).toMatch(/^2026-/);
    expect(c.cargoTrackingNumber).toBe("7260038454282085");
  });
});
