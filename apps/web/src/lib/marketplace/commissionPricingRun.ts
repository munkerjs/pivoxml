// Komisyona göre fiyat turu (Trendyol). Mağaza aynası her yenilendikten sonra (buybox'tan ÖNCE) çalışır + ayar kaydında.
// Ürünün komisyonu: mağaza aynası (Trendyol'un bildirdiği) → komisyon tablosu (kategori) → varsayılan.
// Sonuç yayının pazaryeri marjı %'sine yazılır; değişenler normal senkron yoluyla gider. DİKKAT: worker import eder → relative import.
import { findCommissionRate, getChannel, insertSyncLogs, listMpBuyboxCandidates, listMscsByIdsOrSkus, setMpMarkups, type MscRow } from "@velocity/db";
import { marketplaceSalePrice, mscPricingOf, syncManyPublished } from "../msc/publishCore";
import { commissionPrice, markupFor, normalizeCommissionPricing } from "./commissionPricing";

export async function runCommissionPricing(tenantId: string, channelId: string): Promise<{ changed: number; checked: number; skipped: number }> {
  const ch = await getChannel(tenantId, channelId).catch(() => null);
  if (!ch || ch.type !== "trendyol") return { changed: 0, checked: 0, skipped: 0 };
  const s = normalizeCommissionPricing((ch.settings as { mpCommissionPricing?: unknown } | null)?.mpCommissionPricing);
  if (!s.enabled) return { changed: 0, checked: 0, skipped: 0 };
  const cands = await listMpBuyboxCandidates(tenantId, channelId);
  if (!cands.length) return { changed: 0, checked: 0, skipped: 0 };
  const cards = new Map((await listMscsByIdsOrSkus(tenantId, [...new Set(cands.map((c) => c.mscId))], []) as MscRow[]).map((m) => [m.id, m]));
  const catRate = new Map<string, number | null>();
  const writes: { pubId: string; markup: number }[] = [];
  const logs: Parameters<typeof insertSyncLogs>[1] = [];
  const changedMsc: string[] = [];
  let skipped = 0;
  for (const c of cands) {
    const msc = cards.get(c.mscId);
    if (!msc) continue;
    let rate = c.commission;
    if (rate == null && msc.category) {
      if (!catRate.has(msc.category)) catRate.set(msc.category, await findCommissionRate(tenantId, msc.category, "trendyol").catch(() => null));
      rate = catRate.get(msc.category) ?? null;
    }
    const pct = rate ?? s.defaultCommissionPct;
    const target = commissionPrice({ costExVat: mscPricingOf(msc).netCostTRY, vatRate: parseFloat(msc.vatRate ?? "") || 0, commissionPct: pct }, s);
    const markup = target != null ? markupFor(target, marketplaceSalePrice(msc, 0)) : null;
    if (markup == null) { skipped++; continue; }
    const old = parseFloat(c.mpMarkupPct ?? "") || 0;
    if (Math.abs(old - markup) < 0.05) continue;
    writes.push({ pubId: c.pubId, markup });
    changedMsc.push(c.mscId);
    logs.push({ channelId, mscId: c.mscId, sku: c.barcode, action: "auto-price", source: "reprice", salePrice: target,
      note: `Komisyona göre fiyat: %${pct} komisyon, %${s.marginPct} kâr → ${target} ₺ (marj %${old} → %${markup})` });
  }
  await setMpMarkups(tenantId, writes);
  if (logs.length) await insertSyncLogs(tenantId, logs).catch(() => {});
  for (let i = 0; i < changedMsc.length; i += 500) {
    await syncManyPublished(tenantId, changedMsc.slice(i, i + 500), "reprice", undefined, channelId, "mp-commission").catch(() => {});
  }
  return { changed: writes.length, checked: cands.length, skipped };
}
