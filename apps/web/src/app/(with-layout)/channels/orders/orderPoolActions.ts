"use server";
// Sipariş Havuzu server action'ları: DB-tabanlı liste/özet/detay + "Şimdi Senkronla".
import { revalidatePath } from "next/cache";
import {
  listOrderPoolPage, orderAggregates, orderDailySeries, getOrderWithItems, listOrderSyncChannels,
  getOrdersByIds, setOrderPoolStatus, getChannelCredentials, getTenantPortalAccess,
  listShippingEnabledCarriers, listOrderShipments, setOrdersViewSettings,
  type OrderPoolRow, type OrderPoolDetailRow, type OrderPoolFilters, type OrderSourceKind, type OrderStatusKind, type OrderDailyPoint,
  type ShippingCarrierOption, type OrderShipmentRow,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { shipOrder } from "@/lib/shipping-carriers/ship";
import { syncTenantOrders } from "@/lib/orders/sync";
import { normalizeStatus } from "@/lib/orders/normalize";
import { getMarketplaceAdapter } from "@/lib/marketplace/registry";
import { bulkSetOrderStatus } from "../[id]/actions";
import { fetchTrendyolOrderPackages, type TyPackageDetail } from "@/lib/marketplace/trendyol/orderDetail";
import { checkInvoiceMeta, checkSplit, sendTrendyolInvoiceLink, splitTrendyolPackage, uploadTrendyolInvoiceFile } from "@/lib/marketplace/trendyol/orderOps";
export type { TyPackageDetail };

/** UI'dan gelen filtre (tarihler ISO string). */
export interface OrderGridFilters {
  source?: OrderSourceKind; normalizedStatus?: OrderStatusKind; channelId?: string;
  from?: string; to?: string; minAmount?: string; maxAmount?: string;
  customerName?: string; customerEmail?: string; customerPhone?: string; customerTaxId?: string;
  orderNumber?: string; onlyProfit?: boolean; excludePoolProfit?: boolean; origin?: string;
  /** Ayarlar: varsayılan olarak gizlenen kaynaklar (Kaynak/Kanal süzgeci seçilince yok sayılır). */
  excludeSources?: OrderSourceKind[];
  shipDeadline?: "late" | "risk";
}
function toFilters(f: OrderGridFilters, search?: string): OrderPoolFilters {
  return {
    source: f.source, normalizedStatus: f.normalizedStatus, channelId: f.channelId,
    // Gün sınırları İstanbul saatine göre (sunucu UTC; Türkiye yıl boyu +03:00).
    from: f.from ? new Date(f.from + "T00:00:00+03:00") : undefined,
    to: f.to ? new Date(f.to + "T23:59:59.999+03:00") : undefined,
    minAmount: f.minAmount ? parseFloat(f.minAmount) : undefined,
    maxAmount: f.maxAmount ? parseFloat(f.maxAmount) : undefined,
    customerName: f.customerName, customerEmail: f.customerEmail, customerPhone: f.customerPhone, customerTaxId: f.customerTaxId,
    orderNumber: f.orderNumber, hasProfit: f.onlyProfit || undefined, excludePoolProfit: f.excludePoolProfit || undefined,
    origin: f.origin, search: search || undefined, excludeSources: f.excludeSources?.length ? f.excludeSources : undefined,
    shipDeadline: f.shipDeadline === "late" || f.shipDeadline === "risk" ? f.shipDeadline : undefined,
  };
}

/** Siparişler ekranı ayarı: varsayılan olarak gösterilmeyen kaynaklar. */
export async function saveOrdersViewAction(hiddenSources: string[]): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok" };
  const allowed = new Set(["woocommerce", "trendyol", "hepsiburada", "n11", "shop"]);
  await setOrdersViewSettings(tid, { hiddenSources: [...new Set(hiddenSources)].filter((s) => allowed.has(s)) as OrderSourceKind[] });
  revalidatePath("/channels/orders");
  return { ok: true };
}

/** DataGrid fetcher — havuz sayfalı liste. */
export async function listOrdersAction(
  q: { pageIndex: number; pageSize: number; sorting: { id: string; desc: boolean }[]; globalFilter: string },
  filters: OrderGridFilters = {},
): Promise<{ rows: OrderPoolRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  // Dükkân eşleşmesini yalnız Dükkân Portalı açık müşterilerde hesapla (aksi halde gereksiz sorgu).
  const portal = await getTenantPortalAccess(tid).catch(() => ({ enabled: false }));
  return listOrderPoolPage(tid, { pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0] }, toFilters(filters, q.globalFilter), { withShopMatch: portal.enabled });
}

/** Özet kartları — adet + ciro/maliyet/kâr (iptal/iade hariç). */
export async function orderStatsAction(filters: OrderGridFilters = {}, search = ""): Promise<{ count: number; revenue: number; cost: number; profit: number; maxOrder: number; freeShipCost: number; freeShipCostProfit: number; posCommissionProfit: number }> {
  const tid = await currentTenantId();
  if (!tid) return { count: 0, revenue: 0, cost: 0, profit: 0, maxOrder: 0, freeShipCost: 0, freeShipCostProfit: 0, posCommissionProfit: 0 };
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

/** Pazaryeri durum seçenekleri (UI) — adaptör destekliyorsa döner (ör. Trendyol). */
export async function mpSettableStatusesAction(source: OrderSourceKind): Promise<{ value: string; label: string }[]> {
  try {
    const a = getMarketplaceAdapter(source as never);
    return a.updateOrderStatus && a.settableOrderStatuses ? a.settableOrderStatuses : [];
  } catch { return []; }
}

/** Pazaryeri siparişinin durumunu günceller (Faz 2 — CANLI pazaryerine yazar).
 *  Adaptör destekliyorsa (ör. Trendyol) sağlayıcıya PUT eder; başarılıysa havuzu günceller. */
export async function setMpOrderStatusAction(orderId: string, status: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  try {
    const [o] = await getOrdersByIds(tid, [orderId]);
    if (!o || !o.channelId) return { ok: false, error: "Sipariş/kanal bulunamadı." };
    const adapter = getMarketplaceAdapter(o.source as never);
    if (!adapter.updateOrderStatus) return { ok: false, error: `${o.source} için durum güncelleme henüz desteklenmiyor.` };
    const creds = await getChannelCredentials(tid, o.channelId);
    if (!creds) return { ok: false, error: "Kanal kimliği bulunamadı." };
    const r = await adapter.updateOrderStatus(creds, { packageId: o.externalOrderNo, status });
    if (!r.ok) return { ok: false, error: r.error ?? "Pazaryeri güncellenemedi." };
    await setOrderPoolStatus(tid, [orderId], status, normalizeStatus(status));
    revalidatePath("/channels/orders");
    return { ok: true };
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

// ——— Sevkiyat / kargo ———
/** Sevkiyatta kullanılabilir kargo firmaları (Barkod Oluştur seçimi). */
export async function listShippingCarriersAction(): Promise<ShippingCarrierOption[]> {
  const tid = await currentTenantId();
  return tid ? listShippingEnabledCarriers(tid) : [];
}

/** Siparişi seçili firmaya kargolar → gönderi + takip no + etiket; durum shipped. */
export async function shipOrderAction(orderId: string, carrierId: string, desi?: number, trackingNo?: string): Promise<{ ok: boolean; shipmentId?: string; trackingNo?: string; wooSynced?: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const r = await shipOrder(tid, orderId, carrierId, { desi, trackingNo });
  if (r.ok) revalidatePath("/channels/orders");
  return r;
}

/** Siparişin gönderileri (etiket yazdır bağlantıları için). */
export async function listOrderShipmentsAction(orderId: string): Promise<OrderShipmentRow[]> {
  const tid = await currentTenantId();
  return tid ? listOrderShipments(tid, orderId) : [];
}

/** Trendyol siparişinin TÜM ayrıntıları — canlı (adresler, fatura, kalem indirimleri, kargo, durum geçmişi). Yalnız okur. */
export async function trendyolOrderDetailAction(orderId: string): Promise<{ ok: boolean; error?: string; packages?: TyPackageDetail[] }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok" };
  const o = await getOrderWithItems(tid, orderId);
  if (!o || o.source !== "trendyol" || !o.channelId) return { ok: false, error: "Trendyol siparişi bulunamadı." };
  const c = await getChannelCredentials(tid, o.channelId);
  if (!c) return { ok: false, error: "Trendyol bağlantısı bulunamadı." };
  try {
    const packages = await fetchTrendyolOrderPackages(c, o.orderNumber ?? o.externalOrderNo, o.orderDate ? new Date(o.orderDate) : null);
    return packages.length ? { ok: true, packages } : { ok: false, error: "Trendyol bu siparişi döndürmedi (çok eski olabilir)." };
  } catch (e) { return { ok: false, error: `Trendyol'a ulaşılamadı: ${(e as Error).message}` }; }
}

/** Trendyol sipariş işlemi bağlamı: paket bu siparişe ait mi (canlı doğrulama). */
async function tyPackageCtx(orderId: string, packageId: string) {
  const tid = await currentTenantId();
  if (!tid) return { error: "Oturum yok" } as const;
  const o = await getOrderWithItems(tid, orderId);
  if (!o || o.source !== "trendyol" || !o.channelId) return { error: "Trendyol siparişi bulunamadı." } as const;
  const c = await getChannelCredentials(tid, o.channelId);
  if (!c) return { error: "Trendyol bağlantısı bulunamadı." } as const;
  const pkgs = await fetchTrendyolOrderPackages(c, o.orderNumber ?? o.externalOrderNo, o.orderDate ? new Date(o.orderDate) : null);
  const pkg = pkgs.find((p) => p.packageId === packageId);
  if (!pkg) return { error: "Paket bu siparişte bulunamadı (bölünmüş ya da değişmiş olabilir; sayfayı yenileyin)." } as const;
  return { c, pkg } as const;
}
const parseInvoiceDate = (s: string | undefined) => (s ? new Date(s + "T12:00:00+03:00") : undefined);

/** Fatura linki gönder (e-Arşiv/e-Fatura bağlantısı). */
export async function tyInvoiceLinkAction(orderId: string, packageId: string, link: string, invoiceNumber?: string, invoiceDate?: string): Promise<{ ok: boolean; error?: string }> {
  const url = link.trim();
  if (!/^https?:\/\/\S+$/i.test(url)) return { ok: false, error: "Geçerli bir fatura bağlantısı girin (https://…)." };
  const no = invoiceNumber?.trim() || undefined, d = parseInvoiceDate(invoiceDate);
  const bad = checkInvoiceMeta(no, d);
  if (bad) return { ok: false, error: bad };
  try {
    const ctx = await tyPackageCtx(orderId, packageId);
    if ("error" in ctx) return { ok: false, error: ctx.error };
    await sendTrendyolInvoiceLink(ctx.c, packageId, url, { invoiceNumber: no, invoiceDate: d });
    return { ok: true };
  } catch (e) { return { ok: false, error: `Trendyol faturayı kabul etmedi: ${(e as Error).message}` }; }
}

/** Fatura dosyası yükle (PDF/JPEG/PNG, ≤10 MB). FormData: orderId, packageId, file, invoiceNumber?, invoiceDate? */
export async function tyInvoiceFileAction(fd: FormData): Promise<{ ok: boolean; error?: string }> {
  const orderId = String(fd.get("orderId") ?? ""), packageId = String(fd.get("packageId") ?? "");
  const file = fd.get("file");
  if (!(file instanceof File) || !file.size) return { ok: false, error: "Fatura dosyası seçin." };
  if (file.size > 10 * 1024 * 1024) return { ok: false, error: "Dosya en çok 10 MB olabilir." };
  if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) return { ok: false, error: "Yalnız PDF, JPEG ya da PNG yüklenebilir." };
  const no = String(fd.get("invoiceNumber") ?? "").trim() || undefined, d = parseInvoiceDate(String(fd.get("invoiceDate") ?? "") || undefined);
  const bad = checkInvoiceMeta(no, d);
  if (bad) return { ok: false, error: bad };
  try {
    const ctx = await tyPackageCtx(orderId, packageId);
    if ("error" in ctx) return { ok: false, error: ctx.error };
    await uploadTrendyolInvoiceFile(ctx.c, packageId, { name: file.name || "fatura.pdf", type: file.type, data: Buffer.from(await file.arrayBuffer()) }, { invoiceNumber: no, invoiceDate: d });
    return { ok: true };
  } catch (e) { return { ok: false, error: `Trendyol faturayı kabul etmedi: ${(e as Error).message}` }; }
}

/** Seçilen kalemleri yeni pakete ayır. Geri alınamaz; eski paket no geçersizleşir. */
export async function tySplitPackageAction(orderId: string, packageId: string, lineIds: number[]): Promise<{ ok: boolean; error?: string }> {
  try {
    const ctx = await tyPackageCtx(orderId, packageId);
    if ("error" in ctx) return { ok: false, error: ctx.error };
    const all = ctx.pkg.lines.map((l) => l.lineId).filter((x): x is number => x != null);
    const bad = checkSplit(lineIds, all, ctx.pkg.status);
    if (bad) return { ok: false, error: bad };
    await splitTrendyolPackage(ctx.c, packageId, [...new Set(lineIds)]);
    return { ok: true };
  } catch (e) { return { ok: false, error: `Trendyol paketi bölemedi: ${(e as Error).message}` }; }
}
