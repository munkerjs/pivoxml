/** İstemci ve sunucuda aynı kontrol; stok sayım tarihini sessizce değiştirmez. */
export function validateExcelFileDate(value: string, now = Date.now()):
  | { ok: true; date: Date }
  | { ok: false; error: string } {
  const date = new Date(value);
  if (!value.trim() || !Number.isFinite(date.getTime()))
    return { ok: false, error: "Tedarikçi dosyası için geçerli bir tarih ve saat seçin." };
  if (date.getTime() > now + 60_000)
    return { ok: false, error: "Tedarikçi dosya tarihi gelecekte olamaz. Dosyanın gerçek tarih ve saatini seçin; bilgisayarınızın saatini ve saat dilimini kontrol edin." };
  return { ok: true, date };
}
