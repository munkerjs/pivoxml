"use server";
import { listPricingRules, createPricingRule, updatePricingRule, deletePricingRules, searchMscBySku, listPublishedMscMatchFields, markPublicationsPendingSync, type PricingRuleInput, type PricingRuleRow, type MscSkuHit } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { ruleMatches, type PrRule } from "@/lib/msc/pricingRules";
import { recomputeReprices } from "@/lib/scraper/repriceRun";

export async function searchProductsForRule(query: string): Promise<MscSkuHit[]> {
  const tid = await currentTenantId();
  if (!tid || !query.trim()) return [];
  return searchMscBySku(tid, query.trim(), 20);
}

export async function fetchPricingRules(): Promise<PricingRuleRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listPricingRules(tid);
}

/** Kural değişince: kuralın kapsadığı KANALLARIN yayınlarından, kuralın KOŞULLARINA uyan ürünleri "site
 *  senkronu bekliyor" işaretle → drain arka planda YALNIZ fiyatı değişenleri gönderir (force değil) ve
 *  "Güncelleme Sırası" ekranında görünür. Döndürülen = işaretlenen ürün sayısı. */
async function markMatchingPublishedPending(tid: string, rule: PricingRuleInput): Promise<number> {
  if (rule.conditions.length === 0) return 0;
  const pr: PrRule = {
    id: "_", name: rule.name, channelIds: rule.channelIds ?? [],
    conditionLogic: rule.conditionLogic ?? "and", effectType: rule.effectType, effectValue: rule.effectValue,
    priority: rule.priority ?? 0, isActive: true, // eşleştirme yalnız KOŞULLARA bakar (ruleMatches isActive'i okumaz)
    conditions: rule.conditions.map((c) => ({ field: c.field, operator: c.operator, value: c.value })),
  };
  const products = await listPublishedMscMatchFields(tid, pr.channelIds);
  const ids = products.filter((p) => ruleMatches(pr, p)).map((p) => p.mscId);
  return ids.length ? markPublicationsPendingSync(tid, ids) : 0;
}

export async function savePricingRule(id: string | null, input: PricingRuleInput, expectedUpdatedAt?: string): Promise<{ ok: boolean; error?: string; queued?: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!input.name.trim()) return { ok: false, error: "Kural adı gerekli." };
  if (input.conditions.length === 0) return { ok: false, error: "En az bir koşul ekleyin." };
  try {
    if (id && !expectedUpdatedAt) return {ok:false,error:"Kural sürümü eksik. Sayfayı yenileyip tekrar deneyin."};
    // Düzenlemede ESKİ koşullara uyan ürünler de yeniden fiyatlanmalı (kapsamdan çıkanlar eski fiyatta kalmasın).
    const prev = id ? (await listPricingRules(tid)).find((r) => r.id === id) : undefined;
    if (id) await updatePricingRule(tid, id, input, expectedUpdatedAt);
    else await createPricingRule(tid, input);
    // Yalnız bu kuralın kapsadığı ürünleri güncelleme sırasına al (tüm yayını force-push ETME).
    const marked = (await markMatchingPublishedPending(tid, input)) + (prev ? await markMatchingPublishedPending(tid, prev) : 0);
    // Site fiyatı değişti → rakip otomatik fiyatı (rakibe göre konum) yeni fiyata göre hemen yeniden hesaplanır.
    try { await recomputeReprices(tid); } catch { /* sonraki çekimde toparlar */ }
    return { ok: true, queued: marked > 0 };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function removePricingRule(id: string): Promise<{ ok: boolean; queued?: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  // Silmeden ÖNCE kuralın koşullarını al: kural kalkınca o ürünlerin fiyatı değişir → yeniden fiyatlanmalı.
  const rule = (await listPricingRules(tid)).find((r) => r.id === id);
  await deletePricingRules(tid, [id]);
  const marked = rule ? await markMatchingPublishedPending(tid, rule) : 0;
  try { await recomputeReprices(tid); } catch { /* sonraki çekimde toparlar */ }
  return { ok: true, queued: marked > 0 };
}

/** Toplu işlem: taslak yalnız istemcide kalır; son onay tek transaction ile uygulanır. */
export async function applyPricingRuleSiteSplit(input: import("@velocity/db").PricingRuleSiteSplitInput): Promise<
  {ok:true;changed:number;created:number;queued:number} | {ok:false;error:string}
> {
  const tid = await currentTenantId();
  if (!tid) return {ok:false,error:"Oturum yok."};
  try {
    const { splitPricingRulesForSite } = await import("@velocity/db");
    const result = await splitPricingRulesForSite(tid,input,ruleMatches);
    try { await recomputeReprices(tid); } catch { /* sonraki çekimde toparlar */ }
    return {ok:true,...result};
  } catch(error) {
    return {ok:false,error:error instanceof Error ? error.message : "İşlem uygulanamadı."};
  }
}
