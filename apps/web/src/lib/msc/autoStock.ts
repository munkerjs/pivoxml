import { getTenantLimit, countMscCards, getAutoStockSetting, runAutoStockToPending } from "@velocity/db";
import { connection } from "../feeds/queue";

const EMPTY = { created: 0, skipped: 0, skippedNoRate: 0, scanned: 0, capped: false };

/**
 * Otomatik stok → İşlem Bekleyenler'i PAKET LİMİTİNE saygılı ve TEK-ÇALIŞAN olarak yürütür.
 *
 * - Plan limiti: runAutoStockToPending (db) plan limitini bilmez; manuel "İşleme Al" (bulkConvertToMsc)
 *   limitBlock ile korunduğu için otomatik akış da aynı `maxMscCards` tavanına uymalı.
 * - Tenant-başı Redis kilidi: cap = "kalan kota" NON-ATOMİK okunur; feed worker'ı (in-memory guard yalnız
 *   kendi process'inde) ile web action (Next process) AYNI ANDA çalışıp ikisi de count'u limit-altı görüp
 *   ayrı ayrı count'a kadar ekleyerek limiti geçici aşabilir (TOCTOU). Redis SET NX kilidi bu iki process'i
 *   tenant başına seri hale getirir. Kilit alınamazsa (başka runner çalışıyor) sessizce boş dön — kalan
 *   ürünler bir sonraki feed turunda gelir. TTL, runner çökerse kilidi otomatik bırakır.
 *
 * @param hardCap  bu çağrıda çevrilecek azami ürün (web isteğini bloklamamak için sınırlı; worker'da yok).
 * @returns        çevrilen sayaçlar + `capped` (plan/hardCap yüzünden kalan ürün olabilir mi).
 */
export async function runAutoStockToPendingCapped(
  tid: string,
  hardCap?: number,
): Promise<{ created: number; skipped: number; skippedNoRate: number; scanned: number; capped: boolean }> {
  const st = await getAutoStockSetting(tid);
  if (!st.enabled) return { ...EMPTY };

  // Tenant-başı kilit: SET key 1 NX EX 300. Alınamazsa başka bir runner devrede → çakışma yok, boş dön.
  const lockKey = `lock:autostock:${tid}`;
  let locked = false;
  try {
    locked = (await connection.set(lockKey, "1", "EX", 300, "NX")) === "OK";
  } catch { locked = true; } // Redis erişilemezse kilidi atla (best-effort; TOCTOU riski manuel akışla aynı seviyeye düşer)
  if (!locked) return { ...EMPTY, capped: true };

  try {
    let cap = hardCap != null && hardCap > 0 ? hardCap : Number.POSITIVE_INFINITY;
    const limit = await getTenantLimit(tid, "maxMscCards");
    if (limit != null) {
      const count = await countMscCards(tid);
      cap = Math.min(cap, Math.max(0, limit - count));
      if (cap <= 0) return { ...EMPTY, capped: true };
    }

    const capArg = Number.isFinite(cap) ? cap : undefined;
    const r = await runAutoStockToPending(tid, { maxProducts: capArg });
    const capped = capArg != null && r.scanned >= capArg;
    return { ...r, capped };
  } finally {
    try { await connection.del(lockKey); } catch { /* TTL zaten bırakır */ }
  }
}
