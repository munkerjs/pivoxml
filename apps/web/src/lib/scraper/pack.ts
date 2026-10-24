// Rakip fiyat takibi — paket/birim normalizasyonu (saf; worker + sunucu). Fiyatlar paket fiyatıdır: "Kalem 6'lı" ₺30 ↔ rakip
// tekli ₺6 aynı birim fiyattır. Paket adedi addan okunur (bizde kart adı, rakipte sayfadan okunan ad ya da URL).
import { extractTerms, packOf } from "../competition/match";
import { slugTitle } from "./discoverParse";

export const namePack = (name: string | null | undefined) => packOf(extractTerms(name ?? "", {}).nums);

/** Rakip linkinin paket adedi: kayıtlı değer → sayfadan okunan ad → URL başlığı. */
export function compPackOf(l: { compPack?: number | null; compName?: string | null; url: string }): number {
  if (l.compPack && l.compPack > 0) return l.compPack;
  return namePack(l.compName || slugTitle(l.url));
}

export interface PackScaled { price: number; unit: number; normalized: boolean; compPack: number; ourPack: number }
/** Rakip fiyatını BİZİM paket ölçeğine çevir (adet fiyatı × bizim paket adedi). Paket bilgisi addan geldiği için güvenilmez
 *  olabilir (rakip aynı 12'li kutuyu adında adet yazmadan satabilir): paketler farklıysa ham ve çevrilmiş fiyattan bizim fiyata
 *  oranca yakın olan seçilir — gerçek paket farkında ham fiyat paket katı kadar uzaktır. Bizim fiyat yoksa paket bilgisine güvenilir. */
export function scaleToOurPack(compPrice: number, compPack: number, ourPack: number, ourPrice: number | null): PackScaled {
  const cp = Math.max(1, compPack), op = Math.max(1, ourPack);
  if (cp === op || !(compPrice > 0)) return { price: compPrice, unit: compPrice / op, normalized: false, compPack: cp, ourPack: op };
  const scaled = (compPrice / cp) * op;
  const dist = (x: number) => Math.abs(Math.log(x / (ourPrice as number)));
  const useScaled = ourPrice == null || !(ourPrice > 0) || dist(scaled) <= dist(compPrice);
  return useScaled
    ? { price: scaled, unit: compPrice / cp, normalized: true, compPack: cp, ourPack: op }
    : { price: compPrice, unit: compPrice / op, normalized: false, compPack: cp, ourPack: op };
}
