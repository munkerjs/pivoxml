CREATE TABLE IF NOT EXISTS "marketplace_commissions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "marketplace_type" text DEFAULT 'trendyol' NOT NULL,
  "category" text NOT NULL,
  "rate" numeric(5, 2) DEFAULT '0' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "marketplace_commissions" ADD CONSTRAINT "marketplace_commissions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketplace_commissions_tenant_idx" ON "marketplace_commissions" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "marketplace_commissions_uniq" ON "marketplace_commissions" USING btree ("tenant_id","marketplace_type","category");
