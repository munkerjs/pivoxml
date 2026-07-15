"use server";
import {
  getOpportunityCategories, getOpportunityCategoryBounds, listPotentialProductsPage, getPotentialProductFacets,
  getOpportunityWeights, updateOpportunityWeights,
  type OpportunityWeights, type OppMarginType, type OpportunityCategory, type PotentialProductRow,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export interface Margin { type: OppMarginType; value: number }

export interface CategoryFilters {
  minCount?: number;
  productCountMin?: number; productCountMax?: number;
  scoreMin?: number; scoreMax?: number;
  dataQualityMin?: number; dataQualityMax?: number;
  profitMin?: number; profitMax?: number;
}

export interface ProductFilters {
  imageFilter?: "with" | "without"; brand?: string;
  priceMin?: number; priceMax?: number;
  stockMin?: number; stockMax?: number;
  scoreMin?: number; scoreMax?: number;
}

export async function fetchOpportunityCategories(args: { pageIndex: number; pageSize: number; margin: Margin; sort?: { id: string; desc: boolean }; search?: string; filters?: CategoryFilters }): Promise<{ rows: OpportunityCategory[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  const weights = await getOpportunityWeights(tid);
  return getOpportunityCategories(tid, {
    targetMarginType: args.margin.type, targetMarginValue: args.margin.value, weights,
    pageIndex: args.pageIndex, pageSize: args.pageSize, sort: args.sort, search: args.search,
    ...args.filters,
  });
}

export async function fetchOpportunityCategoryBounds(margin: Margin): Promise<{ productCountMax: number; profitMax: number }> {
  const tid = await currentTenantId();
  if (!tid) return { productCountMax: 0, profitMax: 0 };
  return getOpportunityCategoryBounds(tid, { targetMarginType: margin.type, targetMarginValue: margin.value });
}

export async function fetchPotentialProducts(args: { pageIndex: number; pageSize: number; margin: Margin; category?: string; search?: string; sort?: { id: string; desc: boolean }; filters?: ProductFilters }): Promise<{ rows: PotentialProductRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  const weights = await getOpportunityWeights(tid);
  return listPotentialProductsPage(tid, {
    pageIndex: args.pageIndex, pageSize: args.pageSize,
    targetMarginType: args.margin.type, targetMarginValue: args.margin.value,
    weights, category: args.category, search: args.search, sort: args.sort,
    ...args.filters,
  });
}

export async function fetchPotentialProductFacets(category?: string): Promise<{ brands: string[]; priceBounds: { min: number; max: number }; stockBounds: { min: number; max: number } }> {
  const tid = await currentTenantId();
  if (!tid) return { brands: [], priceBounds: { min: 0, max: 0 }, stockBounds: { min: 0, max: 0 } };
  return getPotentialProductFacets(tid, { category });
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
