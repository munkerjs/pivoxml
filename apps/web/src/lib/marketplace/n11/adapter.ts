// n11 pazaryeri adaptörü — REST API (api.n11.com), "n11 RestAPI Entegrasyon Servisleri" dokümanıyla birebir.
// Kimlik: her istekte appkey + appsecret header'ı (client.ts). Ürün işlemleri TASK tabanlıdır:
// CreateProduct/UpdateProductPriceAndStock bir taskId döner; sonuç TaskDetails'ten sorgulanır (getBatchStatus).
// ÖNEMLİ TASARIM KARARLARI:
// - n11'de ürün kimliği stockCode'dur (fiyat/stok güncellemesi stockCode ile yapılır). Velocity pazaryeri
//   senkronu externalSku (=yayın barkodu) ile çalıştığından, publishProduct n11'e stockCode=BARKOD gönderir;
//   böylece updatePriceStock'taki { barcode } alanı doğrudan stockCode olarak kullanılabilir.
// - n11'de MARKA bağımsız bir varlık değil, kategori özelliğidir (attributeName "Marka", isCustomValue=true)
//   → searchBrands boş döner; marka, kategori nitelikleri içinden girilir. brandId yok sayılır.
// - n11 kargo firması yerine "shipmentTemplate" (satıcının panelde oluşturduğu teslimat şablonu ADI) ister
//   → cargoCompanies boş; MpPublishInput.shipmentTemplate alanı kullanılır.
import type { ChannelCredentials } from "@velocity/db";
import type {
  MarketplaceAdapter, MpCategory, MpAttribute, MpBrand, MpProduct, MpOrder, MpOrdersQuery,
  MpPublishInput, MpBatchResult,
} from "../types";
import { n11Request, n11Error, N11_INTEGRATOR } from "./client";

/* eslint-disable @typescript-eslint/no-explicit-any */

const trLower = (s: string) => s.toLocaleLowerCase("tr-TR");
/** n11 fiyat kuralı: nokta ayraçlı, noktadan sonra tam 2 hane (aksi REJECT). */
const money2 = (n: number) => Math.round(n * 100) / 100;
/** n11 KDV yalnız 0/1/10/20 kabul eder → en yakın geçerli değere yuvarla. */
function n11Vat(v: number): number {
  const allowed = [0, 1, 10, 20];
  return allowed.reduce((best, x) => (Math.abs(x - v) < Math.abs(best - v) ? x : best), 20);
}

// ————— Kategori ağacı önbelleği (n11 kataloğu global — kimlikten bağımsız) —————
const catCache = new Map<string, { at: number; flat: MpCategory[] }>();
const CAT_TTL_MS = 10 * 60 * 1000;

function flatten(nodes: any[], parentPath: string, out: MpCategory[]): void {
  for (const n of nodes ?? []) {
    const path = parentPath ? `${parentPath} › ${n.name}` : String(n.name ?? "");
    // Doküman: subCategories null → en alt kırılım (yaprak). Ürün açmada yalnız yaprak id kullanılır.
    const subs = (n.subCategories ?? []) as any[] | null;
    out.push({ id: Number(n.id ?? n.categoryId), name: String(n.name ?? ""), path, leaf: !subs || subs.length === 0 });
    if (subs?.length) flatten(subs, path, out);
  }
}

async function allCategories(c: ChannelCredentials): Promise<MpCategory[]> {
  const hit = catCache.get("n11");
  if (hit && Date.now() - hit.at < CAT_TTL_MS) return hit.flat;
  const res = await n11Request(c, "/cdn/categories"); // GetCategories — tüm ağaç tek istekte
  if (!res.ok) throw new Error(await n11Error(res));
  const j = (await res.json()) as any;
  const roots = Array.isArray(j) ? j : (j?.categories ?? j?.data ?? []);
  const flat: MpCategory[] = [];
  flatten(roots as any[], "", flat);
  catCache.set("n11", { at: Date.now(), flat });
  return flat;
}

// GetShipmentPackages status değerleri: Created, Picking, Shipped, Cancelled, Delivered, UnPacked, UnSupplied
const ORDER_STATUS: Record<string, { label: string; tone: "default" | "success" | "warning" | "destructive" }> = {
  Created: { label: "Yeni", tone: "warning" },
  Picking: { label: "Hazırlanıyor", tone: "warning" },
  Shipped: { label: "Kargoda", tone: "default" },
  Delivered: { label: "Teslim Edildi", tone: "success" },
  Cancelled: { label: "İptal", tone: "destructive" },
  UnPacked: { label: "Paket Bölündü", tone: "default" },
  UnSupplied: { label: "Tedarik Edilemedi", tone: "destructive" },
};

export const n11Adapter: MarketplaceAdapter = {
  key: "n11",
  label: "N11",
  // n11 kargo firması değil teslimat şablonu (ad) kullanır → sabit id listesi yok; UI şablon adı sorar.
  cargoCompanies: [],
  orderStatusLabel(status: string) {
    return ORDER_STATUS[status] ?? { label: status || "—", tone: "default" };
  },

  async testConnection(c) {
    try {
      // Kategori ucu appkey/appsecret ister → hafif kimlik doğrulaması olarak kullanılır.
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

  async listAllCategories(c) {
    return (await allCategories(c)).filter((x) => x.leaf);
  },

  async fetchCategoryAttributes(c, categoryId) {
    // GetCategoryAttributesList — GET /cdn/category/{categoryId}/attribute
    const res = await n11Request(c, `/cdn/category/${categoryId}/attribute`);
    if (!res.ok) throw new Error(await n11Error(res));
    const j = (await res.json()) as any;
    const arr = (j?.categoryAttributes ?? []) as any[];
    const out: MpAttribute[] = arr.map((a: any) => ({
      id: Number(a.attributeId),
      name: String(a.attributeName ?? ""),
      required: !!a.isMandatory,
      allowCustom: !!a.isCustomValue,
      varianter: !!a.isVariant,
      values: (a.attributeValues ?? []).map((v: any) => ({ id: Number(v.id), name: String(v.value ?? "") })),
    }));
    out.sort((x, y) => (Number(y.required) - Number(x.required)) || x.name.localeCompare(y.name, "tr"));
    return out;
  },

  async searchBrands() {
    // n11'de marka bağımsız aranmaz — "Marka" kategori niteliğidir (id:1, serbest değer girilebilir).
    return [] as MpBrand[];
  },

  async fetchProducts(c, page, size, q) {
    // GetProductQuery — GET /ms/product-query (query param'lı; size maks 250). q = stockCode (tekil arama).
    const p = new URLSearchParams({ page: String(page), size: String(Math.min(size, 250)) });
    if (q?.trim()) p.set("stockCode", q.trim());
    const res = await n11Request(c, `/ms/product-query?${p.toString()}`);
    if (!res.ok) throw new Error(await n11Error(res));
    const j = (await res.json()) as any;
    const content = (j?.content ?? []) as any[];
    const items: MpProduct[] = content.map((pr: any) => ({
      id: Number(pr.n11ProductId ?? 0) || 0,
      barcode: pr.barcode != null ? String(pr.barcode) : "",
      title: String(pr.title ?? ""),
      stockCode: pr.stockCode != null ? String(pr.stockCode) : null,
      quantity: Number(pr.quantity ?? 0),
      salePrice: pr.salePrice != null ? Number(pr.salePrice) : null,
      listPrice: pr.listPrice != null ? Number(pr.listPrice) : null,
      vatRate: pr.vatRate != null ? Number(pr.vatRate) : null,
      // status: Active|InCatalogApproval|Suspended|CatalogRejected|… · saleStatus: Before_Sale|On_Sale|Out_Of_Stock|Sale_Closed
      approved: String(pr.status ?? "").toLowerCase() === "active",
      onSale: String(pr.saleStatus ?? "").toLowerCase() === "on_sale",
      imageUrl: Array.isArray(pr.imageUrls) && pr.imageUrls[0] ? String(pr.imageUrls[0]) : null,
      productUrl: null,
      statusLabel: pr.status != null ? String(pr.status) : null,
    }));
    return { items, total: Number(j?.totalElements ?? items.length) };
  },

  async fetchOrders(c, params: MpOrdersQuery) {
    // GetShipmentPackages — GET /rest/delivery/v1/shipmentPackages. Tarihler timestamp (ms, GMT+3);
    // pencere en fazla ~15 gün; size maks 100. Sonuç son güncelleme tarihine göre sıralı.
    const p = new URLSearchParams({ page: String(params.page ?? 0), size: String(Math.min(params.size ?? 100, 100)), orderByDirection: "DESC" });
    // n11 penceresi en fazla ~15 gün; çağıran (orders/sync) 30 gün geçiriyor → n11 reddedip boş
    // dönebiliyor. Başlangıcı 15 güne kadar KISITLA ki en azından son 15 gün kesin gelsin.
    if (params.startDate) {
      const minStart = Date.now() - 15 * 86_400_000;
      p.set("startDate", String(Math.max(params.startDate.getTime(), minStart)));
    }
    if (params.endDate) p.set("endDate", String(params.endDate.getTime()));
    if (params.status) p.set("status", params.status);
    const res = await n11Request(c, `/rest/delivery/v1/shipmentPackages?${p.toString()}`);
    if (!res.ok) throw new Error(await n11Error(res));
    const j = (await res.json()) as any;
    const content = (j?.content ?? []) as any[];
    const items: MpOrder[] = content.map((o: any) => {
      // Sipariş tarihi: packageHistories'teki Created kaydı; yoksa lastModifiedDate.
      const created = (o.packageHistories ?? []).find((h: any) => String(h.status ?? "").trim() === "Created");
      const ts = created?.createdDate ?? o.lastModifiedDate;
      return {
        id: String(o.id ?? o.orderNumber ?? ""),
        orderNumber: String(o.orderNumber ?? ""),
        status: String(o.shipmentPackageStatus ?? "").trim(),
        orderDate: ts ? new Date(Number(ts)) : null,
        customer: o.customerfullName ? String(o.customerfullName) : "—",
        totalPrice: Number(o.totalAmount ?? 0),
        currency: "TRY",
        cargoTrackingNumber: o.cargoTrackingNumber != null ? String(o.cargoTrackingNumber) : null,
        cargoProvider: o.cargoProviderName ? String(o.cargoProviderName) : null,
        lines: ((o.lines ?? []) as any[]).map((l) => ({
          productName: String(l.productName ?? ""),
          barcode: l.barcode ? String(l.barcode) : (l.stockCode ? String(l.stockCode) : null),
        externalStockCode: l.stockCode ? String(l.stockCode) : null,
          quantity: Number(l.quantity ?? 1),
          price: Number(l.price ?? 0),
        })),
      };
    });
    // Response totalElements vermez; totalPages üzerinden yaklaşık toplam üretilir (sayfalama sinyali yeterli).
    const totalPages = Number(j?.totalPages ?? 1);
    const size = Number(j?.size ?? params.size ?? 100);
    const total = Number(j?.totalElements ?? (totalPages > 1 ? totalPages * size : items.length));
    return { items, total };
  },

  async publishProduct(c, input: MpPublishInput) {
    try {
      // CreateProduct — POST /ms/product/tasks/product-create (tek seferde maks 1000 sku).
      // stockCode=BARKOD: Velocity senkronu externalSku(=barkod) ile stockCode bazlı güncelleme yapabilsin diye.
      const body = {
        payload: {
          integrator: N11_INTEGRATOR,
          skus: [{
            title: input.title,
            description: input.description,
            categoryId: input.categoryId,
            currencyType: "TL",
            productMainId: input.productMainId,
            preparingDay: 3,
            shipmentTemplate: (input.shipmentTemplate ?? "").trim() || String(input.cargoCompanyId),
            stockCode: input.barcode.slice(0, 255),
            catalogId: null,
            barcode: input.barcode || null,
            quantity: Math.min(input.quantity, 999_999),
            images: input.images.map((url, i) => ({ url, order: i })),
            attributes: input.attributes.map((a) => ({ id: a.attributeId, valueId: a.attributeValueId ?? null, customValue: a.customAttributeValue ?? null })),
            salePrice: money2(input.salePrice),
            listPrice: money2(Math.max(input.listPrice, input.salePrice)), // listPrice >= salePrice zorunlu
            vatRate: n11Vat(input.vatRate),
          }],
        },
      };
      const res = await n11Request(c, "/ms/product/tasks/product-create", { method: "POST", body: JSON.stringify(body) });
      if (!res.ok) return { ok: false, error: await n11Error(res) };
      const j = (await res.json()) as { id?: number | string; status?: string; reasons?: string[] };
      if (String(j.status ?? "").toUpperCase() === "REJECT") return { ok: false, error: (j.reasons ?? []).join(" | ") || "n11 isteği reddetti (REJECT)." };
      return { ok: true, batchId: j.id != null ? String(j.id) : undefined };
    } catch (e) { return { ok: false, error: (e as Error).message }; }
  },

  async updatePriceStock(c, items) {
    try {
      // UpdateProductPriceAndStock — POST /ms/product/tasks/price-stock-update. Kurallar:
      // fiyat güncellemesinde listPrice+salePrice BİRLİKTE gönderilir, nokta ayraçlı 2 hane, listPrice >= salePrice.
      const body = {
        payload: {
          integrator: N11_INTEGRATOR,
          skus: items.map((i) => {
            const sale = i.salePrice !== undefined ? money2(i.salePrice) : undefined;
            const list = i.listPrice !== undefined ? money2(i.listPrice) : sale; // yalnız salePrice geldiyse listPrice'ı eşitle
            return {
              stockCode: i.barcode, // n11 kimliği stockCode; publish stockCode=barkod gönderdiği için birebir eşleşir
              ...(i.quantity !== undefined ? { quantity: i.quantity } : {}),
              ...(sale !== undefined ? { salePrice: sale, listPrice: Math.max(list ?? sale, sale), currencyType: "TL" } : {}),
            };
          }),
        },
      };
      const res = await n11Request(c, "/ms/product/tasks/price-stock-update", { method: "POST", body: JSON.stringify(body) });
      if (!res.ok) return { ok: false, error: await n11Error(res) };
      const j = (await res.json()) as { id?: number | string; status?: string; reasons?: string[] };
      if (String(j.status ?? "").toUpperCase() === "REJECT") return { ok: false, error: (j.reasons ?? []).join(" | ") || "n11 isteği reddetti (REJECT)." };
      return { ok: true, batchId: j.id != null ? String(j.id) : undefined };
    } catch (e) { return { ok: false, error: (e as Error).message }; }
  },

  async getBatchStatus(c, batchId): Promise<MpBatchResult> {
    // TaskDetails — POST /ms/product/task-details/page-query {taskId, pageable}. Task statüsü:
    // PROCESSED = bitti, IN_QUEUE = işleniyor, REJECT = işlenmedi. Sku bazlı sonuç: SUCCESS | FAIL (reasons).
    const body = { taskId: Number(batchId), pageable: { page: 0, size: 1000 } };
    const res = await n11Request(c, "/ms/product/task-details/page-query", { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) throw new Error(await n11Error(res));
    const j = (await res.json()) as any;
    const status = String(j?.status ?? "").toUpperCase();
    const content = (j?.skus?.content ?? []) as any[];
    if (status === "IN_QUEUE" || status === "PROCESSING") return { status: "pending", total: content.length || 1, failed: 0, errors: [] };
    const failedItems = content.filter((s) => String(s.status ?? "").toUpperCase() !== "SUCCESS");
    const errors = failedItems.flatMap((s) => {
      const rs = [...(s.reasons ?? []), ...((s.sku?.reasons ?? []) as string[])].map(String);
      return rs.length ? [`${s.itemCode ?? "?"}: ${rs.join(" | ")}`] : [];
    }).slice(0, 10);
    if (status === "REJECT") return { status: "failed", total: content.length || 1, failed: failedItems.length || 1, errors: errors.length ? errors : ["Task reddedildi (REJECT)."] };
    return { status: "done", total: Number(j?.skus?.totalElements ?? content.length ?? 1), failed: failedItems.length, errors };
  },
};
