/** Türkçe sayı girişi (filtre kutuları): "1.500" → 1500, "1.500,50" → 1500.5, "12,5" → 12.5, "1500.5" → 1500.5.
 *  Boş/bozuk → undefined. type="number" kutuya yazılan "1.500" tarayıcıda 1,5 okunduğu için metin kutusu + bu ayrıştırıcı. */
export function parseTrNumber(v: string): number | undefined {
  let t = (v ?? "").trim().replace(/[₺\s]/g, "");
  if (!t) return undefined;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const value = Number(t);
  return Number.isFinite(value) ? value : undefined;
}
