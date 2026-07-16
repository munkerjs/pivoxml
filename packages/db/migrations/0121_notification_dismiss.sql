-- "Tüm Bildirimler" > çöp kutusu: bildirimi KULLANICI BAZINDA gizle.
-- notifications satırı silinmez: user_id null olan bildirimleri tenant'taki herkes paylaşır,
-- satırı silmek diğer kullanıcıların bildirimini de yok ederdi. Bunun yerine okundu takibinin
-- yapıldığı notification_reads'e "gizlendi" damgası koyuyoruz (gizlenen = okunmuş sayılır,
-- çünkü satırın kendisi zaten "okundu" kaydı → okunmamış rozeti kendiliğinden doğru kalır).
alter table notification_reads add column if not exists dismissed_at timestamptz;

-- Listeler "bu kullanıcı için gizlenmemiş" filtresiyle çalışacak.
create index if not exists notification_reads_dismissed_idx
  on notification_reads (user_id, notification_id) where dismissed_at is not null;
