"use server";
// Sipariş Havuzu server action'ları: DB-tabanlı liste/özet/detay + "Şimdi Senkronla".
import { revalidatePath } from "next/cache";
import {
  listOrderPoolPage, orderAggregates, orderDailySeries, getOrderWithItems, listOrderSyncChannels,
  getOrdersByIds, setOrderPoolStatus,
  type OrderPoolRow, type OrderPoolDetailRow, type OrderPoolFilters, type OrderSourceKind, type OrderStatusKind, type OrderDailyPoint,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { syncTenantOrders } from "@/lib/orders/sync";
import { normalizeStatus } from "@/lib/orders/normalize";
import { bulkSetOrderStatus } from "../[id]/actions";

/** UI'dan gelen filtre (tarihler ISO string). */
export interface OrderGridFilters {
  source?: OrderSourceKind; normalizedStatus?: OrderStatusKind; channelId?: string;
  from?: string; to?: string; minAmount?: string; maxAmount?: string;
  customerName?: string; customerEmail?: string; customerPhone?: string; customerTaxId?: string;
  orderNumber?: string; onlyProfit?: boolean;
}
function toFilters(f: OrderGridFilters, search?: string): OrderPoolFilters {
  return {
    source: f.source, normalizedStatus: f.normalizedStatus, channelId: f.channelId,
    from: f.from ? new Date(f.from) : undefined,
    to: f.to ? new Date(f.to + "T23:59:59") : undefined,
    minAmount: f.minAmount ? parseFloat(f.minAmount) : undefined,
    maxAmount: f.maxAmount ? parseFloat(f.maxAmount) : undefined,
    customerName: f.customerName, customerEmail: f.customerEmail, customerPhone: f.customerPhone, customerTaxId: f.customerTaxId,
    orderNumber: f.orderNumber, hasProfit: f.onlyProfit || undefined,
    search: search || undefined,
  };
}

/** DataGrid fetcher — havuz sayfalı liste. */
export async function listOrdersAction(
  q: { pageIndex: number; pageSize: number; sorting: { id: string; desc: boolean }[]; globalFilter: string },
  filters: OrderGridFilters = {},
): Promise<{ rows: OrderPoolRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listOrderPoolPage(tid, { pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0] }, toFilters(filters, q.globalFilter));
}

/** Özet kartları — adet + ciro/maliyet/kâr (iptal/iade hariç). */
export async function orderStatsAction(filters: OrderGridFilters = {}, search = ""): Promise<{ count: number; revenue: number; cost: number; profit: number; maxOrder: number }> {
  const tid = await currentTenantId();
  if (!tid) return { count: 0, revenue: 0, cost: 0, profit: 0, maxOrder: 0 };
  return orderAggregates(tid, toFilters(filters, search));
}

/** Grafik: günlük ciro serisi (iptal/iade hariç). */
export async function orderDailyAction(filters: OrderGridFilters = {}, search = ""): Promise<OrderDailyPoint[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return orderDailySeries(tid, toFilters(filters, search));
}

export async function getOrderAction(id: string): Promise<OrderPoolDetailRow | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return getOrderWithItems(tid, id);
}

/** Filtre için kanal listesi (aktif, SmartStore hariç). */
export async function listOrderChannelsAction(): Promise<{ id: string; name: string; type: string }[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listOrderSyncChannels(tid);
}

/** Havuzdan toplu durum güncelleme — Faz 2. Şimdilik yalnız WooCommerce (kanala yazıp havuzu günceller);
 *  pazaryeri siparişleri atlanır (yönetim henüz pazaryeri panelinden). Dış yazım BAŞARILI olursa havuz güncellenir. */
export async function setWooOrdersStatusAction(orderIds: string[], wooStatus: string): Promise<{ ok: boolean; updated?: number; skipped?: number; errors?: string[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  if (!orderIds.length) return { ok: false, error: "Sipariş seçilmedi." };
  try {
    const orders = await getOrdersByIds(tid, orderIds);
    const woo = orders.filter((o) => o.source === "woocommerce" && o.channelId);
    const skipped = orders.length - woo.length;
    if (!woo.length) return { ok: false, error: "Seçili siparişler WooCommerce değil — pazaryeri yönetimi henüz desteklenmiyor.", skipped };
    // Kanal başına grupla → Woo /orders/batch. externalOrderNo = Woo sipariş id'si.
    const byChannel = new Map<string, { poolId: string; wooId: number }[]>();
    for (const o of woo) {
      const wooId = Number(o.externalOrderNo);
      if (!Number.isFinite(wooId)) continue;
      const a = byChannel.get(o.channelId!) ?? []; a.push({ poolId: o.id, wooId }); byChannel.set(o.channelId!, a);
    }
    const errors: string[] = [];
    const okPoolIds: string[] = [];
    for (const [channelId, items] of byChannel) {
      const r = await bulkSetOrderStatus(channelId, items.map((i) => i.wooId), wooStatus);
      if (r.ok) okPoolIds.push(...items.map((i) => i.poolId));
      else errors.push(r.error ?? "Kanal güncellenemedi");
    }
    if (okPoolIds.length) await setOrderPoolStatus(tid, okPoolIds, wooStatus, normalizeStatus(wooStatus));
    revalidatePath("/channels/orders");
    return { ok: okPoolIds.length > 0, updated: okPoolIds.length, skipped, errors: errors.length ? errors : undefined };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** "Şimdi Senkronla": tenant'ın tüm kanallarından siparişleri çekip havuza yazar. */
export async function syncOrdersNowAction(days = 30): Promise<{ ok: boolean; total?: number; channels?: { name?: string; type: string; ok: boolean; count: number; error?: string }[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  try {
    const r = await syncTenantOrders(tid, days);
    revalidatePath("/channels/orders");
    return { ok: true, total: r.total, channels: r.channels };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
