import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import type { PricingRuleRow } from "./pricing-rules";

export interface PricingRuleSiteSplitInput {
  channelId: string;
  rules: { id: string; expectedUpdatedAt: string; effectValue: string }[];
}
type MatchProduct = {
  sku: string;
  category: string;
  brand: string;
  name: string;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Kapsam, oran ve senkron işaretleri tek transaction: ara durum hiçbir okuyucuya görünmez.
 * matches uygulamadaki saf fiyat-kuralı motorudur; siteye istek göndermez. */
export async function splitPricingRulesForSite(
  tenantId: string,
  input: PricingRuleSiteSplitInput,
  matches: (rule: PricingRuleRow, product: MatchProduct) => boolean,
): Promise<{ changed: number; created: number; queued: number }> {
  if (
    !input ||
    !uuid.test(input.channelId) ||
    !Array.isArray(input.rules) ||
    !input.rules.length ||
    input.rules.length > 200
  )
    throw new Error("Bir site ve en fazla 200 kural seçin.");
  const ids = input.rules.map((r) => r?.id);
  if (new Set(ids).size !== ids.length)
    throw new Error("Aynı kural birden fazla seçilemez.");
  for (const row of input.rules) {
    if (
      !row ||
      !uuid.test(row.id) ||
      typeof row.expectedUpdatedAt !== "string" ||
      !Number.isFinite(Date.parse(row.expectedUpdatedAt))
    )
      throw new Error("Kural bilgisi geçersiz. Listeyi yenileyin.");
    if (
      typeof row.effectValue !== "string" ||
      !/^[+-]?\d{1,10}(?:\.\d{1,2})?$/.test(row.effectValue) ||
      Math.abs(Number(row.effectValue)) > 9999999999.99
    )
      throw new Error(
        "Oran/tutar en fazla iki ondalıklı, geçerli bir sayı olmalı.",
      );
  }
  return withTenant(tenantId, async (tx) => {
    const [channel] = await tx
      .select({ id: schema.channels.id, name: schema.channels.name })
      .from(schema.channels)
      .where(eq(schema.channels.id, input.channelId))
      .for("share");
    if (!channel) throw new Error("Site bulunamadı veya erişiminiz yok.");
    const sources = await tx
      .select()
      .from(schema.pricingRules)
      .where(inArray(schema.pricingRules.id, ids))
      .orderBy(asc(schema.pricingRules.id))
      .for("update");
    if (sources.length !== ids.length)
      throw new Error("Bazı kurallar bulunamadı. Listeyi yenileyin.");
    const conditions = await tx
      .select()
      .from(schema.pricingRuleConditions)
      .where(inArray(schema.pricingRuleConditions.ruleId, ids));
    const changedRules: PricingRuleRow[] = [];
    let changed = 0,
      created = 0;
    // Tüm girdileri herhangi bir yazımdan önce kontrol et.
    for (const source of sources) {
      const draft = input.rules.find((r) => r.id === source.id)!;
      if (source.updatedAt.getTime() !== Date.parse(draft.expectedUpdatedAt))
        throw new Error(
          `“${source.name}” başka bir işlemde değişti. Listeyi yenileyip tekrar deneyin.`,
        );
      if (!source.channelIds.length)
        throw new Error(
          "Tüm siteler kapsamındaki kurallar bu işlemle ayrılamaz; önce açık site kapsamı belirleyin.",
        );
      if (!source.channelIds.includes(input.channelId))
        throw new Error(`“${source.name}” seçilen siteyi kapsamıyor.`);
      if (source.effectType === "percent" && Number(draft.effectValue) < -100)
        throw new Error("Yüzdelik değer -100'den küçük olamaz.");
    }
    for (const source of sources) {
      const draft = input.rules.find((r) => r.id === source.id)!;
      const valueChanged =
        Number(source.effectValue) !== Number(draft.effectValue);
      const conds = conditions
        .filter((c) => c.ruleId === source.id)
        .map((c) => ({ field: c.field, operator: c.operator, value: c.value }));
      const stamp = sql`greatest(clock_timestamp(), date_trunc('milliseconds', ${schema.pricingRules.updatedAt}) + interval '1 millisecond')`;
      if (source.channelIds.length > 1) {
        // PostgreSQL mikrosaniyelerini koru: JS Date üzerinden kopyalamak kümülatif kural sırasını bozabilir.
        const originalCreatedAt = sql`(select created_at from pricing_rules where id = ${source.id}::uuid)`;
        const [copy] = await tx
          .insert(schema.pricingRules)
          .values({
            tenantId,
            name: source.name,
            channelId: null,
            channelIds: [input.channelId],
            conditionLogic: source.conditionLogic,
            effectType: source.effectType,
            effectValue: draft.effectValue,
            priority: source.priority,
            isActive: source.isActive,
            createdAt: originalCreatedAt,
          })
          .returning({ id: schema.pricingRules.id });
        if (conds.length)
          await tx
            .insert(schema.pricingRuleConditions)
            .values(conds.map((c) => ({ ...c, tenantId, ruleId: copy.id })));
        await tx
          .update(schema.pricingRules)
          .set({
            channelId: null,
            channelIds: source.channelIds.filter(
              (id) => id !== input.channelId,
            ),
            updatedAt: stamp,
          })
          .where(eq(schema.pricingRules.id, source.id));
        changed++;
        created++;
      } else if (valueChanged) {
        await tx
          .update(schema.pricingRules)
          .set({ effectValue: draft.effectValue, updatedAt: stamp })
          .where(eq(schema.pricingRules.id, source.id));
        changed++;
      }
      if (valueChanged && source.isActive)
        changedRules.push({ ...source, conditions: conds });
    }
    let queued = 0;
    if (changedRules.length) {
      const p = schema.mscPublications,
        m = schema.masterStockCards;
      const pubs = await tx
        .select({
          id: p.id,
          sku: m.sku,
          category: m.category,
          brand: m.brand,
          name: m.name,
        })
        .from(p)
        .innerJoin(m, eq(m.id, p.mscId))
        .where(
          and(
            eq(p.channelId, input.channelId),
            ne(p.status, "removed"),
            isNull(m.deletedAt),
            or(isNotNull(p.wooProductId), ne(p.externalSku, "")),
          ),
        );
      const affected = pubs
        .filter((p) =>
          changedRules.some((rule) =>
            matches(rule, {
              sku: p.sku ?? "",
              category: p.category ?? "",
              brand: p.brand ?? "",
              name: p.name ?? "",
            }),
          ),
        )
        .map((p) => p.id);
      for (let i = 0; i < affected.length; i += 500) {
        const updated = await tx
          .update(p)
          .set({
            // CAS temizliği milisaniye karşılaştırır; yeni işaret daima öncekinin ilerisine geçer.
            pendingAt: sql`greatest(clock_timestamp(), date_trunc('milliseconds', coalesce(${p.pendingAt}, '-infinity'::timestamptz)) + interval '1 millisecond')`,
            syncAttempts: 0,
            lastSyncAttemptAt: null,
          })
          .where(
            and(
              eq(p.channelId, input.channelId),
              inArray(p.id, affected.slice(i, i + 500)),
              ne(p.status, "removed"),
            ),
          )
          .returning({ id: p.id });
        queued += updated.length;
      }
    }
    return { changed, created, queued };
  });
}
