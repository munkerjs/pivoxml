# Sipariş Havuzu (Orders Pool) — Tasarım (Faz 1)

**Amaç:** Bugün hiç saklanmayan siparişleri (WooCommerce + Trendyol/HB/N11) periyodik olarak
tek bir DB havuzuna senkronlayıp; birleşik, sunucu-sayfalı, filtrelenebilir, kâr/ciro
raporlu bir "Siparişler" ekranından yönetmek. SmartStore hariç. "Dükkan siparişleri"
(supplierOrders) kaynağı şimdilik ertelendi.

## Mevcut durum (keşif)
- **Sipariş saklanmıyor.** `channels/orders/AllOrders.tsx` her açılışta Woo + pazaryeri
  API'lerinden canlı çekip tarayıcıda birleştiriyor. Kalıcı tek kayıt: `supplierOrders`
  (Dükkâna Gönder snapshot'ı).
- Pazaryerleri de `channels` tablosunda (type = trendyol/hepsiburada/n11).
- Worker-güvenli yapı taşları hazır: `getChannelCredentials` (@velocity/db), `wooRequest`
  (`src/lib/woo/client.ts`), `getMarketplaceAdapter` (`src/lib/marketplace/registry.ts`).
- Sipariş şekilleri: `WooOrder {id,number,status,total,currency,customer,email,origin,date,items[{productId,sku,qty,total}]}`,
  `MpOrder {id,orderNumber,status,orderDate,customer,totalPrice,currency,cargoTrackingNumber,cargoProvider,lines[{productName,barcode,quantity,price}]}`.
- Maliyet: `fetchPoolCosts(skus)`, `fetchMscCostBasis(channelId,productIds,skus)` — havuz +
  MSC maliyet tabanı. Kâr canlı hesaplanıyor.

## Faz 1 kapsamı (bu spec)
Havuzun kendisi: şema + senkron + worker cron + DB-tabanlı birleşik liste/detay + finans
özetleri. "Dükkâna Gönder" korunur. Sipariş **yönetimi** (durum geri-yazma, kargo, fatura,
toplu) **Faz 2**.

## Şema (yeni migration 0112)
`orderSource` enum: `woocommerce | smartstore | trendyol | hepsiburada | n11 | shop`
(forward-compat; Faz 1 senkronu yalnız woo+3 pazaryeri).
`orderStatus` enum (normalize): `pending | processing | shipped | delivered | cancelled | returned | refunded`.

**orders**
- id, tenantId → tenants(cascade)
- source (orderSource), channelId (uuid, null olabilir), externalOrderNo (text)
- orderNumber (text — kullanıcıya gösterilen no), orderDate (timestamptz)
- status (text — ham sağlayıcı durumu), normalizedStatus (orderStatus)
- customerName, customerEmail, customerPhone (text)
- currency (text, default TRY), totalAmount (numeric)
- costTotal (numeric), profitTotal (numeric) — senkron anında hesaplanıp donar
- shippingAddress (text), cargoProvider (text), cargoTrackingNumber (text)
- note (text), raw (jsonb — sağlayıcı ham gövdesi), readOnly (boolean, default false)
- syncedAt (timestamptz), createdAt, updatedAt
- **uniq**: (tenantId, source, channelId, externalOrderNo) — dedup/upsert anahtarı
- index: (tenantId, orderDate desc), (tenantId, normalizedStatus), (tenantId, source)

**order_items**
- id, tenantId, orderId → orders(cascade)
- productName, sku, barcode (text), quantity (int), unitPrice (numeric)
- mscId (uuid null), unitCost (numeric null), lineProfit (numeric null)
- index: (orderId)

RLS: her iki tabloya `tenant_isolation` policy (app.current_tenant_id, NULLIF deseni).

## Katmanlar
1. **normalize.ts (saf, test edilebilir):** `normalizeStatus(source, raw)`,
   `wooToOrder(channel, WooOrder)`, `mpToOrder(channel, MpOrder)` → `{order, items}`.
   `DEAD_STATUSES` (ciro dışı: cancelled/returned/refunded) → `isRevenueStatus`.
2. **@velocity/db `orders.ts`:** `upsertOrders(tenantId, rows)` (uniq anahtarla bulk upsert,
   kalemleri değiştir), `listOrdersPage(tenantId, q, filters)`, `getOrderWithItems`,
   `orderAggregates(tenantId, filters)` (adet/ciro/maliyet/kâr, dead hariç),
   `orderCostBasis(tenantId, channelId, {wooProductIds, skus, barcodes})` (maliyet çözümü,
   actions'tan taşınır).
3. **sync.ts (worker-güvenli):** `syncChannelOrders(tenantId, channel, {days})` — Woo
   `/orders` (wooRequest) / pazaryeri (adapter.fetchOrders) çek → normalize → maliyet/kâr →
   upsert. `syncTenantOrders(tenantId, {days})` — aktif, SmartStore-olmayan kanalları gez.
4. **Server actions + worker:** `syncOrdersNowAction`, `listOrdersAction`, `getOrderAction`,
   `orderStatsAction`; worker'a `order-sync` cron (tüm tenantlar, ~30 dk; son çalışma damgası).
5. **UI:** `AllOrders.tsx` DB-tabanlı DataGrid'e geçer (fetcher → listOrdersAction), filtreler
   (kanal/kaynak/durum/tarih/müşteri/tutar), ciro-kâr özet kartları, tekil detay (okuma),
   "Şimdi Senkronla" butonu, "Dükkâna Gönder" korunur.

## Kenar durumlar / kararlar
- **Upsert:** siparişler dış sistemde değişir (durum/kargo) → her senkron uniq anahtarla
  günceller; kalemler silinip yeniden yazılır.
- **Maliyet donması:** kâr senkron anındaki maliyetle hesaplanıp saklanır (tarihsel doğruluk).
- **SmartStore:** senkron dışı (aktif kanal listesinden `type='smartstore'` elenir). Enum'da
  ileride açılabilmesi için değer var.
- **readOnly:** pazaryeri satırları Faz 1'de readOnly=true (yönetim Faz 2). Woo readOnly=false.
- **Pencere:** senkron son N gün (varsayılan 30, maks 90) — API sınırlarına uyum; upsert
  sayesinde tekrar çekmek güvenli.

## Faz 2 (sonraki, bu spec dışı)
Havuzdan durum geri-yazma (Woo /orders/batch + pazaryeri yeni adaptör metotları), kargo/takip,
fatura, toplu işlemler. "Dükkan siparişleri" (supplierOrders) kaynağının havuza dahil edilmesi.
