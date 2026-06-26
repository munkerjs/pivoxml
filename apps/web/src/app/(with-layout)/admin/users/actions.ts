"use server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@velocity/db";
import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/adminGuard";

export async function togglePlatformAdmin(userId: string, makeAdmin: boolean): Promise<void> {
  const admin = await requirePlatformAdmin();
  if (!makeAdmin && admin.userId === userId) throw new Error("CANNOT_DEMOTE_SELF");
  await getDb()
    .update(schema.users)
    .set({ isPlatformAdmin: makeAdmin })
    .where(eq(schema.users.id, userId));
  revalidatePath("/admin/users");
}
