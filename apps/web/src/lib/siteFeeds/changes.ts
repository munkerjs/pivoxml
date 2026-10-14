// Platform feed değişiklik günlüğü (saf): iki üretimin özetini karşılaştırır → eklenen / kaldırılan /
// fiyatı-stoğu-durumu değişen ürünler. Göreli import (worker-safe).

/** Özet satırı: [wooId, başlık, satış fiyatı (indirimli varsa o), stok adedi, durum]. Kısa tutulur (gzip'li saklanır). */
export type SnapItem = [number, string, number, number, string];
export interface Snapshot { v: 1; items: Record<string, SnapItem> }
export interface FeedChange {
  itemId: string; wooId: number | null; title: string; kinds: ("added" | "removed" | "price" | "stock" | "availability")[];
  oldPrice: number | null; newPrice: number | null; oldQty: number | null; newQty: number | null; oldAvail: string | null; newAvail: string | null; reason: string | null;
}
/** Kaldırılma nedeni: feed'e girmeme nedeni (filtre/kural) ya da aynada hiç yok (siteden silindi/yayından kalktı). */
export const REMOVED_SITE = "site_deleted";

export function diffSnapshots(prev: Snapshot, next: Snapshot, skipReasons: Record<string, string>): FeedChange[] {
  const out: FeedChange[] = [];
  for (const [id, n] of Object.entries(next.items)) {
    const p = prev.items[id];
    if (!p) { out.push({ itemId: id, wooId: n[0], title: n[1], kinds: ["added"], oldPrice: null, newPrice: n[2], oldQty: null, newQty: n[3], oldAvail: null, newAvail: n[4], reason: null }); continue; }
    const kinds: FeedChange["kinds"] = [];
    if (Math.abs(p[2] - n[2]) >= 0.005) kinds.push("price");
    if (p[3] !== n[3]) kinds.push("stock");
    if (p[4] !== n[4]) kinds.push("availability");
    if (kinds.length) out.push({ itemId: id, wooId: n[0], title: n[1], kinds, oldPrice: p[2], newPrice: n[2], oldQty: p[3], newQty: n[3], oldAvail: p[4], newAvail: n[4], reason: null });
  }
  for (const [id, p] of Object.entries(prev.items)) {
    if (next.items[id]) continue;
    out.push({ itemId: id, wooId: p[0], title: p[1], kinds: ["removed"], oldPrice: p[2], newPrice: null, oldQty: p[3], newQty: null, oldAvail: p[4], newAvail: null, reason: skipReasons[id] ?? REMOVED_SITE });
  }
  return out;
}
