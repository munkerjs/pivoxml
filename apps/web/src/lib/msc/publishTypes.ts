// Yayın ayarı tipleri — RUNTIME bağımlılığı YOK (worker-güvenli; publishOne.ts relative import ile kullanır).
// publishActions.ts bunları re-export eder ki mevcut tüketiciler (PublishModal, PublishPanel, msc/actions,
// planActions, SmartPublishPlan, hepsiburadaActions) değişmeden kalsın.

export interface PublishAttribute { id: number; name: string; options: string[]; visible: boolean }

export interface PublishSettings {
  taxClass: string; brandId: number | null; brandName: string | null;
  categoryId: number | null; categoryName: string | null; manualStock?: number; expectedManualStock?: number; featured: boolean;
  /** Manuel stok değişikliğini Değişiklik Geçmişi'ne yazarken kullanıcı (sunucu eylemi doldurur). */
  actorUserId?: string | null;
  saleEnabled: boolean; salePercent: string; saleFrom: string; saleTo: string;
  // Basit ürün nitelikleri (global nitelik + seçili terimler). Boş/undefined = dokunma.
  attributes?: PublishAttribute[] | null;
  // SmartStore
  externalSku?: string | null; quantityUnitId?: number | null; taxCategoryId?: number | null;
  // Bu sitede güncellenecek alanlar (null = hepsi). Güncellemede/senkronda geçerli.
  updateFields?: string[] | null;
  /** Tek seferlik ürün güncellemesinde updateFields geçici kullanılır; yayın ayarına kaydedilmez. */
  transientUpdateFields?: boolean;
}
