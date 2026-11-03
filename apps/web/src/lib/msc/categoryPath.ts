// Kart kategorisi yol/liste olarak gelebilir: feed/tedarikçi "Ciltleme Ürünleri,Ciltleme Makinası,Laminasyon Makinası",
// "Kalem, Tükenmez Kalem, Yazı Gereçleri" (sıra tutarsız!) ya da "Kırtasiye > Kalem > Tükenmez". SAF modül (worker + test).

/** Kategori adını parçalara böler ("," ya da ">" ayırıcı); tek parça = düz kategori. Tekrar eden komşu parça atılır. */
export function categoryPath(name: string | null | undefined): string[] {
  const parts = String(name ?? "").split(/\s*(?:>|,)\s*/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  return parts.filter((p, i) => i === 0 || p.toLocaleLowerCase("tr") !== parts[i - 1].toLocaleLowerCase("tr"));
}

/** WooCommerce terim adı HTML varlıklarıyla gelebilir ("&amp;", "&#8211;") → karşılaştırma için düz metin. */
export function termName(raw: string): string {
  return raw.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

export interface WooCat { id: number; name: string; parent: number }

/**
 * Parçaları sitedeki MEVCUT kategorilerle eşler (sıra önemsiz): parça başına aynı adlı aday; birden çok aday varsa üstü
 * diğer parçaların adaylarından biri olan (aynı ağaçta duran) tercih edilir, eşitlikte en eski (küçük id). Bulunamayan
 * parça atlanır. Dönen kimlikler sitedeki ürün kategorileri olarak atanır (ürün eskiden de böyle çoklu atanmıştı).
 */
export function pickExistingCategories(parts: string[], cands: WooCat[]): number[] {
  const norm = (x: string) => termName(x).toLocaleLowerCase("tr");
  const byPart = parts.map((p) => cands.filter((c) => norm(c.name) === norm(p)));
  const all = new Set(byPart.flat().map((c) => c.id));
  const out: number[] = [];
  for (const list of byPart) {
    if (!list.length) continue;
    const score = (c: WooCat) => (all.has(c.parent) ? 2 : 0) + (byPart.flat().some((o) => o.parent === c.id) ? 1 : 0);
    const best = [...list].sort((a, b) => score(b) - score(a) || a.id - b.id)[0];
    if (!out.includes(best.id)) out.push(best.id);
  }
  return out;
}
