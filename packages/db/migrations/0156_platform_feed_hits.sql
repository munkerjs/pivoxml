-- Platform feed erişim günlüğü: feed adresini kim (bot/user-agent) ne zaman okudu, ne döndü (90 gün).
CREATE TABLE IF NOT EXISTS platform_feed_hits (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 feed_id uuid NOT NULL REFERENCES platform_feeds(id) ON DELETE CASCADE,
 bot text NOT NULL,                 -- sınıflandırılmış okuyucu (google_merchant, googlebot, meta, akakce, browser, other…)
 user_agent text NOT NULL DEFAULT '',
 ip text,
 status integer NOT NULL,           -- 200 / 304 (değişmemiş) / 404 (kapalı feed)
 bytes integer NOT NULL DEFAULT 0,  -- gönderilen gövde boyutu
 gzip boolean NOT NULL DEFAULT false,
 ms integer,                        -- yanıt süresi
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS platform_feed_hits_feed_idx ON platform_feed_hits(feed_id, created_at DESC);
CREATE INDEX IF NOT EXISTS platform_feed_hits_bot_idx ON platform_feed_hits(feed_id, bot, created_at DESC);
CREATE INDEX IF NOT EXISTS platform_feed_hits_tenant_idx ON platform_feed_hits(tenant_id);

DO $$ BEGIN
 ALTER TABLE platform_feed_hits ENABLE ROW LEVEL SECURITY;
 DROP POLICY IF EXISTS tenant_isolation ON platform_feed_hits;
 CREATE POLICY tenant_isolation ON platform_feed_hits USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='velocity_app') THEN
  GRANT SELECT, INSERT, UPDATE, DELETE ON platform_feed_hits TO velocity_app;
 END IF;
END $$;
