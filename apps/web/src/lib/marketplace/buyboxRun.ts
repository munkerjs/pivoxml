// Trendyol buybox'a göre otomatik fiyat turu — mağaza aynası (buybox) her yenilendikten sonra çalışır (worker 30 dk + "Yenile").
// Yalnız EŞLEŞMİŞ (panelden gönderilen) ürünler; karar saf motorda (buyboxPricing.ts), kâr tabanının altına inilmez.
// Değişen fiyatlar normal senkron yoluyla gider (kaynak "reprice" → kanalın gönderim zamanlamasına uyar).
// DİKKAT: worker import eder → yalnız relative import.
import { clearMpAutoPrices, getChannel, insertSyncLogs, listMpBuyboxCandidates, listMscsByIdsOrSkus, setMpAutoPrices, touchMpAutoNotes, type MscRow } from "@velocity/db";
import { marketplaceSalePrice, mscPricingOf, syncManyPublished } from "../msc/publishCore";
import { decideBuyboxPrice, normalizeBuybox } from "./buyboxPricing";

export async function runBuyboxPricing(tenantId: string, channelId: string): Promise<{ changed: number; checked: number }> {
  const ch = await getChannel(tenantId, channelId).catch(() => null);
  if (!ch || ch.type !== "trendyol") return { changed: 0, checked: 0 };
  const s = normalizeBuybox((ch.settings as { mpBuybox?: unknown } | null)?.mpBuybox);
  if (!s.enabled) {
    const ids = await clearMpAutoPrices(tenantId, channelId);
    if (ids.length) await syncManyPublished(tenantId, ids, "reprice", undefined, channelId, "mp-buybox").catch(() => {});
    return { changed: ids.length, checked: 0 };
  }
  const cands = await listMpBuyboxCandidates(tenantId, channelId);
  if (!cands.length) return { changed: 0, checked: 0 };
  const cards = new Map((await listMscsByIdsOrSkus(tenantId, [...new Set(cands.map((c) => c.mscId))], []) as MscRow[]).map((m) => [m.id, m]));
  const writes: { pubId: string; price: number | null; note: string }[] = [];
  const notes: { pubId: string; note: string }[] = [];
  const logs: Parameters<typeof insertSyncLogs>[1] = [];
  const changedMsc: string[] = [];
  for (const c of cands) {
    const msc = cards.get(c.mscId);
    if (!msc) continue;
    const normal = marketplaceSalePrice(msc, c.mpMarkupPct);
    const d = decideBuyboxPrice({
      normal, costExVat: mscPricingOf(msc).netCostTRY, vatRate: parseFloat(msc.vatRate ?? "") || 0, commissionPct: c.commission,
      order: c.order, buyboxPrice: c.buyboxPrice, second: c.second, multi: c.multi,
    }, s);
    const note = `${d.reason} · taban ${d.floor.toLocaleString("tr-TR")} ₺`;
    const same = (c.autoPrice == null && d.price == null) || (c.autoPrice != null && d.price != null && Math.abs(c.autoPrice - d.price) < 0.01);
    if (same) { notes.push({ pubId: c.pubId, note }); continue; }
    writes.push({ pubId: c.pubId, price: d.price, note });
    changedMsc.push(c.mscId);
    logs.push({ channelId, mscId: c.mscId, sku: c.barcode, action: "auto-price", source: "reprice",
      note: `Buybox otomatik fiyat: ${c.autoPrice != null ? `${c.autoPrice} ₺` : "normal"} → ${d.price != null ? `${d.price} ₺` : `normal (${normal} ₺)`} — ${d.reason}` });
  }
  await setMpAutoPrices(tenantId, writes);
  await touchMpAutoNotes(tenantId, notes);
  if (logs.length) await insertSyncLogs(tenantId, logs).catch(() => {});
  for (let i = 0; i < changedMsc.length; i += 500) {
    await syncManyPublished(tenantId, changedMsc.slice(i, i + 500), "reprice", undefined, channelId, "mp-buybox").catch(() => {});
  }
  return { changed: writes.length, checked: cands.length };
}
