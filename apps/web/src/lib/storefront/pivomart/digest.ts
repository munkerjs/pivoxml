// AI Mağaza Kurucu (Pivomart) — katalog özeti (SAF; AI yok). Kullanıcının seçtiği kartlardan AI'ın göreceği özet:
// numaralı kategoriler (C1…), markalar (B1…) ve temsilî ürünler (P1…) + fiyat/stok/görsel sayıları. AI ürünlere,
// kategorilere ve markalara YALNIZ bu numaralarla başvurur; plan doğrulayıcı numara dışı başvuruyu atar.

export interface DigestCard {
  id: string; name: string; sku: string | null; brand: string | null; category: string | null;
  price: number | null; stock: number; imageCount: number; image?: string | null; descLen: number;
}
/** Mağazanın kategori ağacı (sihirbaz/AI): düğümler + kart → düğüm ataması. */
export interface DigestTree { nodes: { key: string; name: string; parentKey?: string }[]; assign: Record<string, string> }

export interface DigestCategory { ref: string; key: string; name: string; path: string; parentRef: string | null; count: number; inStock: number; priceMin: number | null; priceMax: number | null; brands: string[] }
export interface DigestBrand { ref: string; name: string; count: number; inStock: number; categories: string[] }
export interface DigestProduct { ref: string; id: string; sku: string | null; name: string; brand: string | null; catRef: string | null; price: number | null; stock: number; image: boolean }
export interface CatalogDigest {
  categories: DigestCategory[];
  brands: DigestBrand[];
  products: DigestProduct[];
  stats: { cards: number; inStock: number; withImage: number; noImage: number; priceMin: number | null; priceMax: number | null; priceMedian: number | null };
}

const leaf = (path: string) => path.split(",").map((s) => s.trim()).filter(Boolean).pop() ?? path;

/** Ürün gücü: stok + görsel + açıklama + marka (vitrin ve banner adayları). */
export function productScore(c: DigestCard): number {
  return (c.stock > 0 ? 4 : 0) + Math.min(3, Math.log10(Math.max(1, c.stock)) * 1.5) + (c.imageCount > 0 ? 4 : 0) + Math.min(1, c.imageCount / 4) + (c.descLen > 200 ? 1 : 0) + (c.brand ? 0.5 : 0);
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round(((s[m - 1] + s[m]) / 2) * 100) / 100;
}

/**
 * Özet. Ağaç verilirse kategoriler ağaç düğümleridir (kart ataması `tree.assign`), yoksa kartın kendi kategori yolu.
 * Ürünler kategoriler arasında dönüşümlü (her kategoriden en güçlüler) seçilir → AI her kategori için vitrin kurabilir.
 */
export function buildDigest(cards: DigestCard[], opts: { tree?: DigestTree; maxProducts?: number; maxBrands?: number } = {}): CatalogDigest {
  const maxProducts = opts.maxProducts ?? 120;
  const tree = opts.tree?.nodes.length ? opts.tree : undefined;
  // Kategori anahtarı → (ad, yol, üst)
  const catInfo = new Map<string, { name: string; path: string; parent: string | null }>();
  if (tree) {
    const byKey = new Map(tree.nodes.map((n) => [n.key, n]));
    const pathOf = (k: string, seen = new Set<string>()): string => {
      const n = byKey.get(k);
      if (!n || seen.has(k)) return "";
      seen.add(k);
      const up = n.parentKey ? pathOf(n.parentKey, seen) : "";
      return up ? `${up} › ${n.name}` : n.name;
    };
    for (const n of tree.nodes) catInfo.set(n.key, { name: n.name, path: pathOf(n.key), parent: n.parentKey && byKey.has(n.parentKey) ? n.parentKey : null });
  }
  const catOf = (c: DigestCard): string | null => {
    if (tree) return tree.assign[c.id] && catInfo.has(tree.assign[c.id]) ? tree.assign[c.id] : null;
    if (!c.category) return null;
    if (!catInfo.has(c.category)) catInfo.set(c.category, { name: leaf(c.category), path: c.category.split(",").map((s) => s.trim()).filter(Boolean).join(" › "), parent: null });
    return c.category;
  };

  const byCat = new Map<string, DigestCard[]>();
  const brandAgg = new Map<string, { name: string; count: number; inStock: number; cats: Map<string, number> }>();
  for (const c of cards) {
    const k = catOf(c);
    if (k) { const a = byCat.get(k) ?? []; a.push(c); byCat.set(k, a); }
    const b = c.brand?.trim();
    if (b) {
      const key = b.toLocaleLowerCase("tr-TR");
      const agg = brandAgg.get(key) ?? { name: b, count: 0, inStock: 0, cats: new Map() };
      agg.count++; if (c.stock > 0) agg.inStock++;
      if (k) agg.cats.set(k, (agg.cats.get(k) ?? 0) + 1);
      brandAgg.set(key, agg);
    }
  }
  // Ağaçta ürün atanmamış ama alt düğümü dolu üst düğümler de görünsün (sayı = alt toplam).
  const keys = tree ? tree.nodes.map((n) => n.key) : [...byCat.keys()].sort((a, b) => (byCat.get(b)!.length - byCat.get(a)!.length) || a.localeCompare(b));
  const subtree = (k: string): DigestCard[] => {
    const own = byCat.get(k) ?? [];
    if (!tree) return own;
    return [...own, ...tree.nodes.filter((n) => n.parentKey === k).flatMap((n) => subtree(n.key))];
  };
  const catRef = new Map<string, string>();
  const categories: DigestCategory[] = [];
  for (const k of keys) {
    const all = subtree(k);
    if (!all.length) continue;
    const ref = `C${categories.length + 1}`;
    catRef.set(k, ref);
    const prices = all.map((c) => c.price).filter((p): p is number => p != null && p > 0);
    const brands = [...new Set(all.map((c) => c.brand?.trim()).filter((b): b is string => !!b))].slice(0, 8);
    const info = catInfo.get(k)!;
    categories.push({ ref, key: k, name: info.name, path: info.path, parentRef: null, count: all.length, inStock: all.filter((c) => c.stock > 0).length, priceMin: prices.length ? Math.min(...prices) : null, priceMax: prices.length ? Math.max(...prices) : null, brands });
  }
  for (const c of categories) { const p = catInfo.get(c.key)?.parent; c.parentRef = p ? catRef.get(p) ?? null : null; }

  const brands: DigestBrand[] = [...brandAgg.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "tr")).slice(0, opts.maxBrands ?? 60)
    .map((b, i) => ({ ref: `B${i + 1}`, name: b.name, count: b.count, inStock: b.inStock, categories: [...b.cats.entries()].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([k]) => catRef.get(k)).filter((r): r is string => !!r) }));

  // Temsilî ürünler: her kategoriden sırayla en güçlüsü (round-robin), kategorisiz olanlar sonda.
  const queues = categories.filter((c) => byCat.has(c.key)).map((c) => ({ ref: c.ref, list: [...(byCat.get(c.key) ?? [])].sort((a, b) => productScore(b) - productScore(a) || a.id.localeCompare(b.id)) }));
  const noCat = cards.filter((c) => !catOf(c)).sort((a, b) => productScore(b) - productScore(a));
  const picked: DigestProduct[] = [];
  const seen = new Set<string>();
  const add = (c: DigestCard, ref: string | null) => {
    if (seen.has(c.id) || picked.length >= maxProducts) return;
    seen.add(c.id);
    picked.push({ ref: `P${picked.length + 1}`, id: c.id, sku: c.sku, name: c.name, brand: c.brand, catRef: ref, price: c.price, stock: c.stock, image: c.imageCount > 0 });
  };
  for (let round = 0; picked.length < maxProducts && queues.some((q) => q.list.length > round); round++) {
    for (const q of queues) if (q.list[round]) add(q.list[round], q.ref);
  }
  for (const c of noCat) add(c, null);

  const prices = cards.map((c) => c.price).filter((p): p is number => p != null && p > 0);
  return {
    categories, brands, products: picked,
    stats: {
      cards: cards.length, inStock: cards.filter((c) => c.stock > 0).length, withImage: cards.filter((c) => c.imageCount > 0).length,
      noImage: cards.filter((c) => c.imageCount === 0).length, priceMin: prices.length ? Math.min(...prices) : null,
      priceMax: prices.length ? Math.max(...prices) : null, priceMedian: median(prices),
    },
  };
}

/** AI istemine giden kısa metin (token tasarrufu): her satır bir başvuru. */
export function digestText(d: CatalogDigest): string {
  const tl = (n: number | null) => (n == null ? "?" : `${Math.round(n)}₺`);
  const lines = [
    `ÖZET: ${d.stats.cards} ürün, ${d.stats.inStock} stokta, ${d.stats.withImage} görselli; fiyat ${tl(d.stats.priceMin)}–${tl(d.stats.priceMax)} (orta ${tl(d.stats.priceMedian)}).`,
    "KATEGORİLER (ref | ad | üst | ürün/stokta | fiyat | öne çıkan markalar):",
    ...d.categories.map((c) => `${c.ref} | ${c.name} | ${c.parentRef ?? "-"} | ${c.count}/${c.inStock} | ${tl(c.priceMin)}–${tl(c.priceMax)} | ${c.brands.join(", ")}`),
    "MARKALAR (ref | ad | ürün/stokta | kategoriler):",
    ...d.brands.map((b) => `${b.ref} | ${b.name} | ${b.count}/${b.inStock} | ${b.categories.join(" ")}`),
    "ÜRÜNLER (ref | ad | marka | kategori | stok | görsel):",
    ...d.products.map((p) => `${p.ref} | ${p.name} | ${p.brand ?? "-"} | ${p.catRef ?? "-"} | ${p.stock} | ${p.image ? "var" : "yok"}`),
  ];
  return lines.join("\n");
}
