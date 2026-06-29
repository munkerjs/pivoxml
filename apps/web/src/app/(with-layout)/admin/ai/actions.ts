"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createAiModel, updateAiModel, deleteAiModels, type AiProviderKind } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";

export async function saveModel(formData: FormData): Promise<void> {
  await requirePlatformAdmin();
  const id = String(formData.get("id") ?? "");
  const data = {
    provider: (String(formData.get("provider") ?? "anthropic")) as AiProviderKind,
    modelId: String(formData.get("modelId") ?? "").trim(),
    label: String(formData.get("label") ?? "").trim() || String(formData.get("modelId") ?? ""),
    inputCostPer1m: String(formData.get("inputCostPer1m") ?? "0") || "0",
    outputCostPer1m: String(formData.get("outputCostPer1m") ?? "0") || "0",
    isActive: formData.get("isActive") === "on",
  };
  if (id) await updateAiModel(id, data);
  else await createAiModel(data);
  redirect("/admin/ai");
}

export async function deleteModel(id: string): Promise<void> {
  await requirePlatformAdmin();
  await deleteAiModels([id]);
  revalidatePath("/admin/ai");
}
