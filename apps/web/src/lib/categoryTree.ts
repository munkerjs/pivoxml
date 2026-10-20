// Kategori ağacı (saf, istemci-güvenli). Feed kategorileri birleşik metin gelir ("YAPI GEREÇLERİ,Elektrik Ürünleri,Prizler",
// "Ev > Mutfak"); ayraçlar , > | » → › kırılım sayılır, "/" sayılmaz. Sunucudaki category-path.ts (normCategorySql) ile AYNI kural:
// düğüm yolu "A>B" biçiminde gönderilir, sunucu küçük harfe çevirip karşılaştırır.
export const CATEGORY_SPLIT = /\s*[>,|»→›]+\s*/;

export interface CategoryNode { name: string; path: string; count: number; children: CategoryNode[] }

export function splitCategory(raw: string): string[] {
  return (raw ?? "").trim().split(CATEGORY_SPLIT).map((x) => x.trim()).filter(Boolean);
}

/** Ham kategori metinleri + adetlerinden ağaç. Aynı ad (büyük/küçük harf farkıyla) tek düğümde birleşir; adet = alt dallar dâhil. */
export function buildCategoryTree(rows: { category: string; count: number }[]): CategoryNode[] {
  const root: CategoryNode = { name: "", path: "", count: 0, children: [] };
  const index = new Map<string, CategoryNode>();
  for (const r of rows) {
    const parts = splitCategory(r.category);
    let parent = root, path = "";
    for (const part of parts) {
      path = path ? `${path}>${part}` : part;
      const key = path.toLowerCase(); // sunucudaki lower() ile aynı (Türkçe-özel değil) → birleşen düğüm sunucuda da tek eşleşir
      let node = index.get(key);
      if (!node) { node = { name: part, path, count: 0, children: [] }; index.set(key, node); parent.children.push(node); }
      node.count += r.count;
      parent = node;
    }
  }
  const sort = (ns: CategoryNode[]) => { ns.sort((a, b) => a.name.localeCompare(b.name, "tr")); ns.forEach((n) => sort(n.children)); };
  sort(root.children);
  return root.children;
}

/** Aramaya uyan düğümler + ataları (ağaç yapısı korunur). */
export function filterCategoryTree(nodes: CategoryNode[], q: string): CategoryNode[] {
  const s = q.trim().toLocaleLowerCase("tr-TR");
  if (!s) return nodes;
  const out: CategoryNode[] = [];
  for (const n of nodes) {
    if (n.name.toLocaleLowerCase("tr-TR").includes(s)) out.push(n);
    else { const kids = filterCategoryTree(n.children, q); if (kids.length) out.push({ ...n, children: kids }); }
  }
  return out;
}

export const categoryPathLabel = (path: string) => path.split(">").join(" › ");
