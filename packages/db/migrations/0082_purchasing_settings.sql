CREATE TABLE IF NOT EXISTS "purchasing_settings" (
  "tenant_id" uuid PRIMARY KEY NOT NULL,
  "auto_enabled" boolean DEFAULT false NOT NULL,
  "auto_send" boolean DEFAULT false NOT NULL,
  "ai_email" boolean DEFAULT false NOT NULL,
  "ai_instructions" text,
  "require_supplier_stock" boolean DEFAULT true NOT NULL,
  "last_run_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "purchasing_settings" ADD CONSTRAINT "purchasing_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
