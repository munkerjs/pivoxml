-- Dükkân/tedarikçi adresine il + ilçe
ALTER TABLE "suppliers" ADD COLUMN IF NOT EXISTS "city" text;
ALTER TABLE "suppliers" ADD COLUMN IF NOT EXISTS "district" text;
