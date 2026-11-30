// Bir WooCommerce sitesinde yayındaki PivoXML kartlarını Woo ürün kimliğiyle seçmek için (ör. Pivomart sepet önerilerinde
// öne çıkan ürünler, tema ayarı `cart.featured`). Varyasyon yayınında (0209) ana ürün kimliği döner — sepette ana ürün gösterilir.
import { sql } from "drizzle-orm";
import { withTenant } from "./client";

export interface ChannelProductPick {
  wooId: number; mscId: string; name: string; sku: string | null; image: string | null; stock: number | null;
}

const COLS = sql`coalesce(p.woo_parent_id, p.woo_product_id) as woo_id, m.id as msc_id, m.name, m.sku,
  m.images->>0 as image, p.last_synced_stock as stock`;

const rowsOf = (r: unknown): Row[] => ((r as { rows?: unknown[] }).rows ?? (r as unknown[])) as Row[];
type Row = { woo_id: number; msc_id: string; name: string; sku: string | null; image: string | null; stock: number | null };
const toPick = (r: Row): ChannelProductPick => ({ wooId: Number(r.woo_id), mscId: r.msc_id, name: r.name, sku: r.sku, image: r.image, stock: r.stock == null ? null : Number(r.stock) });

/** Sitede yayındaki kartlar içinde ad / SKU / barkod araması (en çok 20). Varyasyon grubunun renkleri tek ana ürüne iner. */
export async function searchChannelProductPicks(tenantId: string, channelId: string, q: string): Promise<ChannelProductPick[]> {
  const term = q.trim().slice(0, 100);
  if (term.length < 2) return [];
  const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(sql`
      select distinct on (coalesce(p.woo_parent_id, p.woo_product_id)) ${COLS}
      from msc_publications p join master_stock_cards m on m.id = p.msc_id
      where p.channel_id = ${channelId} and p.status = 'published' and p.woo_product_id is not null and m.deleted_at is null
        and (m.name ilike ${like} or m.sku ilike ${like} or m.barcode ilike ${like})
      order by coalesce(p.woo_parent_id, p.woo_product_id), (p.woo_parent_id is null) desc
      limit 20`);
    return rowsOf(rows).map(toPick).sort((a, b) => a.name.localeCompare(b.name, "tr"));
  });
}

/** Seçili Woo kimliklerinin kart bilgisi (verilen sırayla; panelde karşılığı olmayan kimlik listede yer almaz). */
export async function getChannelProductPicks(tenantId: string, channelId: string, wooIds: number[]): Promise<ChannelProductPick[]> {
  const ids = [...new Set(wooIds.filter((n) => Number.isInteger(n) && n > 0))].slice(0, 100);
  if (!ids.length) return [];
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(sql`
      select distinct on (coalesce(p.woo_parent_id, p.woo_product_id)) ${COLS}
      from msc_publications p join master_stock_cards m on m.id = p.msc_id
      where p.channel_id = ${channelId} and p.woo_product_id is not null
        and coalesce(p.woo_parent_id, p.woo_product_id) in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})
      order by coalesce(p.woo_parent_id, p.woo_product_id), (p.woo_parent_id is null) desc`);
    const by = new Map(rowsOf(rows).map((r) => [Number(r.woo_id), toPick(r)]));
    return ids.map((i) => by.get(i)).filter((x): x is ChannelProductPick => !!x);
  });
}
