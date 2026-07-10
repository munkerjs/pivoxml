# Tedarikçi/Dükkân Portalı — Faz 2 Tasarım (Sipariş Akışı, manuel tetik)

**Tarih:** 2026-07-10
**Durum:** Onaylandı → writing-plans

## Amaç

Faz 1'de dükkânlar ürün giriyor. Faz 2, bir kanaldan (site/pazaryeri) gelen siparişi
**manuel tetikle** ilgili dükkâna iletir; dükkân panelinden onay/red verir, dropship
modda kargo takip no girer. Tenant durumu takip eder.

## Kısıt (mimari gerçek)

Site/pazaryeri siparişleri Velocity'de **saklanmıyor** — sipariş ekranı (AllOrders)
`fetchMpOrders`/`fetchSiteOrders` ile canlı çekiyor. Bu yüzden Faz 2 MVP **manuel
tetik** + **anlık görüntü (snapshot)** modeliyle çalışır. Otomatik sipariş yakalama
poller'ı Faz 2b/3'e bırakılır.

## Onaylanan Kararlar

- Yeni `supplier_orders` tablosu tetik anındaki sipariş kaleminin snapshot'ını saklar.
- Tetik: AllOrders'ta satır aksiyonu **"Dükkâna Gönder"** → sipariş kalemleri + eşleşen
  dükkân önerisi → seç → `supplier_orders` (`awaiting`) + dükkâna bildirim.
- Dükkân paneli Siparişler: **Onayla/Reddet**; dropship'te onay sonrası **kargo takip no** → `shipped`.
- Tenant: dükkân siparişleri durum takibi (yeni liste). Red → elle başka dükkâna yeniden gönder.

## Veri Modeli

### `supplier_orders` (yeni, migration 0092)
```
id uuid pk
tenantId uuid not null                 -- RLS
supplierId uuid not null                -- hedef dükkân (suppliers.id)
channelId uuid null                     -- kaynak kanal (channels.id) — bilgi amaçlı
externalOrderNo text not null           -- kanal sipariş no (snapshot)
customerName text null
productName text not null               -- snapshot
barcode text null
sku text null
quantity integer not null default 1
unitPrice numeric null
mscId uuid null                         -- eşleşen satış kartı (varsa)
fulfillmentMode text not null default 'pickup'  -- snapshot (dükkân modundan)
status text not null default 'awaiting' -- awaiting|approved|shipped|rejected|cancelled
trackingNumber text null
cargoProvider text null
note text null
createdAt, updatedAt
indexler: (tenantId, supplierId, status), (tenantId, status)
```
RLS: tenant izolasyonu (mevcut desen).

## Bileşenler

### DB modülü `supplier-orders.ts`
- `findShopsForBarcode(tenantId, barcode)`: `supplier_products` (status=linked) + `supplier_portal`
  join → barkodu taşıyan dükkânlar `{ supplierId, shopName, fulfillmentMode }[]`.
- `createSupplierOrder(tenantId, input)`: snapshot'tan `supplier_orders` (awaiting) ekler; döner id.
- `listShopOrders(tenantId, supplierId, page, size, status?)`: dükkân paneli için.
- `listSupplierOrdersForTenant(tenantId, page, size, filter?)`: tenant görünümü (+shopName).
- `approveShopOrder / rejectShopOrder / shipShopOrder(trackingNumber, cargoProvider)`:
  status geçişleri (supplier-scope guard: dükkân yalnız kendi siparişi).
- `cancelSupplierOrder(tenantId, id)`: tenant iptal.

### Bildirim
`createNotification(tenantId, { userId: <dükkân user>, title, body, level:"info", link:"/portal/orders" })`.
Dükkân user'ı `memberships`ten (supplierId+role supplier) çözülür — yeni helper
`getSupplierUserId(tenantId, supplierId)`.

### Portal (dükkân) — `portal/orders`
Faz 1 iskeleti gerçek listeye döner: bekleyen/tüm siparişler, Onayla/Reddet, dropship'te
kargo takip no modalı. Server action'lar `currentSupplier()` ile scope'lu.

### Tetik — AllOrders (`channels/orders/AllOrders.tsx`)
Satıra **"Dükkâna Gönder"** aksiyonu → `SendToShopModal` (yeni): siparişin kalemlerini
listeler, her kalem için `findShopsForBarcode` ile eşleşen dükkânları gösterir; kullanıcı
kalem+dükkân seçer → `createSupplierOrder`. AllOrders'a dokunuş minimum (buton + modal).

### Tenant görünümü — `suppliers/shop-orders`
Dükkânlara gönderilen siparişlerin durum listesi (dükkân, ürün, adet, durum, kargo). Red
olanlar görünür; "Yeniden Gönder" ile başka dükkâna elle iletilir. Nav'a eklenir.

## Durum Akışı

`awaiting` → (dükkân) `approved` → (dropship: kargo no) `shipped` | (dükkân) `rejected`
| (tenant) `cancelled`. pickup'ta `approved` = hazır (kargo yok).

## Hata Yönetimi

- supplierId/işlem daima session'dan (dükkân) veya tenant-scope (RLS).
- Tetik anında dükkân yoksa/pasifse uyarı.
- Bildirim başarısızsa sipariş yine oluşur (best-effort, catch).

## Test

DB round-trip smoke: findShopsForBarcode; createSupplierOrder→awaiting; approve/ship/reject
geçişleri; dükkân-scope izolasyon (A, B'nin siparişini göremez). Baseline: web tsc 24, db 7.

## Kapsam Dışı (Faz 2b/3)

Otomatik sipariş yakalama (poller/webhook + persistence), otomatik yönlendirme, pazaryeri
iptal/kargo API'leri, bildirim e-postası, hakediş/ödeme.
