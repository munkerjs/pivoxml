CREATE TABLE IF NOT EXISTS "platform_settings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"site_name" text DEFAULT 'Velocity' NOT NULL,
	"logo_url" text,
	"contact_email" text,
	"registration_open" boolean DEFAULT true NOT NULL,
	"require_email_verification" boolean DEFAULT false NOT NULL,
	"default_locale" text DEFAULT 'tr' NOT NULL,
	"default_currency" text DEFAULT 'TRY' NOT NULL,
	"exchange_rate_source" text DEFAULT 'tcmb' NOT NULL,
	"anthropic_api_key_enc" text,
	"smtp_host" text,
	"smtp_port" integer,
	"smtp_user" text,
	"smtp_pass_enc" text,
	"smtp_from" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
