// "Sitede açık kalmış ürün" günlük kontrolü (worker, kuyruksuz). Site aynası (site_products) ile yayın kayıtlarını
// karşılaştırır. Listeleme tenant-dışı okur (getDb, RLS-bypass) → yalnız worker çağırır; yazım withTenant.
// Neden (2026-12-03, Lider): panelde "removed" ama sitede stokta kalan 14 ürün + panele bağsız açık 2 ürün satıldı.
import { sql } from "drizzle-orm";
import { getDb, withTenant } from "./client";

export interface StrayCheckChannel { tenantId: string; channelId: string; name: string }

/** Aynası taze (36 sa içinde eşitlenmiş) aktif WooCommerce mağaza siteleri. Aynası olmayan site kontrol edilemez. */
export async function listStrayCheckChannels(): Promise<StrayCheckChannel[]> {
  const rows = (await getDb().execute(sql`
    select c.tenant_id::text tenant_id, c.id::text channel_id, c.name
      from channels c join site_feeds sf on sf.channel_id = c.id
     where c.type = 'woocommerce' and c.status and c.purpose = 'store' and sf.enabled
       and greatest(sf.full_synced_at, sf.incremental_synced_at) > now() - interval '36 hours'
  `)) as unknown as { tenant_id: string; channel_id: string; name: string }[];
  return rows.map((r) => ({ tenantId: r.tenant_id, channelId: r.channel_id, name: r.name }));
}

export interface RemovedOpenRow {
  mscId: string; sku: string | null; name: string; wooProductId: number; wooParentId: number | null;
  /** Site ürünü, yayın 'removed' yapıldıktan SONRA sitede düzenlenmiş (biri bilerek açmış olabilir → otomatik kapatma). */
  siteEditedAfter: boolean;
}

/** Panelde 'removed' (XML'den düştü → stok 0 yazıldı sanılan) ama aynada satışta görünen yayınlar. */
export async function listRemovedButOpen(channelId: string, limit = 300): Promise<RemovedOpenRow[]> {
  const rows = (await getDb().execute(sql`
    select p.msc_id::text msc_id, m.sku, m.name, p.woo_product_id, p.woo_parent_id,
           coalesce(sp.modified_at > p.updated_at + interval '5 minutes', false) site_edited_after
      from msc_publications p
      join master_stock_cards m on m.id = p.msc_id
      join site_products sp on sp.channel_id = p.channel_id and sp.woo_id = p.woo_product_id
     where p.channel_id = ${channelId}::uuid and p.status = 'removed' and p.woo_product_id is not null
       and sp.status = 'publish' and coalesce(sp.stock_status, '') <> 'outofstock'
     order by p.woo_product_id
     limit ${limit}
  `)) as unknown as { msc_id: string; sku: string | null; name: string; woo_product_id: number; woo_parent_id: number | null; site_edited_after: boolean }[];
  return rows.map((r) => ({ mscId: r.msc_id, sku: r.sku, name: r.name, wooProductId: Number(r.woo_product_id), wooParentId: r.woo_parent_id != null ? Number(r.woo_parent_id) : null, siteEditedAfter: !!r.site_edited_after }));
}

export interface UnlinkedOpenRow {
  wooId: number; sku: string | null; name: string;
  /** Aynı stok kodlu (silinmemiş) kart sayısı. */
  cardCount: number;
  /** cardCount = 1 ve o kartın bu sitedeki yayını bağsız taslaksa: kart + yayın. */
  mscId: string | null; pubId: string | null;
  /** O kartın tedarikçi kaynağı XML'den düştü mü. */
  sourceRemoved: boolean;
}

/** Aynada satışta olup HİÇBİR yayına (ürün/ana ürün/varyasyona dönüştürmede emekli id) bağlı olmayan ana ürünler. */
export async function listUnlinkedOpen(channelId: string, limit = 200): Promise<UnlinkedOpenRow[]> {
  const rows = (await getDb().execute(sql`
    with linked as (
      select woo_product_id::bigint id from msc_publications where channel_id = ${channelId}::uuid and woo_product_id is not null
      union select woo_parent_id::bigint from msc_publications where channel_id = ${channelId}::uuid and woo_parent_id is not null
      union select unnest(retired_ids)::bigint from msc_variant_parents where channel_id = ${channelId}::uuid
      union select woo_product_id::bigint from msc_variant_parents where channel_id = ${channelId}::uuid and woo_product_id is not null
    )
    select sp.woo_id, nullif(sp.sku, '') sku, sp.name,
           (select count(*)::int from master_stock_cards m where m.tenant_id = sp.tenant_id and m.deleted_at is null
              and coalesce(sp.sku, '') <> '' and m.sku = sp.sku) card_count,
           x.msc_id, x.pub_id, coalesce(x.source_removed, false) source_removed
      from site_products sp
      left join lateral (
        select m.id::text msc_id, p.id::text pub_id, (fp.removed_at is not null) source_removed
          from master_stock_cards m
          join msc_publications p on p.msc_id = m.id and p.channel_id = sp.channel_id
          left join feed_products fp on fp.id = m.source_feed_product_id
         where m.tenant_id = sp.tenant_id and m.deleted_at is null and coalesce(sp.sku, '') <> '' and m.sku = sp.sku
           and p.woo_product_id is null and p.status = 'draft'
         limit 1
      ) x on true
     where sp.channel_id = ${channelId}::uuid and sp.parent_id is null
       and sp.status = 'publish' and coalesce(sp.stock_status, '') <> 'outofstock'
       and sp.woo_id not in (select id from linked where id is not null)
     order by sp.woo_id
     limit ${limit}
  `)) as unknown as { woo_id: number; sku: string | null; name: string; card_count: number; msc_id: string | null; pub_id: string | null; source_removed: boolean }[];
  return rows.map((r) => ({
    wooId: Number(r.woo_id), sku: r.sku, name: r.name, cardCount: Number(r.card_count),
    mscId: r.msc_id, pubId: r.pub_id, sourceRemoved: !!r.source_removed,
  }));
}

/** Bağsız taslak yayını site ürününe 'removed' olarak bağlar (stok 0 yazılıp doğrulandıktan SONRA çağrılır).
 *  Yalnız hâlâ bağsız taslaksa ve bu site ürünü başka yayına bağlı değilse yazar. Yazdıysa true. */
export async function linkStrayAsRemoved(tenantId: string, pubId: string, wooId: number): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    const res = (await tx.execute(sql`
      update msc_publications p set woo_product_id = ${wooId}, status = 'removed', pending_at = null, pending_fields = null, updated_at = now()
       where p.id = ${pubId}::uuid and p.woo_product_id is null and p.status = 'draft'
         and not exists (select 1 from msc_publications o where o.channel_id = p.channel_id and o.woo_product_id = ${wooId})
      returning p.id
    `)) as unknown as unknown[];
    return res.length > 0;
  });
}
