import { describe, expect, it } from "vitest";
import { shipDeadlineState, shipDeadlineText } from "./shipDeadline";

const now = new Date("2026-11-28T12:00:00Z");
const at = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();

describe("shipDeadlineState", () => {
  it("kargolanmış/iptal siparişte uyarı yok", () => {
    expect(shipDeadlineState(at(-5), "shipped", now)).toBeNull();
    expect(shipDeadlineState(at(-5), "cancelled", now)).toBeNull();
  });
  it("son tarih yoksa null", () => { expect(shipDeadlineState(null, "pending", now)).toBeNull(); });
  it("geçti / yaklaşıyor / var", () => {
    expect(shipDeadlineState(at(-1), "processing", now)).toBe("late");
    expect(shipDeadlineState(at(3), "pending", now)).toBe("soon");
    expect(shipDeadlineState(at(30), "pending", now)).toBe("ok");
  });
  it("metin", () => {
    expect(shipDeadlineText(at(3.5), now)).toBe("3 sa 30 dk kaldı");
    expect(shipDeadlineText(at(-26), now)).toBe("1 gün 2 sa gecikti");
  });
});
