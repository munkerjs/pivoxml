// Pazaryeri adaptör sözleşmesi — Trendyol ilk sağlayıcı; Hepsiburada/Amazon/N11 ileride
// yalnız yeni bir adaptör dosyası + registry kaydı + channel_type enum değeriyle eklenir.
// DİKKAT: worker tsx "@/" alias'ını çözmez → bu katman İÇİNDE yalnız relative import kullan.
import type { ChannelCredentials, ChannelType } from "@velocity/db";

export interface MpCategory { id: number; name: string; path: string; leaf: boolean }
export interface MpAttributeValue { id: number; name: string }
export interface MpAttribute {
  id: number; name: string; required: boolean; allowCustom: boolean; varianter: boolean;
  values: MpAttributeValue[];
}
export interface MpBrand { id: number; name: string }

export interface MpProduct {
  id: number;                       // sağlayıcı içerik id'si (yoksa 0)
  barcode: string; title: string; stockCode: string | null;
  quantity: number; salePrice: number | null; listPrice: number | null;
  vatRate: number | null;           // KDV-hariç net fiyat hesabı için (Trendyol fiyatları KDV dahil)
  approved: boolean; onSale: boolean; imageUrl: string | null; productUrl: string | null;
  statusLabel?: string | null;      // sağlayıcı durum etiketi (İncelenecek/Eşleşen/Satışa Hazır…) — varsa gösterilir
}

export interface MpOrderLine { externalStockCode?: string | null; productName: string; barcode: string | null; quantity: number; price: number }
export interface MpOrder {
  id: string; orderNumber: string; status: string; orderDate: Date | null;
  customer: string; totalPrice: number; currency: string;
  cargoTrackingNumber: string | null; cargoProvider: string | null;
  /** Kargoya teslim son tarihi (ISO; Trendyol agreedDeliveryDate). Raw'da saklanır → kargo gecikme uyarısı. */
  shipBy?: string | null;
  lines: MpOrderLine[];
}

/** Pazaryerine ürün açma girdisi (Trendyol v2/products şemasına yakın; ortak model). */
export interface MpPublishInput {
  barcode: string; title: string; productMainId: string;
  brandId: number; categoryId: number;
  quantity: number; stockCode: string; dimensionalWeight: number;
  description: string; listPrice: number; salePrice: number; vatRate: number;
  cargoCompanyId: number; images: string[];
  /** n11: satıcı panelindeki teslimat şablonu ADI (kargo firma id'si yerine). Diğer sağlayıcılar yok sayar. */
  shipmentTemplate?: string;
  attributes: { attributeId: number; attributeValueId?: number; customAttributeValue?: string }[];
}

export interface MpBatchResult { status: "pending" | "done" | "failed"; total: number; failed: number; errors: string[] }

export interface MpOrdersQuery { startDate?: Date; endDate?: Date; status?: string; page?: number; size?: number }

/** Tüm pazaryeri işlemlerinin tek sözleşmesi. Oturumsuz — ChannelCredentials alır (worker'dan da çağrılabilir). */
export interface MarketplaceAdapter {
  key: ChannelType;
  label: string;
  /** Ürün açarken seçilecek kargo firmaları (sağlayıcıya özgü id'ler). */
  cargoCompanies: { id: number; name: string }[];
  /** Sipariş durumu → TR etiket + renk tonu. */
  orderStatusLabel(status: string): { label: string; tone: "default" | "success" | "warning" | "destructive" };
  testConnection(c: ChannelCredentials): Promise<{ ok: boolean; error?: string }>;
  searchCategories(c: ChannelCredentials, q: string): Promise<MpCategory[]>;
  /** Tüm yaprak kategoriler (komisyon tablosunu doldurmak için). Opsiyonel — yoksa searchCategories("") kullanılır. */
  listAllCategories?(c: ChannelCredentials): Promise<MpCategory[]>;
  fetchCategoryAttributes(c: ChannelCredentials, categoryId: number): Promise<MpAttribute[]>;
  searchBrands(c: ChannelCredentials, q: string): Promise<MpBrand[]>;
  fetchProducts(c: ChannelCredentials, page: number, size: number, q?: string): Promise<{ items: MpProduct[]; total: number }>;
  fetchOrders(c: ChannelCredentials, params: MpOrdersQuery): Promise<{ items: MpOrder[]; total: number }>;
  publishProduct(c: ChannelCredentials, input: MpPublishInput): Promise<{ ok: boolean; batchId?: string; error?: string }>;
  /** Alanlar opsiyonel: yalnız gönderilen alan güncellenir (fiyat kapalıysa salePrice gönderme vb.). */
  updatePriceStock(c: ChannelCredentials, items: { barcode: string; quantity?: number; salePrice?: number; listPrice?: number }[]): Promise<{ ok: boolean; batchId?: string; error?: string }>;
  /** opts.barcode: toplu gönderimde (bir batch'te çok ürün) yalnız bu barkodun sonucuna bakılır. */
  getBatchStatus(c: ChannelCredentials, batchId: string, opts?: { barcode?: string }): Promise<MpBatchResult>;
  /** Sipariş paketinin durumunu satıcı olarak günceller (ör. Created→Picking→Invoiced).
   *  OPSİYONEL — desteklemeyen sağlayıcıda tanımsız. CANLI sipariş durumunu değiştirir (geri alınamaz). */
  updateOrderStatus?(c: ChannelCredentials, input: { packageId: string; status: string }): Promise<{ ok: boolean; error?: string }>;
  /** Satıcının API ile ayarlayabileceği hedef durumlar (UI seçeneği). updateOrderStatus varsa dolu olmalı. */
  settableOrderStatuses?: { value: string; label: string }[];
}
