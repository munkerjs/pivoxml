# Velocity canlı alışveriş analizi
Kullanıcı onayı: sohbet içinde Analiz, Sepetler, seçili oturuma manuel kuponlu teklif; ardından “hemen kodla”.

WordPress içinde yerel tablolar; SaaS'e ziyaretçi verisi gönderilmez. Takip varsayılan kapalı; yönetici Analiz'den açar. İzin gereksinimi varsayılan açık; bilinen CMP veya açık ziyaretçi onayı olmadan takip isteği/kimliği oluşmaz. IP, e-posta, adres, URL sorgu değerleri kaydedilmez. Saklama 7 gün (1–30 gün ayarlanabilir). Yetki manage_woocommerce veya manage_options; yönetici uçları nonce korumalı.

Analiz: çevrimiçi (son120sn), tüm oturumlar, arama/sıralama/sayfalama, sayfa ve ziyaretçi ayrıntısı. Sepetler: aktif, bekleyen, terk edilmiş (30dk), sipariş oluşmuş; ürünler, adet, toplam, kupon, zaman çizelgesi. Sipariş oluşmuş ödeme alındı anlamına gelmez. Anonim ziyaretçi tahmin edilmez, üye adı yalnız oturumdan okunur.

Sunucu tarafından rastgele HttpOnly cookie; DB'de HMAC kimlik. Ziyaretçi AJAX uçları yalnız aynı origin, özel başlık, JSON olmayan normal POST ile; istemcinin gönderdiği cart/user/total asla kullanılmaz. İstemci 20sn görünür sekme sinyali gönderir, admin15sn yeniler. AJAX cevapları no-store. Başarısız takip checkout'u kesmez.

Teklif: admin mevcut geçerli Woo kuponunu, başlık/mesaj ve 1–60dk süresini önizleyip gönderir. Sadece ilgili cookie oturumu okuyabilir; queued/viewed/applied/dismissed/expired/revoked durumları. Uygulama müşteri tıklamasıyla kendi Woo sepetinde standart doğrulama kullanır. Klasik ve Block checkout sipariş ilişkilendirmesi. Yeni alışveriş sonrası ayrı oturum kimliği. Günde bir süre dolan kayıtlar temizlenir.

## Approved extension: popup tasarım editörü (2026-10-01)
User supplied two discount creatives and requested many selectable variants plus custom editing. Add minimal, coupon, celebration, split, midnight, ticket and custom; shared renderer for frontend + exact admin preview. Global default style in settings, per-offer sanitized design snapshot (DB schema2 design_json). Custom fields: layout, accent/background/text/button text colors, image URL/media selection, eyebrow/fine print/CTA labels, corner radius, font choice. No arbitrary HTML/JS/CSS injection. Discount highlight derives from actual Woo coupon metadata, not an invented percent. Admin coupon_preview validates code and returns highlight. Native offer apply/dismiss logic unchanged.
