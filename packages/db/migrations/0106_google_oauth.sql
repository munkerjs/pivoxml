-- Google ile Giriş: OAuth istemci kimliği + şifreli secret
ALTER TABLE "platform_settings" ADD COLUMN IF NOT EXISTS "google_client_id" text;
ALTER TABLE "platform_settings" ADD COLUMN IF NOT EXISTS "google_client_secret_enc" text;
