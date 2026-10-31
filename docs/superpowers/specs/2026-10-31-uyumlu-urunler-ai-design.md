# Uyumlu Ürünler — Yapay Zeka Eşleştirme (tasarım)

Tarih: 2026-10-31 · Durum: onaylandı (kullanıcı) · İlgili: `lib/compat/*`, `/msc/compatibility`, migration 0178

## Amaç

Kural motoru (`lib/compat/engine.ts`) yalnız 4 türü tanır (yazıcı/etiket/laminasyon/tahta kalemi). Yapay zeka her türlü
ürün için (süpürge → torba, telefon → kılıf, makine → sarf…) cihaz ↔ sarf/aksesuar uyumluluğu ÖNERİR; öneriler mevcut
onay akışına düşer (ekle/çıkar/başlık/onay/ret aynı pencere). Onaysız hiçbir şey siteye gitmez.

## Akış

1. **Kategori haritası** (`compat_category_map`): kategori yolları (sayılarıyla) parça parça (≈200/çağrı) AI'a gider →
   `{device, supply, kindKey, label, reverseLabel}` önerileri. Ekranda tablo: onayla / sil / elle ekle / düzelt.
   Bir cihaz kategorisine birden çok sarf kategorisi bağlanabilir. Taramada YALNIZ onaylı satırlar kullanılır.
   Yeniden çıkarma kararları korur (onaylı/reddedilen satır tekrar önerilmez).
2. **Tarama** (worker, kuyruk `compat-ai-runs`): onaylı haritadaki cihaz kategorilerinin kartları. Kart başına aday
   seçimi (saf): eşleşen sarf kategorilerinin kartlarından marka uyumu + model kodu / isim token benzerliğiyle en çok 40.
   Aday yoksa AI çağrısı YOK. AI'a cihaz + numaralı aday listesi; yanıt `{picks:[{i, reason, confidence}]}` — yalnız
   listedeki numaralar kabul edilir. Sonuç `compat_groups/items` (`source='ai'`, kind = harita `kindKey`, gerekçe =
   `reason`, skor = güven). Karar verilmiş (onay/ret) grup/kalem korunur; kural/elle kaynaklara dokunulmaz.
   Tahmin önce gösterilir (cihaz kartı / tahmini çağrı); kart bittikçe `compat_ai_scans` yazılır (tekrar-güvenli).
3. **Onay**: mevcut "Onay bekleyen" listesi + "Yapay zeka" rozeti, kalem gerekçesi; kaynak filtresi (Kural/AI/Elle).
4. **Otomatik** (ayar, varsayılan açık, saat seçilir): gece yeni/adı değişen cihaz kartları + haritadaki sarf
   kategorisine yeni kart gelmişse o cihazlar; gece başına üst sınır 500 kart. Girdi özeti (hash: ad+marka+kategori+aday
   kümesi) değişmemişse kart tekrar sorulmaz.

## Veri (migration 0179, RLS tenant_isolation)

- `compat_category_map(id, tenant_id, device_category, supply_category, kind_key, label, reverse_label, status
  suggested|approved|rejected, source ai|manual, created_at, updated_at)`, uniq `(tenant_id, device_category, supply_category)`.
- `compat_ai_scans(tenant_id, msc_id, input_hash, scanned_at, picks, error)`, PK `(tenant_id, msc_id)`.
- `compat_ai_state(tenant_id PK, settings jsonb {auto, hour}, last_run_at, last_stats jsonb)`.

## AI

Hesabın metin rotası (`generateText`, ücretsiz modeller önce; Rekabet hakemi gibi). Ücretsiz kota bitince
(`AiFreeExhaustedError`) bekle/bırak; art arda 3 hata → kalan kartlar sonraki tura. Merchant: başlıklarda "orijinal"/OEM
iddiası/abartı yok (istem + kod süzgeci).

## Kuyruk / deploy

`compat-ai-runs` her kart sonunda kaydeder, yalnız öneri tablolarına yazar → tekrar-güvenli (maxStalledCount 1);
CLAUDE.md deploy istisnalarına eklenir.

## Kapsam dışı

Yanlış kategorideki ürünleri yakalama (çözüm: haritaya ek kategori), katalog dışı ürün önerisi, onaysız gönderim.

## Test

Saf birimler: aday seçimi, istem kurma, yanıt doğrulama (aralık dışı numara, yinelenen, boş), kindKey slug, başlık süzgeci.
