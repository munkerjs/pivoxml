# Tedarikçi/Dükkân Portalı — Tasarım (Faz 1 MVP)

**Tarih:** 2026-07-10
**Durum:** Onaylandı (brainstorming) → writing-plans'e geçilecek

## Amaç

Lokal dükkânların (kırtasiye, yapı market, hırdavat) atıl stoklarını, kendilerine
verilen **aşırı basit bir panelden** girmelerini sağlamak; bu ürünleri Velocity'nin
mevcut tedarik → ürün havuzu (MSC) → çoklu kanal (site/pazaryeri) → sipariş → satın
alma zincirine **yeni bir tedarik kaynağı** olarak katmak. Dükkân, bir XML tedarikçisi
gibi davranır ama ürünlerini manuel girer.

Bu belge **Faz 1 (MVP)** kapsamıdır: portal temeli + ürün girişi + eşleştirme.
Sipariş akışı **Faz 2**, ince ayar (karne/hakediş/analitik) **Faz 3**'tür.

## Onaylanan Kararlar

| Konu | Karar |
|---|---|
| Erişim | Dükkâna **kendi login'i**; yeni `supplier` rolü, bir `supplierId`'ye bağlı; yalnız kendi verisi |
| Panel mimarisi | **Aynı Next app**'te `(supplier-portal)/portal` route grubu + rol-gate middleware |
| Portal girişi | v1 **path-tabanlı** `pivoxml.com/portal`; subdomain (`dukkan.pivoxml.com`) sonraya opsiyon |
| Üyelik | **Paket-bazlı** aktivasyon: `MODULES`'a `supplier_portal` özelliği |
| Limitler | (1) Paket limiti `maxSupplierShops` = kaç dükkân; (2) dükkân başına **ürün limiti** (500/1000…) tenant girer |
| Dükkân oluşturma | Tenant panelden oluşturur; **kullanıcı adı/parolayı biz üretiriz**; erişim linki + kimlik çıktısı |
| Teslim modu | Dükkân türüne göre `pickup` / `dropship` (akış Faz 2) |
| Stok/oversell | Güvenlik payı (tampon) + sipariş onayı (Faz 2) |
| Red durumu | Uyarı/görev + varsa başka dükkâna yönlendir; otomatik iptal yok (Faz 2) |
| Ürün girişi | **Hibrit**: barkod eşleşirse otomatik MSC kaynağı olur; yeni/eşleşmeyen → inceleme kuyruğu |
| Panel ekranları | 2 ekran: **Ürünler** (ekle/düzenle/listele/görüntüle) + **Siparişler** (Faz 1'de iskelet) |

## Mimari

Portal, mevcut apps/web içinde ayrı bir route grubu (`(supplier-portal)`) olarak yaşar.
Auth, DB, RLS, bileşenler yeniden kullanılır. `supplier` rollü kullanıcı yalnızca
`/portal/**` görebilir; ana panel kullanıcıları `/portal`'a giremez. Veri izolasyonu iki
katmanlıdır: **RLS** tenant'ı ayırır (mevcut), **uygulama katmanı** session'daki
`supplierId` ile dükkânı ayırır.

Dükkân = mevcut `suppliers` kaydı + 1:1 `supplier_portal` profil. Dükkânın girdiği her
ürün bir `supplier_products` (ham intake) satırıdır; barkod eşleşince mevcut
`msc_sources` makinesine bağlanır ve fiyat/stok mevcut aktif-kaynak çözücü + marj
motoruyla hesaplanır. Yeni/eşleşmeyen ürün tenant onayına düşer.

## Veri Modeli

### `memberships` (mevcut, değişiklik)
- `supplierId uuid null` eklenir. `supplier` rollü kullanıcıda dolu; diğerlerinde null.

### `supplier_portal` (yeni, 1:1 suppliers)
```
id uuid pk
tenantId uuid not null            -- RLS
supplierId uuid not null unique    -- suppliers.id
enabled boolean not null default true
productLimit integer not null default 500     -- dükkân başına ürün limiti
fulfillmentMode text not null default 'pickup' -- 'pickup' | 'dropship' (Faz 2 kullanır)
safetyBuffer integer not null default 0        -- oversell tamponu (Faz 2 kullanır)
status text not null default 'active'          -- 'active' | 'suspended'
createdAt, updatedAt
```

### `supplier_products` (yeni, ham intake)
```
id uuid pk
tenantId uuid not null            -- RLS
supplierId uuid not null           -- suppliers.id (dükkân)
name text not null
barcode text null
brand text null
category text null
price numeric null                 -- dükkân fiyatı = tenant'ın maliyeti
stock integer not null default 0
images jsonb (text[]) default []
status text not null default 'pending'  -- 'pending' | 'linked' | 'rejected'
mscId uuid null                    -- eşleşince/onaylanınca master_stock_cards.id
createdAt, updatedAt
uniqueIndex (tenantId, supplierId, barcode)  -- aynı dükkânda barkod tekilliği (upsert)
```

Her iki yeni tabloya **RLS policy** (tenant izolasyonu, `velocity_app` rolü) eklenir —
mevcut migration desenine uygun.

### Katalog (mevcut `packages/db/src/catalog.ts`)
- `MODULES` += `{ key: "supplier_portal", label: "Tedarikçi Portalı", group: "feed" }`
- `LIMITS` += `{ key: "maxSupplierShops", label: "Maks. Dükkân (Portal)" }`

## Kimlik & Erişim

- `packages/auth` `Role` tipine `"supplier"` eklenir; RBAC'te tek yetki: `portal:products`
  (yeni `Permission`). Diğer modül yetkileri yok.
- Session (`authenticate` + Auth.js callbacks) `role` ile birlikte `supplierId` taşır.
- **Middleware:** `supplier` rolü sadece `/portal/**`; başka yola giderse `/portal`'a
  redirect. `supplier` olmayan roller `/portal`'a giremez (dashboard'a redirect).
- **Login redirect:** rol `supplier` → `/portal`, değilse mevcut hedef.
- Path-tabanlı; subdomain host-rewrite v1'de yok (env switch ile sonra).

## Akış: Ürün Girişi (Hibrit Eşleştirme)

Dükkân panelden ürün kaydeder → server action (supplier-scoped):
1. `(tenantId, supplierId, barcode)` upsert → mevcut satırı günceller ya da yeni ekler.
   Limit kontrolü: mevcut ürün sayısı ≥ `productLimit` ise **yeni eklemeyi reddet**.
2. Barkod varsa `findMscBySkuOrBarcode(tenantId, null, barcode)` ile eşleşme ara.
   - **Eşleşti** → o MSC'ye `msc_sources` kaydı aç/güncelle (bu supplier + price + stock),
     `supplier_products.status='linked'`, `mscId` set. Ürün anında tedarik kaynağı olur.
   - **Eşleşmedi** → `status='pending'`. Tenant inceleme kuyruğunda görür.
3. Tenant onayı (`pending` için): `createMasterStockCard` ile yeni MSC + `msc_sources`
   bağla → `status='linked'`. Ya da `reject` → `status='rejected'`.

v1 eşleştirme **kesin barkod**. Trigram/isim benzerliği mevcut altyapıda var, sonra açılabilir.

## Bileşenler

### DB modülleri (packages/db/src)
- `supplier-portal.ts`: `createShop` (suppliers + supplier_portal + users + memberships),
  `listShops`, `getShop`, `updateShop`, `resetShopPassword`, `setShopStatus`, `countShops`.
- `supplier-products.ts`: `upsertSupplierProduct` (limit + eşleştirme + link/pending),
  `listSupplierProducts` (supplier-scoped, sayfalı), `getSupplierProduct`,
  `updateSupplierProduct`, `countSupplierProducts`, `listReviewQueue` (tenant, pending),
  `approveSupplierProduct` (MSC oluştur+bağla), `rejectSupplierProduct`.

### Portal UI (`apps/web/src/app/(supplier-portal)/portal`)
- `layout.tsx`: minimal (üst bar: Ürünler | Siparişler, çıkış). Admin sidebar yok.
- `page.tsx`: `/portal/products`'a redirect.
- `products/`: liste (DataGrid) + Yeni/Düzenle/Görüntüle modal + limit sayacı.
- `orders/`: Faz 1 iskelet ("henüz sipariş yok").
- `actions.ts`: portal server action'ları — session `supplierId` ile scope; asla
  gövdeden supplierId kabul etmez.

### Tenant UI (mevcut Tedarikçiler alanı içinde)
- **Dükkânlar**: liste + "Yeni Dükkân" sihirbazı (ad/iletişim → limit/mod/tampon →
  kullanıcı adı/parola üret → erişim linki + kimlik çıktısı) + dükkân detay/ayar
  (limit, mod, tampon, askıya al, parola sıfırla). `maxSupplierShops` dolunca kilit.
- **İnceleme Kuyruğu**: `pending` ürünler → Onayla / Reddet.
- Tüm nav girişleri `supplier_portal` feature'ına gate'li.

## Veri Akışı / Entegrasyon

`supplier_products` → (barkod eşleşme) → `msc_sources` / `master_stock_cards` → mevcut
yayın hattı (değişmez). Fiyat aktif-kaynak çözücü + marj motoru; stok mevcut stok
stratejisi. Faz 1'de sipariş akışı yok (Faz 2).

## Hata Yönetimi

- Aynı dükkân + aynı barkod tekrar → yeni satır değil upsert (mükerrer yok).
- Ürün limiti dolu → yeni ekleme reddedilir, panelde net mesaj + sayaç.
- `supplierId`'siz supplier kullanıcı → portal erişimi engellenir.
- Portal action'ları supplierId'yi **daima session'dan** alır (IDOR koruması).
- Parola tek sefer gösterilir; DB'de yalnız hash.
- Görsel yükleme mevcut uploads volume'unu kullanır.

## Test

- **Birim:** eşleştirme (barkod hit → linked; miss → pending); limit aşımı reddi;
  supplier-scope guard (dükkân A, dükkân B'nin/başka tenant'ın ürününü göremez).
- **Entegrasyon (testcontainers):** RLS round-trip — supplier A ≠ supplier B izolasyonu;
  `createShop` → login → ürün ekle → eşleşme → MSC kaynak zinciri.
- **Middleware:** supplier rolü /portal dışına çıkamaz; diğer roller /portal'a giremez.

## Kapsam Dışı (Faz 2+)

Sipariş akışı (bildirim/onay/red/teslim modu/tampon/yönlendirme), subdomain girişi,
dükkân karnesi, hakediş/ödeme mutabakatı, trigram/isim eşleştirme önerileri, gelişmiş
dükkân Ayarlar sayfası.
