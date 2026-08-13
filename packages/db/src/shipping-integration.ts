// Kargo entegrasyonu veri katmanı: firma config (şifreli creds) + sipariş gönderisi (order_shipments).
import { and, eq, desc } from "drizzle-orm";
import { withTenant } from "./client";
import { encryptSecret, decryptSecret } from "./crypto";
import * as schema from "./schema";

const c = schema.shippingCarriers;
const s = schema.orderShipments;

export interface CarrierIntegrationInput {
  providerType: string;
  credentials: Record<string, string>;   // düz metin (server) → şifrelenir
  senderInfo: Record<string, string>;
  testMode: boolean;
  shippingEnabled: boolean;
}

/** Firma entegrasyon config'ini kaydeder (creds AES-256-GCM ile şifreli). Boş cred alanları mevcut değeri korur. */
export async function saveCarrierIntegration(tenantId: string, carrierId: string, input: CarrierIntegrationInput): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    // Boş bırakılan secret alanlar için mevcut şifreli değeri koru (form maskeli gelir).
    let creds = input.credentials;
    const [existing] = await tx.select({ enc: c.credentialsEnc }).from(c).where(and(eq(c.tenantId, tenantId), eq(c.id, carrierId))).limit(1);
    if (existing?.enc) {
      try {
        const prev = JSON.parse(decryptSecret(existing.enc)) as Record<string, string>;
        creds = { ...prev };
        for (const [k, v] of Object.entries(input.credentials)) if (v !== "") creds[k] = v; // yalnız dolu alanları güncelle
      } catch { creds = input.credentials; }
    }
    await tx.update(c).set({
      providerType: input.providerType,
      credentialsEnc: Object.keys(creds).length ? encryptSecret(JSON.stringify(creds)) : null,
      senderInfo: input.senderInfo,
      testMode: input.testMode,
      shippingEnabled: input.shippingEnabled,
      updatedAt: new Date(),
    }).where(and(eq(c.tenantId, tenantId), eq(c.id, carrierId)));
  });
}

export interface CarrierIntegrationMasked {
  providerType: string; senderInfo: Record<string, string>; testMode: boolean; shippingEnabled: boolean;
  filledCredKeys: string[]; // hangi cred alanları dolu (değer DÖNMEZ)
}
/** UI için: config + hangi cred alanlarının dolu olduğu (düz secret ASLA client'a gitmez). */
export async function getCarrierIntegrationMasked(tenantId: string, carrierId: string): Promise<CarrierIntegrationMasked | null> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select().from(c).where(and(eq(c.tenantId, tenantId), eq(c.id, carrierId))).limit(1);
    if (!row) return null;
    let filled: string[] = [];
    if (row.credentialsEnc) { try { filled = Object.keys(JSON.parse(decryptSecret(row.credentialsEnc))).filter((k) => (JSON.parse(decryptSecret(row.credentialsEnc!))[k] ?? "") !== ""); } catch { filled = []; } }
    return {
      providerType: row.providerType, senderInfo: (row.senderInfo as Record<string, string>) ?? {},
      testMode: row.testMode, shippingEnabled: row.shippingEnabled, filledCredKeys: filled,
    };
  });
}

export interface CarrierForShipping {
  id: string; name: string; providerType: string; testMode: boolean;
  credentials: Record<string, string>; senderInfo: Record<string, string>;
  trackingUrlTemplate: string; // {tracking} yer tutuculu takip URL şablonu ("" = yok)
}
/** Server-only: gönderi oluşturmak için firmanın DÜZ creds'ini çözer. */
export async function getCarrierForShipping(tenantId: string, carrierId: string): Promise<CarrierForShipping | null> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select().from(c).where(and(eq(c.tenantId, tenantId), eq(c.id, carrierId))).limit(1);
    if (!row) return null;
    let creds: Record<string, string> = {};
    if (row.credentialsEnc) { try { creds = JSON.parse(decryptSecret(row.credentialsEnc)); } catch { creds = {}; } }
    return { id: row.id, name: row.name, providerType: row.providerType, testMode: row.testMode, credentials: creds, senderInfo: (row.senderInfo as Record<string, string>) ?? {}, trackingUrlTemplate: row.trackingUrlTemplate ?? "" };
  });
}

export interface ShippingCarrierOption { id: string; name: string; providerType: string }
/** Sevkiyatta kullanılabilir firmalar (form/seçim). */
export async function listShippingEnabledCarriers(tenantId: string): Promise<ShippingCarrierOption[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ id: c.id, name: c.name, providerType: c.providerType })
      .from(c).where(and(eq(c.tenantId, tenantId), eq(c.shippingEnabled, true)));
    return rows;
  });
}

export interface OrderShipmentInput {
  orderId: string; carrierId: string | null; providerType: string;
  trackingNo: string | null; barcode: string | null; labelFormat: string | null; labelData: string | null;
  status: string; rawResponse: unknown;
}
export interface OrderShipmentRow extends OrderShipmentInput { id: string; createdAt: Date }

export async function createOrderShipment(tenantId: string, input: OrderShipmentInput): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.insert(s).values({ tenantId, ...input, rawResponse: input.rawResponse as never }).returning({ id: s.id });
    return { id: row.id };
  });
}
export async function getOrderShipment(tenantId: string, id: string): Promise<OrderShipmentRow | null> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select().from(s).where(and(eq(s.tenantId, tenantId), eq(s.id, id))).limit(1);
    return (row as OrderShipmentRow) ?? null;
  });
}
/** Siparişe kargo firması + takip no yazar (gönderi oluşunca). */
export async function setOrderCargoInfo(tenantId: string, orderId: string, provider: string, trackingNo: string | null): Promise<void> {
  const o = schema.orders;
  await withTenant(tenantId, async (tx) => {
    await tx.update(o).set({ cargoProvider: provider, cargoTrackingNumber: trackingNo, updatedAt: new Date() })
      .where(and(eq(o.tenantId, tenantId), eq(o.id, orderId)));
  });
}

export async function listOrderShipments(tenantId: string, orderId: string): Promise<OrderShipmentRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(s).where(and(eq(s.tenantId, tenantId), eq(s.orderId, orderId))).orderBy(desc(s.createdAt));
    return rows as OrderShipmentRow[];
  });
}
