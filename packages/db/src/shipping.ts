import { and, asc, eq } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface ShippingTierInput { minDesi: number; maxDesi: number; price: number }
export interface ShippingExtraInput { label: string; amount: number }
export interface ShippingCarrierInput {
  name: string;
  active: boolean;
  tiers: ShippingTierInput[];
  extras: ShippingExtraInput[];
}
export interface ShippingCarrierRow extends ShippingCarrierInput { id: string }

const num = (v: string | number | null) => (typeof v === "number" ? v : parseFloat(v ?? "") || 0);

export async function listShippingCarriers(tenantId: string): Promise<ShippingCarrierRow[]> {
  return withTenant(tenantId, async (tx) => {
    const carriers = await tx.select().from(schema.shippingCarriers).where(eq(schema.shippingCarriers.tenantId, tenantId)).orderBy(asc(schema.shippingCarriers.name));
    const tiers = await tx.select().from(schema.shippingTiers).where(eq(schema.shippingTiers.tenantId, tenantId)).orderBy(asc(schema.shippingTiers.minDesi));
    const extras = await tx.select().from(schema.shippingExtras).where(eq(schema.shippingExtras.tenantId, tenantId));
    return carriers.map((c) => ({
      id: c.id, name: c.name, active: c.active,
      tiers: tiers.filter((t) => t.carrierId === c.id).map((t) => ({ minDesi: num(t.minDesi), maxDesi: num(t.maxDesi), price: num(t.price) })),
      extras: extras.filter((e) => e.carrierId === c.id).map((e) => ({ label: e.label, amount: num(e.amount) })),
    }));
  });
}

/** Firmayı (varsa) günceller ya da oluşturur; tier/extra listelerini tümüyle yeniler. */
export async function saveShippingCarrier(tenantId: string, id: string | null, input: ShippingCarrierInput): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    let carrierId = id;
    if (carrierId) {
      await tx.update(schema.shippingCarriers).set({ name: input.name, active: input.active, updatedAt: new Date() }).where(and(eq(schema.shippingCarriers.id, carrierId), eq(schema.shippingCarriers.tenantId, tenantId)));
      await tx.delete(schema.shippingTiers).where(and(eq(schema.shippingTiers.carrierId, carrierId), eq(schema.shippingTiers.tenantId, tenantId)));
      await tx.delete(schema.shippingExtras).where(and(eq(schema.shippingExtras.carrierId, carrierId), eq(schema.shippingExtras.tenantId, tenantId)));
    } else {
      const [c] = await tx.insert(schema.shippingCarriers).values({ tenantId, name: input.name, active: input.active }).returning({ id: schema.shippingCarriers.id });
      carrierId = c.id;
    }
    for (const t of input.tiers) {
      await tx.insert(schema.shippingTiers).values({ tenantId, carrierId, minDesi: String(t.minDesi), maxDesi: String(t.maxDesi), price: String(t.price) });
    }
    for (const e of input.extras) {
      if (!e.label.trim()) continue;
      await tx.insert(schema.shippingExtras).values({ tenantId, carrierId, label: e.label, amount: String(e.amount) });
    }
    return { id: carrierId };
  });
}

export async function deleteShippingCarrier(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.shippingCarriers).where(and(eq(schema.shippingCarriers.id, id), eq(schema.shippingCarriers.tenantId, tenantId))));
}

export interface ShippingEstimate { carrierId: string; name: string; base: number; extras: number; total: number }
/** Verilen desiye göre her aktif firmanın tahmini ücretini döner (uygun tier + ekstralar). En ucuzdan pahalıya. */
export async function estimateShipping(tenantId: string, desi: number): Promise<ShippingEstimate[]> {
  const carriers = await listShippingCarriers(tenantId);
  const out: ShippingEstimate[] = [];
  for (const c of carriers) {
    if (!c.active) continue;
    const tier = c.tiers.find((t) => desi >= t.minDesi && desi <= t.maxDesi) ?? c.tiers.filter((t) => desi >= t.minDesi).sort((a, b) => b.maxDesi - a.maxDesi)[0];
    if (!tier) continue;
    const extras = c.extras.reduce((s, e) => s + e.amount, 0);
    out.push({ carrierId: c.id, name: c.name, base: tier.price, extras, total: tier.price + extras });
  }
  return out.sort((a, b) => a.total - b.total);
}
