"use server";
// Toplu Yayınla > Gelişmiş: seçili ürünlerden marka bazlı + dinamik (kelime/kategori/SKU) fiyat kuralları üretimi.
// Ön kontrol seçimin fiyatlanabilir özetini + mevcut kuralları döndürür (önizleme istemcide saf motorla hesaplanır);
// kaydetme Fiyat Kuralları ekranıyla AYNI veri modelini kullanır (pricing_rules) ve etkilenen yayınları sıraya alır.
import {
  listMscsByIdsOrSkus, listPricingRules, createPricingRule, updatePricingRule, listPublishedMscMatchFields, markPublicationsPendingSync,
  type PricingRuleInput,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { mscPricingOf, toPrRules } from "@/lib/msc/publishCore";
import { ruleMatches, type PrRule, type PrField, type PrOperator } from "@/lib/msc/pricingRules";

export interface BpProduct {
  id: string; name: string; sku: string; brand: string; category: string;
  /** Kartın kural ÖNCESİ KDV-hariç satış fiyatı (₺). */
  baseExVat: number;
  /** Repricing devredeyse nihai KDV-hariç fiyat (kurallar atlanır); yoksa 0. */
  reprice: number;
  /** 0203 site bazlı otomatik fiyat (lib/scraper/sites.applySiteReprice ile kanal başına çözülür). */
  repricePrice: string | null; repriceMode: string | null; repriceByChannel: Record<string, { price: number; mode: "ceiling" | "exact" }> | null;
  ship: number; vat: number;
}
export type BpRule = PrRule & { updatedAt: string };
export interface BpPreflight { products: BpProduct[]; rules: BpRule[] }

export async function bulkPricingPreflight(ids: string[]): Promise<BpPreflight> {
  const tid = await currentTenantId();
  if (!tid) return { products: [], rules: [] };
  const uniq = [...new Set(ids)].slice(0, 5000);
  const [cards, rules] = await Promise.all([listMscsByIdsOrSkus(tid, uniq, []), listPricingRules(tid)]);
  const pr = toPrRules(rules);
  return {
    products: cards.map((c) => ({
      id: c.id, name: c.name ?? "", sku: c.sku ?? "", brand: (c.brand ?? "").trim(), category: c.category ?? "",
      baseExVat: mscPricingOf(c).saleExVatTRY,
      reprice: parseFloat(c.repricePrice ?? "") || 0,
      repricePrice: c.repricePrice ?? null, repriceMode: c.repriceMode ?? null, repriceByChannel: c.repriceByChannel ?? null,
      ship: parseFloat(c.extraShipping ?? "") || 0,
      vat: parseFloat(c.vatRate ?? "") || 0,
    })),
    rules: pr.map((r, i) => ({ ...r, updatedAt: new Date(rules[i].updatedAt).toISOString() })),
  };
}

export interface BpSaveItem { id?: string; expectedUpdatedAt?: string; input: PricingRuleInput }

const FIELDS: PrField[] = ["sku", "category", "brand", "name"];
const OPS: PrOperator[] = ["eq", "contains", "starts_with", "in_list", "not_in_list"];

/** Kuralları sırayla oluşturur/günceller; biri hata verirse kalanlar yine denenir, hatalar adıyla döner.
 *  Ardından yeni/değişen kuralların kapsadığı YAYINDAKİ ürünler tek seferde senkron sırasına alınır. */
export async function saveBulkPricingRules(items: BpSaveItem[]): Promise<{ ok: boolean; created: number; updated: number; queued: number; errors: string[] }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, created: 0, updated: 0, queued: 0, errors: ["Oturum yok."] };
  if (items.length === 0) return { ok: false, created: 0, updated: 0, queued: 0, errors: ["Kaydedilecek kural yok."] };
  if (items.length > 500) return { ok: false, created: 0, updated: 0, queued: 0, errors: ["Tek seferde en fazla 500 kural."] };

  let created = 0, updated = 0;
  const errors: string[] = [];
  const saved: PricingRuleInput[] = [];
  for (const it of items) {
    const inp = it.input;
    const label = inp.name?.trim() || "Adsız kural";
    const val = Number(String(inp.effectValue).replace(",", "."));
    const conds = (inp.conditions ?? []).filter((c) => FIELDS.includes(c.field as PrField) && OPS.includes(c.operator as PrOperator) && String(c.value ?? "").trim());
    if (!inp.name?.trim()) { errors.push(`${label}: kural adı gerekli.`); continue; }
    if (!Number.isFinite(val)) { errors.push(`${label}: etki değeri geçersiz.`); continue; }
    if (conds.length === 0) { errors.push(`${label}: en az bir dolu koşul gerekli.`); continue; }
    const input: PricingRuleInput = {
      name: inp.name.trim().slice(0, 200), channelIds: inp.channelIds ?? [], conditionLogic: inp.conditionLogic === "or" ? "or" : "and",
      effectType: inp.effectType === "fixed" ? "fixed" : "percent", effectValue: String(val),
      priority: Number.isFinite(inp.priority) ? Math.trunc(inp.priority as number) : 100, isActive: inp.isActive ?? true,
      conditions: conds.map((c) => ({ field: c.field, operator: c.operator, value: String(c.value).trim() })),
    };
    try {
      if (it.id) {
        if (!it.expectedUpdatedAt) { errors.push(`${label}: kural sürümü eksik, pencereyi yeniden açın.`); continue; }
        await updatePricingRule(tid, it.id, input, it.expectedUpdatedAt); updated++;
      } else { await createPricingRule(tid, input); created++; }
      saved.push(input);
    } catch (e) { errors.push(`${label}: ${(e as Error).message}`); }
  }

  // Etkilenen yayınları sıraya al (Fiyat Kuralları ekranıyla aynı: yalnız eşleşenler, force değil).
  let queued = 0;
  if (saved.length) {
    const anyGlobal = saved.some((r) => !r.channelIds?.length);
    const scope = anyGlobal ? null : [...new Set(saved.flatMap((r) => r.channelIds ?? []))];
    const published = await listPublishedMscMatchFields(tid, scope);
    const pr: PrRule[] = saved.map((r) => ({
      id: "_", name: r.name, channelIds: r.channelIds ?? [], conditionLogic: r.conditionLogic ?? "and",
      effectType: r.effectType, effectValue: r.effectValue, priority: r.priority ?? 100, isActive: true,
      conditions: r.conditions.map((c) => ({ field: c.field, operator: c.operator, value: c.value })),
    }));
    const ids = published.filter((p) => pr.some((r) => ruleMatches(r, p))).map((p) => p.mscId);
    if (ids.length) queued = await markPublicationsPendingSync(tid, [...new Set(ids)]);
  }
  return { ok: errors.length === 0, created, updated, queued, errors };
}
