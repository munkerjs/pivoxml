// Toplu renk grubu önerisi — "seri kodu + renk adı" kuralı (SAF; yalnız panel önerisi, tema otomatiğinde YOK → kullanıcı onaylar).
// Ör. "Zıg Letter Pen Cocoıro Gövde 11s Rose Pınk" / "… 03s Lemon": adın başı aynı, ardından her renkte farklı bir kod, sonda
// 1–3 kelimelik renk adı (sözlükte olmayabilir: Lemon, Dusk). Yanlış gruplamayı önlemek için: aynı marka + kategori, en az 3 kart,
// kodlar ve renk adları farklı, renk adında rakam/ölçü yok ("0.3mm" refill'ler karışmaz), en az 2 kartın renk adında sözlük rengi var.
import { COLORS, label, norm } from "./match";

export interface SeriesCard { id: string; name: string; brand: string | null; category: string | null }
export interface SeriesGroup<T extends SeriesCard> { key: string; title: string; items: { card: T; code: string; color: string }[] }

const CODE = /^[a-zçğıöşü]{0,3}-?\d{1,4}[a-zçğıöşü]{0,2}$/i;
const TURKISH = /[çğöşü]/;
/** Tedarikçinin bozduğu noktasız ı'yı düzelt ("Pınk" → "Pink"); Türkçe kelimelere (sözlük rengi ya da ç/ğ/ö/ş/ü içeren) dokunma. */
export function fixDotless(word: string): string {
  if (!/[ıI]/.test(word) || TURKISH.test(norm(word)) || COLORS.includes(norm(word))) return word;
  return word.replace(/ı/g, "i").replace(/I/g, "I");
}
const fold = (w: string) => norm(fixDotless(w));
const hasColor = (words: string[]) => words.some((w) => w.split(/[-/]/).every((p) => COLORS.includes(fold(p))) || COLORS.includes(fold(w)));

interface Parsed { prefix: string; code: string; tail: string[] }
/** Ad → (önek, kod, renk adı); kalıba uymazsa null. Kod olarak SONDAN geriye ilk uygun kelime alınır. */
export function parseSeries(name: string): Parsed | null {
  const words = name.trim().split(/\s+/).filter(Boolean);
  for (let i = words.length - 2; i >= 2; i--) {
    const tail = words.slice(i + 1);
    if (tail.length > 3) break;
    if (!CODE.test(words[i]) || !/\d/.test(words[i])) continue;
    if (tail.some((w) => /\d/.test(w))) continue;
    return { prefix: words.slice(0, i).map(fold).join(" "), code: norm(words[i]), tail };
  }
  return null;
}

export function seriesGroups<T extends SeriesCard>(cards: T[], minSize = 3): SeriesGroup<T>[] {
  const by = new Map<string, { card: T; p: Parsed }[]>();
  for (const card of cards) {
    const p = parseSeries(card.name);
    if (!p) continue;
    const key = [norm(card.brand ?? ""), norm(card.category ?? ""), p.prefix].join("|");
    const list = by.get(key) ?? [];
    list.push({ card, p });
    by.set(key, list);
  }
  const out: SeriesGroup<T>[] = [];
  for (const [key, list] of by) {
    // Aynı kod ya da aynı renk adı iki kez geçiyorsa o kartlar belirsiz → atılır.
    const cnt = (f: (x: { p: Parsed }) => string) => { const m = new Map<string, number>(); for (const x of list) m.set(f(x), (m.get(f(x)) ?? 0) + 1); return m; };
    const codes = cnt((x) => x.p.code), colors = cnt((x) => x.p.tail.map(fold).join(" "));
    const ok = list.filter((x) => codes.get(x.p.code) === 1 && colors.get(x.p.tail.map(fold).join(" ")) === 1);
    if (ok.length < minSize || ok.filter((x) => hasColor(x.p.tail)).length < 2) continue;
    ok.sort((a, b) => a.p.code.localeCompare(b.p.code, "tr", { numeric: true }));
    out.push({
      key,
      title: ok[0].card.name.trim().split(/\s+/).slice(0, ok[0].card.name.trim().split(/\s+/).length - ok[0].p.tail.length - 1).join(" "),
      items: ok.map((x) => ({ card: x.card, code: x.p.code, color: label(x.p.tail.map(fixDotless).join(" ")) })),
    });
  }
  return out.sort((a, b) => b.items.length - a.items.length || a.title.localeCompare(b.title, "tr"));
}
