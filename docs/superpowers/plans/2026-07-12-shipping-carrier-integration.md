# Kargo/Sevkiyat Entegrasyonu — Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (önerilen) veya superpowers:executing-plans. Adımlar checkbox (`- [ ]`) ile izlenir.

**Goal:** Kendi kanal siparişlerini panelden kargo firmasına iletip barkod/etiket + takip no üretmek; etiketi yazdırmak. Manuel mod bağımlılıksız çalışır; MNG/Aras/Yurtiçi/Hepsijet adaptörleri creds ile kesinleşir.

**Architecture:** Araçlar>Kargolar'a firma-bazlı şifreli entegrasyon config; `lib/shipping-carriers/` adaptör registry (pazaryeri deseninin aynısı); sipariş havuzunda "Barkod Oluştur"; etiket = manuel için saf-JS Code128+SVG HTML, firmalar için dönen PDF/ZPL servisi. Kredensiyaller AES-256-GCM (mevcut `encryptSecret/decryptSecret`).

**Tech Stack:** Next.js 16 App Router, Drizzle+Postgres+RLS, tsx worker yok (server action bağlamı), bağımlılık EKLENMEZ (network kapalı).

**tsc baseline (aşılmamalı):** db 7, web 23. Migration sırası: **0117**.

---

## Dosya yapısı
- Yeni: `packages/db/src/schema/order-shipments.ts` — order_shipments tablosu.
- Değişir: `packages/db/src/schema/shipping.ts` — shippingCarriers'a entegrasyon kolonları.
- Yeni: `packages/db/migrations/0117_shipping_integration.sql` + journal.
- Yeni: `packages/db/src/shipping-integration.ts` — carrier config CRUD (şifreli creds) + shipment CRUD.
- Değişir: `packages/db/src/index.ts`, `packages/db/src/schema/index.ts` — export.
- Yeni: `apps/web/src/lib/shipping-carriers/{types,registry,code128,manual,mng,aras,yurtici,hepsijet}.ts`.
- Yeni: `apps/web/src/lib/shipping-carriers/ship.ts` — createShipment orkestrasyonu (sipariş→adaptör→kayıt).
- Değişir: `apps/web/src/app/(with-layout)/tools/shipping/{actions.ts,ShippingManager.tsx}` — entegrasyon config UI.
- Değişir: `apps/web/src/app/(with-layout)/channels/orders/{orderPoolActions.ts,AllOrders.tsx}` — Barkod Oluştur + Etiket Yazdır.
- Yeni: `apps/web/src/app/(with-layout)/channels/orders/label/[shipmentId]/route.ts` — etiket servis (HTML/SVG veya PDF/ZPL).

---

### Task 1: DB — shippingCarriers entegrasyon kolonları + order_shipments tablosu + migration

**Files:**
- Modify: `packages/db/src/schema/shipping.ts`
- Create: `packages/db/src/schema/order-shipments.ts`
- Create: `packages/db/migrations/0117_shipping_integration.sql`
- Modify: `packages/db/migrations/meta/_journal.json`, `packages/db/src/schema/index.ts`

- [ ] **Step 1: shippingCarriers'a kolon ekle** (`schema/shipping.ts`, shippingCarriers pgTable içine):
```ts
providerType: text("provider_type").notNull().default("manual"), // manual|mng|aras|yurtici|hepsijet
credentialsEnc: text("credentials_enc"),   // encryptSecret(JSON.stringify(creds))
senderInfo: jsonb("sender_info").$type<Record<string, string>>().notNull().default({}),
testMode: boolean("test_mode").notNull().default(true),
shippingEnabled: boolean("shipping_enabled").notNull().default(false),
```

- [ ] **Step 2: order_shipments tablosu** (`schema/order-shipments.ts`):
```ts
import { pgTable, uuid, text, jsonb, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { orders } from "./orders";
import { shippingCarriers } from "./shipping";
export const orderShipments = pgTable("order_shipments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  carrierId: uuid("carrier_id").references(() => shippingCarriers.id, { onDelete: "set null" }),
  providerType: text("provider_type").notNull(),
  trackingNo: text("tracking_no"),
  barcode: text("barcode"),
  labelFormat: text("label_format"),      // html|pdf|zpl|png
  labelData: text("label_data"),          // base64 (pdf/zpl/png) veya null (html runtime üretir)
  status: text("status").notNull().default("created"),
  rawResponse: jsonb("raw_response"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ byOrder: index("order_shipments_order_idx").on(t.orderId) }));
```

- [ ] **Step 3: migration 0117** (idempotent, RLS mevcut desenle):
```sql
ALTER TABLE "shipping_carriers" ADD COLUMN IF NOT EXISTS "provider_type" text NOT NULL DEFAULT 'manual';
ALTER TABLE "shipping_carriers" ADD COLUMN IF NOT EXISTS "credentials_enc" text;
ALTER TABLE "shipping_carriers" ADD COLUMN IF NOT EXISTS "sender_info" jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE "shipping_carriers" ADD COLUMN IF NOT EXISTS "test_mode" boolean NOT NULL DEFAULT true;
ALTER TABLE "shipping_carriers" ADD COLUMN IF NOT EXISTS "shipping_enabled" boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS "order_shipments" ( ... yukarıdaki kolonlar ... );
CREATE INDEX IF NOT EXISTS "order_shipments_order_idx" ON "order_shipments"("order_id");
ALTER TABLE "order_shipments" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN CREATE POLICY "tenant_isolation" ON "order_shipments"
  USING (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid)
  WITH CHECK (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
```
Journal'a idx 117 tag `0117_shipping_integration` ekle; `schema/index.ts`'e `export * from "./order-shipments";`.

- [ ] **Step 4: migrate + verify.** Run: docker psql -f 0117 → `\d order_shipments` + shipping_carriers kolonları görünür. tsc db = 7.

- [ ] **Step 5: Commit** `feat(shipping): DB — carrier entegrasyon config + order_shipments (0117)`.

---

### Task 2: Saf Code128 barkod → SVG (bağımlılıksız, TDD)

**Files:** Create `apps/web/src/lib/shipping-carriers/code128.ts`, Test: geçici tsx.

- [ ] **Step 1: Testi yaz** — `code128Svg("VLC123456789")` string döner, `<svg` ile başlar, `<rect` çubukları içerir, boş girdi hata/boş döner.
- [ ] **Step 2: Implementasyon** — Code128B kodlaması (başlangıç 104, checksum mod 103, stop 106) + 107 kalıptan çubuk genişlikleri → `<rect>` dizisi → `<svg viewBox>`. (~120 satır saf JS, tabloyu göm.) İmza: `export function code128Svg(data: string, opts?: {height?:number;module?:number}): string`.
- [ ] **Step 3: Testi çalıştır** — DATABASE_URL gerekmez; `pnpm exec tsx` ile çıktı `<svg` içeriyor + bilinen bir değer için çubuk sayısı beklenen.
- [ ] **Step 4: Commit** `feat(shipping): saf Code128 → SVG barkod üretici`.

---

### Task 3: Adaptör arayüzü + registry + manuel sağlayıcı

**Files:** Create `apps/web/src/lib/shipping-carriers/{types,registry,manual}.ts`.

- [ ] **Step 1: types.ts** —
```ts
export interface ShipInput { orderNo: string; recipient: { name:string; phone?:string; address:string; city?:string; district?:string }; desi: number; weight?: number; itemCount: number; note?: string; }
export interface ShipResult { trackingNo: string; barcode: string; labelFormat: "html"|"pdf"|"zpl"|"png"; labelData: string|null; raw?: unknown; }
export interface CarrierAdapter {
  createShipment(creds: Record<string,string>, sender: Record<string,string>, input: ShipInput, testMode: boolean): Promise<ShipResult>;
  trackShipment?(creds: Record<string,string>, trackingNo: string, testMode: boolean): Promise<{ status: string; raw?: unknown }>;
  cancelShipment?(creds: Record<string,string>, trackingNo: string, testMode: boolean): Promise<{ ok: boolean }>;
}
```
- [ ] **Step 2: manual.ts** — `createShipment`: trackingNo yoksa `VLC-${orderNo}-${kısa random-yok→sayaç}` üret (Math.random yasak → orderNo + Date parametreden değil; input.orderNo + itemCount + desi'den deterministik string). `barcode = trackingNo`, `labelFormat:"html"`, `labelData:null` (HTML etiket route runtime'da code128Svg ile üretir).
- [ ] **Step 3: registry.ts** — pazaryeri deseni: `SHIPPING_ADAPTERS: Record<string, CarrierAdapter> = { manual, mng, aras, yurtici, hepsijet }`; `getCarrierAdapter(type)`; `SHIPPING_PROVIDERS` meta (key/label/available/kimlik alan etiketleri — form için).
- [ ] **Step 4: tsc web = 23. Commit** `feat(shipping): adaptör arayüzü + registry + manuel sağlayıcı`.

---

### Task 4: Gerçek firma adaptörleri (MNG, Aras, Yurtiçi, Hepsijet)

**Files:** Create `apps/web/src/lib/shipping-carriers/{mng,aras,yurtici,hepsijet}.ts`.

> DÜRÜST SINIR: Her adaptör, ilgili firmanın **dokümante istek/yanıt şekline** göre yazılır (MNG REST token+createOrder; Hepsijet REST; Aras SOAP; Yurtiçi SOAP). Kesin alan adları + endpoint, firmanın güncel entegrasyon dokümanı + creds ile **kesinleşir** ve sandbox deneme gönderisiyle doğrulanır. Bu ortamda canlı test EDİLEMEZ. Her adaptör: (a) `testMode` ile prod/stage host seçer, (b) creds alanlarını `SHIPPING_PROVIDERS` meta'sındaki etiketlerle eşler, (c) yanıttan trackingNo+barcode+label çıkarır (yoksa `labelFormat:"html"` fallback → code128Svg).

- [ ] **Step 1: mng.ts** — REST: token al (`/token` benzeri, apiKey/apiSecret) → `createOrder` (müşteri no + alıcı + desi) → barcode/referenceId. `getBarcode`/label endpoint'i varsa PDF, yoksa html fallback.
- [ ] **Step 2: hepsijet.ts** — REST: apiKey ile `createDelivery` → trackingNo + label (PDF/base64).
- [ ] **Step 3: aras.ts** — SOAP: `SetDispatch`/`SetOrder` (kullanıcı/şifre/müşteri kodu) → integrationCode/tracking. SOAP zarfı elle string (bağımlılıksız), `fetch` POST `text/xml`. Yanıt XML'den takip no regex/parse (mevcut `fast-xml-parser` kullanılabilir).
- [ ] **Step 4: yurtici.ts** — SOAP: `createShipment` (kullanıcı/şifre) → cargoKey/trackingNo.
- [ ] **Step 5: Birim testi (sandbox'sız)** — her adaptörün oluşturduğu istek gövdesi (JSON/SOAP zarfı) beklenen alanları içerir (creds enjekte, host testMode'a göre). Canlı çağrı yapılmaz (fetch mock/try-catch). tsc web = 23.
- [ ] **Step 6: Commit** `feat(shipping): MNG/Aras/Yurtiçi/Hepsijet adaptör iskeletleri (creds ile kesinleşir)`.

---

### Task 5: DB modülü — carrier config (şifreli creds) + shipment CRUD

**Files:** Create `packages/db/src/shipping-integration.ts`, Modify `packages/db/src/index.ts`.

- [ ] **Step 1:** `saveCarrierIntegration(tenantId, carrierId, { providerType, credentials, senderInfo, testMode, shippingEnabled })` — `credentials` objesini `encryptSecret(JSON.stringify(...))` ile şifreleyip `credentials_enc`'e yaz (withTenant).
- [ ] **Step 2:** `getCarrierForShipping(tenantId, carrierId)` — satırı çek, `credentials_enc` → `decryptSecret` → JSON.parse (creds düz metin YALNIZ server'da). `listShippingEnabledCarriers(tenantId)` — shippingEnabled=true olanlar (creds'siz, form/seçim için).
- [ ] **Step 3:** `createOrderShipment(tenantId, row)` / `getOrderShipment(tenantId, id)` / `listOrderShipments(tenantId, orderId)`.
- [ ] **Step 4:** index.ts export. tsc db = 7. **Commit** `feat(shipping): carrier config (şifreli creds) + shipment DB modülü`.

---

### Task 6: Orkestrasyon + server actions

**Files:** Create `apps/web/src/lib/shipping-carriers/ship.ts`, Modify `channels/orders/orderPoolActions.ts`, `tools/shipping/actions.ts`.

- [ ] **Step 1: ship.ts** — `shipOrder(tenantId, orderId, carrierId, opts)`: siparişi çek (getOrderWithItems) → alıcı/adres/desi (order_items desi topla) → `getCarrierForShipping` → `getCarrierAdapter(providerType).createShipment(...)` → `createOrderShipment` kaydet → `setOrderPoolStatus(shipped)` + `cargoProvider/cargoTrackingNumber` yaz. Hata → anlaşılır mesaj.
- [ ] **Step 2: orderPoolActions.ts** — `shipOrderAction(orderId, carrierId)`, `listShippingCarriersAction()` (shippingEnabled), `getShipmentAction(orderId)`. currentTenantId guard.
- [ ] **Step 3: tools/shipping/actions.ts** — `saveCarrierIntegrationAction(carrierId, input)` + `getCarrierIntegrationAction(carrierId)` (creds MASKELİ döner — düz secret client'a gitmez, yalnız "dolu/boş" bilgisi). requirePlatformAdmin GEREKMEZ (tenant ayarı).
- [ ] **Step 4: tsc web = 23. Commit** `feat(shipping): shipOrder orkestrasyonu + server actions`.

---

### Task 7: UI — Kargolar entegrasyon config + sipariş "Barkod Oluştur"

**Files:** Modify `tools/shipping/ShippingManager.tsx`, `channels/orders/AllOrders.tsx`.

- [ ] **Step 1: ShippingManager** — her kargo firması satırına **Entegrasyon** sekmesi/accordion: providerType select (SHIPPING_PROVIDERS), creds alanları (meta etiketlerine göre; şifre alanları password, kayıtlıysa "•••• dolu"), senderInfo (ad/adres/il/ilçe/tel), testMode switch, shippingEnabled switch. Kaydet → saveCarrierIntegrationAction. Desi tarifeleri sekmesi AYNEN kalır.
- [ ] **Step 2: AllOrders / OrderDetailModal** — durum "kargoya ver" akışında **"Barkod Oluştur"**: shippingEnabled firmalardan seç (varsayılan desi'ye en uygun) → shipOrderAction → başarı: takip no rozeti + **"Etiket Yazdır"** linki (`/channels/orders/label/{shipmentId}` yeni sekme). Zaten shipment varsa "Etiket Yazdır" göster.
- [ ] **Step 3: tsc web = 23. Commit** `feat(shipping): Kargolar entegrasyon UI + sipariş Barkod Oluştur`.

---

### Task 8: Etiket servis route (yazdırma)

**Files:** Create `apps/web/src/app/(with-layout)/channels/orders/label/[shipmentId]/route.ts`.

- [ ] **Step 1:** GET → `getOrderShipment` (tenant-scope). `labelFormat==="html"` (manuel): sipariş no + alıcı + `code128Svg(barcode)` içeren yazdırılabilir **HTML** döndür (`Content-Type: text/html`, `@media print` + `window.print()`), termal (10x10cm) + A4 uyumlu. `pdf`: base64 decode → `application/pdf`. `zpl`/`png`: uygun content-type ile indir.
- [ ] **Step 2: Doğrulama** — manuel sağlayıcıyla gerçek bir sipariş için shipOrder → route HTML'i `<svg` barkod içerir (e2e tsx veya route çağrısı). tsc web = 23.
- [ ] **Step 3: Commit** `feat(shipping): etiket yazdırma route (HTML/SVG + PDF/ZPL servisi)`.

---

### Task 9: Uçtan uca doğrulama + hafıza

- [ ] **Step 1:** Gerçek DB'de: bir kargo firmasına `providerType=manual`, shippingEnabled=true kaydet → bir sipariş üzerinde `shipOrder` → order_shipments satırı + orders.cargoProvider/trackingNumber + durum shipped; etiket route Code128 SVG üretir. (tsx e2e, sonra temizle.)
- [ ] **Step 2:** tsc db 7 / web 23 doğrula.
- [ ] **Step 3:** Nav/menü zaten Araçlar>Kargolar var (değişmez). Hafıza notu güncelle ([[shipping-desi]] → entegrasyon eklendi).
- [ ] **Step 4: Commit** `feat(shipping): uçtan uca doğrulama + hafıza`.

---

## Self-review notları
- Spec kapsamı karşılandı: Kargolar revizyonu (Task 1,5,7), adaptör çerçeve+manuel (2,3), 4 firma (4), sipariş akışı (6,7), etiket basma (2,8). Pazaryeri etiket + otomasyon aksiyonu + RMA kapsam dışı (spec ile uyumlu).
- Bağımlılık eklenmez (Code128 saf JS; PDF firmadan gelir; SOAP zarfı elle string + fast-xml-parser).
- Tip tutarlılığı: `CarrierAdapter`/`ShipResult` tüm adaptörlerde ortak; `ShipInput` ship.ts'te doldurulur.
- Kredensiyaller şifreli + client'a maskeli; RLS tüm yeni sorgularda.
