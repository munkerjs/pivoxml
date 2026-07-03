CREATE TYPE "public"."scrape_event_kind" AS ENUM('fetch_error', 'selector_miss', 'price_change', 'repriced', 'run_summary');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "scrape_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"target_id" uuid NOT NULL,
	"link_id" uuid,
	"msc_id" uuid,
	"kind" "scrape_event_kind" NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"old_value" numeric(14, 4),
	"new_value" numeric(14, 4),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "scrape_events" ADD CONSTRAINT "scrape_events_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "scrape_events" ADD CONSTRAINT "scrape_events_target_id_scrape_targets_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."scrape_targets"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "scrape_events" ADD CONSTRAINT "scrape_events_link_id_competitor_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."competitor_links"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "scrape_events" ADD CONSTRAINT "scrape_events_msc_id_master_stock_cards_id_fk" FOREIGN KEY ("msc_id") REFERENCES "public"."master_stock_cards"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "scrape_events_tenant_idx" ON "scrape_events" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "scrape_events_target_idx" ON "scrape_events" USING btree ("target_id","created_at");