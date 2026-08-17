"use server";
import {
  getOpportunityCategories, getOpportunityCategoryBounds, listPotentialProductsPage, getPotentialProductFacets,
  getOpportunityWeights, updateOpportunityWeights, getChannelCredentials, getActiveAiConfigForTenant,
  type OpportunityWeights, type OppMarginType, type OpportunityCategory, type PotentialProductRow,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { bulkConvertToMsc } from "../../feeds/products/mscActions";
import { buildPublishPlan, smartBulkPublish } from "../../publish/planActions";

export interface Margin { type: OppMarginType; value: number }

/**
 * AI Vitrin Kurucu — tek-tuş kur: seçilen HAVUZ ürünlerini (poolIds) hedef marjla MSC'ye çevir → kendi
 * kategori-yollarından kategori AĞACINI + markaları planla → siteye kategori/marka açarak yayınla. Düz
 * bulkPublishManual'ın (kategori ağacı/marka kurmayan) yerine smartBulkPublish orkestrasyonunu kullanır.
 * useAi=true ağacı AI ile gruplar (deterministik virgüllü-yol yerine). Marj kartta uygulandığından
 * yayına ayrıca geçilmez.
 */
export async function buildStoreSmart(
  poolIds: string[], channelId: string, margin: Margin,
  opts?: { useAi?: boolean; taxClass?: string; featured?: boolean },
): Promise<{ ok: boolean; created?: number; skippedNoRate?: number; published?: number; failed?: number; createdCats?: number; createdBrands?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!poolIds.length) return { ok: false, error: "Ürün seçilmedi." };
  if (!channelId) return { ok: false, error: "Site seçilmedi." };
  // ÖN-KOŞULLARI GERİ-ALINAMAZ DÖNÜŞTÜRMEDEN ÖNCE DOĞRULA: bulkConvertToMsc kart oluşturup ürünleri havuzdan
  // düşürür (artık listPotentialProducts NOT EXISTS ile eler). Sonra plan ön-koşulu (kanal yok / AI config yok)
  // patlarsa yayın olmadan YETİM kart kalır ve ürünler Vitrin listesinden çıkar (çıkmaz sokak). Ucuz kontrolleri
  // (kanal + useAi ise AI config) burada, çevirmeden önce yaparız.
  const cred = await getChannelCredentials(tid, channelId);
  if (!cred) return { ok: false, error: "Site bulunamadı." };
  if (opts?.useAi) {
    const aiCfg = await getActiveAiConfigForTenant(tid).catch(() => null);
    if (!aiCfg) return { ok: false, error: "AI yapılandırması yok — Araçlar → Entegrasyonlar'dan API anahtarı + model seçin (veya AI kutusunu kapatıp ürünün kendi kategori-yolunu kullanın)." };
  }
  // 1) Havuz → MSC (hedef marjla). Dövizli-ama-kursuz ürünler kart açılmadan atlanır (skippedNoRate).
  const conv = await bulkConvertToMsc(poolIds, { type: margin.type, value: margin.value });
  if (conv.error) return { ok: false, error: conv.error, created: conv.created, skippedNoRate: conv.skippedNoRate };
  if (!conv.mscIds.length) return { ok: false, error: "Yayınlanacak kart oluşmadı (ürünler zaten işlenmiş veya kur eksik).", created: conv.created, skippedNoRate: conv.skippedNoRate };
  // 2) Kategori ağacı + marka planı (ürünlerin kendi kategori-yolundan; useAi ile AI gruplama).
  const planRes = await buildPublishPlan(conv.mscIds, channelId, opts?.useAi ?? false);
  if (!planRes.ok || !planRes.plan) return { ok: false, error: planRes.error ?? "Kategori planı oluşturulamadı.", created: conv.created, skippedNoRate: conv.skippedNoRate };
  // 3) Uygula: eksik kategori ağacını + markaları aç, her ürünü kendi kategori+markasına yayınla.
  const pub = await smartBulkPublish(conv.mscIds, channelId, planRes.plan, { taxClass: opts?.taxClass, featured: opts?.featured });
  if (!pub.ok) return { ok: false, error: pub.error ?? "Yayınlanamadı.", created: conv.created, skippedNoRate: conv.skippedNoRate };
  return {
    ok: true, created: conv.created, skippedNoRate: conv.skippedNoRate,
    published: pub.published, failed: pub.failed, createdCats: pub.createdCats, createdBrands: pub.createdBrands,
  };
}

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
