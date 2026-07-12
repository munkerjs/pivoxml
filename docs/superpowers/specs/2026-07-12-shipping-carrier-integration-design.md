# Kargo/Sevkiyat Entegrasyonu — Tasarım (Spec)

**Tarih:** 2026-07-12
**Durum:** Onaylandı (kullanıcı), spec inceleme aşamasında
**Kapsam:** Kendi kanal siparişleri (WooCommerce/site) için panelden gerçek kargo çıkışı — barkod/etiket üretimi + takip. Pazaryeri kargo etiketi (Trendyol/HB kendi verir) BU spec dışında (sonraki faz).

## Amaç
Sipariş havuzundaki bir siparişi panelden **"Kargoya Ver / Barkod Oluştur"** ile, entegrasyon bilgisi girilmiş bir kargo firmasına iletip **gönderi + takip no + etiket** oluşturmak; etiketi PDF olarak **yazdırmak**. API bilgisi olmayan firmalar için **manuel mod** (elle takip no → sistem Code128 etiket üretir).

## Mimari (Yaklaşım C — onaylandı)
Provider-bağımsız adaptör çerçevesi + **manuel** sağlayıcı (bugün çalışır) + gerçek firma adaptörleri (MNG, Aras, Yurtiçi, Hepsijet). Pazaryeri adaptör registry deseninin aynısı.

### 1. Araçlar > Kargolar revizyonu
Mevcut **desi tarifeleri + ekstralar KORUNUR** (estimateShipping değişmez). Her kargo firması satırına **Entegrasyon** bölümü eklenir:
- `providerType`: `manual` | `mng` | `aras` | `yurtici` | `hepsijet` (genişletilebilir).
- `credentials` (jsonb, **AES-256-GCM ile şifreli** — mevcut `packages/db/src/crypto.ts`): sağlayıcıya göre alanlar (ör. MNG: apiKey/apiSecret/müşteri no; Aras: kullanıcı/şifre/müşteri kodu; Yurtiçi: kullanıcı/şifre/dispatcher; Hepsijet: apiKey).
- `senderInfo`: gönderici ad/adres/il/ilçe/telefon (etiket için).
- `testMode`: bool (sandbox/canlı).
- `shippingEnabled`: bool — "Sevkiyatta kullanılabilir" (kapalıysa sadece tarife için kullanılır, barkod üretmez).

### 2. Adaptör arayüzü — `apps/web/src/lib/shipping-carriers/`
Registry + ortak arayüz (worker-güvenli değil; server action bağlamında çalışır — canlı fetch `safeFetch`'ten geçmez çünkü kargo API'leri firma sabit hostları, ama yine de scheme/host doğrulaması eklenir):
```
interface CarrierAdapter {
  createShipment(cfg, shipment): Promise<{ trackingNo: string; barcode: string; labelFormat: "pdf"|"zpl"|"png"; labelData: string /*base64*/ }>;
  trackShipment(cfg, trackingNo): Promise<{ status: string; raw?: unknown }>;
  cancelShipment(cfg, trackingNo): Promise<{ ok: boolean }>;
}
```
- **manual**: `createShipment` → verilen/otomatik takip no'dan **Code128** SVG/PDF üretir (harici kütüphane: `bwip-js` veya saf JS Code128 — kurulu değilse saf implementasyon). API çağrısı yok.
- **mng/aras/yurtici/hepsijet**: her biri kendi client'ı (MNG REST token+createOrder; Hepsijet REST; Aras SOAP; Yurtiçi SOAP). İstek/yanıt eşlemesi **her firmanın güncel entegrasyon dokümanı + creds'le kesinleşir** ve **sandbox deneme gönderisiyle** doğrulanır (bu ortamda canlı test edilemez — kod-yolu + tip doğrulaması yapılır).

### 3. Sipariş akışı (havuz)
Sipariş detayı + toplu işlem: **"Barkod Oluştur"**:
1. `shippingEnabled` firmalardan seç (varsayılan: siparişin kalemlerinin desi'sine göre en uygun tarife).
2. Adaptör `createShipment(cfg, {alıcı, adres, desi/ağırlık, kalemler, sipariş no})`.
3. Dönen `trackingNo` → `orders.cargoProvider` + `orders.cargoTrackingNumber`; etiket → yeni `order_shipments` tablosuna.
4. Sipariş durumu `shipped` olur (mevcut setWooOrdersStatus akışıyla uyumlu). Pazaryeri siparişinde durum geri-yazma tetiklenmez (bu spec kendi-kanal odaklı).
5. **"Etiket Yazdır"** → PDF yeni sekmede açılır (termal/A4). PO PDF deseni (`lib/purchasing/…`) referans.

### 4. Veri modeli (migration)
- `shipping_carriers` + kolonlar: `provider_type` text default `'manual'`, `credentials_enc` text (şifreli jsonb), `sender_info` jsonb, `test_mode` bool, `shipping_enabled` bool.
- **Yeni tablo `order_shipments`**: id, tenantId, orderId (FK), carrierId, providerType, trackingNo, barcode, labelFormat, labelData (text/base64 — büyük olabilir), status, rawResponse jsonb, createdAt. (Etiketi orders satırında tutmak yerine ayrı tablo — yeniden basım/iptal/takip geçmişi + büyük veri.) + RLS.

## Güvenlik
- Kimlik bilgileri **şifreli** (AES-256-GCM, mevcut crypto; ENCRYPTION_KEY). Client'a ASLA gitmez.
- Adaptör fetch'leri firma sabit host'larına; scheme https zorunlu.
- Etiket üretimi tenant-scope (RLS); başka tenant'ın gönderisi görünmez/basılamaz.

## Dürüst sınır / test
- `manual` sağlayıcı + tüm çerçeve/UI/etiket-basma **bu ortamda tam çalışır** (Code128 üretimi + PDF test edilir).
- Gerçek 4 firma adaptörü: kod + tip + kod-yolu doğrulanır; **canlı gönderi oluşturma sandbox creds ister** (kullanıcı doğrular). Her firmanın istek/yanıt eşlemesi güncel dokümanına göre kesinleşir.

## Kapsam dışı (sonraki fazlar)
- Pazaryeri (Trendyol/HB) etiket çekme.
- Otomasyon motoruna "sipariş X → oto barkod" aksiyonu (altyapı hazır, sonra).
- İade/RMA, toplu manifest/gün sonu.

## Doğrulama planı
- Migration uygulanır; `manual` sağlayıcıyla gerçek bir sipariş üzerinde createShipment → Code128 etiket PDF üretimi e2e doğrulanır.
- tsc: db + web baseline korunur.
- 4 firma adaptörü: birim seviyesinde istek gövdesi + yanıt ayrıştırma testi (sandbox olmadan).
