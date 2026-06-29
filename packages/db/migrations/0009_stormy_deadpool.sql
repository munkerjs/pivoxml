CREATE TYPE "public"."company_type" AS ENUM('sahis', 'kurumsal');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"legal_title" text,
	"owner_name" text,
	"tax_office" text,
	"tax_number" text,
	"company_type" "company_type" DEFAULT 'kurumsal' NOT NULL,
	"website" text,
	"company_address" text,
	"return_warehouse_address" text,
	"about" text,
	"phone1" text,
	"phone2" text,
	"email" text,
	"tech_contact_name" text,
	"tech_contact_email" text,
	"tech_contact_phone" text,
	"status" boolean DEFAULT true NOT NULL,
	"xml_integration_active" boolean DEFAULT true NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"default_profit_margin" numeric(6, 2),
	"avg_delivery_days" integer,
	"employee_count" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "suppliers_tenant_idx" ON "suppliers" USING btree ("tenant_id");