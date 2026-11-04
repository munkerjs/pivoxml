// Fiyat / üstünlük iddiası temizleyici — SAF (istemci de kullanır: ürün videosu senaryosu). content.ts yeniden dışa verir.

/** Para tutarı / fiyat ifadesi (₺ $ € £ TL USD EUR … rakamla). */
// Sembolle biten tutarda (“10 €”) sondaki \b eşleşmiyordu (sembol harf değil) → harf kodları \b ile, semboller kendi başına.
const MONEY = /(?:[$€£¥₹₺]\s?\d[\d.,]*|\d[\d.,]*\s?(?:(?:TL|TRY|USD|EUR|GBP|zł|kr|MXN|CAD|AUD)\b|R\$|[€$£₺¥₹]))/i;
/** Doğrulanamaz üstünlük / fiyat iddiaları (çok dilli, küçük harf). */
const BANNED = [
  "en ucuz", "en uygun fiyat", "en iyi fiyat", "indirimde", "kampanyalı", "ücretsiz kargo", "aynı gün kargo", "stokta",
  "cheapest", "lowest price", "best price", "best deal", "on sale", "free shipping", "in stock",
  "günstigste", "bester preis", "le moins cher", "meilleur prix", "más barato", "mejor precio", "il più economico", "miglior prezzo",
];

/** Cümle cümle: fiyat/üstünlük içeren cümleyi atar. Boş kalırsa "". */
export function scrubText(text: string): string {
  const parts = text.split(/(?<=[.!?。！？])\s+/);
  const kept = parts.filter((p) => !MONEY.test(p) && !BANNED.some((b) => p.toLocaleLowerCase("tr").includes(b)));
  return kept.join(" ").trim();
}
