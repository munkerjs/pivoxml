import { and, eq, asc, sql, inArray } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type RepricingRuleRow = typeof schema.repricingRules.$inferSelect;
export type RepricingRuleInput = Partial<Omit<typeof schema.repricingRules.$inferInsert, "id" | "tenantId">>;

export async function listRepricingRules(tenantId: string): Promise<RepricingRuleRow[]> {
  return withTenant(tenantId, (tx) => tx.select().from(schema.repricingRules).where(eq(schema.repricingRules.tenantId, tenantId)).orderBy(asc(schema.repricingRules.priority)));
}
export async function listActiveRepricingRules(tenantId: string): Promise<RepricingRuleRow[]> {
  return withTenant(tenantId, (tx) => tx.select().from(schema.repricingRules).where(and(eq(schema.repricingRules.tenantId, tenantId), eq(schema.repricingRules.isActive, true))).orderBy(asc(schema.repricingRules.priority)));
}
export async function createRepricingRule(tenantId: string, input: RepricingRuleInput & { name: string }): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.insert(schema.repricingRules).values({ tenantId, ...input } as typeof schema.repricingRules.$inferInsert).returning({ id: schema.repricingRules.id });
    return { id: r.id };
  });
}
export async function updateRepricingRule(tenantId: string, id: string, patch: RepricingRuleInput): Promise<{ affectedMscIds: string[] }> {
  return withTenant(tenantId, async (tx) => {
    await tx.update(schema.repricingRules).set({ ...patch, updatedAt: new Date() }).where(eq(schema.repricingRules.id, id));
    // Kural PASİF yapıldıysa yazdığı reprice override'ları da kalkmalı; yoksa ürünler
    // eski repriced fiyatta "takılı" kalır (channelExVatPrice repricePrice'ı körlemesine kullanır)
    // ve Ekstra Kâr Değeri sessizce devre dışı görünür. Silme gibi baz fiyata döndürüyoruz.
    if (patch.isActive === false) {
      const affected = await tx.update(schema.masterStockCards)
        .set({ repricePrice: null, repriceRuleId: null, repriceMode: null, repriceByChannel: null, repriceUpdatedAt: new Date(), updatedAt: new Date() })
        .where(eq(schema.masterStockCards.repriceRuleId, id))
        .returning({ id: schema.masterStockCards.id });
      return { affectedMscIds: affected.map((a) => a.id) };
    }
    return { affectedMscIds: [] };
  });
}
/** Kuralı siler VE bu kuralın yazdığı reprice override'larını temizler (fiyat baz hesaba döner).
 *  Etkilenen MSC id'lerini döndürür → çağıran kanallara güncel fiyatı gönderebilsin. */
export async function deleteRepricingRule(tenantId: string, id: string): Promise<{ affectedMscIds: string[] }> {
  return withTenant(tenantId, async (tx) => {
    const affected = await tx.update(schema.masterStockCards)
      .set({ repricePrice: null, repriceRuleId: null, repriceMode: null, repriceByChannel: null, repriceUpdatedAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.masterStockCards.repriceRuleId, id))
      .returning({ id: schema.masterStockCards.id });
    await tx.delete(schema.repricingRules).where(eq(schema.repricingRules.id, id));
    return { affectedMscIds: affected.map((a) => a.id) };
  });
}

/** Geçersiz reprice override'ları temizler → baz fiyata (Ekstra Kâr dahil) döndürür.
 *  "Geçersiz" = repricePrice dolu AMA arkasında ETKİN bir kural yok:
 *    · repriceRuleId null, VEYA
 *    · o kural artık repricing_rules'da yok (silinmiş), VEYA
 *    · o kural var ama is_active = false (pasif).
 *  channelExVatPrice repricePrice'ı geçerlilik kontrolü YAPMADAN kullandığı için, pasif/silinmiş
 *  kuralın fiyatı üründe takılı kalıp Ekstra Kâr'ı sessizce eziyordu. Etkilenen MSC id'lerini döndürür. */
export async function clearOrphanReprices(tenantId: string): Promise<{ affectedMscIds: string[] }> {
  return withTenant(tenantId, async (tx) => {
    const affected = await tx.update(schema.masterStockCards)
      .set({ repricePrice: null, repriceRuleId: null, repriceMode: null, repriceByChannel: null, repriceUpdatedAt: new Date(), updatedAt: new Date() })
      .where(and(
        sql`(${schema.masterStockCards.repricePrice} is not null or ${schema.masterStockCards.repriceByChannel} is not null)`,
        sql`not exists (select 1 from repricing_rules r where r.id = ${schema.masterStockCards.repriceRuleId} and r.is_active = true)`,
      ))
      .returning({ id: schema.masterStockCards.id });
    return { affectedMscIds: affected.map((a) => a.id) };
  });
}
export async function setMscReprice(tenantId: string, mscId: string, price: number | null, ruleId: string | null, mode: "ceiling" | "exact" | null = null): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.masterStockCards).set({
    repricePrice: price != null ? String(price) : null, repriceRuleId: price != null ? ruleId : null,
    repriceMode: price != null ? mode : null, repriceByChannel: null, repriceUpdatedAt: new Date(), updatedAt: new Date(),
  }).where(eq(schema.masterStockCards.id, mscId)));
}
/** 0203 site bazlı otomatik fiyat: harita (site → fiyat/mod) + özet (en yüksek site fiyatı; ekranlar/kilitler). map null → normal fiyata dönüş. */
export async function setMscRepriceSites(tenantId: string, mscId: string, v: {
  map: Record<string, { price: number; mode: "ceiling" | "exact" }> | null; summary: number | null; mode: "ceiling" | "exact" | null; ruleId: string | null;
}): Promise<void> {
  const on = !!v.map && v.summary != null;
  await withTenant(tenantId, (tx) => tx.update(schema.masterStockCards).set({
    repricePrice: on ? String(v.summary) : null, repriceRuleId: on ? v.ruleId : null, repriceMode: on ? v.mode : null,
    repriceByChannel: on ? v.map : null, repriceUpdatedAt: new Date(), updatedAt: new Date(),
  }).where(eq(schema.masterStockCards.id, mscId)));
}

/** Rakip linki olan (bize ait) tüm kart id'leri — kural değişince otomatik fiyatı hemen yeniden hesaplamak için. */
export async function listTrackedMscIds(tenantId: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.selectDistinct({ id: schema.competitorLinks.mscId }).from(schema.competitorLinks).where(sql`${schema.competitorLinks.mscId} is not null`);
    return rows.map((r) => r.id).filter((x): x is string => !!x);
  });
}

/** Otomatik fiyat hesabı girdisi: kartların rakip linkleri (son okunan fiyat + hedef KDV bilgisi). */
export interface RepriceLinkRow {
  linkId: string; mscId: string; targetId: string; targetName: string; pricesVatIncluded: boolean;
  lastPrice: string | null; lastSalePrice: string | null; lastError: string | null; lastScrapedAt: Date | null;
  compName: string | null; compPack: number | null;
  /** 0203: kıyaslandığı mağaza siteleri (boş = tüm siteler). */
  channelIds: string[];
  /** 0200 platform (Akakçe) alanları: hedef türü, sıramız, birinci rakip, platformdaki fiyatımız. */
  targetKind: string; ourRank: number | null; leaderName: string | null; ourPlatformPrice: string | null; sellerCount: number | null;
}
export async function listRepriceLinks(tenantId: string, mscIds: string[]): Promise<RepriceLinkRow[]> {
  if (!mscIds.length) return [];
  return withTenant(tenantId, (tx) => tx.select({
    linkId: schema.competitorLinks.id, mscId: sql<string>`${schema.competitorLinks.mscId}`, targetId: schema.competitorLinks.targetId,
    targetName: schema.scrapeTargets.name, pricesVatIncluded: schema.scrapeTargets.pricesVatIncluded,
    lastPrice: schema.competitorLinks.lastPrice, lastSalePrice: schema.competitorLinks.lastSalePrice,
    lastError: schema.competitorLinks.lastError, lastScrapedAt: schema.competitorLinks.lastScrapedAt,
    compName: schema.competitorLinks.compName, compPack: schema.competitorLinks.compPack, channelIds: schema.competitorLinks.channelIds,
    targetKind: schema.scrapeTargets.kind, ourRank: schema.competitorLinks.ourRank, leaderName: schema.competitorLinks.leaderName,
    ourPlatformPrice: schema.competitorLinks.ourPlatformPrice, sellerCount: schema.competitorLinks.sellerCount,
  }).from(schema.competitorLinks)
    .innerJoin(schema.scrapeTargets, eq(schema.scrapeTargets.id, schema.competitorLinks.targetId))
    .where(inArray(schema.competitorLinks.mscId, mscIds)));
}

/** Kartların YAYINDA olduğu site kanalları (WooCommerce/SmartStore — otomatik fiyat ve fiyat kuralları yalnız bunlara gider). */
export interface SitePubRow { mscId: string; channelId: string; channelName: string; channelType: string }
export async function listSitePublicationsForMscs(tenantId: string, mscIds: string[]): Promise<SitePubRow[]> {
  if (!mscIds.length) return [];
  return withTenant(tenantId, (tx) => tx.select({
    mscId: schema.mscPublications.mscId, channelId: schema.mscPublications.channelId,
    channelName: schema.channels.name, channelType: sql<string>`${schema.channels.type}::text`,
  }).from(schema.mscPublications)
    .innerJoin(schema.channels, eq(schema.channels.id, schema.mscPublications.channelId))
    .where(and(
      inArray(schema.mscPublications.mscId, mscIds), eq(schema.mscPublications.status, "published"), eq(schema.channels.status, true),
      sql`${schema.channels.type}::text in ('woocommerce','smartstore')`, eq(schema.channels.purpose, "store"),
    )).orderBy(asc(schema.channels.name)));
}
