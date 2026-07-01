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

/** Göreli zaman: "az önce", "3 gün önce", "20 gün önce", "2 ay önce" … */
export function timeAgo(d: Date | string | null): string {
  if (!d) return "—";
  const s = Math.floor((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 45) return "az önce";
  const m = Math.floor(s / 60); if (m < 60) return `${m} dakika önce`;
  const h = Math.floor(m / 60); if (h < 24) return `${h} saat önce`;
  const dd = Math.floor(h / 24); if (dd < 30) return `${dd} gün önce`;
  const mo = Math.floor(dd / 30); if (mo < 12) return `${mo} ay önce`;
  return `${Math.floor(mo / 12)} yıl önce`;
}
