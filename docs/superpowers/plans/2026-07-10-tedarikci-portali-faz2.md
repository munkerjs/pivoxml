# Tedarikçi Portalı — Faz 2 (Sipariş Akışı) Implementation Plan

> REQUIRED SUB-SKILL: superpowers:executing-plans (inline). Checkbox adımları.

**Goal:** Kanaldan gelen siparişi manuel tetikle dükkâna ilet; dükkân onay/red/kargo; tenant takip.

**Architecture:** `supplier_orders` snapshot tablosu + db modülü + AllOrders tetik modalı + dükkân Siparişler ekranı + tenant Dükkân Siparişleri listesi + bildirim.

**Baseline:** web tsc 24, db 7. Spec: `docs/superpowers/specs/2026-07-10-tedarikci-portali-faz2-siparis-design.md`.

---

## Task 1: DB şema + migration
- Şema `schema/supplier-portal.ts`'e `supplierOrders` tablosu ekle (spec'teki alanlar).
- `pnpm --filter @velocity/db generate` → giant diff'i minimal idempotent `0092_*.sql` ile değiştir (Faz 1 deseni): sadece `supplier_orders` CREATE + FK'ler + indexler.
- `rls/0000_rls.sql` dizisine `supplier_orders` ekle.
- `pnpm --filter @velocity/db migrate` + tsc(db)=7. Commit.

## Task 2: DB modülü `supplier-orders.ts`
- `findShopsForBarcode(tenantId, barcode)` → linked supplier_products + supplier_portal join.
- `getSupplierUserId(tenantId, supplierId)` → membership (role supplier).
- `createSupplierOrder(tenantId, input)` → awaiting.
- `listShopOrders / listSupplierOrdersForTenant`.
- `approveShopOrder / rejectShopOrder / shipShopOrder / cancelSupplierOrder`.
- index.ts export. Round-trip smoke. Commit.

## Task 3: Bildirim + tetik action
- `channels/orders/sendToShopActions.ts`: `matchLineShops(barcode)` → findShopsForBarcode; `sendLineToShop(input)` → createSupplierOrder + createNotification(dükkân user). tenant-scope.
- Commit.

## Task 4: AllOrders tetik UI
- `SendToShopModal.tsx`: order.lines listesi + her kalem için dükkân seç + Gönder.
- AllOrders'a satır aksiyonu "Dükkâna Gönder" → modal. Minimum dokunuş.
- tsc 24. Commit.

## Task 5: Dükkân Siparişler ekranı (gerçek)
- `portal/orders/page.tsx` + `OrdersClient.tsx`: bekleyen/tüm; Onayla/Reddet; dropship kargo modalı.
- `portal/orders/actions.ts`: currentSupplier scope → listShopOrders/approve/reject/ship.
- tsc 24. Commit.

## Task 6: Tenant Dükkân Siparişleri + nav
- `suppliers/shop-orders/page.tsx` + client + actions (listSupplierOrdersForTenant, cancel, resend).
- nav-data'ya "Dükkân Siparişleri".
- tsc 24. Commit.

## Task 7: Uçtan uca smoke + hafıza güncelle
- DB smoke: barkod→dükkân eşleş, createSupplierOrder, approve→ship, reject.
- tsc web 24 / db 7. supplier-portal.md hafızasını Faz 2 ile güncelle. Commit.
