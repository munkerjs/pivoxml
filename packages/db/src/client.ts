import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

// Havuzu globalThis'te sakla: Next dev HMR modülü yeniden değerlendirdiğinde eski
// bağlantı havuzu öksüz kalıp "too many clients already"e yol açmasın — aynı havuz
// yeniden kullanılır. (Süreç başına tekildir; worker ve web kendi havuzlarını tutar.)
const globalForDb = globalThis as unknown as {
  __velocitySql?: ReturnType<typeof postgres>;
  __velocityDb?: Database;
};

function connectionUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return url;
}

/** Admin (unscoped) database handle. With RLS, tenant-owned tables return no rows
 * unless a tenant context is set, so use `withTenant` for tenant data. */
export function getDb(url: string = connectionUrl()): Database {
  if (!globalForDb.__velocityDb) {
    globalForDb.__velocitySql = postgres(url, { max: 5 });
    globalForDb.__velocityDb = drizzle(globalForDb.__velocitySql, { schema });
  }
  return globalForDb.__velocityDb;
}

/** Run `fn` inside a transaction scoped to `tenantId`. Switches to the restricted
 * `velocity_app` role (so superuser RLS bypass does not apply) and sets
 * app.current_tenant_id locally, so Postgres RLS policies filter every query to
 * that tenant. Both settings are transaction-local and reset on commit/rollback. */
export async function withTenant<T>(
  tenantId: string,
  fn: (tx: Database) => Promise<T>,
  database: Database = getDb(),
): Promise<T> {
  return database.transaction(async (tx) => {
    await tx.execute(sql`set local role velocity_app`);
    await tx.execute(
      sql`select set_config('app.current_tenant_id', ${tenantId}, true)`,
    );
    return fn(tx as unknown as Database);
  });
}

export async function closeDb(): Promise<void> {
  if (globalForDb.__velocitySql) {
    await globalForDb.__velocitySql.end();
    globalForDb.__velocitySql = undefined;
    globalForDb.__velocityDb = undefined;
  }
}
