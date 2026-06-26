import { asc, count, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";

export interface UsersPageQuery {
  pageIndex: number;
  pageSize: number;
  sort?: { id: string; desc: boolean };
  search?: string;
}

export interface UserRow {
  id: string;
  email: string;
  name: string | null;
  isPlatformAdmin: boolean;
  createdAt: Date;
  memberCount: number;
}

export async function listUsersPage(
  q: UsersPageQuery,
  db: Database = getDb(),
): Promise<{ rows: UserRow[]; total: number }> {
  const where: SQL | undefined = q.search
    ? or(ilike(schema.users.email, `%${q.search}%`), ilike(schema.users.name, `%${q.search}%`))
    : undefined;

  const [{ value: total }] = await db
    .select({ value: count() })
    .from(schema.users)
    .where(where);

  const orderCol = q.sort?.id === "createdAt" ? schema.users.createdAt : schema.users.email;
  const order = q.sort?.desc ? desc(orderCol) : asc(orderCol);

  const rows = await db
    .select({
      id: schema.users.id,
      email: schema.users.email,
      name: schema.users.name,
      isPlatformAdmin: schema.users.isPlatformAdmin,
      createdAt: schema.users.createdAt,
      memberCount: count(schema.memberships.id),
    })
    .from(schema.users)
    .leftJoin(schema.memberships, eq(schema.memberships.userId, schema.users.id))
    .where(where)
    .groupBy(schema.users.id)
    .orderBy(order)
    .limit(q.pageSize)
    .offset(q.pageIndex * q.pageSize);

  return { rows, total };
}

export async function deleteUsers(ids: string[], db: Database = getDb()): Promise<void> {
  if (ids.length === 0) return;
  await db.delete(schema.users).where(inArray(schema.users.id, ids));
}
