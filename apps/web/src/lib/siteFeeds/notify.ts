// Feed aynası bildirimleri: pivoxml siteye yazınca ya da site webhook'u gelince ilgili ürün aynada hemen güncellenir.
// Feed kapalı sitelerde hiçbir şey yapmaz. Hata ana akışı (fiyat senkronu, sipariş) asla bozmaz. Göreli import.
import { isSiteFeedEnabled, patchSiteProductPriceStock, deleteSiteProducts, markSiteFeedDirty } from "@velocity/db";
import { connection } from "../feeds/queue";

const enabledMemo = new Map<string, { on: boolean; at: number }>();
const dirtyMemo = new Map<string, number>();
async function enabled(tid: string, channelId: string): Promise<boolean> {
  const k = `${tid}:${channelId}`, hit = enabledMemo.get(k);
  if (hit && Date.now() - hit.at < 60_000) return hit.on;
  const on = await isSiteFeedEnabled(tid, channelId).catch(() => false);
  enabledMemo.set(k, { on, at: Date.now() });
  return on;
}
/** Feed'i "yeniden üretilecek" işaretler — büyük senkronlarda her üründe DB'ye yazmasın diye 30 sn'de bir. */
async function dirty(tid: string, channelId: string) {
  const last = dirtyMemo.get(channelId) ?? 0;
  if (Date.now() - last < 30_000) return;
  dirtyMemo.set(channelId, Date.now());
  await markSiteFeedDirty(tid, channelId);
}
export const refreshKey = (channelId: string) => `site-feed-refresh:${channelId}`;

/** Ürün(ler) değişti → siteden yeniden okunacak (tazeleme işi toplar). Varyasyonda ÜST ürün id'si verilmeli. */
export async function noteProductsChanged(tid: string, channelId: string, wooIds: number[]): Promise<void> {
  const ids = [...new Set(wooIds.filter((i) => Number.isSafeInteger(i) && i > 0))];
  if (!ids.length) return;
  try {
    if (!(await enabled(tid, channelId))) return;
    await connection.sadd(refreshKey(channelId), ...ids.map(String));
    await connection.expire(refreshKey(channelId), 7 * 24 * 3600);
  } catch { /* best-effort */ }
}
/** Ürün siteden kaldırıldı → aynadan sil + feed yeniden üretilecek. */
export async function noteProductsDeleted(tid: string, channelId: string, wooIds: number[]): Promise<void> {
  try {
    if (!wooIds.length || !(await enabled(tid, channelId))) return;
    if (await deleteSiteProducts(tid, channelId, wooIds)) await dirty(tid, channelId);
  } catch { /* best-effort */ }
}
/** pivoxml fiyat/stok yazdı → Woo'nun döndürdüğü değerlerle ayna satırını güncelle (satır varsa). */
export async function notePriceStock(tid: string, channelId: string, wooId: number, j: { regular_price?: unknown; sale_price?: unknown; on_sale?: unknown; stock_quantity?: unknown; stock_status?: unknown }): Promise<void> {
  try {
    if (!(await enabled(tid, channelId))) return;
    const n = (v: unknown) => (v === "" || v == null ? null : Number.isFinite(Number(v)) ? Number(v) : null);
    const changed = await patchSiteProductPriceStock(tid, channelId, wooId, {
      ...(j.regular_price !== undefined ? { regularPrice: n(j.regular_price) } : {}),
      ...(j.sale_price !== undefined ? { salePrice: n(j.sale_price) } : {}),
      ...(typeof j.on_sale === "boolean" ? { onSale: j.on_sale } : {}),
      ...(j.stock_quantity !== undefined ? { stockQuantity: typeof j.stock_quantity === "number" ? j.stock_quantity : null } : {}),
      ...(typeof j.stock_status === "string" ? { stockStatus: j.stock_status } : {}),
    });
    if (changed) await dirty(tid, channelId);
  } catch { /* best-effort */ }
}
