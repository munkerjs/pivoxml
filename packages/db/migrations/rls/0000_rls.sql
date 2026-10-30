CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Tenant isolation via Row-Level Security.
--
-- Postgres superusers (and BYPASSRLS roles) ignore RLS policies entirely, so a
-- policy alone is not enough: the application must run tenant queries under a
-- restricted role. We create `velocity_app` (no login, no superuser, no
-- bypass) and the scoped client switches to it per transaction via
-- `SET LOCAL ROLE velocity_app` together with `app.current_tenant_id`.
--
-- Tables WITHOUT a tenant_id (tenants, users) are intentionally excluded:
--   * `tenants` is filtered by application/admin logic.
--   * `users` are global accounts (a user can belong to many tenants).
--
-- This script is idempotent so it can be re-applied safely.

-- 1. Restricted application role (RLS applies to it).
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'velocity_app') THEN
    CREATE ROLE velocity_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO velocity_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO velocity_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO velocity_app;

-- 2. Enable + force RLS and (re)create the tenant-isolation policy.
DO $$
DECLARE
  t text;
BEGIN
  -- KAPSAM KURALI: tenant_id sütunu olan HER tablo bu dizide olmalı. Aşağıdaki
  -- "genel katalog testi" (packages/db/test/rls-coverage.test.ts) bunu zorunlu kılar —
  -- yeni bir tenant tablosu eklendiğinde diziye eklenmezse test KIRILIR. Elle bakım hatası
  -- (2026-07: 19 tablo unutulmuştu — satın alma/komisyon/abonelik çapraz-tenant açıktı) tekrarlanmasın.
  FOREACH t IN ARRAY ARRAY[
    'memberships','invitations','audit_logs','job_runs','consents','suppliers','supplier_feeds','feed_field_mappings','feed_filter_rules','feed_filter_conditions','feed_products','feed_product_history','feed_runs','feed_run_events','master_stock_cards','channels','msc_publications','notifications','notification_reads','pricing_rules','pricing_rule_conditions','seo_plans', 'seo_items', 'seo_calls', 'seo_templates', 'product_analyses','scrape_targets','competitor_links','competitor_observations','repricing_rules','scrape_events','tenant_ai_settings','shipping_carriers','shipping_tiers','shipping_extras','custom_fields','blog_plans','blog_generated_posts','ai_visibility_targets','ai_visibility_prompts','ai_visibility_runs','ai_visibility_results','channel_reconcile_items','product_catalog','channel_sync_logs','supplier_portal','supplier_products','supplier_orders','supplier_catalog','discover_listings',
    -- 2026-07 kapsam düzeltmesi — önceden politikasız (çapraz-tenant okunabilir/yazılabilirdi):
    'purchase_orders','purchase_order_items','goods_receipts','goods_receipt_lines','purchasing_settings','supplier_activities','marketplace_commissions','subscriptions','payment_orders','company_profiles','smtp_settings','ai_usage_logs','user_activity',
    -- Ayrı migration'larda ENABLE edilmiş ama FORCE + tek-yer yönetimi için buraya alındı:
    'export_feeds','export_feed_items','orders','order_items','order_automations','order_shipments',
    -- 2026-08: marka-bazlı Yetkili Satıcı beyanı
    'brand_authorizations',
    -- 2026-08: AI ürün analizi (çalıştırma + ürün-başı verdict)
    'product_analysis_runs','product_analysis_items',
    -- 2026-09: Excel teklif yönetimi (0149 yalnız ENABLE ediyordu; FORCE + tek-yer yönetimi)
    'excel_profiles','excel_imports','excel_offers','excel_matches','excel_order_ledger',
    -- 2026-10: Desi Analizi
    'msc_desi_estimates','desi_analysis_rows','desi_analysis_settings',
    -- 2026-10: Site XML feedleri
    'site_products','site_feeds','platform_feeds','platform_feed_changes','platform_feed_hits',
    -- 2026-10: Geçici toplu değişiklik
    'msc_temp_changes','msc_temp_change_items',
    -- 2026-10: Ek AI sağlayıcı bağlantıları
    'tenant_ai_connections',
    -- 2026-10: Görsel Stüdyosu geçmişi
    'msc_studio_images',
    -- 2026-10: Banner Yönetimi
    'banner_templates','banners',
    -- 2026-10: Rekabet Analizi
    'competition_terms','competition_links','competition_groups','competition_group_members','competition_state','competitor_suggestions',
    -- 2026-10: Uyumlu ürünler
    'compat_groups','compat_group_items'
  ]
  LOOP
    -- Yalnız EKSİK olanı yapılandır: zaten açık RLS / doğru politika varsa ALTER/DROP/CREATE çalışmaz → tabloda kilit
    -- alınmaz. (Her deploy'da koşar; uzun çalışan bir worker sorgusu varken koşulsuz ALTER TABLE deadlock'a giriyordu.)
    IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = t AND c.relrowsecurity) THEN
      EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', t);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = t AND c.relforcerowsecurity) THEN
      EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', t);
    END IF;
    -- NULLIF(...,'') guards against a pooled connection where the custom GUC was
    -- registered by an earlier transaction and now reads back as '' (empty string),
    -- which would raise "invalid input syntax for type uuid" on the ::uuid cast.
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname = 'tenant_isolation'
                   AND qual LIKE '%NULLIF%app.current_tenant_id%' AND with_check LIKE '%NULLIF%app.current_tenant_id%') THEN
      EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I;', t);
      EXECUTE format($f$
        CREATE POLICY tenant_isolation ON %I
        USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
        WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
      $f$, t);
    END IF;
  END LOOP;
END $$;
