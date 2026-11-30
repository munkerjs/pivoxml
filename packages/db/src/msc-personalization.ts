// Ürün kişiselleştirme ayarı (master_stock_cards.personalization, 0212). Değişince WooCommerce yayınları
// 'personalization' bekleyen alanıyla senkron sırasına girer → drain _vst_personalization meta'sını gönderir.
import { eq, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import type { MscPersonalizationConfig, MscBulkOrderConfig } from "./schema/feeds";

export type { MscPersonalizationConfig, MscBulkOrderConfig };

export async function getMscPersonalization(tenantId: string, mscId: string): Promise<MscPersonalizationConfig | null> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select({ p: schema.masterStockCards.personalization }).from(schema.masterStockCards).where(eq(schema.masterStockCards.id, mscId)).limit(1);
    return r?.p ?? null;
  });
}

/** Kaydeder; değiştiyse yayındaki Woo ürünlerini senkron sırasına alır. Dönüş: sıraya giren yayın sayısı (kart yoksa -1). */
export async function setMscPersonalization(tenantId: string, mscId: string, cfg: MscPersonalizationConfig | null): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards;
    const [prev] = await tx.select({ p: m.personalization }).from(m).where(eq(m.id, mscId)).limit(1).for("update");
    if (!prev) return -1;
    if (JSON.stringify(prev.p ?? null) === JSON.stringify(cfg ?? null)) return 0;
    await tx.update(m).set({ personalization: cfg, updatedAt: new Date() }).where(eq(m.id, mscId));
    const res = await tx.execute(sql`UPDATE msc_publications p SET pending_at = ${new Date().toISOString()}::timestamptz, sync_attempts = 0,
      last_sync_attempt_at = null, updated_at = now(),
      pending_fields = CASE WHEN pending_fields ? 'personalization' THEN pending_fields ELSE COALESCE(pending_fields, '[]'::jsonb) || '["personalization"]'::jsonb END
      FROM channels c WHERE p.msc_id = ${mscId} AND p.status = 'published' AND p.woo_product_id IS NOT NULL AND p.woo_parent_id IS NULL AND c.id = p.channel_id AND c.type = 'woocommerce'
      RETURNING p.id`);
    return (res as unknown as unknown[]).length ?? 0;
  });
}

export async function getMscBulkOrder(tenantId: string, mscId: string): Promise<MscBulkOrderConfig | null> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select({ b: schema.masterStockCards.bulkOrder }).from(schema.masterStockCards).where(eq(schema.masterStockCards.id, mscId)).limit(1);
    return r?.b ?? null;
  });
}

/** "Toplu & Kurumsal Sipariş" ayarını kaydeder; değiştiyse Woo yayınları 'bulkOrder' bekleyen alanıyla sıraya girer. Kart yoksa -1. */
export async function setMscBulkOrder(tenantId: string, mscId: string, cfg: MscBulkOrderConfig | null): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards;
    const [prev] = await tx.select({ b: m.bulkOrder }).from(m).where(eq(m.id, mscId)).limit(1).for("update");
    if (!prev) return -1;
    if (JSON.stringify(prev.b ?? null) === JSON.stringify(cfg ?? null)) return 0;
    await tx.update(m).set({ bulkOrder: cfg, updatedAt: new Date() }).where(eq(m.id, mscId));
    const res = await tx.execute(sql`UPDATE msc_publications p SET pending_at = ${new Date().toISOString()}::timestamptz, sync_attempts = 0,
      last_sync_attempt_at = null, updated_at = now(),
      pending_fields = CASE WHEN pending_fields ? 'bulkOrder' THEN pending_fields ELSE COALESCE(pending_fields, '[]'::jsonb) || '["bulkOrder"]'::jsonb END
      FROM channels c WHERE p.msc_id = ${mscId} AND p.status = 'published' AND p.woo_product_id IS NOT NULL AND p.woo_parent_id IS NULL AND c.id = p.channel_id AND c.type = 'woocommerce'
      RETURNING p.id`);
    return (res as unknown as unknown[]).length ?? 0;
  });
}
