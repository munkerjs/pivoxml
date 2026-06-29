CREATE TABLE IF NOT EXISTS "dev_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"note_date" timestamp with time zone DEFAULT now() NOT NULL,
	"title" text NOT NULL,
	"category" text DEFAULT 'genel' NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "dev_notes_date_idx" ON "dev_notes" USING btree ("note_date");