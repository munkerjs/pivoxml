import { describe, expect, it } from "vitest";
import { validateExcelFileDate } from "./fileDate";
const now = Date.parse("2026-09-30T13:15:00Z");
describe("Excel dosya tarihi", () => {
  it("Türkiye saatiyle verilen geçmiş ve güncel tarihi kabul eder", () => {
    expect(validateExcelFileDate("2026-09-30T16:15:00+03:00", now).ok).toBe(true);
    expect(validateExcelFileDate("2026-09-17T08:00:00+03:00", now).ok).toBe(true);
  });
  it("geçersiz veya boş tarih için açıklayıcı sonuç döner", () => {
    expect(validateExcelFileDate("", now)).toMatchObject({ ok: false, error: expect.stringContaining("geçerli") });
    expect(validateExcelFileDate("bozuk", now).ok).toBe(false);
  });
  it("ilerideki tarihi maskelemeden reddeder, bir dakikalık saat farkını tolere eder", () => {
    expect(validateExcelFileDate("2026-09-30T13:15:59Z", now).ok).toBe(true);
    expect(validateExcelFileDate("2026-09-30T13:16:01Z", now)).toMatchObject({ ok: false, error: expect.stringContaining("gelecekte") });
  });
});
