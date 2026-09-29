# Stok bütünlüğü uygulama planı

> **For agentic workers:** Use superpowers:subagent-driven-development or superpowers:executing-plans to implement task-by-task.

**Goal:** XML koşullarında depo toplamını güvenli değerlendirmek; siparişle manuel stok düşmek ve tükenen stokları görünür kılmak.

**Architecture:** Feed koşulları ortak saf değerlendiricide çözümlenir. Test ekranı yalnız DB örnek önbelleğini okur. Sipariş stok hareketleri tenant işleminde idempotent bir deftere yazılır; manuel giriş dönemi geçmiş siparişleri yeni stoktan düşürmeyi engeller. Sayfalı tükenmiş stok raporu mevcut tasarım bileşenlerini kullanır.

**Tech Stack:** Next.js 16, React 19, Drizzle/PostgreSQL, Vitest.

**Spec:** Kullanıcının 29 Eylül onayı ve reports/2026-09-29-stock-rule/offline-test.md. Kapatma = stok 0; sayfa yayında kalır.

## Global constraints
- Tedarikçi XML'ine hiçbir HTTP isteği atılmayacak.
- Tenant verisi withTenant ile okunup yazılacak.
- Feed kitlesel kayıp koruması korunacak.
- Tsc başlangıcı web31 / db7; yeni hata eklenmeyecek.
- Canlıya geçişten önce aktif worker işleri sıfır olmalı.
- Geçmiş siparişler yeni manuel stoğa körlemesine uygulanmayacak; parasal iade tek başına fiziksel stok iadesi sayılmayacak.

## 1. Feed koşulları ve çevrimdışı test
Files: packages/db/src/feeds-rules-eval.ts, ilgili testler; apps/web/src/app/(with-layout)/feeds/[id]/rules/.
- [x] Mevcut ruleMatches ile toplam9,10,11 ve90 koşullarındaki hatayı tekrar üret.
- [x] Yalnız + ile alan toplamını destekle; sayısal koşullarda eksik/bozuk değerlerin 0'a dönüşmesini engelle.
- [x] ABTest fetch yerine getFeedSampleCache kullan; örnek seçimi, tarih, bileşen/değer/hata göster.
- [x] Gerçek üretim yolu ile test yolu aynı değerlendiriciyi kullansın; sınır ve eksikalan testlerini geçir.

## 2. Sipariş stok hareketleri
Files: packages/db/src/manual-stock*.ts, order-pool.ts, schema, SQL migration; apps/web/src/lib/orders/.
- [x] Sipariş tekrarları, değişen adet, eşzamanlı sipariş, eski sipariş, stok reseti, kilit ve ekstok için testler yaz.
- [x] Stock epoch + hareket defterini RLS ve idempotent migration ile oluştur.
- [x] Sipariş işlemi içinde stok kilidi al, yalnız hesaplanmamış miktarı düş, ilgili yayınları pending yap.
- [x] 0 geçişinde tek bildirim oluştur; tükenen manuel stoklar için sayfalı arama/sıralama sorgusu ekle.
- [x] Woo sipariş tarihini UTC alanından al; on-hold stok davranışını kapsa.

## 3. Tükenen manuel stok ekranı
Files: apps/web/src/app/(with-layout)/reports/manual-stock/page.tsx, components/layout/nav-data.ts, packages/db/src/index.ts.
- [x] Raporlar menüsüne Tükenen Manuel Stoklar bağlantısı ekle.
- [x] Sunucu sayfalı ürün/SKU araması, stok tipi, site, sıralama ve ürün düzenleme bağlantısı göster.
- [x] Açıklamada kilitli ortak stok ile site ek stoğunu ayır; boş durum ve hata akışlarını doğrula.

## 4. Birleştirme ve yayın doğrulama
- [x] Stok senkronu yarış koşullarını incele; pending işaretinin yeni stok hareketini kaybetmediğini doğrula.
- [x] İlgili testler + tsc başlangıç karşılaştırması + build.
- [x] Migration rollback denemesi; canlı veri değiştirmeden SQL doğrulama.
- [ ] Aktif iş kontrolü ardından push/deploy; workflow sonucunu ve canlıya gelen sürümü doğrula.
