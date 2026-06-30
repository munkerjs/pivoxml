"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  createRule, updateRule, deleteRules as dbDeleteRules,
  createCondition, deleteConditions as dbDeleteConds,
  getRulesWithConditions, listMappings, ruleMatches,
  type ActionType, type ConditionLogic, type OperatorKey,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { fetchFeedSampleForFeed } from "../../xmlActions";
import type { ParsedProduct } from "@/lib/feeds/xml";

export async function saveRule(feedId: string, formData: FormData): Promise<void> {
  const tid = await currentTenantId();
  if (!tid) return;
  const id = String(formData.get("id") ?? "");
  const data = {
    feedId,
    name: String(formData.get("name") ?? "").trim() || "Kural",
    isActive: formData.get("isActive") === "on",
    priority: Number(formData.get("priority") ?? 0) || 0,
    conditionLogic: (String(formData.get("conditionLogic") ?? "and")) as ConditionLogic,
    actionType: (String(formData.get("actionType") ?? "skip")) as ActionType,
    actionConfig: {
      field: String(formData.get("actionField") ?? "") || undefined,
      value: String(formData.get("actionValue") ?? "") || undefined,
    },
  };
  if (id) {
    await updateRule(tid, id, data);
    revalidatePath(`/feeds/${feedId}/rules/${id}`);
    revalidatePath(`/feeds/${feedId}/rules`);
    return;
  }
  const r = await createRule(tid, data);
  redirect(`/feeds/${feedId}/rules/${r.id}`);
}

export async function removeRule(feedId: string, id: string): Promise<void> {
  const tid = await currentTenantId();
  if (!tid) return;
  await dbDeleteRules(tid, [id]);
  revalidatePath(`/feeds/${feedId}/rules`);
}

export async function saveCondition(feedId: string, ruleId: string, formData: FormData): Promise<void> {
  const tid = await currentTenantId();
  if (!tid) return;
  await createCondition(tid, {
    ruleId,
    sourcePath: String(formData.get("sourcePath") ?? "").trim(),
    operator: (String(formData.get("operator") ?? "eq")) as OperatorKey,
    compareValue: String(formData.get("compareValue") ?? "") || null,
    sortOrder: Number(formData.get("sortOrder") ?? 0) || 0,
  });
  revalidatePath(`/feeds/${feedId}/rules/${ruleId}`);
}

export async function removeCondition(feedId: string, ruleId: string, id: string): Promise<void> {
  const tid = await currentTenantId();
  if (!tid) return;
  await dbDeleteConds(tid, [id]);
  revalidatePath(`/feeds/${feedId}/rules/${ruleId}`);
}

export interface AbResult {
  found: boolean;
  included?: boolean;
  results?: { name: string; matched: boolean; actionType: string }[];
  error?: string;
}

export async function abTestRules(feedId: string, matchValue: string): Promise<AbResult> {
  const tid = await currentTenantId();
  if (!tid) return { found: false, error: "Oturum bulunamadı." };
  if (!matchValue.trim()) return { found: false, error: "Bir eşleştirme değeri girin." };
  const sample = await fetchFeedSampleForFeed(feedId);
  if (!sample.ok || !sample.products) return { found: false, error: sample.error ?? "XML alınamadı." };
  const mappings = await listMappings(tid, feedId);
  const mvMap = mappings.find((m) => m.targetField === "matchValue");
  if (!mvMap || !mvMap.sourcePath) return { found: false, error: "matchValue eşlemesi tanımlı değil (Alan Eşleştirmeleri)." };
  const getVal = (product: ParsedProduct, path: string) => product.fields.find((f) => f.path === path)?.value ?? "";
  const product = sample.products.find((p) => getVal(p, mvMap.sourcePath) === matchValue.trim());
  if (!product) return { found: false, error: "Bu değere sahip ürün örnek veride bulunamadı." };
  const rules = (await getRulesWithConditions(tid, feedId)).filter((r) => r.isActive);
  const results = rules.map((r) => ({
    name: r.name,
    matched: ruleMatches(r.conditions, r.conditionLogic, (path) => getVal(product, path)),
    actionType: r.actionType,
  }));
  const included = !results.some((r) => r.actionType === "skip" && r.matched);
  return { found: true, included, results };
}
