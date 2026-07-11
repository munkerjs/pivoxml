"use server";
import { revalidatePath } from "next/cache";
import { createMapping, updateMapping, deleteMappings as dbDelete, type MappingInput, type MultiValueStrategy, type TransformKey, type CombineMode } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function saveMapping(feedId: string, formData: FormData): Promise<void> {
  const tid = await currentTenantId();
  if (!tid) return;
  const id = String(formData.get("id") ?? "");
  const transforms = formData.getAll("transforms").map(String) as TransformKey[];
  const sourcePaths = formData.getAll("sourcePaths").map((s) => String(s).trim()).filter(Boolean);
  const data: MappingInput = {
    feedId,
    targetField: String(formData.get("targetField") ?? ""),
    sourcePath: sourcePaths[0] ?? "",
    sourcePaths: sourcePaths.length > 1 ? sourcePaths : null,
    combineMode: (String(formData.get("combineMode") ?? "join")) as CombineMode,
    combineSeparator: String(formData.get("combineSeparator") ?? ""),
    isAttribute: formData.get("isAttribute") === "on",
    multiValueStrategy: (String(formData.get("multiValueStrategy") ?? "direct")) as MultiValueStrategy,
    defaultValue: String(formData.get("defaultValue") ?? "") || null,
    affixValue: String(formData.get("affixValue") ?? "") || null,
    affixSide: (String(formData.get("affixSide") ?? "right")) as "left" | "right",
    stripText: String(formData.get("stripText") ?? "") || null,
    transforms,
    required: formData.get("required") === "on",
    sortOrder: Number(formData.get("sortOrder") ?? 0) || 0,
  };
  if (id) await updateMapping(tid, id, data);
  else await createMapping(tid, data);
  revalidatePath(`/feeds/${feedId}/mappings`);
}

export async function removeMapping(feedId: string, id: string): Promise<void> {
  const tid = await currentTenantId();
  if (!tid) return;
  await dbDelete(tid, [id]);
  revalidatePath(`/feeds/${feedId}/mappings`);
}
