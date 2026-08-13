import { and, asc, eq } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type ShippingExtraKind = "fixed" | "percent";
export interface ShippingTierInput { minDesi: number; maxDesi: number; price: number }
export interface ShippingExtraInput { label: string; amount: number; kind: ShippingExtraKind }
export interface ShippingCarrierInput {
  name: string;
  active: boolean;
  vatRate: number; // Tarife/ekstra KDV HARİÇ; bu oran (%) hesapta eklenir.
  trackingUrlTemplate?: string; // {tracking} yer tutuculu takip URL şablonu (opsiyonel).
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
      id: c.id, name: c.name, active: c.active, vatRate: num(c.vatRate), trackingUrlTemplate: c.trackingUrlTemplate ?? "",
      tiers: tiers.filter((t) => t.carrierId === c.id).map((t) => ({ minDesi: num(t.minDesi), maxDesi: num(t.maxDesi), price: num(t.price) })),
      extras: extras.filter((e) => e.carrierId === c.id).map((e) => ({ label: e.label, amount: num(e.amount), kind: (e.kind === "percent" ? "percent" : "fixed") as ShippingExtraKind })),
    }));
  });
}

/** Firmayı (varsa) günceller ya da oluşturur; tier/extra listelerini tümüyle yeniler. */
export async function saveShippingCarrier(tenantId: string, id: string | null, input: ShippingCarrierInput): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    let carrierId = id;
    if (carrierId) {
      await tx.update(schema.shippingCarriers).set({ name: input.name, active: input.active, vatRate: String(input.vatRate), trackingUrlTemplate: input.trackingUrlTemplate ?? "", updatedAt: new Date() }).where(and(eq(schema.shippingCarriers.id, carrierId), eq(schema.shippingCarriers.tenantId, tenantId)));
      await tx.delete(schema.shippingTiers).where(and(eq(schema.shippingTiers.carrierId, carrierId), eq(schema.shippingTiers.tenantId, tenantId)));
      await tx.delete(schema.shippingExtras).where(and(eq(schema.shippingExtras.carrierId, carrierId), eq(schema.shippingExtras.tenantId, tenantId)));
    } else {
      const [c] = await tx.insert(schema.shippingCarriers).values({ tenantId, name: input.name, active: input.active, vatRate: String(input.vatRate), trackingUrlTemplate: input.trackingUrlTemplate ?? "" }).returning({ id: schema.shippingCarriers.id });
      carrierId = c.id;
    }
    for (const t of input.tiers) {
      await tx.insert(schema.shippingTiers).values({ tenantId, carrierId, minDesi: String(t.minDesi), maxDesi: String(t.maxDesi), price: String(t.price) });
    }
    for (const e of input.extras) {
      if (!e.label.trim()) continue;
      await tx.insert(schema.shippingExtras).values({ tenantId, carrierId, label: e.label, amount: String(e.amount), kind: e.kind === "percent" ? "percent" : "fixed" });
    }
    return { id: carrierId };
  });
}

export async function deleteShippingCarrier(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.shippingCarriers).where(and(eq(schema.shippingCarriers.id, id), eq(schema.shippingCarriers.tenantId, tenantId))));
}

export interface ShippingEstimate { carrierId: string; name: string; base: number; extras: number; vat: number; total: number }
/** Verilen desiye göre her aktif firmanın tahmini ücretini döner. Tutarlar KDV HARİÇ tanımlıdır:
 *  base = uygun tier fiyatı; extras = sabit ₺ + (yüzde ekstra → base'in %'si); KDV = (base+extras)×vatRate;
 *  total = KDV DAHİL nihai kargo bedeli. En ucuzdan pahalıya sıralı. */
export async function estimateShipping(tenantId: string, desi: number): Promise<ShippingEstimate[]> {
  const carriers = await listShippingCarriers(tenantId);
  const out: ShippingEstimate[] = [];
  for (const c of carriers) {
    if (!c.active) continue;
    const tier = c.tiers.find((t) => desi >= t.minDesi && desi <= t.maxDesi) ?? c.tiers.filter((t) => desi >= t.minDesi).sort((a, b) => b.maxDesi - a.maxDesi)[0];
    if (!tier) continue;
    const base = tier.price;
    const extras = c.extras.reduce((s, e) => s + (e.kind === "percent" ? base * (e.amount / 100) : e.amount), 0);
    const vat = (base + extras) * (c.vatRate / 100);
    out.push({ carrierId: c.id, name: c.name, base, extras, vat, total: base + extras + vat });
  }
  return out.sort((a, b) => a.total - b.total);
}

/** Toplu, KDV-HARİÇ en ucuz kargo maliyeti (base+extras). Taşıyıcıları BİR kez çeker → sipariş
 *  senkronunda N desi değeri için tek sorgu. Tarife yoksa 0. (Kargo KDV'si indirilebilir → hariç.) */
export async function estimateCheapestExVat(tenantId: string, desiValues: number[]): Promise<number[]> {
  if (!desiValues.length) return [];
  const carriers = (await listShippingCarriers(tenantId)).filter((c) => c.active);
  const cheapest = (desi: number): number => {
    let best = Infinity;
    for (const c of carriers) {
      const tier = c.tiers.find((t) => desi >= t.minDesi && desi <= t.maxDesi) ?? c.tiers.filter((t) => desi >= t.minDesi).sort((a, b) => b.maxDesi - a.maxDesi)[0];
      if (!tier) continue;
      const base = tier.price;
      const extras = c.extras.reduce((s, e) => s + (e.kind === "percent" ? base * (e.amount / 100) : e.amount), 0);
      if (base + extras < best) best = base + extras;
    }
    return best === Infinity ? 0 : best;
  };
  return desiValues.map((d) => (d > 0 ? cheapest(d) : 0));
}
