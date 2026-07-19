import { beforeAll, afterAll, expect, test } from "vitest";
import { sql } from "drizzle-orm";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

// GENEL RLS KAPSAM TESTİ — veri-güdümlü değişmez (invariant):
// "tenant_id sütunu olan HER public tablo, tenant_isolation politikasına + ENABLE + FORCE
//  ROW LEVEL SECURITY'ye sahip olmalı." Bu test elle bakımlı 0000_rls.sql dizisini denetler;
// yeni bir tenant tablosu diziye eklenmeden gelirse KIRILIR. (2026-07: 19 tablo unutulmuştu.)
let h: TestDb;
beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb(); // schema + rls/0000_rls.sql migration'larını çalıştırır
}, 120_000);
afterAll(async () => { await h.stop(); });

// Global (tenant_id'siz) tablolar bilinçli olarak RLS dışı — dizide de olmamalılar.
const INTENTIONAL_GLOBAL = new Set([
  "tenants", "users", "packages", "platform_settings", "dev_notes", "ai_models",
  "legal_documents", "mail_templates", "__drizzle_migrations",
]);

test("tenant_id'li her tablonun tenant_isolation politikası var", async () => {
  const res = await h.db.execute(sql`
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and exists (
        select 1 from information_schema.columns col
        where col.table_schema = 'public' and col.table_name = c.relname
          and col.column_name = 'tenant_id')
      and not exists (
        select 1 from pg_policies p
        where p.schemaname = 'public' and p.tablename = c.relname
          and p.policyname = 'tenant_isolation')
    order by c.relname
  `);
  const rows = (res as unknown as { rows?: { relname: string }[] }).rows ?? (res as unknown as { relname: string }[]);
  const offenders = rows.map((r) => r.relname);
  // Hata mesajı doğrudan eksik tablo(lar)ı gösterir → 0000_rls.sql dizisine eklenmeli.
  expect(offenders, `RLS politikası EKSİK tenant tablo(lar)ı — 0000_rls.sql dizisine ekle: ${offenders.join(", ")}`).toEqual([]);
});

test("tenant_id'li her tablo ENABLE + FORCE ROW LEVEL SECURITY", async () => {
  const res = await h.db.execute(sql`
    select c.relname, c.relrowsecurity, c.relforcerowsecurity
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and exists (
        select 1 from information_schema.columns col
        where col.table_schema = 'public' and col.table_name = c.relname
          and col.column_name = 'tenant_id')
      and (c.relrowsecurity = false or c.relforcerowsecurity = false)
    order by c.relname
  `);
  const rows = (res as unknown as { rows?: { relname: string }[] }).rows ?? (res as unknown as { relname: string }[]);
  const offenders = rows.map((r) => r.relname);
  expect(offenders, `RLS ENABLE/FORCE eksik: ${offenders.join(", ")}`).toEqual([]);
});

test("politikanın ifadesi kanonik (elle yazılmış sapma yok)", async () => {
  // Tüm tenant_isolation politikaları aynı tenant_id = current_setting(...) ifadesini kullanmalı;
  // biri farklı yazılırsa (ör. yanlış GUC adı) sessiz izolasyon açığı doğar.
  const res = await h.db.execute(sql`
    select distinct qual from pg_policies
    where schemaname = 'public' and policyname = 'tenant_isolation' and qual is not null
  `);
  const rows = (res as unknown as { rows?: { qual: string }[] }).rows ?? (res as unknown as { qual: string }[]);
  for (const r of rows) {
    expect(r.qual).toContain("current_setting('app.current_tenant_id'");
    expect(r.qual).toContain("tenant_id");
  }
});

test("INTENTIONAL_GLOBAL listesi güncel — genişleyen global tablo fark edilsin", async () => {
  // tenant_id'siz tablolar bilinçli global; listeye yeni ekleme olursa (yeni global tablo)
  // burada görünür, gözden geçirilir. Bu, "her yeni tablo bilinçli sınıflandırılsın" kapısıdır.
  const res = await h.db.execute(sql`
    select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind='r'
      and not exists (select 1 from information_schema.columns col
        where col.table_schema='public' and col.table_name=c.relname and col.column_name='tenant_id')
    order by c.relname
  `);
  const rows = (res as unknown as { rows?: { relname: string }[] }).rows ?? (res as unknown as { relname: string }[]);
  const unknown = rows.map((r) => r.relname).filter((t) => !INTENTIONAL_GLOBAL.has(t));
  expect(unknown, `tenant_id'siz ama INTENTIONAL_GLOBAL'de olmayan tablo(lar) — tenant-scoped mu olmalı? ${unknown.join(", ")}`).toEqual([]);
});
