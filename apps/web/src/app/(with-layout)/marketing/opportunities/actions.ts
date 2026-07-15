"use server";
import {
  getOpportunityCategories, listPotentialProductsPage, getOpportunityWeights, updateOpportunityWeights,
  type OpportunityWeights, type OppMarginType, type OpportunityCategory, type PotentialProductRow,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export interface Margin { type: OppMarginType; value: number }

export async function fetchOpportunityCategories(margin: Margin): Promise<OpportunityCategory[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const weights = await getOpportunityWeights(tid);
  return getOpportunityCategories(tid, { targetMarginType: margin.type, targetMarginValue: margin.value, weights });
}

export async function fetchPotentialProducts(args: { pageIndex: number; pageSize: number; margin: Margin; category?: string; search?: string }): Promise<{ rows: PotentialProductRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  const weights = await getOpportunityWeights(tid);
  return listPotentialProductsPage(tid, {
    pageIndex: args.pageIndex, pageSize: args.pageSize,
    targetMarginType: args.margin.type, targetMarginValue: args.margin.value,
    weights, category: args.category, search: args.search,
  });
}

export async function fetchOpportunityWeights(): Promise<OpportunityWeights | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return getOpportunityWeights(tid);
}

export async function saveOpportunityWeights(patch: Partial<OpportunityWeights>): Promise<{ ok: true; weights: OpportunityWeights } | { ok: false; error: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok" };
  const weights = await updateOpportunityWeights(tid, patch);
  return { ok: true, weights };
}
