"use server";
import { eq } from "drizzle-orm";
import { getDb, schema, listUsersPage, deleteUsers, type UserRow } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import type { DataGridQuery } from "@/components/common/DataGrid";

export async function fetchUsersPage(q: DataGridQuery): Promise<{ rows: UserRow[]; total: number }> {
  await requirePlatformAdmin();
  return listUsersPage({
    pageIndex: q.pageIndex,
    pageSize: q.pageSize,
    sort: q.sorting[0],
    search: q.globalFilter || undefined,
  });
}

export async function togglePlatformAdmin(userId: string, makeAdmin: boolean): Promise<void> {
  const admin = await requirePlatformAdmin();
  if (!makeAdmin && admin.userId === userId) throw new Error("CANNOT_DEMOTE_SELF");
  await getDb().update(schema.users).set({ isPlatformAdmin: makeAdmin }).where(eq(schema.users.id, userId));
}

export async function bulkDeleteUsers(ids: string[]): Promise<void> {
  const admin = await requirePlatformAdmin();
  const others = ids.filter((id) => id !== admin.userId); // never delete self
  await deleteUsers(others);
}
