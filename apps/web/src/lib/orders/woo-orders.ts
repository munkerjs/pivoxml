import type { ChannelCredentials } from "@velocity/db";
import { wooRequest } from "../woo/client";

/** Oluşturulma tarihinden bağımsız, son pencerede DEĞİŞEN tüm siparişler.
 * Tüm sayfalar başarılı olmadan sonuç dönmez; yarım/başarısız okuma başarı sayılmaz.
 * UTC sınırları ve ID sırası, mağaza saat dilimini ve eşit değişiklik tarihlerini yönetir.
 */
export async function fetchWooOrderRecords(c: ChannelCredentials, since: Date): Promise<Record<string, unknown>[]> {
  const out = new Map<number, Record<string, unknown>>();
  const query = new URLSearchParams({
    per_page: "100", modified_after: since.toISOString(),
    modified_before: new Date().toISOString(), dates_are_gmt: "true",
    status: "any", orderby: "id", order: "asc",
  });
  // Bozuk sayfalama sonsuz döngüye girmesin; sınıra ulaşılırsa sessiz kesmek yerine hata.
  for (let page = 1; page <= 1000; page++) {
    query.set("page", String(page));
    const res = await wooRequest(c, `/orders?${query}`, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`WooCommerce siparişleri okunamadı (HTTP ${res.status}, sayfa ${page}).`);
    const arr: unknown = await res.json();
    if (!Array.isArray(arr) || arr.some((o) => !o || typeof o !== "object" || !Number.isSafeInteger(o.id) || o.id <= 0)) {
      throw new Error(`WooCommerce geçersiz sipariş yanıtı döndürdü (sayfa ${page}).`);
    }
    const before = out.size;
    for (const o of arr) out.set(o.id, o);
    const pages = Number(res.headers.get("X-WP-TotalPages"));
    if (!arr.length || arr.length < 100 || (Number.isInteger(pages) && pages > 0 && page >= pages)) return [...out.values()];
    if (out.size === before) throw new Error(`WooCommerce sipariş sayfalaması ilerlemiyor (sayfa ${page}).`);
  }
  throw new Error("WooCommerce sipariş senkronunda güvenlik sayfa sınırına ulaşıldı; işlem tamamlanmadı.");
}
