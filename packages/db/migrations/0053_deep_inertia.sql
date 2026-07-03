CREATE TABLE IF NOT EXISTS "tenant_ai_settings" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"active_ai_model_id" uuid,
	"anthropic_key_enc" text,
	"openai_key_enc" text,
	"gemini_key_enc" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "tenant_ai_settings" ADD CONSTRAINT "tenant_ai_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
