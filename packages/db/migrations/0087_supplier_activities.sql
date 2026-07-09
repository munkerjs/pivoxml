CREATE TABLE IF NOT EXISTS "supplier_activities" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "supplier_id" uuid NOT NULL,
  "type" text DEFAULT 'note' NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "due_date" timestamp with time zone,
  "done" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "supplier_activities" ADD CONSTRAINT "supplier_activities_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "supplier_activities" ADD CONSTRAINT "supplier_activities_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_activities_supplier_idx" ON "supplier_activities" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_activities_tenant_idx" ON "supplier_activities" USING btree ("tenant_id");
