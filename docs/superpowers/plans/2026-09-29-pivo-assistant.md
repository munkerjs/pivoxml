# Pivo Asistan Implementation Plan

**Goal:** Kullanıcının kendi ürün ve operasyon kayıtlarını sorgulayan, kaynaklı salt okunur sohbet.
**Architecture:** Sınırlandırılmış model planlayıcısı → tenant araç sorguları → kaynaklı cevap. Kullanıcıya ait geçmiş, idempotent turn kayıtları ve kullanım takibi.
**Tech Stack:** Next.js 16 / React 19 / Drizzle / PostgreSQL / mevcut generateText.
**Spec:** docs/superpowers/specs/2026-09-29-pivo-assistant-design.md

## Global Constraints
- İş kayıtlarına ve dış sitelere yazma yok; yalnız sohbet/kullanım kayıtları yazılır.
- Her tenant sorgusu withTenant ve oturumdan alınmış tenant kimliğiyle.
- Client bileşeninde @velocity/db değer importu yok.
- Yeni bağımlılık yok; ücretli AI veya feed isteği testte yok.

## Tasks
- [x] `packages/db/src/assistant-tool-types.ts`, `assistant-tools.ts`: strict AssistantQuery allowlist; executeAssistantQuery(tenantId, query); ürün kesin toplam + sınırlı sonuç, ürün ayrıntısı, feed/site/kural/senkron/özet. Parametreli sorgu, 8sn timeout, kaynaklar ve veri minimizasyonu. `packages/db/tests/assistant-tools.test.ts`: kötü araç/alan/kimlik reddi, tenant ayrımı, arama/filtre toplamları.
- [x] `0147_assistant_chat.sql`, schema/assistant.ts, assistant-chat.ts: kullanıcı sahipli sohbet/turn, unique requestId, TTL lease ve atomik begin/update/finalize. Testcontainers üzerinde tenant+user ayrımı, eşzamanlılık, replay ve yanlış lease testleri.
- [x] `apps/web/src/lib/assistant/engine.ts`, types.ts: en fazla 2 x 3 sorgu, 3 model çağrısı, gerçek veri dayanağı, seçilmiş sağlayıcı ücretleri. Mock generator/query testleri sınırlamayı, başarısız araç durumunu, kullanım hesabını ve kaynakları doğrular.
- [x] `dashboard/assistant/actions.ts`: oturum/üyelik/modül kontrolü, validasyon, idempotent kayıt, sanitize errors; kullanıcı/tenant girdiden alınamaz.
- [x] `dashboard/assistant/AssistantChat.tsx`, page.tsx, nav-data.ts: tema sohbeti, mobil geçmiş, kaynaklar, maliyet, hata/boş/çalışıyor durumları; ham HTML çalıştırma yok.
- [x] Hedefli Vitest, gerçek Postgres testleri, tsc baseline karşılaştırması, web build, diff ve erişim incelemesi. Sonuçları kullanıcıya raporla; deploy ayrıca istenene kadar yerel bırak.

## Doğrulama sonucu
- 23 web testi (asistan erişim/planlayıcı + AI kullanım + SEO motoru), 35 gerçek PostgreSQL testi (araçlar/geçmiş/kota + SEO persistence) geçti.
- Web üretim derlemesi başarılı. Mobil 390px ve masaüstü örnek veri önizlemesi: yatay taşma yok, kaynaklar ve geçmiş çalışıyor.
- Ücretli sağlayıcı çağrısı yapılmadı; provider testte taklit edildi. Migration gerçek geçici PostgreSQL üzerinde çalıştırıldı.
- Ayrı assistant_ai_calls rezervasyonları SEO ile ortak tenant kilidini kullanır. Silinen sohbet metinleri temizlenir; kota/idempotency için sınırlı teknik kayıtlar korunur.

## İş/pazarlama yardımcısı genişletmesi
- [x] Veri araçları: Türkiye takvim günü sınırlarında createdAfter/createdBefore, newest/stock sıralama, stockAtLeast, missingMeta; katalog genelinde ve marka/kategori bazında kesin fırsat özetleri.
- [x] Sohbet davranışı: güncel tarih ve filtre kapsamı, doğal danışman konuşması, bulgu/öneri/varsayım ayrımı, içerik ve kampanya taslakları; satış/reklam verisi ve garanti uydurmama.
- [x] UI: iş/pazarlama odaklı başlangıç soruları ve açıklamalar. Mevcut tema ve salt okunur erişim korunur.
- [x] Test: yeni kayıtların anında görünmesi, Türkiye tarih sınırları, kesin kapsam/grup sayımları ve filtre doğrulaması; motor akış testi, tip kontrolü, üretim derlemesi.

İş/pazarlama genişletmesi doğrulandı: 25 web + 39 gerçek PostgreSQL testi (64 toplam), başarılı üretim derlemesi, web 28 / db 5 mevcut tip hatası korundu. Gerçek AI sağlayıcı çağrısı yapılmadı; canlıya dağıtılmadı.
