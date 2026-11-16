import { debitOrderExcelOffers } from "./excel-management";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { withTenant, type Database } from "./client";
import * as s from "./schema";
import type { OrderUpsertInput } from "./order-pool";
import { planManualStockDebit, shouldDebitOrderStock } from "./manual-stock-plan";
import { logManualStockChange } from "./msc-publications";

type StockCard = typeof s.masterStockCards.$inferSelect;
type StockPublication = typeof s.mscPublications.$inferSelect;
export interface OrderStockContext {
  quantities: Map<OrderUpsertInput, Map<string, number>>;
  cards: Map<string, StockCard>;
  publications: Map<string, StockPublication>;
}
/** Maliyet eşleşmesi stok kimliği değildir. Woo ürün-id veya tekil kanal+pazaryeri yayın kimliği gerekir.
 * Tüm MSC kilitleri sıralı alınır; eşzamanlı farklı siparişler aynı sayacı kaybetmez. */
export async function lockOrderManualStocks(tx: Database, rows: OrderUpsertInput[]): Promise<OrderStockContext> {
  const m = s.masterStockCards, p = s.mscPublications;
  const channelIds = [...new Set(rows.map(r => r.channelId))];
  const productIds = [...new Set(rows.flatMap(r => r.items.map(i => i.externalProductId).filter((v): v is number => Number.isSafeInteger(v) && Number(v) > 0)))];
  const barcodes = [...new Set(rows.filter(r => r.source !== "woocommerce").flatMap(r => r.items.map(i => i.externalStockCode).filter((v): v is string => !!v)))];
  const quantities = new Map<OrderUpsertInput, Map<string, number>>();
  const empty = { quantities, cards: new Map<string, StockCard>(), publications: new Map<string, StockPublication>() };
  if (!productIds.length && !barcodes.length) return empty;
  const candidates = await tx.select({ mscId: m.id, channelId: p.channelId, wooId: p.wooProductId, externalStockCode: p.externalSku })
    .from(p).innerJoin(m, eq(m.id, p.mscId)).where(and(inArray(p.channelId, channelIds), sql`${m.deletedAt} is null`, or(
      productIds.length ? inArray(p.wooProductId, productIds) : undefined,
      barcodes.length ? inArray(p.externalSku, barcodes) : undefined,
    )));
  for (const r of rows) {
    const totals = new Map<string, number>();
    for (const item of r.items) {
      if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) continue;
      const hits = candidates.filter(c => c.channelId === r.channelId && (r.source === "woocommerce"
        ? !!item.externalProductId && c.wooId === item.externalProductId
        : !!item.externalStockCode && c.externalStockCode === item.externalStockCode));
      if (hits.length !== 1) continue;
      const id = hits[0].mscId;
      const quantity = (totals.get(id) ?? 0) + item.quantity;
      if (quantity <= 2147483647) totals.set(id, quantity);
    }
    quantities.set(r, totals);
  }
  const ids = [...new Set([...quantities.values()].flatMap(v => [...v.keys()]))].sort();
  if (!ids.length) return empty;
  const cards = await tx.select().from(m).where(inArray(m.id, ids)).orderBy(asc(m.id)).for("update");
  const publications = await tx.select().from(p).where(inArray(p.mscId, ids)).orderBy(asc(p.id)).for("update");
  return { quantities, cards: new Map(cards.map(c => [c.id, c])), publications: new Map(publications.map(p => [`${p.mscId}:${p.channelId}`, p])) };
}

/** Çağıran upsert ile AYNI tenant transaction'ında çalışır; ledger, stok ve bildirim atomiktir.
 * İptal/iade durumundan fiziksel stok iadesi türetilmez. Bu sağlayıcılarda mal-kabul kanıtı yoktur. */
export async function debitOrderManualStocks(tx: Database, tenantId: string, orderId: string, input: OrderUpsertInput, context: OrderStockContext): Promise<void> {
  if (!shouldDebitOrderStock(input.source, input.normalizedStatus, input.status)) return;
  const excelHandled = await debitOrderExcelOffers(tx, tenantId, orderId, input, context);
  const l = s.orderManualStockLedger;
  // Manuel (feed'siz) ürünlerin "Otomatik Senkron"u KAPALIYSA site stoğunu başkası yönetir: siparişle düşüm yalnız
  // PivoXML'de kayda geçer, yayın senkron kuyruğuna İŞARETLENMEZ (aksi halde drain PivoXML stoğunu siteye yazıyordu).
  let manualSyncOn: boolean | null = null;
  const manualSyncEnabled = async (): Promise<boolean> => {
    if (manualSyncOn === null) {
      const [t] = await tx.select({ settings: s.tenants.settings }).from(s.tenants).where(eq(s.tenants.id, tenantId)).limit(1);
      manualSyncOn = !!((t?.settings ?? {}) as { manualSync?: { enabled?: boolean } }).manualSync?.enabled;
    }
    return manualSyncOn;
  };
  for (const [mscId, quantity] of context.quantities.get(input) ?? []) {
    if (excelHandled.has(mscId)) continue;
    const card = context.cards.get(mscId), pub = context.publications.get(`${mscId}:${input.channelId}`);
    if (!card || !pub) continue;
    // Kilit alınmadan kimlik değişmişse güvenli atla; sonraki senkron yeniden çözer.
    if (card.deletedAt) continue;
    const verifiedQuantity = input.items.filter(i => Number.isSafeInteger(i.quantity) && i.quantity > 0 && (input.source === "woocommerce"
      ? !!i.externalProductId && i.externalProductId === pub.wooProductId
      : !!i.externalStockCode && i.externalStockCode === pub.externalSku)).reduce((sum, i) => sum + i.quantity, 0);
    if (verifiedQuantity !== quantity) continue;
    const [previous] = await tx.select().from(l).where(and(eq(l.orderId, orderId), eq(l.mscId, mscId)));
    const plan = planManualStockDebit({ quantity, accounted: previous?.accountedQuantity ?? 0, orderDate: input.orderDate,
      mscStock: card.stock, mscLocked: !card.feedId || card.lockedFields.includes("stock"), mscEpoch: card.manualStockStartedAt,
      extraStock: pub.manualStock, extraEpoch: pub.manualStockStartedAt });
    await tx.insert(l).values({ tenantId, orderId, mscId, accountedQuantity: plan.accounted, mscDebited: plan.mscDebit, extraDebited: plan.extraDebit })
      .onConflictDoUpdate({ target: [l.orderId, l.mscId], set: { accountedQuantity: plan.accounted,
        mscDebited: sql`${l.mscDebited} + ${plan.mscDebit}`, extraDebited: sql`${l.extraDebited} + ${plan.extraDebit}`, updatedAt: new Date() } });
    if (!plan.mscDebit && !plan.extraDebit) continue;
    // GUC sadece bu iki UPDATE boyunca açık; manuel edit/yeniden sayım tetikleyicisi bastırılmaz.
    await tx.execute(sql`select set_config('app.manual_stock_order_update', 'on', true)`);
    if (plan.mscDebit) {
      await tx.update(s.masterStockCards).set({ stock: card.stock - plan.mscDebit, updatedAt: new Date() }).where(eq(s.masterStockCards.id, mscId));
      card.stock -= plan.mscDebit;
    }
    if (plan.extraDebit) {
      await tx.update(s.mscPublications).set({ manualStock: pub.manualStock - plan.extraDebit,
        manualStockExhaustedAt: pub.manualStock === plan.extraDebit ? new Date() : null, updatedAt: new Date() }).where(eq(s.mscPublications.id, pub.id));
      await logManualStockChange(tx, tenantId, { mscId, channelId: pub.channelId, from: pub.manualStock, to: pub.manualStock - plan.extraDebit,
        userId: null, action: "msc.manual-stock.order", note: `Sipariş ile ${plan.extraDebit} adet düşüldü` });
      pub.manualStock -= plan.extraDebit;
    }
    await tx.execute(sql`select set_config('app.manual_stock_order_update', 'off', true)`);
    const p = s.mscPublications;
    if (card.feedId || await manualSyncEnabled()) {
      await tx.update(p).set({ pendingAt: sql`greatest(clock_timestamp(), ${p.pendingAt} + interval '1 millisecond')`, syncAttempts: 0, lastSyncAttemptAt: null })
        .where(and(eq(p.status, "published"), plan.mscDebit ? eq(p.mscId, mscId) : eq(p.id, pub.id)));
    }
    const exhausted = [plan.mscDebit && card.stock === 0 ? "Kartın manuel stoğu" : null,
      plan.extraDebit && pub.manualStock === 0 ? "Kanalın ek manuel stoğu" : null].filter((v): v is string => !!v);
    for (const label of exhausted) await tx.insert(s.notifications).values({ tenantId, title: "Manuel stok tükendi", body: `${card.name || card.sku || "Ürün"}: ${label} sipariş nedeniyle sıfırlandı.`, level: "warning", link: "/reports/manual-stock", source: "system" });
  }
}

export interface ExhaustedManualStockRow {
  mscId: string; name: string; sku: string | null; channelId: string | null; channelName: string | null; kind: "msc" | "channel"; stock: number;
}
/** Yalnız tüketilmiş ek stokları (başlangıçta sıfır olan tüm yayınları değil) listeler. */
export async function listExhaustedManualStocks(tenantId: string, q: { pageIndex?: number; pageSize?: number; search?: string; sort?: { id: string; desc: boolean } } = {}): Promise<{ rows: ExhaustedManualStockRow[]; total: number }> {
  return withTenant(tenantId, async tx => {
    const search = `%${(q.search ?? "").trim()}%`;
    const base = sql`select m.id as "mscId", m.name, m.sku, null::uuid as "channelId", null::text as "channelName", 'msc' as kind, m.stock
      from master_stock_cards m where m.deleted_at is null and (m.feed_id is null or m.locked_fields @> '["stock"]'::jsonb) and m.stock <= 0
      union all
      select m.id as "mscId", m.name, m.sku, p.channel_id as "channelId", c.name as "channelName", 'channel' as kind, p.manual_stock as stock
      from msc_publications p join master_stock_cards m on m.id=p.msc_id join channels c on c.id=p.channel_id
      where m.deleted_at is null and p.manual_stock <= 0 and p.manual_stock_exhausted_at is not null`;
    const filter = sql`(name ilike ${search} or sku ilike ${search} or "channelName" ilike ${search})`;
    const sort = ({ name: 'name', sku: 'sku', channelName: '"channelName"', channel: '"channelName"', kind: 'kind' } as Record<string,string>)[q.sort?.id ?? "name"] ?? 'name';
    const size = Math.max(1, Math.min(1000, Math.trunc(q.pageSize ?? 100)));
    const offset = Math.max(0, Math.trunc(q.pageIndex ?? 0)) * size;
    const rows = await tx.execute(sql`select * from (${base}) exhausted where ${filter} order by ${sql.raw(sort)} ${sql.raw(q.sort?.desc ? 'desc' : 'asc')}, "mscId", "channelId" nulls first limit ${size} offset ${offset}`);
    const count = await tx.execute(sql`select count(*)::int as total from (${base}) exhausted where ${filter}`);
    return { rows: rows as unknown as ExhaustedManualStockRow[], total: Number(count[0]?.total ?? 0) };
  });
}
