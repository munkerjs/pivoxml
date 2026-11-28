"use server";
// Ürün sağlığı: mağaza aynası (veritabanı; pazaryerine istek ATMAZ) + panelin beklediği fiyat/stok/maliyet.
import { getChannel, listMpHealthRows, listMscsByIdsOrSkus, type MscRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { marketplaceQuantity, mpPublicationSalePrice, mscPricingOf } from "@/lib/msc/publishCore";
import { evaluateHealth, healthScore, type HealthIssue } from "@/lib/marketplace/productHealth";

export interface HealthItem { barcode: string; title: string; image: string | null; productUrl: string | null; status: string; statusReason: string | null; mscId: string | null; salePrice: number | null; expectedPrice: number | null; quantity: number; expectedQty: number | null; issues: HealthIssue[] }
export interface HealthReport { score: number; total: number; counts: Partial<Record<HealthIssue, number>>; items: HealthItem[] }

export async function productHealthAction(channelId: string): Promise<{ ok: boolean; error?: string; report?: HealthReport }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ch = await getChannel(tid, channelId);
  if (!ch) return { ok: false, error: "Pazaryeri bulunamadı." };
  try {
    const rows = await listMpHealthRows(tid, channelId);
    const ids = [...new Set(rows.map((r) => r.mscId).filter((x): x is string => !!x))];
    const cards = new Map<string, MscRow>();
    for (let i = 0; i < ids.length; i += 2000) for (const m of (await listMscsByIdsOrSkus(tid, ids.slice(i, i + 2000), [])) as MscRow[]) cards.set(m.id, m);
    const items: HealthItem[] = rows.map((r) => {
      const m = r.mscId ? cards.get(r.mscId) : undefined;
      const expectedPrice = m ? mpPublicationSalePrice(m, { mpMarkupPct: r.markupPct, mpAutoPrice: r.autoPrice }) : null;
      const expectedQty = m ? marketplaceQuantity(m, r.manualStock, r.maxStock) : null;
      const cost = m ? mscPricingOf(m).netCostTRY * (1 + (parseFloat(m.vatRate ?? "") || 0) / 100) : null;
      const issues = evaluateHealth({ status: r.status, title: r.title, image: r.image, salePrice: r.salePrice, quantity: r.quantity, commission: r.commission,
        buyboxOrder: r.buyboxOrder, buyboxMulti: r.buyboxMulti, linked: !!m, pending: r.pending, expectedPrice, expectedQty, costIncVat: cost });
      return { barcode: r.barcode, title: r.title, image: r.image, productUrl: r.productUrl, status: r.status, statusReason: r.statusReason, mscId: r.mscId, salePrice: r.salePrice, expectedPrice, quantity: r.quantity, expectedQty, issues };
    });
    const counts: Partial<Record<HealthIssue, number>> = {};
    for (const it of items) for (const x of it.issues) counts[x] = (counts[x] ?? 0) + 1;
    return { ok: true, report: { score: healthScore(items.map((i) => i.issues)), total: items.length, counts, items: items.filter((i) => i.issues.length) } };
  } catch (e) { return { ok: false, error: `Sağlık hesaplanamadı: ${(e as Error).message}` }; }
}
