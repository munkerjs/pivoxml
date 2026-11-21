"use server";
// Ürüne + siteye özel fiyat ayarı: tek SKU + tek siteye daraltılmış fiyat kuralı (bkz. lib/msc/siteAdjust.ts).
// Kayıt/silme normal kural yolundan geçer → yalnız bu ürünün o sitedeki yayını güncelleme sırasına girer.
import { getMasterStockCard, getChannel, listPricingRules, logAuditEvents } from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { savePricingRule, removePricingRule } from "../../pricing-rules/actions";
import { findSiteAdjustRule, siteAdjustName, SITE_ADJUST_PRIORITY } from "@/lib/msc/siteAdjust";
import { toPrRules } from "@/lib/msc/publishCore";

export interface SiteAdjustInput { mscId: string; channelId: string; effectType: "percent" | "fixed"; effectValue: number | null }

export async function saveSiteAdjust(input: SiteAdjustInput): Promise<{ ok: boolean; error?: string; queued?: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    const [card, ch] = await Promise.all([getMasterStockCard(tid, input.mscId), getChannel(tid, input.channelId)]);
    if (!card) return { ok: false, error: "Ürün bulunamadı." };
    if (!ch) return { ok: false, error: "Site bulunamadı." };
    const sku = (card.sku ?? "").trim();
    if (!sku) return { ok: false, error: "Ürünün SKU'su yok; siteye özel fiyat için SKU gerekli." };
    const rows = await listPricingRules(tid);
    const existing = findSiteAdjustRule(toPrRules(rows), sku, ch.id);
    const row = existing ? rows.find((r) => r.id === existing.id) : undefined;
    const v = input.effectValue;
    const clear = v == null || !Number.isFinite(v) || Math.abs(v) < 0.005;
    let res: { ok: boolean; error?: string; queued?: boolean };
    if (clear) {
      if (!row) return { ok: true };
      res = await removePricingRule(row.id);
    } else {
      if (input.effectType === "percent" && (v! <= -100 || v! > 1000)) return { ok: false, error: "Yüzde -100 ile 1000 arasında olmalı." };
      res = await savePricingRule(row?.id ?? null, {
        name: siteAdjustName(sku, ch.name), channelIds: [ch.id], conditionLogic: "and",
        effectType: input.effectType, effectValue: String(v), priority: SITE_ADJUST_PRIORITY, isActive: true,
        conditions: [{ field: "sku", operator: "eq", value: sku }],
      }, row ? new Date(row.updatedAt).toISOString() : undefined);
    }
    if (res.ok) {
      const fmt = (t: string, x: number | string) => (t === "percent" ? `%${x}` : `${x} ₺ (KDV hariç)`);
      const uid = await currentUserId().catch(() => null);
      await logAuditEvents(tid, [{
        userId: uid, action: "msc.site-price", entity: "msc", entityId: card.id,
        meta: { name: card.name, changes: [{ field: `siteAdjust:${ch.id}`, label: `Siteye özel fiyat (${ch.name})`,
          from: row ? fmt(row.effectType, row.effectValue) : null, to: clear ? null : fmt(input.effectType, v!) }] },
      }]).catch(() => {});
    }
    return res;
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
