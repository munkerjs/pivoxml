-- Enable Row-Level Security and add tenant-scoping policies.
-- The scoped client sets app.current_tenant_id per transaction (SET LOCAL via set_config).
-- Tables WITHOUT a tenant_id (tenants, users) are intentionally excluded:
--   * `tenants` is filtered by application/admin logic.
--   * `users` are global accounts (a user can belong to many tenants).

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['memberships','invitations','audit_logs','job_runs']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', t);
    EXECUTE format($f$
      CREATE POLICY tenant_isolation ON %I
      USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
      WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
    $f$, t);
  END LOOP;
END $$;
