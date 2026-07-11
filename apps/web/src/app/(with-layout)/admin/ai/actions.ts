"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createAiModel, updateAiModel, deleteAiModels, listAiUsagePage, getAiTotalCostUsd, costByTenant, costByModel, type AiProviderKind, type AiUsageRow, type AiCostByTenant, type AiCostByModel } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";

/** Admin: tüm AI isteklerinin sayfalı logu (DataGrid fetcher). */
export async function fetchAiUsage(q: { pageIndex: number; pageSize: number }, filters: { status?: string; feature?: string }): Promise<{ rows: AiUsageRow[]; total: number }> {
  await requirePlatformAdmin();
  return listAiUsagePage({ pageIndex: q.pageIndex, pageSize: q.pageSize, status: filters.status || undefined, feature: filters.feature || undefined });
}

/** Admin: AI maliyet özeti (toplam + istek sayısı + müşteri kırılımı). */
export async function getAiCostSummary(): Promise<{ total: number; requestCount: number; byTenant: AiCostByTenant[]; byModel: AiCostByModel[] }> {
  await requirePlatformAdmin();
  const [total, page, byTenant, byModel] = await Promise.all([getAiTotalCostUsd(), listAiUsagePage({ pageIndex: 0, pageSize: 1 }), costByTenant(), costByModel()]);
  return { total, requestCount: page.total, byTenant, byModel };
}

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
