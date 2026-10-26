// Yayındaki ürün olayları (worker cron, 15 dk): son kontrolden bu yana yayındaki (satışta) ürünlerde olanlar —
// tedarikçi XML'inden kaldırıldı, sitede yayından kaldırıldı, stoğu tükendi / tekrar geldi, manuel stok bitti.
// Tenant-dışı okur (getDb, RLS-bypass) → yalnız worker çağırır. Bildirimi çağıran yazar (createNotification).
import { sql } from "drizzle-orm";
import { getDb } from "./client";

export type ProductWatchKind = "xml_removed" | "unpublished" | "out_of_stock" | "back_in_stock" | "manual_stock_out";

export interface ProductWatchEvent {
  tenantId: string;
  kind: ProductWatchKind;
  mscId: string;
  name: string;
  /** Yayından kaldırma / manuel stok: hangi sitede. */
  channel?: string | null;
}

/** Kartın en az bir kanalda gerçekten satışta olduğu (ya da az önce kaldırıldığı) koşul. */
const SOLD = sql`m.deleted_at is null and m.published`;

export async function listProductWatchEvents(since: Date, until: Date): Promise<ProductWatchEvent[]> {
  const db = getDb();
  const s = since.toISOString(), u = until.toISOString();
  const rows = (await db.execute(sql`
    -- 1) Tedarikçi XML'inden düştü (feed turu removed_at yazar; yayın 'removed' olur)
    select m.tenant_id::text tenant_id, 'xml_removed' kind, m.id::text msc_id, m.name, null::text channel
      from feed_products fp join master_stock_cards m on m.source_feed_product_id = fp.id
     where fp.removed_at > ${s}::timestamptz and fp.removed_at <= ${u}::timestamptz and ${SOLD}
    union all
    -- 2) Sitede yayından kaldırıldı (XML kaynaklı olanlar 1'de; burada tekrar etmesin)
    select p.tenant_id::text, 'unpublished', m.id::text, m.name, c.name
      from msc_publications p join master_stock_cards m on m.id = p.msc_id join channels c on c.id = p.channel_id
      left join feed_products fp on fp.id = m.source_feed_product_id
     where p.status = 'removed' and p.updated_at > ${s}::timestamptz and p.updated_at <= ${u}::timestamptz
       and m.deleted_at is null
       and not (fp.removed_at is not null and fp.removed_at > ${s}::timestamptz - interval '1 hour')
    union all
    -- 3) Stok geçişi: aralıkta geçmiş satırı yazılan kaynak ürünlerde önceki stok ↔ şimdiki stok
    select x.tenant_id, case when x.cur > 0 then 'back_in_stock' else 'out_of_stock' end, x.msc_id, x.name, null
      from (
        select m.tenant_id::text tenant_id, m.id::text msc_id, m.name, coalesce(fp.stock, 0) cur,
               (select h2.stock from feed_product_history h2 where h2.product_id = fp.id and h2.recorded_at <= ${s}::timestamptz
                 order by h2.recorded_at desc limit 1) prev
          from (select distinct product_id from feed_product_history
                 where recorded_at > ${s}::timestamptz and recorded_at <= ${u}::timestamptz) h
          join feed_products fp on fp.id = h.product_id and fp.removed_at is null
          join master_stock_cards m on m.source_feed_product_id = fp.id
         where ${SOLD}
           and exists (select 1 from msc_publications p where p.msc_id = m.id and p.status = 'published')
      ) x
     where x.prev is not null and ((x.prev > 0 and x.cur <= 0) or (x.prev <= 0 and x.cur > 0))
    union all
    -- 4) Manuel stok defteri tükendi (siparişle düşüm)
    select p.tenant_id::text, 'manual_stock_out', m.id::text, m.name, c.name
      from msc_publications p join master_stock_cards m on m.id = p.msc_id join channels c on c.id = p.channel_id
     where p.manual_stock_exhausted_at > ${s}::timestamptz and p.manual_stock_exhausted_at <= ${u}::timestamptz
       and m.deleted_at is null
  `)) as unknown as { tenant_id: string; kind: ProductWatchKind; msc_id: string; name: string; channel: string | null }[];
  return rows.map((r) => ({ tenantId: r.tenant_id, kind: r.kind, mscId: r.msc_id, name: r.name, channel: r.channel }));
}
