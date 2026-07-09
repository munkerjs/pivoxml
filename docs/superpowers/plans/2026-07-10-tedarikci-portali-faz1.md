# Tedarikçi/Dükkân Portalı — Faz 1 MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lokal dükkânların kendi login'li basit bir panelden ürün/stok girmesini sağlayıp, bu ürünleri barkod eşleştirmeyle Velocity ürün havuzuna (MSC) yeni tedarik kaynağı olarak katmak.

**Architecture:** Aynı Next app içinde `(supplier-portal)/portal` route grubu + `supplier` rolü + rol-gate middleware. Dükkân = mevcut `suppliers` + 1:1 `supplier_portal`. Girilen ürünler `supplier_products` (ham intake); barkod eşleşince mevcut `msc_sources` makinesine bağlanır, eşleşmezse tenant inceleme kuyruğuna düşer. Üyelik `supplier_portal` modülüyle, kapasite `maxSupplierShops` + dükkân-başına `productLimit` ile sınırlanır.

**Tech Stack:** Next.js 16 App Router (server actions), Drizzle + Postgres + RLS (`withTenant`), @velocity/auth (Auth.js credentials + RBAC), TanStack DataGrid, Tailwind v4, testcontainers (db paketi testleri).

**Referans spec:** `docs/superpowers/specs/2026-07-10-tedarikci-portali-design.md`

**Baseline korunacak:** web tsc = 24 (packages/db hariç), db tsc = 7. Yeni kod bunları artırmamalı.

---

## File Structure

**Yeni:**
- `packages/db/migrations/0091_supplier_portal.sql` — tablolar + memberships.supplier_id
- `packages/db/migrations/0092_supplier_portal_rls.sql` — RLS policy (2 yeni tablo)
- `packages/db/src/schema/supplier-portal.ts` — Drizzle tablo tanımları
- `packages/db/src/supplier-portal.ts` — dükkân CRUD + kullanıcı üretimi
- `packages/db/src/supplier-products.ts` — intake + eşleştirme + inceleme kuyruğu
- `packages/db/test/supplier-portal.test.ts` — dükkân + izolasyon testleri
- `packages/db/test/supplier-products.test.ts` — eşleştirme/limit/scope testleri
- `apps/web/src/app/(supplier-portal)/layout.tsx` — minimal portal layout
- `apps/web/src/app/(supplier-portal)/portal/page.tsx` — /portal → /portal/products redirect
- `apps/web/src/app/(supplier-portal)/portal/products/page.tsx` — Ürünler ekranı (server)
- `apps/web/src/app/(supplier-portal)/portal/products/ProductsClient.tsx` — grid + modal
- `apps/web/src/app/(supplier-portal)/portal/orders/page.tsx` — Siparişler iskeleti
- `apps/web/src/app/(supplier-portal)/portal/actions.ts` — portal server actions (session-scoped)
- `apps/web/src/app/(with-layout)/suppliers/shops/page.tsx` — Dükkânlar listesi (tenant)
- `apps/web/src/app/(with-layout)/suppliers/shops/ShopsClient.tsx` — liste + Yeni Dükkân sihirbazı
- `apps/web/src/app/(with-layout)/suppliers/shops/actions.ts` — tenant dükkân actions
- `apps/web/src/app/(with-layout)/suppliers/review/page.tsx` — İnceleme Kuyruğu
- `apps/web/src/app/(with-layout)/suppliers/review/ReviewClient.tsx` — onay/red UI

**Değişecek:**
- `packages/db/src/catalog.ts` — MODULES += supplier_portal, LIMITS += maxSupplierShops
- `packages/db/src/schema/index.ts` — yeni tabloları export
- `packages/db/src/index.ts` — yeni modülleri export
- `packages/auth/src/types.ts` — Role += "supplier", Permission += "portal:products", session type + supplierId
- `packages/auth/src/rbac.ts` — supplier rol yetkileri
- `packages/auth/src/authenticate.ts` — membership.supplierId session'a
- `apps/web/src/middleware.ts` (veya mevcut) — portal rol-gate
- Auth.js callbacks (session/jwt) — supplierId taşı
- Sidebar/nav — Dükkânlar + İnceleme Kuyruğu (feature-gated)

---

## Task 1: DB şema + migration + katalog sabitleri

**Files:**
- Create: `packages/db/migrations/0091_supplier_portal.sql`
- Create: `packages/db/migrations/0092_supplier_portal_rls.sql`
- Create: `packages/db/src/schema/supplier-portal.ts`
- Modify: `packages/db/src/schema/index.ts`
- Modify: `packages/db/src/catalog.ts`

- [ ] **Step 1: Migration SQL — tablolar**

`0091_supplier_portal.sql`:
```sql
ALTER TABLE memberships ADD COLUMN IF NOT EXISTS supplier_id uuid REFERENCES suppliers(id) ON DELETE CASCADE;

CREATE TABLE IF NOT EXISTS supplier_portal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL UNIQUE REFERENCES suppliers(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  product_limit integer NOT NULL DEFAULT 500,
  fulfillment_mode text NOT NULL DEFAULT 'pickup',
  safety_buffer integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS supplier_portal_tenant_idx ON supplier_portal(tenant_id);

CREATE TABLE IF NOT EXISTS supplier_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
  name text NOT NULL,
  barcode text,
  brand text,
  category text,
  price numeric,
  stock integer NOT NULL DEFAULT 0,
  images jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'pending',
  msc_id uuid REFERENCES master_stock_cards(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS supplier_products_tenant_supplier_idx ON supplier_products(tenant_id, supplier_id);
CREATE INDEX IF NOT EXISTS supplier_products_status_idx ON supplier_products(tenant_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS supplier_products_barcode_uq ON supplier_products(tenant_id, supplier_id, barcode) WHERE barcode IS NOT NULL;
```

- [ ] **Step 2: Migration SQL — RLS**

`0092_supplier_portal_rls.sql` (mevcut `0000_rls.sql` desenini izler):
```sql
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['supplier_portal','supplier_products']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I;', t);
    EXECUTE format($f$
      CREATE POLICY tenant_isolation ON %I
      USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
    $f$, t);
  END LOOP;
END $$;
```

- [ ] **Step 3: Drizzle şema** — `schema/supplier-portal.ts`

```ts
import { pgTable, uuid, text, boolean, integer, numeric, jsonb, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { suppliers } from "./feeds"; // suppliers'ın tanımlı olduğu şema dosyasını doğrula
import { masterStockCards } from "./product-catalog"; // MSC'nin tanımlı olduğu dosyayı doğrula

export const supplierPortal = pgTable("supplier_portal", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  supplierId: uuid("supplier_id").notNull().unique(),
  enabled: boolean("enabled").notNull().default(true),
  productLimit: integer("product_limit").notNull().default(500),
  fulfillmentMode: text("fulfillment_mode").notNull().default("pickup"),
  safetyBuffer: integer("safety_buffer").notNull().default(0),
  status: text("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const supplierProducts = pgTable("supplier_products", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  supplierId: uuid("supplier_id").notNull(),
  name: text("name").notNull(),
  barcode: text("barcode"),
  brand: text("brand"),
  category: text("category"),
  price: numeric("price"),
  stock: integer("stock").notNull().default(0),
  images: jsonb("images").$type<string[]>().notNull().default([]),
  status: text("status").notNull().default("pending"),
  mscId: uuid("msc_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  bySupplier: index("supplier_products_tenant_supplier_idx").on(t.tenantId, t.supplierId),
  byStatus: index("supplier_products_status_idx").on(t.tenantId, t.status),
}));
```
Ayrıca `memberships` şemasına `supplierId: uuid("supplier_id")` kolonu eklenir (mevcut foundation şemasında).

- [ ] **Step 4: schema/index.ts export** — `export * from "./supplier-portal";`

- [ ] **Step 5: Katalog** — `catalog.ts`: `MODULES` dizisine `{ key: "supplier_portal", label: "Tedarikçi Portalı", group: "feed" }`, `LIMITS` dizisine `{ key: "maxSupplierShops", label: "Maks. Dükkân (Portal)" }`.

- [ ] **Step 6: Migrate + tsc**

Run: `pnpm --filter @velocity/db migrate` (veya proje migration komutu) → tablolar oluşur.
Run: `pnpm --filter @velocity/db exec tsc --noEmit` → hata 7 (baseline).
Expected: yeni tablolar var, tsc baseline değişmedi.

- [ ] **Step 7: Commit** — `feat(portal): db şema + migration + katalog (supplier_portal/supplier_products)`

---

## Task 2: `supplier-portal.ts` DB modülü (dükkân CRUD)

**Files:**
- Create: `packages/db/src/supplier-portal.ts`
- Create: `packages/db/test/supplier-portal.test.ts`
- Modify: `packages/db/src/index.ts`

**Arayüz:**
```ts
export interface ShopInput { name: string; email?: string|null; phone?: string|null;
  productLimit: number; fulfillmentMode: "pickup"|"dropship"; safetyBuffer: number; }
export interface ShopRow { id: string; supplierId: string; name: string; email: string|null;
  productLimit: number; fulfillmentMode: string; safetyBuffer: number; status: string;
  userId: string|null; loginEmail: string|null; productCount: number; }

// suppliers + supplier_portal + users + memberships(role=supplier, supplierId) tek transaction
export async function createShop(tenantId: string, input: ShopInput,
  login: { email: string; password: string }): Promise<{ supplierId: string; userId: string }>;
export async function listShops(tenantId: string): Promise<ShopRow[]>;
export async function getShop(tenantId: string, supplierId: string): Promise<ShopRow | null>;
export async function updateShop(tenantId: string, supplierId: string,
  patch: Partial<Pick<ShopInput,"productLimit"|"fulfillmentMode"|"safetyBuffer"> & { status: "active"|"suspended" }>): Promise<void>;
export async function resetShopPassword(tenantId: string, supplierId: string, newHash: string): Promise<void>;
export async function countShops(tenantId: string): Promise<number>;
export async function getShopBySupplierUser(userId: string): Promise<{ tenantId: string; supplierId: string } | null>;
```
- `createShop`: `withTenant` içinde suppliers insert → supplier_portal insert → users insert (passwordHash = `hashPassword(login.password)` çağrısı **web tarafında** yapılıp hash geçilir; db modülü hash alır) → memberships insert (role "supplier", supplierId).
- Parola hash'leme `@velocity/auth`'ta; db modülü sadece hazır hash alır (paket bağımlılığını ters çevirme).

**Test (testcontainers):**
```ts
it("createShop → listShops görünür + productCount 0", async () => { /* tenant seed, createShop, listShops length 1 */ });
it("iki farklı tenant'ın dükkânları izole", async () => { /* RLS: tenant B, tenant A dükkânını görmez */ });
```

- [ ] Adımlar: test yaz → fail → implement → pass → export (`index.ts`) → tsc(db)=7 → commit `feat(portal): dükkân CRUD db modülü`.

---

## Task 3: `supplier-products.ts` DB modülü (intake + eşleştirme + kuyruk)

**Files:**
- Create: `packages/db/src/supplier-products.ts`
- Create: `packages/db/test/supplier-products.test.ts`
- Modify: `packages/db/src/index.ts`

**Arayüz:**
```ts
export interface SupplierProductInput { name: string; barcode?: string|null; brand?: string|null;
  category?: string|null; price?: string|null; stock: number; images?: string[]; }
export interface SupplierProductRow extends SupplierProductInput {
  id: string; supplierId: string; status: "pending"|"linked"|"rejected"; mscId: string|null;
  createdAt: Date; updatedAt: Date; }

// Dükkânın kaydı. Limit aşımı → throw LimitError. Barkod eşleşme → linked+msc_source, yoksa pending.
export async function upsertSupplierProduct(tenantId: string, supplierId: string,
  input: SupplierProductInput): Promise<{ id: string; status: string; matched: boolean }>;
export async function listSupplierProducts(tenantId: string, supplierId: string,
  page: number, pageSize: number, opts?: { search?: string; status?: string }): Promise<{ rows: SupplierProductRow[]; total: number }>;
export async function getSupplierProduct(tenantId: string, supplierId: string, id: string): Promise<SupplierProductRow | null>;
export async function updateSupplierProduct(tenantId: string, supplierId: string, id: string,
  patch: Partial<SupplierProductInput>): Promise<void>;
export async function countSupplierProducts(tenantId: string, supplierId: string): Promise<number>;
export async function listReviewQueue(tenantId: string, page: number, pageSize: number): Promise<{ rows: (SupplierProductRow & { shopName: string })[]; total: number }>;
export async function approveSupplierProduct(tenantId: string, id: string): Promise<{ mscId: string }>;
export async function rejectSupplierProduct(tenantId: string, id: string): Promise<void>;
```
- `upsertSupplierProduct`: (a) barkod varsa mevcut satırı bul → güncelle; yoksa limit kontrol (`countSupplierProducts >= productLimit` → `throw new Error("LIMIT")`), insert. (b) Eşleştirme: `findMscBySkuOrBarcode(tenantId, null, barcode)` → varsa `msc_sources` upsert (mevcut msc-sources modülü; supplier + price + stock) + status "linked" + mscId; yoksa "pending".
- `approveSupplierProduct`: `createMasterStockCard` (name/barcode/brand/category/listPrice=price/stock/images/published=true) → `msc_sources` bağla → supplier_products.status "linked", mscId set.
- `rejectSupplierProduct`: status "rejected".

**Test:**
```ts
it("eşleşen barkod → linked + msc_source", async () => {/* MSC seed w/ barcode, upsert, status linked */});
it("eşleşmeyen → pending, kuyrukta görünür", async () => {/* upsert new barcode, listReviewQueue len 1 */});
it("limit dolu → yeni ekleme reddedilir", async () => {/* productLimit 1, 2. ekleme throw LIMIT */});
it("approve → MSC oluşur + status linked", async () => {/* approve pending, mscId set */});
it("dükkân scope: A, B'nin ürününü listelemez", async () => {/* supplierA list, supplierB ürünü yok */});
```

- [ ] Adımlar: test yaz → fail → implement → pass → export → tsc(db)=7 → commit `feat(portal): supplier_products intake+eşleştirme db modülü`.

**Not:** `msc-sources` insert imzasını ve `createMasterStockCard` alanlarını uygulama sırasında `packages/db/src/msc-sources.ts` ve `msc.ts`'ten doğrula (spec'te belirtilen alanlar). `findMscBySkuOrBarcode` mevcut (msc.ts:389).

---

## Task 4: Auth — supplier rolü + session supplierId

**Files:**
- Modify: `packages/auth/src/types.ts`, `packages/auth/src/rbac.ts`, `packages/auth/src/authenticate.ts`

- [ ] **Step 1:** `types.ts`: `Role = "owner"|"admin"|"operator"|"viewer"|"supplier"`. `Permission` birleşimine `"portal:products"`. Membership tipine `supplierId?: string|null`.
- [ ] **Step 2:** `rbac.ts`: `ROLE_PERMISSIONS.supplier = ["portal:products"]`.
- [ ] **Step 3:** `authenticate.ts`: membership select'ine `supplierId: schema.memberships.supplierId` ekle; map'e `supplierId: r.supplierId`.
- [ ] **Step 4:** `pnpm --filter @velocity/auth test` (varsa) + `tsc` → yeşil.
- [ ] **Step 5:** Commit `feat(portal): supplier rolü + session supplierId`.

---

## Task 5: Middleware rol-gate + login redirect + Auth.js callbacks

**Files:**
- Modify: `apps/web/src/middleware.ts` (veya mevcut middleware), Auth.js config (session/jwt callbacks), login redirect.

- [ ] **Step 1:** Auth.js `jwt`/`session` callback'lerinde aktif membership'in `role` ve `supplierId`'sini token+session'a taşı (mevcut tenant seçimi mantığına ekle).
- [ ] **Step 2:** Middleware: istek `/portal` ile başlıyorsa ve rol `supplier` değilse → `/` (dashboard). Rol `supplier` ve yol `/portal` dışındaysa → `/portal`. `supplier_portal` modülü tenant'ta kapalıysa portal 404/redirect.
- [ ] **Step 3:** Login sonrası redirect: rol `supplier` → `/portal/products`.
- [ ] **Step 4:** `pnpm --filter @velocity/web exec tsc --noEmit` → web baseline 24.
- [ ] **Step 5:** Commit `feat(portal): rol-gate middleware + login redirect`.

---

## Task 6: Portal route grubu (dükkân paneli — 2 ekran)

**Files:**
- Create: `(supplier-portal)/layout.tsx`, `portal/page.tsx`, `portal/products/page.tsx`, `portal/products/ProductsClient.tsx`, `portal/orders/page.tsx`, `portal/actions.ts`

- [ ] **Step 1:** `layout.tsx` — sade üst bar (Ürünler | Siparişler + çıkış), admin sidebar yok. Session'dan supplierId yoksa `/login`.
- [ ] **Step 2:** `portal/actions.ts` — supplier-scoped. **supplierId daima session'dan** (`await currentSupplier()` helper; body'den kabul etmez):
  - `myProducts(q)` → `listSupplierProducts`, `saveMyProduct(input)` → `upsertSupplierProduct` (limit hatasını yakala → mesaj), `updateMyProduct(id,patch)`, `getMyProduct(id)`, `myLimits()` → `{count, limit}`.
- [ ] **Step 3:** `products/page.tsx` + `ProductsClient.tsx` — DataGrid (ad, barkod, fiyat, stok, durum rozeti) + "Yeni Ürün" modal (ad, barkod, marka, kategori, fiyat, stok, foto upload) + Düzenle + Görüntüle + üstte `count/limit` sayacı. Limit dolunca "Yeni" disabled.
- [ ] **Step 4:** `orders/page.tsx` — iskelet: "Henüz sipariş yok. Sipariş akışı yakında (Faz 2)." + boş DataGrid başlıkları.
- [ ] **Step 5:** tsc web = 24; Commit `feat(portal): dükkân paneli — Ürünler + Siparişler iskeleti`.

---

## Task 7: Tenant — Dükkânlar listesi + Yeni Dükkân sihirbazı

**Files:**
- Create: `(with-layout)/suppliers/shops/page.tsx`, `ShopsClient.tsx`, `actions.ts`

- [ ] **Step 1:** `actions.ts` (tenant):
  - `listShopsAction()` → `listShops`.
  - `createShopAction(input, login)` → gate: `tenantHasModule(tid,"supplier_portal")` + `countShops < getTenantLimit(tid,"maxSupplierShops")`; parola üret (yoksa) → `hashPassword` → `createShop`. Dönen: erişim linki (`/portal`) + login e-posta + parola (tek sefer).
  - `updateShopAction`, `resetShopPasswordAction`, `setShopStatusAction`.
- [ ] **Step 2:** `ShopsClient.tsx` — DataGrid (dükkân adı, login e-posta, ürün sayısı/limit, durum) + "Yeni Dükkân" modal sihirbazı (ad/iletişim → limit/mod/tampon → kullanıcı adı/parola üret) → sonuç ekranı: **erişim linki + kimlik** (kopyala). `maxSupplierShops` dolunca buton kilitli + uyarı.
- [ ] **Step 3:** tsc web = 24; Commit `feat(portal): tenant Dükkânlar + Yeni Dükkân sihirbazı`.

---

## Task 8: Tenant — İnceleme Kuyruğu

**Files:**
- Create: `(with-layout)/suppliers/review/page.tsx`, `ReviewClient.tsx`, (actions shops/actions.ts'e eklenebilir)

- [ ] **Step 1:** actions: `reviewQueueAction(q)` → `listReviewQueue`; `approveAction(id)` → `approveSupplierProduct`; `rejectAction(id)` → `rejectSupplierProduct`.
- [ ] **Step 2:** `ReviewClient.tsx` — pending ürünler grid'i (dükkân adı, ürün, barkod, fiyat, stok) + satırda Onayla / Reddet + toplu onay/red.
- [ ] **Step 3:** tsc web = 24; Commit `feat(portal): inceleme kuyruğu (onay/red)`.

---

## Task 9: Nav + feature-gate + son doğrulama

**Files:**
- Modify: sidebar/nav bileşeni; (gerekiyorsa) `layout.tsx`

- [ ] **Step 1:** Sidebar'da Tedarikçiler altına **Dükkânlar** + **İnceleme Kuyruğu** ekle; `tenantHasModule(tid,"supplier_portal")` false ise gizle (mevcut nav gating desenini izle).
- [ ] **Step 2:** Uçtan uca smoke (tsx script): tenant seed → paket supplier_portal aç → createShop → login user doğrula → upsert (eşleşen+eşleşmeyen) → review approve → MSC + msc_source zinciri.
- [ ] **Step 3:** `pnpm --filter @velocity/db exec tsc --noEmit` (7) + `pnpm --filter @velocity/web exec tsc --noEmit` (24) doğrula.
- [ ] **Step 4:** Commit `feat(portal): nav + feature-gate + faz1 uçtan uca doğrulama`.
- [ ] **Step 5:** Hafıza notu ekle (`memory/` + MEMORY.md): Tedarikçi Portalı Faz 1.

---

## Self-Review Notları

- **Spec kapsamı:** rol/erişim (T4,T5) · veri modeli (T1) · intake+eşleştirme (T3) · üyelik+limit (T1 katalog, T7 gate) · dükkân oluşturma (T2,T7) · panel 2 ekran (T6) · inceleme kuyruğu (T3,T8) · nav gate (T9). Tümü karşılandı.
- **Doğrulanacak imzalar (uygulama anında):** `suppliers`/`masterStockCards`/`memberships` şema dosya yolları; `msc-sources` insert imzası; `createMasterStockCard` alanları; `hashPassword` export'u (@velocity/auth); mevcut middleware dosya yolu ve Auth.js callback konumu; sidebar nav dosyası.
- **Sipariş akışı Faz 2** — bu planda yalnız iskelet ekran var.
