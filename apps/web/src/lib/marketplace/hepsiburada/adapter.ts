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

  async searchBrands(c, q) {
    const name = q.trim();
    if (!name) return [];
    // DOĞRULA: marka arama ucu (by-name / query paramı).
    const res = await hbRequest(c, "mpop", `/product/api/brands/by-name?name=${encodeURIComponent(name)}`);
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(await hbError(res));
    const j = (await res.json()) as any;
    const arr = Array.isArray(j) ? j : (j?.data ?? j?.brands ?? []);
    return (arr as any[]).slice(0, 30).map((b) => ({ id: Number(b.id ?? b.brandId), name: String(b.name ?? "") }));
  },

  async fetchProducts(c, page, size, q) {
    const offset = page * size;
    const sp = new URLSearchParams({ offset: String(offset), limit: String(size) });
    if (q?.trim()) sp.set("merchantSku", q.trim()); // DOĞRULA: arama paramı (merchantSku/barcode)
    const res = await hbRequest(c, "listing", `/listings/merchantid/${encodeURIComponent(hbMerchantId(c))}?${sp}`);
    if (!res.ok) throw new Error(await hbError(res));
    const j = (await res.json()) as { listings?: any[]; totalCount?: number };
    const items: MpProduct[] = (j.listings ?? []).map((p: any) => ({
      id: Number(p.hepsiburadaSku ? 0 : p.id ?? 0) || 0,
      barcode: String(p.barcode ?? ""),
      title: String(p.productName ?? p.name ?? ""),
      stockCode: p.merchantSku != null ? String(p.merchantSku) : null,
      quantity: Number(p.availableStock ?? p.stock ?? 0),
      salePrice: p.price != null ? Number(p.price) : null,
      listPrice: p.listPrice != null ? Number(p.listPrice) : (p.price != null ? Number(p.price) : null),
      vatRate: p.tax != null ? Number(p.tax) : (p.vatRate != null ? Number(p.vatRate) : null),
      approved: p.isSalable != null ? !!p.isSalable : true,
      onSale: p.isSalable != null ? !!p.isSalable : true,
      imageUrl: p.image ? String(p.image) : null,
      productUrl: p.productUrl ? String(p.productUrl) : null,
    }));
    return { items, total: Number(j.totalCount ?? items.length) };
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
    // DOĞRULA: durum ucu ürün mü envanter mi olduğuna göre değişir (products/status vs inventory-uploads/id).
    const res = await hbRequest(c, "listing", `/listings/merchantid/${encodeURIComponent(hbMerchantId(c))}/inventory-uploads/id/${encodeURIComponent(batchId)}`);
    if (!res.ok) throw new Error(await hbError(res));
    const j = (await res.json()) as { status?: string; errors?: any[]; failedCount?: number; totalCount?: number };
    const status = String(j.status ?? "").toUpperCase();
    const failed = Number(j.failedCount ?? (Array.isArray(j.errors) ? j.errors.length : 0));
    const pending = ["PROCESSING", "INPROGRESS", "PENDING", "WAITING"].includes(status);
    const errors = (j.errors ?? []).map((e: any) => String(e?.message ?? e)).slice(0, 10);
    return { status: pending ? "pending" : failed ? "failed" : "done", total: Number(j.totalCount ?? 0), failed, errors };
  },
};
