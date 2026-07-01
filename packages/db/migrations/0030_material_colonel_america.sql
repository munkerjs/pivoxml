ALTER TYPE "public"."feed_fx_source" ADD VALUE 'xml';--> statement-breakpoint
ALTER TABLE "supplier_feeds" ADD COLUMN "fx_xml_usd_attr" text;--> statement-breakpoint
ALTER TABLE "supplier_feeds" ADD COLUMN "fx_xml_eur_attr" text;--> statement-breakpoint
ALTER TABLE "supplier_feeds" ADD COLUMN "fx_xml_gbp_attr" text;