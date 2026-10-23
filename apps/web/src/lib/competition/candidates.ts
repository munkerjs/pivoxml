// Rekabet Analizi — isim adayları (saf, bellekte). Yalnız AYNI MARKA içinde, farklı tedarikçiler arasında kelime
// indeksiyle aday bulur ve Jaccard benzerliğiyle ürün başına en iyi K'yı döner. Veritabanı trigram aramasının yerine
// geçer (127 bin üründe saatler yerine saniyeler).
import { jaccard } from "./match";

export interface NameItem { id: string; supplierKey: string; brand: string; tokens: string[] }
export interface NamePair { a: string; b: string; j: number }

export function nameCandidates(items: NameItem[], scope: Set<string> | null, opts: { minJ?: number; topK?: number; maxDf?: number } = {}): NamePair[] {
  const minJ = opts.minJ ?? 0.45, topK = opts.topK ?? 6, maxDf = opts.maxDf ?? 400;
  const byBrand = new Map<string, NameItem[]>();
  for (const it of items) if (it.brand && it.tokens.length) byBrand.set(it.brand, [...(byBrand.get(it.brand) ?? []), it]);
  const out = new Map<string, NamePair>();
  for (const list of byBrand.values()) {
    if (list.length < 2) continue;
    const index = new Map<string, number[]>();
    list.forEach((it, i) => { for (const t of it.tokens) { const arr = index.get(t); if (arr) arr.push(i); else index.set(t, [i]); } });
    list.forEach((it, i) => {
      if (scope && !scope.has(it.id)) return;
      // Çok yaygın kelimeler (marka içinde maxDf'den fazla üründe geçen) aday üretmez; hepsi yaygınsa en nadir 2'si kullanılır.
      let keys = it.tokens.filter((t) => (index.get(t)?.length ?? 0) <= maxDf);
      if (keys.length < 2) keys = [...it.tokens].sort((x, y) => (index.get(x)?.length ?? 0) - (index.get(y)?.length ?? 0)).slice(0, 2);
      const hits = new Map<number, number>();
      for (const t of keys) for (const k of index.get(t) ?? []) if (k !== i) hits.set(k, (hits.get(k) ?? 0) + 1);
      const need = it.tokens.length <= 2 ? 1 : 2;
      const scored: { k: number; j: number }[] = [];
      for (const [k, n] of hits) {
        if (n < need) continue;
        const other = list[k];
        if (other.supplierKey === it.supplierKey) continue;
        const j = jaccard(it.tokens, other.tokens);
        if (j >= minJ) scored.push({ k, j });
      }
      scored.sort((x, y) => y.j - x.j);
      for (const { k, j } of scored.slice(0, topK)) {
        const [a, b] = it.id < list[k].id ? [it.id, list[k].id] : [list[k].id, it.id];
        const key = `${a}|${b}`;
        if (!out.has(key)) out.set(key, { a, b, j });
      }
    });
  }
  return [...out.values()];
}
