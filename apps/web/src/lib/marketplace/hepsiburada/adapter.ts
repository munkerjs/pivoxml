// Hepsiburada pazaryeri adaptörü — MarketplaceAdapter uygulaması.
// docs → https://developers.hepsiburada.com  (portal WebFetch'e kapalı; uçlar birlikte revize edilecek → "DOĞRULA")
// Servis alanları: MPOP (ürün/kategori/marka), Listing (fiyat/stok/ürün listeleme), OMS (sipariş).
import type { ChannelCredentials } from "@velocity/db";
import type {
  MarketplaceAdapter, MpCategory, MpAttribute, MpBrand, MpProduct, MpOrder, MpOrdersQuery,
  MpPublishInput, MpBatchResult,
} from "../types";
import { hbRequest, hbError, hbMerchantId } from "./client";

/* eslint-disable @typescript-eslint/no-explicit-any */

const trLower = (s: string) => s.toLocaleLowerCase("tr-TR");

// ————— Kategori ağacı önbelleği (Hepsiburada kataloğu global) —————
const catCache = new Map<string, { at: number; flat: MpCategory[] }>();
const CAT_TTL_MS = 10 * 60 * 1000;

async function allCategories(c: ChannelCredentials): Promise<MpCategory[]> {
  const key = c.testMode ? "sit" : "prod";
  const hit = catCache.get(key);
  if (hit && Date.now() - hit.at < CAT_TTL_MS) return hit.flat;
  // Kullanıcının 200 aldığı sorgu şekliyle birebir (available=true dahil). İlk sürümde tek sayfa 2000.
  const res = await hbRequest(c, "mpop", "/product/api/categories/get-all-categories?leaf=true&status=ACTIVE&available=true&version=1&page=0&size=2000");
  if (!res.ok) throw new Error(await hbError(res));
  const j = (await res.json()) as { data?: any[] };
  const flat: MpCategory[] = (j.data ?? []).map((n: any) => ({
    id: Number(n.categoryId ?? n.id),
    name: String(n.name ?? ""),
    path: String(n.paths ?? n.name ?? ""), // "Elektronik > Telefon > ..." benzeri
    leaf: n.leaf != null ? !!n.leaf : true,
  }));
  catCache.set(key, { at: Date.now(), flat });
  return flat;
}

// Sipariş/paket durumu → TR etiket. DOĞRULA: gerçek statü değerleri OMS dokümanından.
const ORDER_STATUS: Record<string, { label: string; tone: "default" | "success" | "warning" | "destructive" }> = {
  Open: { label: "Yeni", tone: "warning" },
  Packaged: { label: "Paketlendi", tone: "warning" },
  ReadyToShip: { label: "Kargoya Hazır", tone: "warning" },
  Shipped: { label: "Kargoda", tone: "default" },
  Delivered: { label: "Teslim Edildi", tone: "success" },
  CancelledByMerchant: { label: "Satıcı İptali", tone: "destructive" },
  CancelledByCustomer: { label: "Müşteri İptali", tone: "destructive" },
  Cancelled: { label: "İptal", tone: "destructive" },
  Returned: { label: "İade", tone: "destructive" },
};

export const hepsiburadaAdapter: MarketplaceAdapter = {
  key: "hepsiburada",
  label: "Hepsiburada",
  // DOĞRULA: Hepsiburada kargo firma kodları (cargoCompanyId) dokümandaki güncel liste ile.
  cargoCompanies: [
    { id: 1, name: "Aras Kargo" },
    { id: 2, name: "Yurtiçi Kargo" },
    { id: 3, name: "MNG Kargo" },
    { id: 4, name: "PTT Kargo" },
    { id: 5, name: "Sürat Kargo" },
    { id: 6, name: "HepsiJET" },
  ],
  orderStatusLabel(status: string) {
    return ORDER_STATUS[status] ?? { label: status || "—", tone: "default" };
  },

  async testConnection(c) {
    try {
      // MPOP kategori ucu ile kimlik doğrula (kullanıcının 200 aldığı, tüm kimliklerden bağımsız çalışan uç).
      const res = await hbRequest(c, "mpop", "/product/api/categories/get-all-categories?leaf=true&status=ACTIVE&available=true&version=1&page=0&size=1");
      if (!res.ok) return { ok: false, error: await hbError(res) };
      return { ok: true };
    } catch (e) { return { ok: false, error: (e as Error).message }; }
  },

  async searchCategories(c, q) {
    const flat = await allCategories(c);
    const needle = trLower(q.trim());
    const leaves = flat.filter((x) => x.leaf);
    const hits = needle ? leaves.filter((x) => trLower(x.path || x.name).includes(needle)) : leaves;
    return hits.slice(0, 50);
  },

  async fetchCategoryAttributes(c, categoryId) {
    const res = await hbRequest(c, "mpop", `/product/api/categories/${categoryId}/attributes`);
    if (!res.ok) throw new Error(await hbError(res));
    const j = (await res.json()) as { data?: { attributes?: any[]; baseAttributes?: any[] } };
    const raw = [...(j.data?.baseAttributes ?? []), ...(j.data?.attributes ?? [])];
    const out: MpAttribute[] = raw.map((a: any) => ({
      id: Number(a.id ?? a.attributeId),
      name: String(a.name ?? ""),
      required: !!(a.mandatory ?? a.required),
      allowCustom: !!(a.customValue ?? a.allowCustom),
      varianter: !!(a.variantable ?? a.varianter),
      values: (a.values ?? a.attributeValues ?? []).map((v: any) => ({ id: Number(v.id ?? v.valueId), name: String(v.name ?? v.value ?? "") })),
    }));
    out.sort((x, y) => (Number(y.required) - Number(x.required)) || x.name.localeCompare(y.name, "tr"));
    return out;
  },

  async searchBrands() {
    // Hepsiburada'da marka ID tabanlı arama YOKTUR — ürün gönderiminde "Marka" serbest metin string'dir
    // (katalog import modeli). Bu yüzden boş dönüyoruz; HB yayın formu markayı metin olarak alacak.
    return [];
  },

  async fetchProducts(c, page, size, q) {
    // Mağaza Bazlı Ürün Bilgisi Listeleme (MPOP): /product/api/products/all-products-of-merchant/{merchantId}
    // (katalog entegrasyonundan yüklenen ürünler; page 0-tabanlı, size ≤1000; barcode/merchantSku/hbSku query).
    const sp = new URLSearchParams({ page: String(page), size: String(Math.min(size, 1000)) });
    if (q?.trim()) sp.set("merchantSku", q.trim());
    const res = await hbRequest(c, "mpop", `/product/api/products/all-products-of-merchant/${encodeURIComponent(hbMerchantId(c))}?${sp}`);
    if (!res.ok) throw new Error(await hbError(res));
    const j = (await res.json()) as { data?: any[]; totalElements?: number };
    const rows = Array.isArray(j.data) ? j.data : [];
    const num = (v: unknown) => v == null ? null : Number(String(v).replace(",", ".")) || 0;
    const items: MpProduct[] = rows.map((p: any) => {
      const at = p.attributes ?? {};
      const img = p.image1 ?? at.Image1 ?? (Array.isArray(p.images) ? p.images[0] : null);
      return {
        id: 0, // HB'de sayısal içerik id'si yok (hbSku string)
        barcode: String(p.barcode ?? at.Barcode ?? ""),
        title: String(p.productName ?? at.UrunAdi ?? p.name ?? ""),
        stockCode: (p.merchantSku ?? at.merchantSku) != null ? String(p.merchantSku ?? at.merchantSku) : null,
        quantity: Number(p.stock ?? p.availableStock ?? at.stock ?? 0),
        salePrice: num(p.price ?? at.price),
        listPrice: null,
        vatRate: num(p.tax ?? at.tax_vat_rate),
        approved: true,
        onSale: true,
        imageUrl: img ? String(img) : null,
        productUrl: null,
      };
    });
    return { items, total: Number(j.totalElements ?? items.length) };
  },

  async fetchOrders(c, params: MpOrdersQuery) {
    const sp = new URLSearchParams({ offset: String((params.page ?? 0) * (params.size ?? 50)), limit: String(params.size ?? 50) });
    // DOĞRULA: OMS tarih parametreleri (beginDate/endDate ISO) ve statü param adı.
    if (params.startDate) sp.set("beginDate", params.startDate.toISOString());
    if (params.endDate) sp.set("endDate", params.endDate.toISOString());
    if (params.status) sp.set("status", params.status);
    const res = await hbRequest(c, "oms", `/orders/merchantid/${encodeURIComponent(hbMerchantId(c))}?${sp}`);
    if (!res.ok) throw new Error(await hbError(res));
    const j = (await res.json()) as { items?: any[]; totalCount?: number };
    const items: MpOrder[] = (j.items ?? []).map((o: any) => ({
      id: String(o.id ?? o.orderNumber ?? ""),
      orderNumber: String(o.orderNumber ?? o.orderId ?? ""),
      status: String(o.status ?? ""),
      orderDate: o.orderDate ? new Date(o.orderDate) : null,
      customer: [o.customer?.name, o.customer?.surname].filter(Boolean).join(" ") || String(o.customerName ?? "—"),
      totalPrice: Number(o.totalPrice?.amount ?? o.totalPrice ?? 0),
      currency: String(o.totalPrice?.currency ?? "TRY"),
      cargoTrackingNumber: o.cargoTrackingNumber != null ? String(o.cargoTrackingNumber) : null,
      cargoProvider: o.cargoCompany ? String(o.cargoCompany) : null,
      lines: ((o.items ?? o.lines ?? []) as any[]).map((l) => ({
        productName: String(l.productName ?? l.name ?? ""),
        barcode: l.barcode ? String(l.barcode) : (l.merchantSku ? String(l.merchantSku) : null),
        quantity: Number(l.quantity ?? 1),
        price: Number(l.price?.amount ?? l.price ?? 0),
      })),
    }));
    return { items, total: Number(j.totalCount ?? items.length) };
  },

  async publishProduct(c, input: MpPublishInput) {
    try {
      // MPOP entegratör ürün gönderimi → trackingId döner, TaskDetail benzeri ile sorgulanır.
      // DOĞRULA: alan adları (categoryId/brand/attributes şeması) MPOP ürün şemasına göre.
      const body = [{
        merchantSku: input.stockCode,
        barcode: input.barcode,
        productName: input.title,
        productMainId: input.productMainId,
        brandId: input.brandId,
        categoryId: input.categoryId,
        price: input.salePrice,
        listPrice: input.listPrice,
        tax: input.vatRate,
        availableStock: input.quantity,
        description: input.description,
        images: input.images,
        cargoCompanyId: input.cargoCompanyId,
        dimensionalWeight: input.dimensionalWeight,
        attributes: input.attributes.map((a) => ({ id: a.attributeId, valueId: a.attributeValueId, value: a.customAttributeValue })),
      }];
      const res = await hbRequest(c, "mpop", `/product/api/products/import`, { method: "POST", body: JSON.stringify(body) });
      if (!res.ok) return { ok: false, error: await hbError(res) };
      const j = (await res.json()) as { data?: { trackingId?: string }; trackingId?: string };
      const tid = j.data?.trackingId ?? j.trackingId;
      return { ok: true, batchId: tid ? String(tid) : undefined };
    } catch (e) { return { ok: false, error: (e as Error).message }; }
  },

  async updatePriceStock(c, items) {
    try {
      // Listing envanter yükleme → id döner (tracking).
      const body = items.map((i) => ({
        merchantSku: i.barcode, // NOT: Hepsiburada güncellemesi merchantSku ile yapılır; barcode alanını stok kodu olarak kullanıyoruz — DOĞRULA
        ...(i.quantity !== undefined ? { availableStock: i.quantity } : {}),
        ...(i.salePrice !== undefined ? { price: i.salePrice } : {}),
        ...(i.listPrice !== undefined ? { listPrice: i.listPrice } : {}),
      }));
      const res = await hbRequest(c, "listing", `/listings/merchantid/${encodeURIComponent(hbMerchantId(c))}/inventory-uploads`, {
        method: "POST", body: JSON.stringify(body),
      });
      if (!res.ok) return { ok: false, error: await hbError(res) };
      const j = (await res.json()) as { id?: string; data?: { id?: string } };
      const bid = j.id ?? j.data?.id;
      return { ok: true, batchId: bid ? String(bid) : undefined };
    } catch (e) { return { ok: false, error: (e as Error).message }; }
  },

  async getBatchStatus(c, batchId): Promise<MpBatchResult> {
    // Ürün Durumu Sorgulama (MPOP): /product/api/products/status/{trackingId}
    // data[] her ürün için importStatus (PROCESSING/SUCCESS/FAILED) + importMessages/validationResults/taskDetails.
    const res = await hbRequest(c, "mpop", `/product/api/products/status/${encodeURIComponent(batchId)}?version=1&page=0&size=1000`);
    if (!res.ok) throw new Error(await hbError(res));
    const j = (await res.json()) as { data?: any[]; totalElements?: number };
    const rows = Array.isArray(j.data) ? j.data : [];
    if (rows.length === 0) return { status: "pending", total: 0, failed: 0, errors: [] };
    const isProcessing = (r: any) => String(r.importStatus ?? "").toUpperCase() === "PROCESSING";
    const isFailed = (r: any) => String(r.importStatus ?? "").toUpperCase() === "FAILED";
    const errors: string[] = [];
    for (const r of rows) {
      for (const m of (r.importMessages ?? [])) if (String(m?.severity ?? "").toUpperCase() === "ERROR" && m?.message) errors.push(String(m.message));
      for (const v of (r.validationResults ?? [])) if (v?.message) errors.push(`${v.attributeName ?? ""}: ${v.message}`.trim());
      if (r.taskDetails?.reason) errors.push(String(r.taskDetails.reason));
    }
    const failed = rows.filter(isFailed).length;
    const pending = rows.some(isProcessing);
    return {
      status: pending ? "pending" : failed ? "failed" : "done",
      total: Number(j.totalElements ?? rows.length),
      failed,
      errors: errors.slice(0, 10),
    };
  },
};
