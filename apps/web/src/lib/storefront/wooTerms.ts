// Mağaza Kurucu: WooCommerce terimleri (kategori ağacı, markalar) — oluştur/bul, slug oku, açıklama yaz. Sunucu tarafı.
import type { getChannelCredentials } from "@velocity/db";
import { wooRequest } from "../woo/client";
import type { CategoryTree } from "./types";

type Cred = NonNullable<Awaited<ReturnType<typeof getChannelCredentials>>>;

export async function ensureWooCategoryTree(cred: Cred, tree: CategoryTree): Promise<Map<string, { id: number; name: string }>> {
  const map = new Map<string, { id: number; name: string }>();
  const ensure = async (name: string, parentId: number): Promise<{ id: number; name: string } | null> => {
    const q = name.trim();
    if (!q) return null;
    try {
      const sr = await wooRequest(cred, `/products/categories?search=${encodeURIComponent(q)}&per_page=100`);
      if (sr.ok) {
        const arr = (await sr.json()) as { id?: number; name?: string; parent?: number }[];
        const hit = arr.find((t) => (t.name ?? "").toLocaleLowerCase("tr") === q.toLocaleLowerCase("tr") && Number(t.parent ?? 0) === parentId);
        if (hit?.id) return { id: Number(hit.id), name: q };
      }
      const cr = await wooRequest(cred, "/products/categories", { method: "POST", body: JSON.stringify({ name: q, parent: parentId }) });
      const j = (await cr.json().catch(() => ({}))) as { id?: number; data?: { resource_id?: number } };
      if (cr.ok && j.id) return { id: j.id, name: q };
      if (j.data?.resource_id) return { id: j.data.resource_id, name: q }; // term_exists
    } catch { /* atla */ }
    return null;
  };
  // Derinlik sırasıyla oluştur: her düğümün parent'ı ondan ÖNCE gelmeli (N-seviye hiyerarşi). Ama SERİ
  // oluşturma çok kategoride yavaş → aynı derinlikteki KARDEŞLERİ 5'li PARALEL oluştur (parent'lar bir
  // önceki derinlikte zaten hazır). Böylece faz nginx 300s'ye takılmaz.
  const byKey = new Map(tree.nodes.map((x) => [x.key, x]));
  const depthOf = (key: string): number => {
    let d = 0, cur: string | undefined = byKey.get(key)?.parentKey;
    while (cur) { d++; cur = byKey.get(cur)?.parentKey; if (d > 20) break; }
    return d;
  };
  const levels = new Map<number, typeof tree.nodes>();
  for (const node of tree.nodes) {
    const d = depthOf(node.key);
    (levels.get(d) ?? levels.set(d, []).get(d)!).push(node);
  }
  const CONCURRENCY = 5;
  for (const depth of [...levels.keys()].sort((a, b) => a - b)) {
    const nodes = levels.get(depth)!;
    for (let i = 0; i < nodes.length; i += CONCURRENCY) {
      await Promise.all(nodes.slice(i, i + CONCURRENCY).map(async (node) => {
        const parent = node.parentKey ? map.get(node.parentKey) : undefined;
        const t = await ensure(node.name, parent?.id ?? 0);
        if (t) map.set(node.key, t);
      }));
    }
  }
  return map;
}


/** Kimliklerin slug'ları (kategori ya da marka uç noktası). */
export async function wooTermSlugs(cred: Cred, endpoint: "/products/categories" | "/products/brands", ids: number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const r = await wooRequest(cred, `${endpoint}?include=${chunk.join(",")}&per_page=100`).catch(() => null);
    if (!r?.ok) continue;
    for (const t of (await r.json().catch(() => [])) as { id?: number; slug?: string }[]) if (t.id && t.slug) out.set(Number(t.id), String(t.slug));
  }
  return out;
}

/** Sitedeki tüm markalar (ad küçük harf → {id, slug}); WooCommerce ≥9.6 marka taksonomisi. */
export async function wooBrands(cred: Cred): Promise<Map<string, { id: number; slug: string; name: string }>> {
  const out = new Map<string, { id: number; slug: string; name: string }>();
  for (let page = 1; page <= 20; page++) {
    const r = await wooRequest(cred, `/products/brands?per_page=100&page=${page}&hide_empty=false`).catch(() => null);
    if (!r?.ok) break;
    const arr = (await r.json().catch(() => [])) as { id?: number; slug?: string; name?: string }[];
    for (const t of arr) if (t.id && t.slug && t.name) out.set(t.name.toLocaleLowerCase("tr-TR"), { id: Number(t.id), slug: String(t.slug), name: String(t.name) });
    if (arr.length < 100) break; // bazı hostlarda X-WP-TotalPages 0 döner → dolu sayfa ile
  }
  return out;
}

/** Terim açıklamasını yaz (kategori/marka sayfasının üstünde tema gösterir). */
export async function wooSetTermDescription(cred: Cred, endpoint: "/products/categories" | "/products/brands", id: number, description: string): Promise<boolean> {
  const r = await wooRequest(cred, `${endpoint}/${id}`, { method: "PUT", body: JSON.stringify({ description }) }).catch(() => null);
  return !!r?.ok;
}
