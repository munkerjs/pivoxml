"use server";
// Kampanya hesabı verisi: eşleşmiş + stoktaki Trendyol ürünleri, aynadaki güncel fiyat/komisyon + kart maliyeti (KDV hariç).
import { findCommissionRate, getChannel, listMpMatchedPrices, listMscsByIdsOrSkus, type MscRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { mscPricingOf } from "@/lib/msc/publishCore";

export interface CampaignRow { mscId: string; barcode: string; title: string; image: string | null; price: number; costExVat: number; vatRate: number; commissionPct: number; commissionKnown: boolean; stock: number }

export async function campaignRowsAction(channelId: string, defaultCommissionPct = 20): Promise<{ ok: boolean; error?: string; rows?: CampaignRow[]; skipped?: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ch = await getChannel(tid, channelId);
  if (!ch || ch.type !== "trendyol") return { ok: false, error: "Trendyol bağlantısı bulunamadı." };
  try {
    const items = await listMpMatchedPrices(tid, channelId);
    const cards = new Map((await listMscsByIdsOrSkus(tid, [...new Set(items.map((x) => x.mscId))], []) as MscRow[]).map((m) => [m.id, m]));
    const catRate = new Map<string, number | null>();
    const rows: CampaignRow[] = [];
    let skipped = 0;
    for (const x of items) {
      const m = cards.get(x.mscId);
      const cost = m ? mscPricingOf(m).netCostTRY : 0;
      if (!m || !(cost > 0) || !(Number(x.salePrice) > 0)) { skipped++; continue; }
      let rate = x.commission;
      if (rate == null && m.category) {
        if (!catRate.has(m.category)) catRate.set(m.category, await findCommissionRate(tid, m.category, "trendyol").catch(() => null));
        rate = catRate.get(m.category) ?? null;
      }
      rows.push({ mscId: x.mscId, barcode: x.barcode, title: x.title || m.name, image: x.image, price: Number(x.salePrice), costExVat: cost, vatRate: parseFloat(m.vatRate ?? "") || 0,
        commissionPct: rate ?? defaultCommissionPct, commissionKnown: rate != null, stock: x.quantity });
    }
    return { ok: true, rows, skipped };
  } catch (e) { return { ok: false, error: `Ürünler alınamadı: ${(e as Error).message}` }; }
}
