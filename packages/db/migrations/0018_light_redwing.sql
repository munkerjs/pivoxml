CREATE TABLE IF NOT EXISTS "feed_field_mappings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"feed_id" uuid NOT NULL,
	"target_field" text NOT NULL,
	"source_path" text DEFAULT '' NOT NULL,
	"is_attribute" boolean DEFAULT false NOT NULL,
	"multi_value_strategy" text DEFAULT 'direct' NOT NULL,
	"default_value" text,
	"transforms" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"required" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "feed_field_mappings" ADD CONSTRAINT "feed_field_mappings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "feed_field_mappings" ADD CONSTRAINT "feed_field_mappings_feed_id_supplier_feeds_id_fk" FOREIGN KEY ("feed_id") REFERENCES "public"."supplier_feeds"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "feed_field_mappings_feed_idx" ON "feed_field_mappings" USING btree ("feed_id");