CREATE TYPE "public"."pricing_rule_effect" AS ENUM('percent', 'fixed');--> statement-breakpoint
CREATE TYPE "public"."pricing_rule_field" AS ENUM('sku', 'category', 'brand', 'name');--> statement-breakpoint
CREATE TYPE "public"."pricing_rule_logic" AS ENUM('and', 'or');--> statement-breakpoint
CREATE TYPE "public"."pricing_rule_operator" AS ENUM('eq', 'contains', 'starts_with', 'in_list', 'not_in_list');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pricing_rule_conditions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"rule_id" uuid NOT NULL,
	"field" "pricing_rule_field" NOT NULL,
	"operator" "pricing_rule_operator" NOT NULL,
	"value" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pricing_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"channel_id" uuid,
	"condition_logic" "pricing_rule_logic" DEFAULT 'and' NOT NULL,
	"effect_type" "pricing_rule_effect" DEFAULT 'percent' NOT NULL,
	"effect_value" numeric(12, 2) DEFAULT '0' NOT NULL,
	"priority" integer DEFAULT 100 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pricing_rule_conditions" ADD CONSTRAINT "pricing_rule_conditions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pricing_rule_conditions" ADD CONSTRAINT "pricing_rule_conditions_rule_id_pricing_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."pricing_rules"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pricing_rules" ADD CONSTRAINT "pricing_rules_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pricing_rules" ADD CONSTRAINT "pricing_rules_channel_id_channels_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."channels"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pricing_rule_conditions_rule_idx" ON "pricing_rule_conditions" USING btree ("rule_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pricing_rules_tenant_idx" ON "pricing_rules" USING btree ("tenant_id");