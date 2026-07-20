# Velocity — WordPress tarafı

Bu klasör, Velocity SaaS'in **niş WooCommerce mağazalarını uçtan uca uzaktan kurup yönetmesi**
için gereken WordPress bileşenlerini barındırır. SaaS (TS/Next, ana repo) ↔ her mağazaya kurulu
**companion eklenti** ikilisi.

## Mimari

```
Velocity SaaS (TS/Next)                    Müşteri WooCommerce sitesi
─────────────────────────                  ──────────────────────────
AI orkestrasyonu, ürün havuzu,             Astra (free) + Elementor + ProElements
fiyat motoru, sayfa üretimi     ── REST ──▶ + SeoPress + Velocity Storefront (biz)
(Elementor JSON), uzaktan yönetim           WooCommerce
```

- **Sayfa/tasarım:** SaaS, Elementor layout JSON'unu üretir ve WP REST ile basar (spike'ta
  muadilonline.com'da kanıtlandı — saf REST ile Elementor sayfası üretimi + CSS çalışıyor).
- **Woo backend (REST'in yetmediği yer):** sipariş statüleri, kargo takip, Türk checkout,
  dönüşüm widget'ları → **eklenti** yapar; SaaS eklentinin `velocity/v1` uçlarından yönetir.

## `velocity-storefront/` — companion eklenti

Her müşteri sitesine kurulur. Faz 0 kapsamı:

| Modül | Dosya | Ne yapar |
|---|---|---|
| Elementor meta | `includes/class-vst-elementor-meta.php` | `_elementor_data` vb. korumalı meta'yı REST'e açar (SaaS Elementor sayfası üretebilsin) |
| Sipariş statüleri | `includes/class-vst-order-statuses.php` | Üretimde / Kargoya Verildi + özel statüler; kargo takip no; admin + müşteri + e-posta |
| Provisioning | `includes/class-vst-provision.php` | Gerekli stack'i (Elementor, SeoPress, Classic Editor, Astra + ProElements ZIP) otomatik kurar/etkinleştirir |
| REST API | `includes/class-vst-rest.php` | `velocity/v1`: `/status`, `/order-statuses`, `/orders/{id}/shipment`, `/provision` |

> **Otomatik kurulum sınırı:** çekirdek REST yalnız .org'dan eklenti kurar (tema kuramaz). Bu yüzden gerekli stack'i **eklentimizin PHP tarafı** kurar (`/provision`). Tek manuel adım: boş siteye **bu eklentiyi ilk kez** yüklemek (rastgele ZIP çekirdek REST'e kapalı). Sonrası otomatik.

### Kurulum (test)
```bash
bash wordpress/velocity-storefront/build.sh          # → wordpress/dist/velocity-storefront-*.zip
# WP admin > Eklentiler > Yeni Ekle > Eklenti Yükle > zip > Etkinleştir
```

### REST doğrulama (kurulumdan sonra)
```bash
BASE=https://<site>; AUTH='@admin:<app-password>'
curl -s -u "$AUTH" "$BASE/wp-json/velocity/v1/status"                 # eklenti + yetenek özeti
curl -s -u "$AUTH" "$BASE/wp-json/velocity/v1/order-statuses"         # statü listesi
curl -s -u "$AUTH" -X POST "$BASE/wp-json/velocity/v1/orders/123/shipment" \
     -H 'Content-Type: application/json' \
     --data '{"tracking_number":"1234567890","carrier":"Yurtiçi","tracking_url":"https://..."}'

curl -s -u "$AUTH" "$BASE/wp-json/velocity/v1/provision"                 # stack durumu
curl -s -u "$AUTH" -X POST "$BASE/wp-json/velocity/v1/provision" \       # tüm stack'i kur
     -H 'Content-Type: application/json' \
     --data '{"proelements_zip":"https://proelements.org/.../proelements.zip","switch_theme":true}'
```

## Yol haritası
- **Faz 0 (bu):** eklenti iskeleti · Elementor meta · sipariş statüleri + kargo takip · REST.
- **Faz 1:** SaaS'te "Niş Mağaza Kur" sihirbazı (prompt→marka→ürün→Elementor sayfalar→SEO→logo→ayarlar).
- **Faz 2:** Türk checkout (Hezarfen yerine: TC/vergi, İl/İlçe/Mahalle, sözleşme, kargo SMS) + dönüşüm widget'ları (adet-paketi, hediye, min adet).
- **Faz 3:** cila + analytics/Search Console otomasyonu.
