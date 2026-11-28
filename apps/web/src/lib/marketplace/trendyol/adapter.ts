// Trendyol pazaryeri adaptörü — MarketplaceAdapter uygulaması (apigw integration/*).
// Yol/şema notları: docs → https://developers.trendyol.com
import type { ChannelCredentials } from "@velocity/db";
import type {
  MarketplaceAdapter, MpCategory, MpAttribute, MpBrand, MpProduct, MpOrder, MpOrdersQuery,
  MpPublishInput, MpBatchResult,
} from "../types";
import { tyRequest, tyError, tySellerId, tyBase } from "./client";

/* eslint-disable @typescript-eslint/no-explicit-any */

// ————— Kategori ağacı önbelleği (tenant'tan bağımsız — Trendyol kataloğu global) —————
const catCache = new Map<string, { at: number; flat: MpCategory[] }>();
const CAT_TTL_MS = 10 * 60 * 1000;

function flattenCategories(nodes: any[], parentPath: string, out: MpCategory[]): void {
  for (const n of nodes ?? []) {
    const path = parentPath ? `${parentPath} › ${n.name}` : String(n.name ?? "");
    const subs = (n.subCategories ?? []) as any[];
    out.push({ id: Number(n.id), name: String(n.name ?? ""), path, leaf: subs.length === 0 });
    flattenCategories(subs, path, out);
  }
}

async function allCategories(c: ChannelCredentials): Promise<MpCategory[]> {
  const key = tyBase(c);
  const hit = catCache.get(key);
  if (hit && Date.now() - hit.at < CAT_TTL_MS) return hit.flat;
  const res = await tyRequest(c, "/product/product-categories");
  if (!res.ok) throw new Error(await tyError(res));
  const j = (await res.json()) as { categories?: any[] };
  const flat: MpCategory[] = [];
  flattenCategories(j.categories ?? [], "", flat);
  catCache.set(key, { at: Date.now(), flat });
  return flat;
}

const trLower = (s: string) => s.toLocaleLowerCase("tr-TR");

// Sipariş durumları (shipmentPackageStatus) → TR etiket.
const ORDER_STATUS: Record<string, { label: string; tone: "default" | "success" | "warning" | "destructive" }> = {
  Created: { label: "Yeni", tone: "warning" },
  Picking: { label: "Hazırlanıyor", tone: "warning" },
  Invoiced: { label: "Faturalandı", tone: "default" },
  Shipped: { label: "Kargoda", tone: "default" },
  AtCollectionPoint: { label: "Teslim Noktasında", tone: "default" },
  Delivered: { label: "Teslim Edildi", tone: "success" },
  Cancelled: { label: "İptal", tone: "destructive" },
  UnDelivered: { label: "Teslim Edilemedi", tone: "destructive" },
  Returned: { label: "İade", tone: "destructive" },
  UnPacked: { label: "Paket Bölündü", tone: "warning" },
  UnSupplied: { label: "Tedarik Edilemedi", tone: "destructive" },
};

export const trendyolAdapter: MarketplaceAdapter = {
  key: "trendyol",
  label: "Trendyol",
  // Kargo firması id'leri Trendyol dokümanından; hata alınırsa dokümandaki güncel liste ile karşılaştırın.
  cargoCompanies: [
    { id: 17, name: "Trendyol Express" },
    { id: 4, name: "Yurtiçi Kargo" },
    { id: 9, name: "Aras Kargo" },
    { id: 10, name: "MNG Kargo" },
    { id: 7, name: "Sürat Kargo" },
    { id: 19, name: "PTT Kargo" },
    { id: 6, name: "Horoz Lojistik" },
    { id: 38, name: "Sendeo" },
  ],
  orderStatusLabel(status: string) {
    return ORDER_STATUS[status] ?? { label: status || "—", tone: "default" };
  },

  async testConnection(c) {
    try {
      const res = await tyRequest(c, `/product/sellers/${tySellerId(c)}/products?page=0&size=1`);
      if (!res.ok) return { ok: false, error: await tyError(res) };
      return { ok: true };
    } catch (e) { return { ok: false, error: (e as Error).message }; }
  },

  async searchCategories(c, q) {
    const flat = await allCategories(c);
    const needle = trLower(q.trim());
    // Ürün yalnız YAPRAK kategoriye açılabilir → yaprakları öner.
    const leaves = flat.filter((x) => x.leaf);
    if (!needle) return leaves.slice(0, 50);
    // Önce tam ifade; yoksa kelime kelime puanla (tüm kelimeler > çoğu kelime; adda geçen yolda geçenden önce).
    const exact = leaves.filter((x) => trLower(x.path).includes(needle));
    if (exact.length) return exact.slice(0, 50);
    const words = needle.split(/[\s>/,&›-]+/).filter((w) => w.length >= 2);
    if (!words.length) return [];
    const scored = leaves.map((x) => {
      const path = trLower(x.path), name = trLower(x.name);
      let sc = 0;
      for (const w of words) { if (name.includes(w)) sc += 2; else if (path.includes(w)) sc += 1; }
      return { x, sc };
    }).filter((r) => r.sc > 0).sort((a, b) => b.sc - a.sc || a.x.path.length - b.x.path.length);
    return scored.slice(0, 50).map((r) => r.x);
  },

  async listAllCategories(c) {
    return (await allCategories(c)).filter((x) => x.leaf);
  },

  async fetchCategoryAttributes(c, categoryId) {
    const res = await tyRequest(c, `/product/product-categories/${categoryId}/attributes`);
    if (!res.ok) throw new Error(await tyError(res));
    const j = (await res.json()) as { categoryAttributes?: any[] };
    const out: MpAttribute[] = (j.categoryAttributes ?? []).map((a: any) => ({
      id: Number(a.attribute?.id),
      name: String(a.attribute?.name ?? ""),
      required: !!a.required,
      allowCustom: !!a.allowCustom,
      varianter: !!a.varianter,
      values: (a.attributeValues ?? []).map((v: any) => ({ id: Number(v.id), name: String(v.name ?? "") })),
    }));
    // Zorunlular önce, sonra ada göre.
    out.sort((x, y) => (Number(y.required) - Number(x.required)) || x.name.localeCompare(y.name, "tr"));
    return out;
  },

  async searchBrands(c, q) {
    const name = q.trim();
    if (!name) return [];
    const res = await tyRequest(c, `/product/brands/by-name?name=${encodeURIComponent(name)}`);
    if (res.status === 404) return []; // bulunamadı
    if (!res.ok) throw new Error(await tyError(res));
    const j = (await res.json()) as any;
    const arr = Array.isArray(j) ? j : (j?.brands ?? []);
    return (arr as any[]).slice(0, 30).map((b) => ({ id: Number(b.id), name: String(b.name ?? "") }));
  },

  async fetchProducts(c, page, size, q) {
    const params = new URLSearchParams({ page: String(page), size: String(size) });
    if (q?.trim()) params.set("barcode", q.trim()); // sapigw arama: barkodla
    const res = await tyRequest(c, `/product/sellers/${tySellerId(c)}/products?${params}`);
    if (!res.ok) throw new Error(await tyError(res));
    const j = (await res.json()) as { content?: any[]; totalElements?: number };
    const items: MpProduct[] = (j.content ?? []).map((p: any) => ({
      id: Number(p.id ?? p.productContentId ?? 0) || 0,
      barcode: String(p.barcode ?? ""),
      title: String(p.title ?? ""),
      stockCode: p.stockCode != null ? String(p.stockCode) : null,
      quantity: Number(p.quantity ?? 0),
      salePrice: p.salePrice != null ? Number(p.salePrice) : null,
      listPrice: p.listPrice != null ? Number(p.listPrice) : null,
      vatRate: p.vatRate != null ? Number(p.vatRate) : null,
      approved: !!p.approved,
      onSale: p.onSale != null ? !!p.onSale : !!p.approved,
      imageUrl: Array.isArray(p.images) && p.images[0]?.url ? String(p.images[0].url) : null,
      productUrl: p.productUrl ? String(p.productUrl) : null,
    }));
    return { items, total: Number(j.totalElements ?? items.length) };
  },

  async fetchOrders(c, params: MpOrdersQuery) {
    const sp = new URLSearchParams({
      page: String(params.page ?? 0), size: String(params.size ?? 50),
      orderByField: "PackageLastModifiedDate", orderByDirection: "DESC",
    });
    if (params.startDate) sp.set("startDate", String(params.startDate.getTime()));
    if (params.endDate) sp.set("endDate", String(params.endDate.getTime()));
    if (params.status) sp.set("status", params.status);
    const res = await tyRequest(c, `/order/sellers/${tySellerId(c)}/orders?${sp}`);
    if (!res.ok) throw new Error(await tyError(res));
    const j = (await res.json()) as { content?: any[]; totalElements?: number };
    const items: MpOrder[] = (j.content ?? []).map((o: any) => ({
      id: String(o.id ?? o.shipmentPackageId ?? o.orderNumber ?? ""),
      orderNumber: String(o.orderNumber ?? ""),
      status: String(o.shipmentPackageStatus ?? o.status ?? ""),
      orderDate: o.orderDate ? new Date(Number(o.orderDate)) : null,
      customer: [o.customerFirstName, o.customerLastName].filter(Boolean).join(" ") || "—",
      totalPrice: Number(o.totalPrice ?? o.grossAmount ?? 0),
      currency: String(o.currencyCode ?? "TRY"),
      cargoTrackingNumber: o.cargoTrackingNumber != null ? String(o.cargoTrackingNumber) : null,
      cargoProvider: o.cargoProviderName ? String(o.cargoProviderName) : null,
      shipBy: Number(o.agreedDeliveryDate) > 0 ? new Date(Number(o.agreedDeliveryDate)).toISOString() : null,
      lines: ((o.lines ?? []) as any[]).map((l) => ({
        productName: String(l.productName ?? ""),
        barcode: l.barcode ? String(l.barcode) : null,
        externalStockCode: l.barcode ? String(l.barcode) : null,
        quantity: Number(l.quantity ?? 0),
        price: Number(l.price ?? l.amount ?? 0),
      })),
    }));
    return { items, total: Number(j.totalElements ?? items.length) };
  },

  async publishProduct(c, input: MpPublishInput) {
    try {
      const body = {
        items: [{
          barcode: input.barcode,
          title: input.title,
          productMainId: input.productMainId,
          brandId: input.brandId,
          categoryId: input.categoryId,
          quantity: input.quantity,
          stockCode: input.stockCode,
          dimensionalWeight: input.dimensionalWeight,
          description: input.description,
          currencyType: "TRY",
          listPrice: input.listPrice,
          salePrice: input.salePrice,
          vatRate: input.vatRate,
          cargoCompanyId: input.cargoCompanyId,
          images: input.images.map((url) => ({ url })),
          attributes: input.attributes,
        }],
      };
      const res = await tyRequest(c, `/product/sellers/${tySellerId(c)}/products`, { method: "POST", body: JSON.stringify(body) });
      if (!res.ok) return { ok: false, error: await tyError(res) };
      const j = (await res.json()) as { batchRequestId?: string };
      return { ok: true, batchId: j.batchRequestId ? String(j.batchRequestId) : undefined };
    } catch (e) { return { ok: false, error: (e as Error).message }; }
  },

  // Stok ve Fiyat Güncelleme (docs/stok-ve-fiyat-güncelleme-updatepriceandinventory): POST /inventory/sellers/{id}/products/price-and-inventory
  // (eski /product/… yolu 2026-11-28 canlıda 404). İstek başına ≤1000 ürün; aynı gövde 15 dk içinde tekrarlanırsa hata döner
  // ("15 dakika boyunca aynı isteği…") → değer zaten gönderilmiş demektir, başarı sayılır. Sıfır/negatif fiyat ASLA gönderilmez.
  async updatePriceStock(c, items) {
    try {
      const clean = items.map((i) => {
        const o: { barcode: string; quantity?: number; salePrice?: number; listPrice?: number } = { barcode: i.barcode };
        if (i.quantity !== undefined) o.quantity = Math.min(20000, Math.max(0, Math.round(Number(i.quantity))));
        if (i.salePrice !== undefined && Number(i.salePrice) > 0) {
          o.salePrice = Number(Number(i.salePrice).toFixed(2));
          o.listPrice = Number(Math.max(Number(i.listPrice ?? 0), o.salePrice).toFixed(2));
        }
        return o;
      }).filter((o) => o.quantity !== undefined || o.salePrice !== undefined);
      if (!clean.length) return { ok: false, error: "Gönderilecek geçerli fiyat/stok yok (fiyat 0 olamaz)." };
      const ids: string[] = [];
      for (let i = 0; i < clean.length; i += 1000) {
        const res = await tyRequest(c, `/inventory/sellers/${tySellerId(c)}/products/price-and-inventory`, {
          method: "POST",
          body: JSON.stringify({ items: clean.slice(i, i + 1000) }),
        });
        if (!res.ok) {
          const err = await tyError(res);
          if (/15 dakika/i.test(err)) continue; // aynı istek yakın zamanda gönderilmiş → değer zaten yolda
          return { ok: false, error: err };
        }
        const j = (await res.json()) as { batchRequestId?: string };
        if (j.batchRequestId) ids.push(String(j.batchRequestId));
      }
      return { ok: true, batchId: ids.length ? ids.join("|") : undefined };
    } catch (e) { return { ok: false, error: (e as Error).message }; }
  },

  // Toplu İşlem Kontrolü (docs/toplu-işlem-kontrolü-getbatchrequestresult): batch status IN_PROGRESS|COMPLETED, öğe
  // SUCCESS|FAILED (|IN_PROGRESS). Fiyat/stok batch'inde batch status DÖNMEZ → öğe bazlı bakılır; öğe yoksa henüz işlenmemiştir.
  // Sonuçlar 4 saat saklanır. batchId birden çok parçaysa "|" ile birleşiktir; opts.barcode → yalnız o ürünün öğesi.
  async getBatchStatus(c, batchId, opts): Promise<MpBatchResult> {
    let total = 0, failedN = 0, pending = false, matched = 0;
    const errors: string[] = [];
    const want = opts?.barcode?.trim();
    for (const id of batchId.split("|").filter(Boolean)) {
      const res = await tyRequest(c, `/product/sellers/${tySellerId(c)}/products/batch-requests/${encodeURIComponent(id)}`);
      if (!res.ok) throw new Error(await tyError(res));
      const j = (await res.json()) as { status?: string; items?: any[]; itemCount?: number };
      const all = j.items ?? [];
      const items = want ? all.filter((i: any) => String(i?.requestItem?.barcode ?? i?.requestItem?.product?.barcode ?? "") === want) : all;
      matched += items.length;
      total += want ? items.length : Number(j.itemCount ?? all.length);
      const st = (i: any) => String(i?.status ?? "").toUpperCase();
      if (String(j.status ?? "").toUpperCase() === "IN_PROGRESS" || items.some((i: any) => st(i) === "IN_PROGRESS" || st(i) === "PROCESSING")) pending = true;
      if (!want && all.length === 0 && String(j.status ?? "").toUpperCase() !== "COMPLETED") pending = true;
      const failed = items.filter((i: any) => st(i) === "FAILED");
      failedN += failed.length;
      for (const f of failed) for (const r of (f.failureReasons ?? [])) errors.push(String(r?.message ?? r));
    }
    if (want && matched === 0) pending = true; // ürünün öğesi henüz görünmüyor
    return { status: pending ? "pending" : failedN ? "failed" : "done", total, failed: failedN, errors: errors.slice(0, 10) };
  },

  // Satıcı-kaynaklı sipariş durumu geçişleri (kargo entegrasyonu Shipped'i kendi yürütür).
  settableOrderStatuses: [{ value: "Picking", label: "Hazırlanıyor" }, { value: "Invoiced", label: "Faturalandı" }],

  /** Paket durumunu günceller. Trendyol PUT gövdesi satır (lineId+adet) ister → paketi tazeleyip alırız.
   *  DİKKAT: canlı siparişi değiştirir; kargo entegrasyonu olan hesaplarda Shipped otomatik ilerler. */
  async updateOrderStatus(c, { packageId, status }) {
    try {
      // lineId'leri almak için paketi id ile tazele (Trendyol orders shipmentPackageIds filtresi).
      const res0 = await tyRequest(c, `/order/sellers/${tySellerId(c)}/orders?shipmentPackageIds=${encodeURIComponent(packageId)}&size=1`);
      if (!res0.ok) return { ok: false, error: await tyError(res0) };
      const j0 = (await res0.json()) as { content?: { id?: number | string; lines?: { id?: number; quantity?: number }[] }[] };
      const pkg = (j0.content ?? [])[0];
      const lines = (pkg?.lines ?? []).map((l) => ({ lineId: Number(l.id), quantity: Number(l.quantity ?? 1) })).filter((l) => Number.isFinite(l.lineId));
      if (!lines.length) return { ok: false, error: "Paket satırları bulunamadı (durum güncellenemez)." };
      const put = await tyRequest(c, `/order/sellers/${tySellerId(c)}/shipment-packages/${encodeURIComponent(packageId)}`, {
        method: "PUT", body: JSON.stringify({ lines, params: {}, status }),
      });
      if (!put.ok) return { ok: false, error: await tyError(put) };
      return { ok: true };
    } catch (e) { return { ok: false, error: (e as Error).message }; }
  },
};
