ALTER TABLE "competitor_links" ALTER COLUMN "msc_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "competitor_links" ADD COLUMN "title" text;