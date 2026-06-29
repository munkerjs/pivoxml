# Tedarikçiler (Suppliers) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`).

**Goal:** Tenant'a bağlı tedarikçi kayıtları: gelişmiş DataGrid (sütun göster/gizle + seçilebilir sıralama + satır/toplu sil) ve 22 alanlı ekleme formu.

**Architecture:** Mevcut `DataGrid`'e sütun görünürlüğü + sıralama menüsü eklenir. `suppliers` tablosu tenant-scoped (RLS, `withTenant`). `/suppliers` placeholder yerine gerçek grid + `/suppliers/new` formu. Server action'lar `withTenant(session.tenantId, ...)` ile çalışır.

**Tech Stack:** Drizzle/Postgres (RLS), Testcontainers, Next 16 server actions, TanStack table (columnVisibility), shadcn/ui.

---

## Dosya yapısı

**Oluşturulacak:**
- `packages/db/src/schema/app.ts` — `suppliers` tablosu + `companyType` enum
- `packages/db/src/suppliers.ts` — list/create/delete (withTenant)
- `packages/db/test/suppliers.test.ts` — CRUD + RLS izolasyon testi
- `apps/web/src/app/(with-layout)/suppliers/actions.ts`
- `apps/web/src/app/(with-layout)/suppliers/SuppliersGrid.tsx`
- `apps/web/src/app/(with-layout)/suppliers/page.tsx` (placeholder yerine)
- `apps/web/src/app/(with-layout)/suppliers/new/page.tsx`
- `apps/web/src/app/(with-layout)/suppliers/SupplierForm.tsx`
- `apps/web/src/app/(with-layout)/suppliers/formActions.ts`

**Değiştirilecek:**
- `packages/db/src/schema/index.ts` — `export * from "./app"`
- `packages/db/migrations/rls/0000_rls.sql` — array'e `'suppliers'`
- `packages/db/src/index.ts` — suppliers export
- `apps/web/src/components/common/DataGrid.tsx` — sütun göster/gizle + sıralama menüsü
- `apps/web/src/lib/tenant.ts` (yoksa oluştur) — aktif tenantId helper

---

### Task 1: DataGrid — sütun göster/gizle + sıralama menüsü

`DataGrid.tsx`'e geriye-uyumlu özellikler: `enableColumnToggle`, `enableSortMenu`, `defaultSort`. columnVisibility state; "Sütunlar" dropdown'ı (her sütun için göster/gizle); "Sıralama" dropdown'ı (sıralanabilir sütun + yön). Mevcut kullanımlar etkilenmez (bayraklar opsiyonel).

- [ ] Kod düzenlemeleri (aşağıda uygulama bölümünde tam edit'ler).
- [ ] Build yeşil; mevcut Users/Packages/Provisions gridleri çalışmaya devam eder.
- [ ] Commit: `feat(web): DataGrid column visibility + sort menu`

### Task 2: suppliers şeması + RLS + migration

- [ ] `schema/app.ts`: `companyType` enum (`sahis`,`kurumsal`) + `suppliers` tablosu (tenantId + 20 alan + timestamps).
- [ ] `schema/index.ts` export; RLS array'e `'suppliers'`.
- [ ] generate + migrate.
- [ ] Commit: `feat(db): suppliers table (tenant-scoped) + RLS`

### Task 3: suppliers modülü + test

- [ ] `suppliers.ts`: `listSuppliersPage`, `createSupplier`, `deleteSuppliers` (hepsi `tenantId` alır, `withTenant` ile).
- [ ] Test: iki tenant; A'nın eklediği B'de görünmez (RLS izolasyon).
- [ ] Commit: `feat(db): suppliers module + RLS isolation test`

### Task 4: Suppliers grid + form (UI)

- [ ] `tenant.ts` helper: session'dan tenantId.
- [ ] actions: `fetchSuppliersPage`, `deleteSuppliers` (withTenant).
- [ ] SuppliersGrid: kolonlar (Tedarikçi Adı, Öncelik, Ort. Teslim, Durum, Oluşturulma); enableColumnToggle + enableSortMenu + enableSelection + toplu/satır sil + Yeni Tedarikçi.
- [ ] SupplierForm: 22 alan; şahıs/kurumsal seçimi (vergi no 11 hane şahısta). formActions kaydeder, `/suppliers`'a döner.
- [ ] Tarayıcı/curl doğrulama.
- [ ] Commit'ler.

## Self-review
- Tenant izolasyonu RLS + withTenant ile (billing'den farklı; suppliers gerçek tenant verisi).
- DataGrid bayrakları opsiyonel → regresyon yok.
- companyType + vergi no kuralı formda (client doğrulama + sunucu kabul).
