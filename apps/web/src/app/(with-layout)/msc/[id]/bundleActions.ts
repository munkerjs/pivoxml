"use server";
import { getMasterStockCard, getMscBundle, setMscBundle, listPublicationsForMsc, getChannel, getChannelCredentials, listActivePricingRules, type MscRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { mscPricingOf, channelUnitIncPrice, toPrRules } from "@/lib/msc/publishCore";
import { vstRequest } from "@/lib/woo/client";
import { suggestBundleTiers, normalizeBundle, resolveBundle, type BundleConfig, type SuggestedTier } from "@/lib/msc/bundle";

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Ürünün kayıtlı adet-paketi teklifi (indirim-tabanlı, legacy göçlü) + KDV dahil MSC-baz birim fiyatı (editör önizlemesi). */
export async function getBundle(mscId: string): Promise<{ config: BundleConfig | null; unitPrice: number }> {
  const tid = await currentTenantId();
  if (!tid) return { config: null, unitPrice: 0 };
  const raw = await getMscBundle(tid, mscId);
  const config = raw ? normalizeBundle(raw) : null;
  const msc = await getMasterStockCard(tid, mscId);
  const unitPrice = msc ? round2(mscPricingOf(msc).saleIncVatTRY) : 0;
  return { config, unitPrice };
}

/** Kâr-maksimum İNDİRİM önerisi (maliyet + marj + orderIncrement'ten; site-bazlı uygulanacak %). */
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

/** Paket teklifini (indirim-tabanlı) kaydet + plugin'li sitelere HER SİTENİN kendi fiyatından çözülmüş olarak push. */
export async function saveBundle(mscId: string, config: BundleConfig): Promise<{ ok: boolean; pushed?: number; failed?: number; sites?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const clean = normalizeBundle(config);
  await setMscBundle(tid, mscId, clean.tiers.length ? clean : { enabled: false, heading: "", tiers: [] });
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };
  const minQty = Math.max(1, msc.orderIncrement ?? 1);
  const res = await syncBundleToChannels(tid, mscId, msc, clean, minQty);
  return { ok: true, ...res };
}

/**
 * Bu MSC'nin yayınlı olduğu, Velocity eklentisi kurulu WooCommerce sitelerine paketi gönder.
 * KRİTİK: her kanala O KANALIN kendi KDV-dahil birim fiyatından (fiyat kuralları dahil) çözülmüş mutlak fiyatlar gider.
 */
async function syncBundleToChannels(tid: string, mscId: string, msc: MscRow, config: BundleConfig, minQty: number): Promise<{ pushed: number; failed: number; sites: number }> {
  const pubs = await listPublicationsForMsc(tid, mscId);
  const rules = toPrRules(await listActivePricingRules(tid));
  let pushed = 0, failed = 0, sites = 0;
  for (const pub of pubs) {
    if (!pub.wooProductId) continue;
    const ch = await getChannel(tid, pub.channelId);
    if (!ch || ch.type !== "woocommerce" || !ch.settings?.velocityPlugin?.installed) continue;
    sites++;
    const cred = await getChannelCredentials(tid, pub.channelId);
    if (!cred) { failed++; continue; }
    const unitInc = channelUnitIncPrice(msc, rules, pub.channelId, cred.pricesTaxInclusive);
    const resolved = resolveBundle(config, unitInc); // site-bazlı mutlak fiyatlar
    try {
      const r = await vstRequest(cred, `/products/${pub.wooProductId}/bundle`, {
        method: "POST",
        body: JSON.stringify({ bundle: resolved, min_qty: minQty }),
      });
      if (r.ok) pushed++; else failed++;
    } catch { failed++; }
  }
  return { pushed, failed, sites };
}
