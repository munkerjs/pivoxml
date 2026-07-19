-- Kalıcı "site senkronu bekliyor" kuyruğu — review bulgularıyla düzeltilmiş tasarım:
-- pending_at: verisi değişen yayının işareti. last_synced'i SİLMEZ (silseydik alreadySynced
--   değer-değişmedi kontrolü boşa düşer, ör. repricing'li üründe her turda gereksiz PUT atılırdı).
--   Temizleme CAS'lidir: yalnız okunan pending_at hâlâ aynıysa silinir → drain ile feed kuyruğu
--   yarışırsa yeni işaret asla kaybolmaz (yeni fiyat kesin gönderilir).
-- sync_attempts + last_sync_attempt_at: üstel geri çekilme (5dk × 2^n, tavan ~5 saat).
--   Bunlar olmadan kalıcı başarısız yazım (WAF/kapalı site) her 5 dk'da sonsuza dek
--   HTTP + log üretirdi (~115K istek/gün). Başarıda ikisi de sıfırlanır.
alter table msc_publications add column if not exists pending_at timestamptz;
alter table msc_publications add column if not exists sync_attempts integer not null default 0;
alter table msc_publications add column if not exists last_sync_attempt_at timestamptz;

-- Drain taraması "bekleyen" satırları arar; bekleyen azdır → kısmi index yeterli ve ucuz.
create index if not exists msc_publications_pending_idx
  on msc_publications (tenant_id, pending_at) where pending_at is not null;
