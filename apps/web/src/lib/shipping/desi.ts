/** Türkiye kargo standardı: hacimsel desi = (en × boy × yükseklik) / 3000.
 *  Ücretlendirmede hacimsel desi ile gerçek ağırlıktan BÜYÜK olan kullanılır. */
export function computeDesi(enCm: number, boyCm: number, yukseklikCm: number, weightKg: number): { volumetric: number; chargeable: number } {
  const volumetric = enCm > 0 && boyCm > 0 && yukseklikCm > 0 ? (enCm * boyCm * yukseklikCm) / 3000 : 0;
  const chargeable = Math.max(volumetric, weightKg > 0 ? weightKg : 0);
  return { volumetric, chargeable };
}
