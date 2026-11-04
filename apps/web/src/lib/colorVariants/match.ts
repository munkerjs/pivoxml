// Renk varyantı eşleştirme kuralı (SAF; istemci de import eder). Pivomart temasındaki `Pivomart\ColorVariants` (PHP) ile AYNI
// kural — tema eşleştirmeyi sitede addan otomatik yapar; panel bunu ürün detayında ÖNERİ için kullanır (kullanıcı onaylar).
// Kural: adlar TEK renk ifadesi dışında kelimesi kelimesine aynı; renk sözlükte (tonlu "Açık Mavi", iki kelimeli "Fıstık Yeşili",
// bileşik "Siyah-Kırmızı"); "Beyaz Tahta", "Yeşil Çay", "Siyah Beyaz" renk sayılmaz; renk dışında en az 2 kelime.
// Sözlük değişirse PHP eşini (wordpress/pivomart/theme/pivomart/inc/core/ColorVariants.php) de güncelle.

export const COLORS = [
  "siyah", "beyaz", "kırmızı", "mavi", "yeşil", "sarı", "turuncu", "mor", "pembe", "gri", "kahverengi", "lacivert",
  "turkuaz", "bordo", "bej", "krem", "lila", "eflatun", "fuşya", "fuşia", "mürdüm", "haki", "somon", "mint", "ekru", "vizon",
  "antrasit", "füme", "şeffaf", "altın", "gümüş", "bronz", "gold", "silver", "petrol", "indigo", "leylak", "mercan", "hardal",
  "black", "white", "red", "blue", "green", "yellow", "orange", "purple", "pink", "grey", "gray", "brown", "navy", "turquoise",
];
const SHADES = ["açık", "koyu", "neon", "fosforlu", "pastel", "metalik", "light", "dark"];
const PAIRS = ["nar çiçeği", "fıstık yeşili", "çağla yeşili", "su yeşili", "gece mavisi", "petrol mavisi", "bebek mavisi", "toz pembe", "rose gold", "gül kurusu"];
const NOT_AFTER = ["tahta", "eşya", "çay", "ışık", "peynir", "et"];

const HEX: Record<string, string> = {
  siyah: "#1f1f1f", beyaz: "#ffffff", kırmızı: "#d92b2b", mavi: "#1f5fd1", yeşil: "#239a46", sarı: "#f5cf1a", turuncu: "#f28a1a",
  mor: "#7b3fb5", pembe: "#f07ab0", gri: "#9a9a9a", kahverengi: "#7a4a24", lacivert: "#1c2a5c", turkuaz: "#21b3b0", bordo: "#7a1830",
  bej: "#e3d2b4", krem: "#f4ecd6", lila: "#c7a6e0", eflatun: "#b07cc6", fuşya: "#e0218a", fuşia: "#e0218a", mürdüm: "#5e1d3f",
  haki: "#7d7a45", somon: "#f3907a", mint: "#9fe2c5", ekru: "#efe7d3", vizon: "#a39383", antrasit: "#3b3e42", füme: "#55585c",
  altın: "#c9a227", gümüş: "#bfc3c7", bronz: "#a5713c", gold: "#c9a227", silver: "#bfc3c7", petrol: "#1d5b67", indigo: "#3f3fa8",
  leylak: "#c8a2d8", mercan: "#f26f5a", hardal: "#d1a52a", black: "#1f1f1f", white: "#ffffff", red: "#d92b2b", blue: "#1f5fd1",
  green: "#239a46", yellow: "#f5cf1a", orange: "#f28a1a", purple: "#7b3fb5", pink: "#f07ab0", grey: "#9a9a9a", gray: "#9a9a9a",
  brown: "#7a4a24", navy: "#1c2a5c", turquoise: "#21b3b0", "nar çiçeği": "#e8473a", "fıstık yeşili": "#93c83e", "çağla yeşili": "#b5d36b",
  "su yeşili": "#7fd6c2", "gece mavisi": "#1b2550", "petrol mavisi": "#1d5b67", "bebek mavisi": "#a9cdf0", "toz pembe": "#f2c4cf",
  "rose gold": "#d9a39a", "gül kurusu": "#c6858d",
};

export const norm = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/^[\s.,;:!?"'()[\]{}]+|[\s.,;:!?"'()[\]{}]+$/g, "");

type Tok = [string, string]; // [özgün, normal]
export function tokens(name: string): Tok[] {
  return name.trim().split(/\s+/).map((t): Tok => [t.replace(/^[.,;:!?"'()[\]{}]+|[.,;:!?"'()[\]{}]+$/g, ""), norm(t)]).filter((t) => t[1] !== "");
}

function isColorWord(n: string): boolean {
  if (COLORS.includes(n)) return true;
  if (/^[^\-/]+([-/][^\-/]+)+$/.test(n)) return n.split(/[-/]/).every((p) => COLORS.includes(p));
  return false;
}

/** Addaki renk ifadeleri [başlangıç, uzunluk] (en uzun eşleşme, çakışmasız). */
export function spans(tok: Tok[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < tok.length; i++) {
    let len = 0;
    const two = i + 1 < tok.length ? `${tok[i][1]} ${tok[i + 1][1]}` : "";
    if (two && (PAIRS.includes(two) || (SHADES.includes(tok[i][1]) && isColorWord(tok[i + 1][1])))) len = 2;
    else if (isColorWord(tok[i][1])) len = 1;
    if (!len) continue;
    const next = tok[i + len]?.[1] ?? "";
    const prev = tok[i - 1]?.[1] ?? "";
    const bw = (tok[i][1] === "siyah" && next === "beyaz") || (tok[i][1] === "beyaz" && prev === "siyah");
    if (!bw && !NOT_AFTER.includes(next)) out.push([i, len]);
    i += len - 1;
  }
  return out;
}

/** Görünen renk adı: "MAVİ" → "Mavi", "açık mavi" → "Açık Mavi". */
export function label(s: string): string {
  return norm(s).replace(/(^|[\s\-/])(\p{Ll})/gu, (_, a: string, c: string) => a + (c === "i" ? "İ" : c.toLocaleUpperCase("tr-TR")));
}

export interface ColorCandidate { key: string; color: string; label: string }
export function candidates(name: string): ColorCandidate[] {
  const tok = tokens(name);
  return spans(tok).filter(([, len]) => tok.length - len >= 2).map(([i, len]) => ({
    key: [...tok.slice(0, i).map((t) => t[1]), "#", ...tok.slice(i + len).map((t) => t[1])].join(" "),
    color: tok.slice(i, i + len).map((t) => t[1]).join(" "),
    label: label(tok.slice(i, i + len).map((t) => t[0]).join(" ")),
  }));
}

/** Addaki rengi tahmin et (öneri / varsayılan renk adı): son renk ifadesi. */
export function guessColor(name: string): string {
  const c = candidates(name);
  return c.length ? c[c.length - 1].label : "";
}

/** Kutucuk rengi (bilinmiyorsa null). Bileşikte ilk parça; tonluda ana renk. */
export function swatchHex(colorLabel: string): string | null {
  const n = norm(colorLabel);
  if (HEX[n]) return HEX[n];
  const parts = n.split(/[-/]/);
  if (parts.length > 1) return HEX[parts[0]] ?? null;
  const w = n.split(" ");
  return w.length === 2 ? HEX[w[1]] ?? null : null;
}

export interface SiblingCard { id: string; name: string }
export interface SiblingSuggestion<T extends SiblingCard> { selfColor: string; items: { card: T; color: string }[] }

/**
 * Bu kartın diğer renkleri (aday kartlar aynı markadan gelir): aynı anahtara düşenler; aynı renkten iki aday varsa o renk atılır.
 * Kartın adında birden çok renk ifadesi varsa en çok eşi olan anahtar seçilir.
 */
export function suggestSiblings<T extends SiblingCard>(self: SiblingCard, cards: T[]): SiblingSuggestion<T> | null {
  const mine = candidates(self.name);
  if (!mine.length) return null;
  const byKey = new Map<string, { card: T; color: string; norm: string }[]>();
  for (const c of cards) {
    for (const k of candidates(c.name)) {
      if (!mine.some((m) => m.key === k.key)) continue;
      const list = byKey.get(k.key) ?? [];
      list.push({ card: c, color: k.label, norm: k.color });
      byKey.set(k.key, list);
    }
  }
  let best: SiblingSuggestion<T> | null = null;
  for (const m of mine) {
    const list = (byKey.get(m.key) ?? []).filter((x) => x.norm !== m.color);
    const count = new Map<string, number>();
    for (const x of list) count.set(x.norm, (count.get(x.norm) ?? 0) + 1);
    const items = list.filter((x) => count.get(x.norm) === 1).map((x) => ({ card: x.card, color: x.color }));
    if (items.length && (!best || items.length > best.items.length)) best = { selfColor: m.label, items };
  }
  if (best) best.items.sort((a, b) => a.color.localeCompare(b.color, "tr"));
  return best;
}
