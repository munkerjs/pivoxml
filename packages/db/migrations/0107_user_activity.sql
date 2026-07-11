-- Aktif oturumlar (JWT oturumlarının sunucu-yanı izi): sayfa gezintisinde upsert
CREATE TABLE IF NOT EXISTS "user_activity" (
  "user_id" uuid PRIMARY KEY,
  "email" text NOT NULL,
  "tenant_id" uuid,
  "path" text NOT NULL DEFAULT '',
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
