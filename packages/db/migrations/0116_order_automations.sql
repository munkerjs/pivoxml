-- Sipariş Otomasyonları: koşul+aksiyon tabanlı kurallar. Yeni sipariş havuza düşünce değerlendirilir.
CREATE TABLE IF NOT EXISTS "order_automations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "enabled" boolean NOT NULL DEFAULT true,
  "logic" text NOT NULL DEFAULT 'and',
  "conditions" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "actions" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "fire_count" integer NOT NULL DEFAULT 0,
  "last_fired_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "order_automations_tenant_idx" ON "order_automations"("tenant_id", "enabled");

-- RLS (tenant izolasyonu — mevcut politika deseniyle aynı)
ALTER TABLE "order_automations" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY "tenant_isolation" ON "order_automations"
    USING (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid)
    WITH CHECK (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
