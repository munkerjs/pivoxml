export function currencySymbol(code: string | null | undefined): string {
  switch ((code ?? "").toUpperCase()) {
    case "TRY": return "₺";
    case "USD": return "$";
    case "EUR": return "€";
    case "GBP": return "£";
    default: return code ?? "";
  }
}

/** Fiyatı 2 ondalık + para birimi sembolüyle biçimler (ör. "100.50 ₺"). */
export function fmtPrice(price: string | null, currency: string | null): string {
  if (!price) return "—";
  const n = parseFloat(price);
  if (isNaN(n)) return "—";
  const sym = currencySymbol(currency);
  return sym ? `${n.toFixed(2)} ${sym}` : n.toFixed(2);
}

export function fmtVat(vat: string | null): string {
  if (!vat) return "—";
  const n = parseFloat(vat);
  return isNaN(n) ? "—" : `%${n}`;
}
