"use server";
import { getMasterStockCard, getMscBundle, setMscBundle, listPublicationsForMsc, getChannel, getChannelCredentials, type MscBundle } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { mscPricingOf } from "@/lib/msc/publishCore";
import { vstRequest } from "@/lib/woo/client";
import { suggestBundleTiers, normalizeBundle, type BundleConfig, type SuggestedTier } from "@/lib/msc/bundle";

/** Ürünün kayıtlı adet-paketi teklifi + KDV dahil birim satış fiyatı (kademe UX'i paket fiyatını buradan doldurur). */
export async function getBundle(mscId: string): Promise<{ config: MscBundle | null; unitPrice: number }> {
  const tid = await currentTenantId();
  if (!tid) return { config: null, unitPrice: 0 };
  const config = await getMscBundle(tid, mscId);
  const msc = await getMasterStockCard(tid, mscId);
  const unitPrice = msc ? Math.round(mscPricingOf(msc).saleIncVatTRY * 100) / 100 : 0;
  return { config, unitPrice };
}

/** Kâr-maksimum kademe önerisi (maliyet + marj + orderIncrement'ten hesaplanır). */
export async function suggestBundle(mscId: string): Promise<{ ok: boolean; tiers?: SuggestedTier[]; heading?: string; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };
  const p = mscPricingOf(msc);
  if (!(p.saleIncVatTRY > 0)) return { ok: false, error: "Ürünün satış fiyatı hesaplanamadı (fiyatlandırma eksik)." };
  const tiers = suggestBundleTiers({
    unitSaleInc: p.saleIncVatTRY,
    unitSaleEx: p.saleExVatTRY,
    unitCost: p.netCostTRY,
    orderIncrement: msc.orderIncrement,
  });
  const heading = msc.name ? `${msc.name} — Çok Al Az Öde` : "Çok Al Az Öde";
  return { ok: true, tiers, heading };
}

/** Paket teklifini kaydet + plugin'li (ve app-password'lu) sitelere REST ile push. */
export async function saveBundle(mscId: string, config: BundleConfig): Promise<{ ok: boolean; pushed?: number; failed?: number; sites?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const clean = normalizeBundle(config);
  await setMscBundle(tid, mscId, clean.tiers.length ? clean : { enabled: false, heading: "", tiers: [] });
  // Adet Artış Miktarı (orderIncrement) → sitede min/step olarak uygulansın diye push'a ekle.
  const msc = await getMasterStockCard(tid, mscId);
  const minQty = Math.max(1, msc?.orderIncrement ?? 1);
  const res = await syncBundleToChannels(tid, mscId, clean, minQty);
  return { ok: true, ...res };
}

/** Bu MSC'nin yayınlı olduğu, Velocity eklentisi kurulu WooCommerce sitelerine paketi gönder. */
async function syncBundleToChannels(tid: string, mscId: string, config: BundleConfig, minQty: number): Promise<{ pushed: number; failed: number; sites: number }> {
  const pubs = await listPublicationsForMsc(tid, mscId);
  let pushed = 0, failed = 0, sites = 0;
  for (const pub of pubs) {
    if (!pub.wooProductId) continue;
    const ch = await getChannel(tid, pub.channelId);
    if (!ch || ch.type !== "woocommerce" || !ch.settings?.velocityPlugin?.installed) continue;
    sites++;
    const cred = await getChannelCredentials(tid, pub.channelId);
    if (!cred) { failed++; continue; }
    try {
      const r = await vstRequest(cred, `/products/${pub.wooProductId}/bundle`, {
        method: "POST",
        body: JSON.stringify({ bundle: config, min_qty: minQty }),
      });
      if (r.ok) pushed++; else failed++;
    } catch { failed++; }
  }
  return { pushed, failed, sites };
}
