"use server";
import { revalidatePath } from "next/cache";
import { createDevNote, deleteDevNote } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";

export async function addDevNote(formData: FormData): Promise<void> {
  await requirePlatformAdmin();
  const dateStr = String(formData.get("noteDate") ?? "").trim();
  await createDevNote({
    noteDate: dateStr ? new Date(dateStr) : new Date(),
    title: String(formData.get("title") ?? "").trim() || "Başlıksız",
    category: String(formData.get("category") ?? "genel").trim() || "genel",
    body: String(formData.get("body") ?? ""),
  });
  revalidatePath("/admin/dev-notes");
}

export async function removeDevNote(id: string): Promise<void> {
  await requirePlatformAdmin();
  await deleteDevNote(id);
  revalidatePath("/admin/dev-notes");
}
