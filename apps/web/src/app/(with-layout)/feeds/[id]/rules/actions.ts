"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  createRule, updateRule, deleteRules as dbDeleteRules,
  createCondition, deleteConditions as dbDeleteConds,
  getRulesWithConditions, listMappings, ruleMatches, getFeedSampleCache, evaluateRuleCondition, mapProduct, applyRuleAction, PRODUCT_FIELDS,
  type RuleConditionEvaluation, type FeedSampleCache,
  type ActionType, type ConditionLogic, type OperatorKey,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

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

interface CacheInfo { cachedAt: string | null; stale: boolean }
export interface RuleTestSamples extends CacheInfo {
  samples: { index: number; label: string }[];
  error?: string;
}
export interface AbResult {
  found: boolean;
  included?: boolean;
  cachedAt?: string | null;
  stale?: boolean;
  results?: { name: string; matched: boolean; actionType: string; conditions: RuleConditionEvaluation[];
    /** Kural uygulanınca değişen eşlenmiş alan (ör. Fiyat 1,94 → 2,94). Gerçek içe aktarmayla aynı sıra/hesap. */
    effect?: { field: string; label: string; from: string; to: string } | null }[];
  error?: string;
}
const NO_CACHE = "Kayıtlı örnek önbellek bulunamadı. Çevrimdışı test yapılamıyor; tedarikçiye istek gönderilmedi.";
const getVal = (product: FeedSampleCache["products"][number], path: string) => product.fields.find((f) => f.path === path)?.value ?? "";
const cacheInfo = (cachedAt: Date | null): CacheInfo => ({
  cachedAt: cachedAt?.toISOString() ?? null,
  stale: !cachedAt || Date.now() - cachedAt.getTime() >= 30 * 60 * 1000,
});

/** Yalnız veritabanındaki örnek; süresi dolsa bile XML indirilmez. */
export async function listRuleTestSamples(feedId: string): Promise<RuleTestSamples> {
  const tid = await currentTenantId();
  if (!tid) return { samples: [], cachedAt: null, stale: true, error: "Oturum bulunamadı." };
  const { cache, cachedAt } = await getFeedSampleCache(tid, feedId);
  const info = cacheInfo(cachedAt);
  if (!cache?.products.length) return { ...info, samples: [], error: NO_CACHE };
  const mappings = await listMappings(tid, feedId);
  const skuPath = mappings.find((m) => m.targetField === "matchValue")?.sourcePath;
  const namePath = mappings.find((m) => m.targetField === "name")?.sourcePath;
  return { ...info, samples: cache.products.map((product, index) => ({
    index,
    label: [skuPath ? getVal(product, skuPath) : "", namePath ? getVal(product, namePath) : ""].filter(Boolean).join(" — ") || `Örnek ürün ${index + 1}`,
  })) };
}

export async function abTestRules(feedId: string, matchValue: string, sampleIndex?: number): Promise<AbResult> {
  const tid = await currentTenantId();
  if (!tid) return { found: false, error: "Oturum bulunamadı." };
  const { cache, cachedAt } = await getFeedSampleCache(tid, feedId);
  const info = cacheInfo(cachedAt);
  if (!cache?.products.length) return { ...info, found: false, error: NO_CACHE };
  let product: FeedSampleCache["products"][number] | undefined;
  if (sampleIndex !== undefined) {
    if (Number.isInteger(sampleIndex) && sampleIndex >= 0) product = cache.products[sampleIndex];
  } else {
    if (!matchValue.trim()) return { ...info, found: false, error: "Önbellekten bir ürün seçin veya eşleştirme değeri girin." };
    const mappings = await listMappings(tid, feedId);
    const mvMap = mappings.find((m) => m.targetField === "matchValue");
    if (!mvMap?.sourcePath) return { ...info, found: false, error: "matchValue eşlemesi tanımlı değil. Önbellek listesinden ürün seçebilirsiniz." };
    product = cache.products.find((p) => getVal(p, mvMap.sourcePath) === matchValue.trim());
  }
  if (!product) return { ...info, found: false, error: "Bu ürün kayıtlı örnek önbellekte bulunamadı." };
  const selected = product;
  const rules = (await getRulesWithConditions(tid, feedId)).filter((r) => r.isActive);
  // İçe aktarmadaki gibi: ürün önce alan eşlemesiyle eşlenir, eşleşen kurallar öncelik sırasıyla uygulanır.
  let mapped = mapProduct(selected.fields, await listMappings(tid, feedId)).product;
  let stopped = false;
  const label = (k: string) => PRODUCT_FIELDS.find((f) => f.key === k)?.label ?? k;
  const results = rules.map((r) => {
    const matched = ruleMatches(r.conditions, r.conditionLogic, (path) => getVal(selected, path));
    let effect: { field: string; label: string; from: string; to: string } | null = null;
    if (matched && !stopped) {
      const field = r.actionConfig?.field ?? "";
      const res = applyRuleAction(mapped, r.actionType, r.actionConfig);
      if (res.skip) stopped = true;
      else {
        if (field && (mapped[field] ?? "") !== (res.product[field] ?? "")) effect = { field, label: label(field), from: mapped[field] ?? "", to: res.product[field] ?? "" };
        mapped = res.product;
      }
    }
    return { name: r.name, matched, actionType: r.actionType, conditions: r.conditions.map((c) => evaluateRuleCondition(c, (path) => getVal(selected, path))), effect };
  });
  const included = !results.some((r) => r.actionType === "skip" && r.matched);
  return { ...info, found: true, included, results };
}
