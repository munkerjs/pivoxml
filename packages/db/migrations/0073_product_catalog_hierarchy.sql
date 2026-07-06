ALTER TABLE "product_catalog" ADD COLUMN IF NOT EXISTS "parent_id" uuid;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "product_catalog" ADD CONSTRAINT "product_catalog_parent_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."product_catalog"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "product_catalog_parent_idx" ON "product_catalog" USING btree ("parent_id");--> statement-breakpoint
DROP INDEX IF EXISTS "product_catalog_uniq";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "product_catalog_uniq" ON "product_catalog" USING btree ("tenant_id","kind","value",(coalesce("parent_id", '00000000-0000-0000-0000-000000000000'::uuid)));
