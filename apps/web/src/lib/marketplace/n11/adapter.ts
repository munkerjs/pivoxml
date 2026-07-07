// n11 pazaryeri adaptörü — yeni REST API (api.n11.com/ms/...).
// Ürün oluşturma şeması n11 RestAPI dokümanından birebir (CreateProduct). Diğer uçlar "DOĞRULA" ile birlikte revize edilecek.
// NOT: n11'de MARKA bir kategori özelliğidir (attribute id:1, customValue). Bağımsız marka arama yoktur → searchBrands boş döner.
// NOT: n11 kargo firması yerine "shipmentTemplate" (satıcının oluşturduğu teslimat şablonu ADI) kullanır → cargoCompanyId
//      yerine ileride şablon adı alanı eklenmeli. Şimdilik cargoCompanyId string'e çevrilip şablon adı olarak gönderilir.
import type { ChannelCredentials } from "@velocity/db";
import type {
  MarketplaceAdapter, MpCategory, MpAttribute, MpBrand, MpProduct, MpOrder, MpOrdersQuery,
  MpPublishInput, MpBatchResult,
} from "../types";
import { n11Request, n11Error, N11_INTEGRATOR } from "./client";

/* eslint-disable @typescript-eslint/no-explicit-any */

const trLower = (s: string) => s.toLocaleLowerCase("tr-TR");

// ————— Kategori ağacı önbelleği (n11 kataloğu global) —————
const catCache = new Map<string, { at: number; flat: MpCategory[] }>();
const CAT_TTL_MS = 10 * 60 * 1000;

function flatten(nodes: any[], parentPath: string, out: MpCategory[]): void {
  for (const n of nodes ?? []) {
    const path = parentPath ? `${parentPath} › ${n.name}` : String(n.name ?? "");
    const subs = (n.subCategories ?? n.children ?? []) as any[];
    out.push({ id: Number(n.id ?? n.categoryId), name: String(n.name ?? ""), path, leaf: subs.length === 0 });
    flatten(subs, path, out);
  }
}

async function allCategories(c: ChannelCredentials): Promise<MpCategory[]> {
  const hit = catCache.get("n11");
  if (hit && Date.now() - hit.at < CAT_TTL_MS) return hit.flat;
  // DOĞRULA: GetCategories ucu (/cdn/categories vs /ms/product/categories).
  const res = await n11Request(c, "/cdn/categories");
  if (!res.ok) throw new Error(await n11Error(res));
  const j = (await res.json()) as any;
  const roots = Array.isArray(j) ? j : (j?.categories ?? j?.data ?? []);
  const flat: MpCategory[] = [];
  flatten(roots as any[], "", flat);
  catCache.set("n11", { at: Date.now(), flat });
  return flat;
}

// Sipariş durumu → TR etiket. DOĞRULA: n11 statü değerleri.
const ORDER_STATUS: Record<string, { label: string; tone: "default" | "success" | "warning" | "destructive" }> = {
  Created: { label: "Yeni", tone: "warning" },
  Approved: { label: "Onaylandı", tone: "warning" },
  Shipped: { label: "Kargoda", tone: "default" },
  Delivered: { label: "Teslim Edildi", tone: "success" },
  Completed: { label: "Tamamlandı", tone: "success" },
  Rejected: { label: "Reddedildi", tone: "destructive" },
  Cancelled: { label: "İptal", tone: "destructive" },
  Returned: { label: "İade", tone: "destructive" },
};

export const n11Adapter: MarketplaceAdapter = {
  key: "n11",
  label: "N11",
  // n11 kargo firması yerine teslimat şablonu (ad) kullanır → sabit id listesi anlamsız; boş bırakıldı.
  cargoCompanies: [],
  orderStatusLabel(status: string) {
    return ORDER_STATUS[status] ?? { label: status || "—", tone: "default" };
  },

  async testConnection(c) {
    try {
      // Kategori ucu kimlik gerektirir → hafif doğrulama. DOĞRULA: daha hafif bir "ping" ucu varsa değiştir.
      const res = await n11Request(c, "/cdn/categories");
      if (!res.ok) return { ok: false, error: await n11Error(res) };
      return { ok: true };
    } catch (e) { return { ok: false, error: (e as Error).message }; }
  },

  async searchCategories(c, q) {
    const flat = await allCategories(c);
    const needle = trLower(q.trim());
    const leaves = flat.filter((x) => x.leaf);
    const hits = needle ? leaves.filter((x) => trLower(x.path).includes(needle)) : leaves;
    return hits.slice(0, 50);
  },

  async fetchCategoryAttributes(c, categoryId) {
    // DOĞRULA: GetCategoryAttributesList ucu. Alanlar: id, name, mandatory, customValue, valueList.
    const res = await n11Request(c, `/cdn/category/${categoryId}/attribute`);
    if (!res.ok) throw new Error(await n11Error(res));
    const j = (await res.json()) as any;
    const arr = (j?.categoryAttributes ?? j?.attributes ?? j?.data ?? []) as any[];
    const out: MpAttribute[] = arr.map((a: any) => ({
      id: Number(a.id ?? a.attributeId),
      name: String(a.name ?? ""),
      required: !!(a.mandatory ?? a.required),
      allowCustom: !!(a.customValue ?? a.allowCustom),
      varianter: !!(a.variant ?? a.varianter),
      values: (a.valueList ?? a.values ?? []).map((v: any) => ({ id: Number(v.id ?? v.valueId), name: String(v.name ?? v.value ?? "") })),
    }));
    out.sort((x, y) => (Number(y.required) - Number(x.required)) || x.name.localeCompare(y.name, "tr"));
    return out;
  },

  async searchBrands() {
    // n11'de marka bağımsız aranmaz — kategori özelliği (attribute) olarak girilir.
    return [] as MpBrand[];
  },

  async fetchProducts(c, page, size, q) {
    // DOĞRULA: GetProductQuery ucu ve gövdesi. Ürünler stockCode ile yönetilir.
    const body = { payload: { integrator: N11_INTEGRATOR, pageable: { page, size }, ...(q?.trim() ? { stockCode: q.trim() } : {}) } };
    const res = await n11Request(c, "/ms/product/query", { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) throw new Error(await n11Error(res));
    const j = (await res.json()) as any;
    const content = (j?.content ?? j?.skus ?? j?.data ?? []) as any[];
    const items: MpProduct[] = content.map((p: any) => ({
      id: Number(p.n11ProductId ?? p.id ?? 0) || 0,
      barcode: String(p.barcode ?? ""),
      title: String(p.title ?? p.productName ?? ""),
      stockCode: p.stockCode != null ? String(p.stockCode) : null,
      quantity: Number(p.quantity ?? p.stockQuantity ?? 0),
      salePrice: p.salePrice != null ? Number(p.salePrice) : null,
      listPrice: p.listPrice != null ? Number(p.listPrice) : null,
      vatRate: p.vatRate != null ? Number(p.vatRate) : null,
      approved: p.status != null ? String(p.status).toUpperCase() === "ACTIVE" : true,
      onSale: p.saleStatus != null ? String(p.saleStatus).toUpperCase() === "ACTIVE" : true,
      imageUrl: Array.isArray(p.images) && p.images[0]?.url ? String(p.images[0].url) : null,
      productUrl: p.productUrl ? String(p.productUrl) : null,
    }));
    return { items, total: Number(j?.totalElements ?? j?.totalCount ?? items.length) };
  },

  async fetchOrders(c, params: MpOrdersQuery) {
    // DOĞRULA: GetShipmentPackages ucu + gövde/tarih parametreleri.
    const body = {
      payload: {
        integrator: N11_INTEGRATOR,
        pageable: { page: params.page ?? 0, size: params.size ?? 50 },
        ...(params.startDate ? { startDate: params.startDate.toISOString() } : {}),
        ...(params.endDate ? { endDate: params.endDate.toISOString() } : {}),
        ...(params.status ? { status: params.status } : {}),
      },
    };
    const res = await n11Request(c, "/ms/order/shipment-packages", { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) throw new Error(await n11Error(res));
    const j = (await res.json()) as any;
    const content = (j?.content ?? j?.shipmentPackages ?? j?.data ?? []) as any[];
    const items: MpOrder[] = content.map((o: any) => ({
      id: String(o.id ?? o.packageId ?? o.orderNumber ?? ""),
      orderNumber: String(o.orderNumber ?? o.orderId ?? ""),
      status: String(o.status ?? o.shipmentPackageStatus ?? ""),
      orderDate: o.orderDate ? new Date(o.orderDate) : (o.createdDate ? new Date(o.createdDate) : null),
      customer: [o.buyer?.fullName, o.customerName].filter(Boolean)[0] ?? "—",
      totalPrice: Number(o.totalAmount ?? o.totalPrice ?? 0),
      currency: String(o.currency ?? "TRY"),
      cargoTrackingNumber: o.cargoTrackingNumber != null ? String(o.cargoTrackingNumber) : null,
      cargoProvider: o.cargoProviderName ? String(o.cargoProviderName) : (o.shipmentCompany ? String(o.shipmentCompany) : null),
      lines: ((o.lines ?? o.orderItems ?? []) as any[]).map((l) => ({
        productName: String(l.productName ?? l.title ?? ""),
        barcode: l.barcode ? String(l.barcode) : (l.stockCode ? String(l.stockCode) : null),
        quantity: Number(l.quantity ?? 1),
        price: Number(l.price ?? l.amount ?? 0),
      })),
    }));
    return { items, total: Number(j?.totalElements ?? j?.totalCount ?? items.length) };
  },

  async publishProduct(c, input: MpPublishInput) {
    try {
      // CreateProduct — doküman şeması. Marka, attribute id:1 (customValue) olarak da geçebilir; burada attributes'a bırakıyoruz.
      const body = {
        payload: {
          integrator: N11_INTEGRATOR,
          skus: [{
            title: input.title,
            description: input.description,
            categoryId: input.categoryId,
            currencyType: "TL",
            productMainId: input.productMainId,
            preparingDay: 3, // DOĞRULA: ürüne göre hazırlık süresi; modele eklenmeli
            shipmentTemplate: String(input.cargoCompanyId), // DOĞRULA: n11 teslimat şablonu ADI olmalı
            stockCode: input.stockCode,
            barcode: input.barcode || undefined,
            quantity: input.quantity,
            images: input.images.map((url, i) => ({ url, order: i + 1 })),
            attributes: input.attributes.map((a) => ({ id: a.attributeId, valueId: a.attributeValueId ?? null, customValue: a.customAttributeValue ?? null })),
            salePrice: input.salePrice,
            listPrice: input.listPrice,
            vatRate: input.vatRate,
          }],
        },
      };
      const res = await n11Request(c, "/ms/product/tasks/product-create", { method: "POST", body: JSON.stringify(body) });
      if (!res.ok) return { ok: false, error: await n11Error(res) };
      const j = (await res.json()) as { id?: number | string; taskId?: number | string };
      const tid = j.id ?? j.taskId;
      return { ok: true, batchId: tid != null ? String(tid) : undefined };
    } catch (e) { return { ok: false, error: (e as Error).message }; }
  },

  async updatePriceStock(c, items) {
    try {
      // UpdateProductPriceAndStock — stockCode bazlı. DOĞRULA: uç yolu + gövde alan adları.
      const body = {
        payload: {
          integrator: N11_INTEGRATOR,
          skus: items.map((i) => ({
            stockCode: i.barcode, // NOT: n11 güncellemesi stockCode ile yapılır; ortak modelde barcode alanını stok kodu taşıyoruz — DOĞRULA
            ...(i.quantity !== undefined ? { quantity: i.quantity } : {}),
            ...(i.salePrice !== undefined ? { salePrice: i.salePrice } : {}),
            ...(i.listPrice !== undefined ? { listPrice: i.listPrice } : {}),
          })),
        },
      };
      const res = await n11Request(c, "/ms/product/tasks/price-stock-update", { method: "POST", body: JSON.stringify(body) });
      if (!res.ok) return { ok: false, error: await n11Error(res) };
      const j = (await res.json()) as { id?: number | string; taskId?: number | string };
      const tid = j.id ?? j.taskId;
      return { ok: true, batchId: tid != null ? String(tid) : undefined };
    } catch (e) { return { ok: false, error: (e as Error).message }; }
  },

  async getBatchStatus(c, batchId): Promise<MpBatchResult> {
    // TaskDetails — status IN_QUEUE (işleniyor) / REJECT (reasons kontrol). DOĞRULA: uç yolu.
    const res = await n11Request(c, `/ms/product/task-details/${encodeURIComponent(batchId)}`);
    if (!res.ok) throw new Error(await n11Error(res));
    const j = (await res.json()) as { status?: string; reasons?: string[]; skus?: any[] };
    const status = String(j.status ?? "").toUpperCase();
    const pending = status === "IN_QUEUE" || status === "PROCESSING";
    const failed = status === "REJECT" || status === "FAILED";
    const errors = (j.reasons ?? []).map((r) => String(r)).slice(0, 10);
    return { status: pending ? "pending" : failed ? "failed" : "done", total: Array.isArray(j.skus) ? j.skus.length : 1, failed: failed ? 1 : 0, errors };
  },
};
