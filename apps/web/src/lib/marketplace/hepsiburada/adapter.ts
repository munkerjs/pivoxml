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

// Katalog ürün statüsü → TR etiket + satışa hazır mı. (Kod ya da Türkçe gelebilir.)
function hbProductStatusLabel(s: string): { label: string | null; approved: boolean } {
  if (!s) return { label: null, approved: false };
  const map: Record<string, { label: string; approved: boolean }> = {
    WAITING: { label: "İncelenecek", approved: false },
    MISSING_INFO: { label: "Eksik Bilgi", approved: false },
    MATCHED: { label: "Satışa Hazır", approved: true },
    PRE_MATCHED: { label: "Eşleşen", approved: false },
    REJECTED: { label: "Reddedildi", approved: false },
    MATCHED_WITH_STAGED: { label: "Ön Katalog Eşleşen", approved: false },
    CREATED: { label: "Yaratıldı", approved: true },
  };
  const hit = map[s.toLocaleUpperCase("tr").replace(/\s+/g, "_")];
  if (hit) return hit;
  return { label: s, approved: /satışa hazır|yaratıldı|satışta/i.test(s) };
}

export const hepsiburadaAdapter: MarketplaceAdapter = {
  key: "hepsiburada",
  label: "Hepsiburada",
  // Hepsiburada Listing servisi kargo firmalarını İSİMLE alır (id yok). Listing dokümanındaki resmi liste.
  // (HepsiJet/Horoz/Borusan tek başına gönderilemez; yanında standart kargo gerekir — MissingStandardCargoCompany.)
  cargoCompanies: [
    { id: 1, name: "Yurtiçi Kargo" },
    { id: 2, name: "Aras Kargo" },
    { id: 3, name: "PTT Kargo" },
    { id: 4, name: "MNG Kargo" },
    { id: 5, name: "Sürat Kargo" },
    { id: 6, name: "Ceva Lojistik" },
    { id: 7, name: "Horoz Lojistik" },
    { id: 8, name: "Borusan Lojistik" },
    { id: 9, name: "HepsiJET" },
    { id: 10, name: "UPS" },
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
      const rawStatus = String(p.productStatus ?? p.status ?? p.listingStatus ?? "").trim();
      const st = hbProductStatusLabel(rawStatus);
      return {
        id: 0, // HB'de sayısal içerik id'si yok (hbSku string)
        barcode: String(p.barcode ?? at.Barcode ?? ""),
        title: String(p.productName ?? at.UrunAdi ?? p.name ?? ""),
        stockCode: (p.merchantSku ?? at.merchantSku) != null ? String(p.merchantSku ?? at.merchantSku) : null,
        quantity: Number(p.stock ?? p.availableStock ?? at.stock ?? 0),
        salePrice: num(p.price ?? at.price),
        listPrice: null,
        vatRate: num(p.tax ?? at.tax_vat_rate),
        approved: st.approved,
        onSale: st.approved,
        imageUrl: img ? String(img) : null,
        productUrl: null,
        statusLabel: st.label,
      };
    });
    return { items, total: Number(j.totalElements ?? items.length) };
  },

  async fetchOrders(c, params: MpOrdersQuery) {
    // HB OMS temel listeleme: offset/limit (+opsiyonel status). Tarih filtresi (beginDate/endDate)
    // SIT'te 400 "GetPackageLinesBadRequest" verdiğinden gönderilmiyor; doküman gelince eklenecek.
    const sp = new URLSearchParams({ offset: String((params.page ?? 0) * (params.size ?? 50)), limit: String(params.size ?? 50) });
    if (params.status) sp.set("status", params.status);
    const res = await hbRequest(c, "oms", `/orders/merchantid/${encodeURIComponent(hbMerchantId(c))}?${sp}`);
    if (!res.ok) throw new Error(await hbError(res));
    const j = (await res.json()) as any;
    // HB paket-tabanlı yanıt: kök dizi ya da items/content/orders/data alanları olabilir.
    const rows: any[] = Array.isArray(j) ? j : (j.items ?? j.content ?? j.orders ?? j.data ?? []);
    const pick = (o: any, ...ks: string[]) => { for (const k of ks) if (o?.[k] != null) return o[k]; return undefined; };
    const items: MpOrder[] = rows.map((o: any) => ({
      id: String(pick(o, "id", "packageNumber", "orderNumber", "orderId") ?? ""),
      orderNumber: String(pick(o, "orderNumber", "packageNumber", "orderId") ?? ""),
      status: String(pick(o, "status", "packageStatus", "shipmentStatus") ?? ""),
      orderDate: (() => { const d = pick(o, "orderDate", "createdDate", "orderCreatedDate"); return d ? new Date(d) : null; })(),
      customer: [pick(o, "customerName"), pick(o?.customer, "name"), pick(o?.customer, "surname")].filter(Boolean).join(" ") || String(pick(o, "customerName") ?? "—"),
      totalPrice: Number(pick(o?.totalPrice, "amount") ?? pick(o, "totalPrice", "totalAmount") ?? 0),
      currency: String(pick(o?.totalPrice, "currency") ?? "TRY"),
      cargoTrackingNumber: pick(o, "cargoTrackingNumber", "trackingNumber") != null ? String(pick(o, "cargoTrackingNumber", "trackingNumber")) : null,
      cargoProvider: pick(o, "cargoCompany", "cargoCompanyName") ? String(pick(o, "cargoCompany", "cargoCompanyName")) : null,
      lines: ((o.items ?? o.lines ?? o.details ?? []) as any[]).map((l) => ({
        productName: String(pick(l, "productName", "name", "productBarcode") ?? ""),
        barcode: pick(l, "barcode", "merchantSku", "sku") ? String(pick(l, "barcode", "merchantSku", "sku")) : null,
        externalStockCode: pick(l, "merchantSku") ? String(pick(l, "merchantSku")) : null,
        quantity: Number(pick(l, "quantity", "amount") ?? 1),
        price: Number(pick(l?.price, "amount") ?? pick(l, "price", "unitPrice") ?? 0),
      })),
    }));
    return { items, total: Number(pick(j, "totalCount", "totalElements", "total") ?? items.length) };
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
    // Listing anahtarı merchantSku'dur (bizde externalSku=merchantSku, `barcode` alanında taşınır).
    // Fiyat/stok AYRI uçlardan (dedicated) — kargo zorunluluğu + kampanya kısıtı olmadan hızlı işlenir.
    // Fiyat VİRGÜLLÜ string ("118,97"). Sıfır/negatif fiyat ASLA gönderilmez. Bekleyen yükleme sınırı (5) için tek istekte
    // çok ürün (≤4000). Sonuç kontrolü için batchId = "hbl:p=<fiyat yükleme id>;s=<stok yükleme id>" (bkz. getBatchStatus).
    try {
      const mid = encodeURIComponent(hbMerchantId(c));
      const uploadIds = async (path: string, body: unknown[]): Promise<string[]> => {
        const ids: string[] = [];
        for (let i = 0; i < body.length; i += 4000) {
          const res = await hbRequest(c, "listing", `/listings/merchantid/${mid}/${path}`, { method: "POST", body: JSON.stringify(body.slice(i, i + 4000)) });
          if (!res.ok) throw new Error(await hbError(res));
          const j = (await res.json().catch(() => ({}))) as { id?: string; Id?: string; data?: { id?: string } };
          const id = j.id ?? j.Id ?? j.data?.id;
          if (id) ids.push(String(id));
        }
        return ids;
      };
      const priceBody = items.filter((i) => i.salePrice !== undefined && Number(i.salePrice) > 0)
        .map((i) => ({ merchantSku: i.barcode, price: Number(i.salePrice).toFixed(2).replace(".", ",") }));
      const stockBody = items.filter((i) => i.quantity !== undefined)
        .map((i) => ({ merchantSku: i.barcode, availableStock: Math.max(0, Math.round(Number(i.quantity))) }));
      if (!priceBody.length && !stockBody.length) return { ok: false, error: "Gönderilecek geçerli fiyat/stok yok (fiyat 0 olamaz)." };
      const p = await uploadIds("price-uploads", priceBody);
      const st = await uploadIds("stock-uploads", stockBody);
      const parts = [...p.map((x) => `p=${x}`), ...st.map((x) => `s=${x}`)];
      return { ok: true, batchId: parts.length ? `hbl:${parts.join(";")}` : undefined };
    } catch (e) { return { ok: false, error: (e as Error).message }; }
  },

  async getBatchStatus(c, batchId, opts): Promise<MpBatchResult> {
    // Fiyat/stok yüklemesi (Listing API): GET /listings/merchantid/{mid}/price-uploads/id/{id} | stock-uploads/id/{id}
    // → {status: "Ready"|"Done"…, errors: [{merchantSku, errors:["ListingNotFound"]}]} (SIT'te 2026-11-28 doğrulandı).
    if (batchId.startsWith("hbl:")) {
      const mid = encodeURIComponent(hbMerchantId(c));
      const want = opts?.barcode?.trim();
      let pending = false, failed = 0, total = 0;
      const errors: string[] = [];
      for (const part of batchId.slice(4).split(";").filter(Boolean)) {
        const [kind, id] = part.split("=");
        const path = kind === "p" ? "price-uploads" : "stock-uploads";
        const res = await hbRequest(c, "listing", `/listings/merchantid/${mid}/${path}/id/${encodeURIComponent(id)}`);
        if (!res.ok) throw new Error(await hbError(res));
        const j = (await res.json()) as { status?: string; total?: number; errors?: { merchantSku?: string | null; hepsiburadaSku?: string | null; errors?: string[] }[] | null };
        if (String(j.status ?? "").toLowerCase() !== "done") { pending = true; continue; }
        const errs = (j.errors ?? []).filter((e) => !want || e.merchantSku === want || e.hepsiburadaSku === want);
        total += want ? 1 : Number(j.total ?? 0);
        failed += errs.length;
        for (const e of errs) errors.push(`${kind === "p" ? "Fiyat" : "Stok"} ${e.merchantSku ?? e.hepsiburadaSku ?? ""}: ${(e.errors ?? []).join(", ")}`.trim());
      }
      return { status: pending ? "pending" : failed ? "failed" : "done", total, failed, errors: errors.slice(0, 10) };
    }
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
