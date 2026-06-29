CREATE TABLE IF NOT EXISTS "legal_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"doc_type" "consent_doc_type" NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"version" text DEFAULT '1.0' NOT NULL,
	"body_html" text DEFAULT '' NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "legal_documents_doc_type_idx" ON "legal_documents" USING btree ("doc_type");