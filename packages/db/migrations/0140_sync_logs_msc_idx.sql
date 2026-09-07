-- "Sırada Bekleyenler" son-hata alt-sorgusu channel_sync_logs'u (channel_id, msc_id, action) ile arıyor;
-- mevcut tek indeks (channel_id, created_at) msc_id/action içermediğinden eşleşme yoksa tüm kanal partisyonunu
-- (yüz binlerce satır) tarıyordu. Bu kompozit indeks aramayı tek probe'a indirir (created_at desc → LIMIT 1).
CREATE INDEX IF NOT EXISTS "sync_logs_channel_msc_action_idx"
  ON "channel_sync_logs" ("channel_id", "msc_id", "action", "created_at");
