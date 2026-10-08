// Adet-paketi fiyatlarının siteye yeniden gönderimi — fiyat senkronundan çağrılır (worker-safe, göreli import).
// Paket sitede MUTLAK fiyatlarla durur (o anki birim fiyattan çözülür); birim fiyat değişince (tedarikçi marjı,
// feed, fiyat kuralı, toplu düzenleme…) paket de yeniden çözülüp gönderilmeli, yoksa eski fiyatlarla kalır.
import type { ChannelCredentials } from "@velocity/db";
import { vstRequest } from "../woo/client";
import { normalizeBundle, resolveBundle } from "./bundle";

/** Etkin ve kademeli bir adet paketi mi? */
export function isActiveBundle(raw: unknown): boolean {
  if (!raw) return false;
  const b = normalizeBundle(raw);
  return b.enabled && b.tiers.length > 0;
}

/** Paketi verilen birim fiyattan (kanalın KDV ayarına göre) çözüp siteye gönderir. Eklenti yoksa (404) sessiz atlar. */
export async function pushBundlePrices(cred: ChannelCredentials, wooProductId: number, bundle: unknown, unitPrice: number, minQty: number): Promise<"ok" | "skipped" | "failed"> {
  if (!isActiveBundle(bundle) || !(unitPrice > 0)) return "skipped";
  try {
    const r = await vstRequest(cred, `/products/${wooProductId}/bundle`, {
      method: "POST",
      body: JSON.stringify({ bundle: resolveBundle(normalizeBundle(bundle), unitPrice), min_qty: Math.max(1, minQty) }),
    });
    if (r.status === 404) return "skipped";
    return r.ok ? "ok" : "failed";
  } catch {
    return "failed";
  }
}
