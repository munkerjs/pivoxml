-- AI ürün analizi: çalıştırmalar + ürün-başı verdict/neden (Ürünler → AI Analizi).
CREATE TABLE IF NOT EXISTS "product_analysis_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "trigger" text NOT NULL DEFAULT 'manual',
  "status" text NOT NULL DEFAULT 'running',
  "scope" text NOT NULL DEFAULT '',
  "product_count" integer NOT NULL DEFAULT 0,
  "done_count" integer NOT NULL DEFAULT 0,
  "sellable_count" integer NOT NULL DEFAULT 0,
  "uncertain_count" integer NOT NULL DEFAULT 0,
  "avoid_count" integer NOT NULL DEFAULT 0,
  "error_message" text,
  "started_at" timestamptz NOT NULL DEFAULT now(),
  "finished_at" timestamptz
);
CREATE INDEX IF NOT EXISTS "pa_run_tenant_idx" ON "product_analysis_runs" ("tenant_id", "started_at");

CREATE TABLE IF NOT EXISTS "product_analysis_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "run_id" uuid NOT NULL REFERENCES "product_analysis_runs"("id") ON DELETE CASCADE,
  "feed_product_id" uuid,
  "name" text NOT NULL DEFAULT '',
  "brand" text,
  "category" text,
  "price_converted" numeric(14, 2),
  "stock" integer,
  "image" text,
  "score" integer,
  "verdict" text NOT NULL,
  "reason" text NOT NULL DEFAULT '',
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "pa_item_run_idx" ON "product_analysis_items" ("run_id");
CREATE INDEX IF NOT EXISTS "pa_item_run_verdict_idx" ON "product_analysis_items" ("run_id", "verdict");
