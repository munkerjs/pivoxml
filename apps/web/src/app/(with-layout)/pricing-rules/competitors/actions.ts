"use server";
import {
  listScrapeTargets, createScrapeTarget, updateScrapeTarget, deleteScrapeTarget,
  listRepricingRules, createRepricingRule, updateRepricingRule, deleteRepricingRule, listScrapeEvents, getBrandCategoryFacets,
  type ScrapeTargetRow, type ScrapeTargetInput, type RepricingRuleRow, type RepricingRuleInput, type ScrapeEventRow, type BrandCategoryFacets,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { enqueueScrape } from "@/lib/scraper/queue";

export async function getTargets(): Promise<ScrapeTargetRow[]> { const t = await currentTenantId(); return t ? listScrapeTargets(t) : []; }
export async function saveTarget(id: string | null, input: ScrapeTargetInput & { name: string }): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId(); if (!t) return { ok: false, error: "Oturum yok." };
  if (id) await updateScrapeTarget(t, id, input); else await createScrapeTarget(t, input); return { ok: true };
}
export async function removeTarget(id: string): Promise<{ ok: boolean }> { const t = await currentTenantId(); if (!t) return { ok: false }; await deleteScrapeTarget(t, id); return { ok: true }; }
export async function runTargetNow(id: string): Promise<{ ok: boolean }> { const t = await currentTenantId(); if (!t) return { ok: false }; await enqueueScrape({ tenantId: t, targetId: id, trigger: "manual" }); return { ok: true }; }
export async function getTargetEvents(targetId: string): Promise<ScrapeEventRow[]> { const t = await currentTenantId(); return t ? listScrapeEvents(t, { targetId, limit: 60 }) : []; }

export async function getRules(): Promise<RepricingRuleRow[]> { const t = await currentTenantId(); return t ? listRepricingRules(t) : []; }
export async function saveRule(id: string | null, input: RepricingRuleInput & { name: string }): Promise<{ ok: boolean }> {
  const t = await currentTenantId(); if (!t) return { ok: false };
  if (id) await updateRepricingRule(t, id, input); else await createRepricingRule(t, input); return { ok: true };
}
export async function removeRule(id: string): Promise<{ ok: boolean }> { const t = await currentTenantId(); if (!t) return { ok: false }; await deleteRepricingRule(t, id); return { ok: true }; }
export async function getScopeFacets(): Promise<BrandCategoryFacets> { const t = await currentTenantId(); return t ? getBrandCategoryFacets(t) : { brands: [], categories: [] }; }
