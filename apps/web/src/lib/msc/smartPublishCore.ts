// Akıllı yayın planı UYGULAMA çekirdeği — WORKER-GÜVENLİ (relative import). Kategori/marka terimlerini
// sitede aç/çöz → ürün-başına term id map'leri üret. Hem smartBulkPublish (senkron) hem arka-plan toplu
// yayın worker'ı bunu kullanır (TEK kaynak).
import { wooRequest } from "../woo/client";
import type { ChannelCredentials } from "@velocity/db";
import type { PublishPlan } from "./planTypes";

const norm = (s: string) => (s ?? "").toLocaleLowerCase("tr").trim();

/** Ada göre (kategori için parent'a göre) bul; yoksa oluştur → term id döndür. Geçici hata (429/5xx/ağ)
 *  bir ÜST kategoride olursa alt ağaç yanlışlıkla köke açılırdı → 3 denemeli küçük backoff ile sağlamlaştırıldı. */
export async function ensureTerm(c: ChannelCredentials, base: string, name: string, parentId: number | null): Promise<number | null> {
  const q = name.trim();
  if (!q) return null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await wooRequest(c, `${base}?search=${encodeURIComponent(q)}&per_page=100`);
      if (r.ok) {
        const arr = (await r.json()) as { id?: number; name?: string; parent?: number }[];
        const hit = arr.find((t) => norm(String(t.name ?? "")) === norm(q) && (parentId === null || Number(t.parent ?? 0) === parentId));
        if (hit?.id) return Number(hit.id);
      }
      const body = parentId !== null ? { name: q, parent: parentId } : { name: q };
      const cr = await wooRequest(c, base, { method: "POST", body: JSON.stringify(body) });
      const j = (await cr.json().catch(() => ({}))) as { id?: number; data?: { resource_id?: number } };
      if (cr.ok && j.id) return Number(j.id);
      if (j.data?.resource_id) return Number(j.data.resource_id); // term_exists → mevcut id
      // ne bulundu ne açıldı → geçici olabilir; kısa bekle, yeniden dene.
    } catch { /* geçici — yeniden dene */ }
    if (attempt < 2) await new Promise((res) => setTimeout(res, 400 * (attempt + 1)));
  }
  return null;
}

/** Planın kategori (topo sıra) + markalarını sitede aç/çöz → ürün-başına {catIdByMsc, brandIdByMsc}. */
export async function applyPlanTerms(c: ChannelCredentials, plan: PublishPlan): Promise<{ catIdByMsc: Record<string, number>; brandIdByMsc: Record<string, number>; createdCats: number; createdBrands: number }> {
  // 1) Kategorileri topo sırada aç/çöz → key → term id.
  const keyToId = new Map<string, number>();
  let createdCats = 0;
  for (const node of plan.categories) {
    if (node.existingId) { keyToId.set(node.key, node.existingId); continue; }
    // ÜST açılamadıysa (id yok) bu düğümü KÖKTE açma — atla. Yoksa alt ağaç yanlış yerde açılır. Ürünleri
    // kategorisiz kalır (yanlış kategoriye gitmesindense). Topo sıra: üst her zaman önce işlenir.
    if (node.parentKey && !keyToId.has(node.parentKey)) continue;
    const parentId = node.parentKey ? keyToId.get(node.parentKey)! : 0;
    const id = await ensureTerm(c, "/products/categories", node.name, parentId);
    if (id) { keyToId.set(node.key, id); createdCats++; }
  }
  // 2) Markaları aç/çöz (yalnız create=true olan yeniler).
  const brandNameToId = new Map<string, number>();
  let createdBrands = 0;
  for (const b of plan.brands) {
    if (b.existingId) { brandNameToId.set(norm(b.name), b.existingId); continue; }
    if (!b.create) continue;
    const id = await ensureTerm(c, "/products/brands", b.name, null);
    if (id) { brandNameToId.set(norm(b.name), id); createdBrands++; }
  }
  // 3) Ürün-başına map'ler.
  const catIdByMsc: Record<string, number> = {};
  for (const [mscId, key] of Object.entries(plan.productCat)) { const id = keyToId.get(key); if (id) catIdByMsc[mscId] = id; }
  const brandIdByMsc: Record<string, number> = {};
  for (const [mscId, bname] of Object.entries(plan.productBrand)) { const id = bname ? brandNameToId.get(norm(bname)) : undefined; if (id) brandIdByMsc[mscId] = id; }
  return { catIdByMsc, brandIdByMsc, createdCats, createdBrands };
}
