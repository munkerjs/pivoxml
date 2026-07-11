// Aktif oturumlar: kullanıcı sayfa gezdikçe user_activity upsert edilir; admin son N dakikayı listeler.
import { desc, gte, eq, sql } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";

export interface ActiveSessionRow {
  userId: string; email: string; tenantId: string | null; tenantName: string | null;
  path: string; updatedAt: Date;
}

export async function touchUserActivity(
  input: { userId: string; email: string; tenantId?: string | null; path: string },
  db: Database = getDb(),
): Promise<void> {
  await db.insert(schema.userActivity).values({
    userId: input.userId, email: input.email, tenantId: input.tenantId ?? null,
    path: input.path.slice(0, 300), updatedAt: new Date(),
  }).onConflictDoUpdate({
    target: schema.userActivity.userId,
    set: { email: input.email, tenantId: input.tenantId ?? null, path: input.path.slice(0, 300), updatedAt: new Date() },
  });
}

/** Son `minutes` dakikada hareket etmiş oturumlar (en yeni üstte). */
export async function listActiveSessions(minutes = 15, db: Database = getDb()): Promise<ActiveSessionRow[]> {
  const a = schema.userActivity, t = schema.tenants;
  const since = new Date(Date.now() - minutes * 60_000);
  const rows = await db.select({
    userId: a.userId, email: a.email, tenantId: a.tenantId, tenantName: t.name,
    path: a.path, updatedAt: a.updatedAt,
  }).from(a).leftJoin(t, eq(t.id, a.tenantId))
    .where(gte(a.updatedAt, since)).orderBy(desc(a.updatedAt)).limit(200);
  return rows as ActiveSessionRow[];
}

/** Eski kayıtları temizler (30 günden yaşlı). */
export async function pruneUserActivity(db: Database = getDb()): Promise<void> {
  await db.execute(sql`DELETE FROM user_activity WHERE updated_at < now() - interval '30 days'`);
}
