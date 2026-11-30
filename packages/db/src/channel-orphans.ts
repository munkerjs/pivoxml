import { sql } from "drizzle-orm";
import { withTenant, type Database } from "./client";
import { bulkCreateMscFromProducts } from "./msc";

export interface OrphanCandidate { feedProductId: string; mscId: string | null; name: string; sku: string; supplierName: string; feedName: string; exactName: boolean }
export interface OrphanSiteRow { id: string; wooId: number; sku: string; name: string; price: string | null; stock: number | null; candidates: OrphanCandidate[]; recommendedFeedProductId: string | null }
export interface OrphanLiveProduct { id: number; sku: string; name: string; price: string | null; stock: number | null }
const rows = (r: unknown) => ((r as { rows?: Record<string, unknown>[] }).rows ?? r) as Record<string, unknown>[];
const normalizedName = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("tr-TR");
export function recommendOrphanCandidate(candidates: OrphanCandidate[], status: string, chosen: string | null): string | null {
  if (status === "rejected") return null;
  if (status === "confirmed" && chosen) return candidates.find(c => c.feedProductId === chosen)?.feedProductId ?? null;
  const exact = candidates.filter(c => c.exactName);
  return exact.length === 1 ? exact[0].feedProductId : null;
}
export function assertOrphanIdentity(row: Pick<OrphanSiteRow, "wooId" | "sku" | "name">, live: Pick<OrphanLiveProduct, "id" | "sku" | "name">): void {
  if (row.wooId !== live.id || row.sku !== live.sku || row.name !== live.name) throw new Error("Sitedeki ürün kimliği taramadan sonra değişmiş. Yeniden tarayın.");
}
async function listRows(tx: Database, channelId: string, rowId?: string): Promise<OrphanSiteRow[]> {
  const snapshot = rows(await tx.execute(sql`
    select c.* from channel_reconcile_items c where c.channel_id = ${channelId}::uuid
    ${rowId ? sql`and c.id = ${rowId}::uuid` : sql``}
    and not exists (select 1 from msc_publications pub where pub.channel_id = c.channel_id and (pub.woo_product_id = c.woo_id or pub.woo_parent_id = c.woo_id))
    and not exists (select 1 from msc_variant_parents vp where vp.channel_id = c.channel_id and c.woo_id = any(vp.retired_ids))
    order by c.woo_id, c.id
  `));
  if (!snapshot.length) return [];
  const skus = [...new Set(snapshot.map(r => String(r.sku)).filter(s => s.trim()))];
  const candidates = skus.length ? rows(await tx.execute(sql`
    select p.id, p.match_value, p.sku, p.name, m.id as msc_id, s.name as supplier_name, sf.name as feed_name
    from feed_products p join supplier_feeds sf on sf.id = p.feed_id
    join suppliers s on s.id = sf.supplier_id
    left join master_stock_cards m on m.source_feed_product_id = p.id
    where p.status = true and p.removed_at is null and sf.status = true
      and (p.match_value in (${sql.join(skus.map(s => sql`${s}`), sql`,`)}) or p.sku in (${sql.join(skus.map(s => sql`${s}`), sql`,`)}))
      and m.deleted_at is null
    order by s.name, sf.name, p.id
  `)) : [];
  const bySku = new Map<string, typeof candidates>();
  for (const candidate of candidates) for (const key of new Set([candidate.match_value, candidate.sku])) {
    if (typeof key !== "string" || !key.trim()) continue;
    const group = bySku.get(key) ?? []; group.push(candidate); bySku.set(key, group);
  }
  return snapshot.map(r => {
    const name = String(r.woo_name), sku = String(r.sku);
    const options: OrphanCandidate[] = (bySku.get(sku) ?? []).map(p => ({ feedProductId: String(p.id), mscId: p.msc_id == null ? null : String(p.msc_id), name: String(p.name ?? ""), sku: String(p.sku ?? p.match_value ?? ""), supplierName: String(p.supplier_name), feedName: String(p.feed_name), exactName: !!normalizedName(name) && normalizedName(name) === normalizedName(String(p.name ?? "")) }));
    return { id: String(r.id), wooId: Number(r.woo_id), sku, name, price: r.woo_price == null ? null : String(r.woo_price), stock: r.woo_stock == null ? null : Number(r.woo_stock), candidates: options, recommendedFeedProductId: recommendOrphanCandidate(options, String(r.match_status), r.chosen_feed_product_id == null ? null : String(r.chosen_feed_product_id)) };
  });
}
export async function listOrphanSiteProducts(tenantId: string, channelId: string): Promise<OrphanSiteRow[]> {
  return withTenant(tenantId, tx => listRows(tx, channelId));
}
export async function assertOrphanSiteProduct(tenantId: string, channelId: string, rowId: string): Promise<OrphanSiteRow> {
  return withTenant(tenantId, async tx => {
    const row = (await listRows(tx, channelId, rowId))[0];
    if (!row) throw new Error("Ürün artık bağlantısız değil veya tarama satırı bulunamadı.");
    return row;
  });
}
async function lockOrphan(tx: Database, channelId: string, rowId: string): Promise<OrphanSiteRow> {
  const channel = rows(await tx.execute(sql`select id from channels where id = ${channelId}::uuid and type = 'woocommerce' for update`))[0];
  if (!channel) throw new Error("WooCommerce kanalı bulunamadı.");
  // Kanal kilidi FK üzerinden yeni yayın INSERT'lerini engeller. Mevcut yayınların Woo
  // ID güncellemelerini de kilitle; eski devralma yolları kanal kilidini henüz kullanmıyor.
  // Sıra önemli: yayınlardan ÖNCE tarama satırını kilitlemek eski devralmayla deadlock yaratır.
  await tx.execute(sql`select count(*) from (select id from msc_publications where channel_id = ${channelId}::uuid order by id for update) locked_publications`);
  await tx.execute(sql`select id from channel_reconcile_items where id = ${rowId}::uuid and channel_id = ${channelId}::uuid for update`);
  const row = (await listRows(tx, channelId, rowId))[0];
  if (!row) throw new Error("Ürün artık bağlantısız değil veya tarama satırı bulunamadı.");
  return row;
}
/** Canlı Woo kimliği çağıran tarafından okunur; bu işlem Woo ürününü değiştirmez. */
export async function bindOrphanSiteProduct(tenantId: string, channelId: string, rowId: string, feedProductId: string, live: OrphanLiveProduct, actorId?: string | null): Promise<{ mscId: string; created: boolean }> {
  const initial = await assertOrphanSiteProduct(tenantId, channelId, rowId);
  assertOrphanIdentity(initial, live);
  const candidate = initial.candidates.find(c => c.feedProductId === feedProductId);
  if (!candidate) throw new Error("Seçilen kaynak artık aktif veya SKU ile eşleşen bir aday değil.");
  const creation = !candidate.mscId ? await bulkCreateMscFromProducts(tenantId, [feedProductId]) : null;
  return withTenant(tenantId, async tx => {
    const row = await lockOrphan(tx, channelId, rowId);
    assertOrphanIdentity(row, live);
    const selected = row.candidates.find(c => c.feedProductId === feedProductId);
    if (!selected?.mscId) throw new Error("Kaynak kart oluşturulamadı veya kaynak artık uygun değil.");
    const mscId = selected.mscId;
    // Kaynak ve kartı kilitle: silinme/pasifleştirme bağlama sırasında araya giremesin.
    const source = rows(await tx.execute(sql`select p.id from feed_products p join supplier_feeds sf on sf.id = p.feed_id
      where p.id = ${feedProductId}::uuid and p.status = true and p.removed_at is null and sf.status = true
      and ${row.sku} <> '' and (p.sku = ${row.sku} or p.match_value = ${row.sku}) for update of p, sf`))[0];
    const msc = rows(await tx.execute(sql`select id from master_stock_cards where id = ${mscId}::uuid and source_feed_product_id = ${feedProductId}::uuid and deleted_at is null for update`))[0];
    if (!source || !msc) throw new Error("Kaynak ürün veya kart değişti; işlemi yeniden deneyin.");
    const existing = rows(await tx.execute(sql`select id, woo_product_id from msc_publications where channel_id = ${channelId}::uuid and msc_id = ${mscId}::uuid for update`))[0];
    if (existing?.woo_product_id != null) throw new Error("Seçilen kart bu sitede zaten başka bir ürüne bağlı.");
    const linked = rows(await tx.execute(sql`select id from msc_publications where channel_id = ${channelId}::uuid and woo_product_id = ${live.id}`));
    if (linked.length) throw new Error("WooCommerce ürünü zaten bir karta bağlı.");
    if (existing) {
      await tx.execute(sql`update msc_publications set woo_product_id = ${live.id}, status = 'published', update_fields = '["price","stock"]'::jsonb, pending_fields = null, last_published_at = now(), last_synced_price = ${live.price}::numeric, last_synced_stock = ${live.stock}, pending_at = now(), sync_attempts = 0, last_sync_attempt_at = null, updated_at = now() where id = ${existing.id}::uuid`);
    } else {
      // Bilinçli olarak upsert yok: eşzamanlı yayın unique kısıtına çarpar ve tüm işlem geri alınır.
      await tx.execute(sql`insert into msc_publications (tenant_id, channel_id, msc_id, woo_product_id, status, last_published_at, last_synced_price, last_synced_stock, pending_at, update_fields)
        values (${tenantId}::uuid, ${channelId}::uuid, ${mscId}::uuid, ${live.id}, 'published', now(), ${live.price}::numeric, ${live.stock}, now(), '["price","stock"]'::jsonb)`);
    }
    await tx.execute(sql`update master_stock_cards set published = true, updated_at = now() where id = ${mscId}::uuid`);
    const created = !!creation?.mscIds.includes(mscId);
    await tx.execute(sql`update channel_reconcile_items set adopted_msc_id = ${mscId}::uuid, adopted_created = ${created}, chosen_feed_product_id = ${feedProductId}::uuid, match_status = 'confirmed' where id = ${rowId}::uuid`);
    const note = JSON.stringify({ operation: "orphan-bind", actorId: actorId ?? null, previous: { wooId: row.wooId, sku: row.sku, name: row.name }, chosen: selected });
    await tx.execute(sql`insert into channel_sync_logs (tenant_id, channel_id, msc_id, sku, action, source, note, sale_price, quantity) values (${tenantId}::uuid, ${channelId}::uuid, ${mscId}::uuid, ${row.sku}, 'link', 'manual', ${note}, ${live.price}::numeric, ${live.stock})`);
    return { mscId, created };
  });
}
/** Canlı kimlik kontrolü + silme + yokluk doğrulaması aynı kanal kilidi altında yapılır. */
export async function deleteOrphanSiteProduct(tenantId: string, channelId: string, rowId: string, verifyAndDelete: (row: OrphanSiteRow) => Promise<void>, actorId?: string | null): Promise<void> {
  await withTenant(tenantId, async tx => {
    const row = await lockOrphan(tx, channelId, rowId);
    await verifyAndDelete(row);
    await tx.execute(sql`delete from channel_reconcile_items where id = ${rowId}::uuid and channel_id = ${channelId}::uuid`);
    const note = JSON.stringify({ operation: "orphan-delete", actorId: actorId ?? null, previous: { wooId: row.wooId, sku: row.sku, name: row.name } });
    await tx.execute(sql`insert into channel_sync_logs (tenant_id, channel_id, sku, action, source, note) values (${tenantId}::uuid, ${channelId}::uuid, ${row.sku}, 'unpublish', 'manual', ${note})`);
  });
}
