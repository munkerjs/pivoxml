import type { PzValue } from "../personalization/schema";
// Sipariş normalleştirme (SAF, worker-güvenli): kanal sağlayıcı sipariş gövdelerini
// (Woo / pazaryeri) havuzun ortak modeline indirger + durum sözlüklerini tek enum'a eşler.
// DİKKAT: yalnız tip import'u kullan (runtime bağımlılığı yok) — worker tsx "@/" çözmez.
import type { MpOrder } from "../marketplace/types";

export type OrderSource = "woocommerce" | "smartstore" | "trendyol" | "hepsiburada" | "n11" | "shop";
export type NormalizedStatus = "pending" | "processing" | "shipped" | "delivered" | "cancelled" | "returned" | "refunded";

/** Ciro/kâr toplamlarına GİRMEYEN durumlar (iptal/iade). */
export const DEAD_STATUSES: ReadonlySet<NormalizedStatus> = new Set(["cancelled", "returned", "refunded"]);
export const isRevenueStatus = (s: NormalizedStatus): boolean => !DEAD_STATUSES.has(s);

// Bilinen ham durum → normalize. Woo + Trendyol + yaygın HB/N11 terimleri (küçük harf).
const STATUS_MAP: Record<string, NormalizedStatus> = {
  // WooCommerce
  completed: "delivered", processing: "processing", "on-hold": "pending", pending: "pending",
  "pending-payment": "pending", cancelled: "cancelled", canceled: "cancelled", refunded: "refunded",
  failed: "cancelled", trash: "cancelled",
  // Trendyol
  created: "pending", picking: "processing", invoiced: "processing", shipped: "shipped",
  atcollectionpoint: "shipped", delivered: "delivered", undelivered: "returned",
  returned: "returned", unsupplied: "cancelled", awaiting: "pending",
  // Hepsiburada / N11 yaygın
  new: "pending", open: "pending", approved: "processing", packaged: "processing",
  intransit: "shipped", readytoship: "processing", claimcreated: "returned",
};

/** Sağlayıcıdan bağımsız durum normalleştirme: haritada yoksa anahtar-kelime sezgisi. */
export function normalizeStatus(raw: string | null | undefined): NormalizedStatus {
  const s = (raw ?? "").trim().toLowerCase();
  if (!s) return "pending";
  const direct = STATUS_MAP[s] ?? STATUS_MAP[s.replace(/[\s_]/g, "")];
  if (direct) return direct;
  // Anahtar-kelime yedeği (TR/EN karışık sağlayıcılar için).
  if (/(iptal|cancel|fail)/.test(s)) return "cancelled";
  if (/(refund|geri.?ödeme|geri.?iade)/.test(s)) return "refunded";
  if (/(iade|return|undeliver)/.test(s)) return "returned";
  if (/(teslim|deliver)/.test(s)) return "delivered";
  if (/(kargo|ship|sevk|transit|yolda)/.test(s)) return "shipped";
  if (/(hazır|prepar|pick|pack|invoic|fatura|onay|process)/.test(s)) return "processing";
  return "pending";
}

export interface NormalizedItem {
  excelOfferId?: string | null;
  excelOfferRevision?: string | null;
  externalStockCode?: string | null;
  productName: string | null; sku: string | null; barcode: string | null;
  quantity: number; unitPrice: number;
  externalProductId: number | null; // Woo ürün id'si (maliyet çözümü için); yoksa null
  externalVariationId?: number | null; // Woo varyasyon id'si (0209 varyasyonlu ürün: renk kartı buna bağlı); kalıcı değil
  // Maliyet çözüm katmanı doldurur (senkron anı kart maliyeti + eşleşen MSC + kartın KDV oranı).
  unitCost: number | null; mscId: string | null; vatRate: number | null;
  costSource: "msc" | "pool" | null; // maliyet MSC kartından mı bekleme havuzundan mı geldi
  commissionRate: number | null;     // pazaryeri komisyon oranı (%), yalnız MSC-eşleşen pazaryeri satırı
  desi: number | null;               // ücretlendirilebilir desi (kargo tahmini için)
}
export interface NormalizedOrder {
  source: OrderSource; externalOrderNo: string; orderNumber: string | null; orderDate: Date | null;
  status: string; normalizedStatus: NormalizedStatus;
  customerName: string | null; customerEmail: string | null; customerPhone: string | null; customerTaxId: string | null;
  currency: string; totalAmount: number;
  cargoProvider: string | null; cargoTrackingNumber: string | null;
  readOnly: boolean; raw: unknown; items: NormalizedItem[];
}

/** WooCommerce siparişinin havuz girdisi (server action'daki WooOrder ile uyumlu asgari şekil). */
export interface WooOrderInput {
  id: number; number: string; status: string; total: string; currency: string;
  customer: string; email: string; date: string; phone?: string | null; taxId?: string | null;
  attribution?: { t: string; s: string; m: string } | null; // Menşe (WC Order Attribution) — raw'da saklanır
  shippingTotal?: number | null; // müşteriden alınan kargo (KDV dahil) — raw'da saklanır; siparişler gridi "Ücretsiz Kargo" etiketi
  items?: { productId: number; variationId?: number; sku: string; qty: number; total: number; excelOfferId?: string | null; excelOfferRevision?: string | null; pz?: PzValue[] }[];
}

const num = (v: unknown): number => { const n = parseFloat(String(v ?? "")); return Number.isFinite(n) ? n : 0; };

/** Woo → NormalizedOrder. Woo yönetilebilir → readOnly=false. */
export function wooToOrder(order: WooOrderInput): NormalizedOrder {
  const items: NormalizedItem[] = (order.items ?? []).map((it) => {
    const qty = it.qty > 0 ? it.qty : 1;
    return {
      productName: null, sku: it.sku || null, barcode: null,
      excelOfferId: it.excelOfferId ?? null, excelOfferRevision: it.excelOfferRevision ?? null,
      quantity: qty, unitPrice: num(it.total) / qty,
      externalProductId: it.productId || null, externalVariationId: it.variationId || null, unitCost: null, mscId: null, vatRate: null, costSource: null, commissionRate: null, desi: null,
    };
  });
  return {
    source: "woocommerce", externalOrderNo: String(order.id), orderNumber: order.number || String(order.id),
    orderDate: order.date ? new Date(order.date) : null,
    status: order.status, normalizedStatus: normalizeStatus(order.status),
    customerName: order.customer || null, customerEmail: order.email || null, customerPhone: order.phone || null, customerTaxId: order.taxId || null,
    currency: order.currency || "TRY", totalAmount: num(order.total),
    cargoProvider: null, cargoTrackingNumber: null,
    readOnly: false, raw: order, items,
  };
}

/** Pazaryeri (Trendyol/HB/N11) → NormalizedOrder. Faz 1'de yönetim yok → readOnly=true. */
export function mpToOrder(source: OrderSource, order: MpOrder): NormalizedOrder {
  const items: NormalizedItem[] = (order.lines ?? []).map((l) => ({
    productName: l.productName || null, sku: null, barcode: l.barcode || null, externalStockCode: l.externalStockCode ?? null,
    quantity: l.quantity > 0 ? l.quantity : 1, unitPrice: num(l.price),
    externalProductId: null, unitCost: null, mscId: null, vatRate: null, costSource: null, commissionRate: null, desi: null,
  }));
  return {
    source, externalOrderNo: String(order.id), orderNumber: order.orderNumber || String(order.id),
    orderDate: order.orderDate ?? null,
    status: order.status, normalizedStatus: normalizeStatus(order.status),
    customerName: order.customer || null, customerEmail: null, customerPhone: null, customerTaxId: null,
    currency: order.currency || "TRY", totalAmount: num(order.totalPrice),
    cargoProvider: order.cargoProvider || null, cargoTrackingNumber: order.cargoTrackingNumber || null,
    readOnly: true, raw: order, items,
  };
}

/** Teklif kimliği sipariş anındaki satır metasından gelir; mevcut ürün teklifine göre yeniden türetilmez. */
export function wooLineExcelAttribution(line: Record<string, unknown>) {
  const meta = Array.isArray(line.meta_data) ? line.meta_data : [];
  const get = (key: string): string | null => {
    const value = meta.find((entry: { key?: string } | null) => entry?.key === key)?.value;
    return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : null;
  };
  return { excelOfferId: get("_vst_excel_offer_id"), excelOfferRevision: get("_vst_excel_revision") };
}
