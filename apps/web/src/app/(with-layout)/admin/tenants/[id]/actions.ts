"use server";
import { revalidatePath } from "next/cache";
import { and, count, eq } from "drizzle-orm";
import { getDb, schema, cancelTenantSubscription, adminAssignPackage, updateTenantInfo, setTenantLimitOverrides, deleteUsers, setPlatformAdmin, setTenantStatus, setTenantPortalAccess, LIMITS, type TenantCompany } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import { mintImpersonationToken } from "@/lib/impersonation";

export async function setPortalAccessAction(formData: FormData): Promise<void> {
  await requirePlatformAdmin();
  const tenantId = String(formData.get("tenantId") ?? "");
  if (!tenantId) return;
  const enabled = String(formData.get("enabled") ?? "") === "true";
  const rawLimit = String(formData.get("shopLimit") ?? "").trim();
  const parsed = rawLimit ? parseInt(rawLimit, 10) : NaN;
  const shopLimit = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  await setTenantPortalAccess(tenantId, enabled, shopLimit);
  revalidatePath(`/admin/tenants/${tenantId}`);
}

export async function cancelSubAction(tenantId: string): Promise<void> {
  await requirePlatformAdmin();
  await cancelTenantSubscription(tenantId);
  revalidatePath(`/admin/tenants/${tenantId}`);
}

export async function setStatusAction(tenantId: string, status: "active" | "suspended"): Promise<void> {
  await requirePlatformAdmin();
  await setTenantStatus(tenantId, status);
  revalidatePath(`/admin/tenants/${tenantId}`);
}

export async function assignPackageAction(formData: FormData): Promise<void> {
  await requirePlatformAdmin();
  const tenantId = String(formData.get("tenantId") ?? "");
  const packageId = String(formData.get("packageId") ?? "");
  const cycle = (String(formData.get("cycle") ?? "monthly")) as "monthly" | "yearly";
  if (!tenantId || !packageId) return;
  // Opsiyonel: elle bitiş tarihi (YYYY-MM-DD) + fiyat (USD).
  const endRaw = String(formData.get("periodEnd") ?? "").trim();
  const periodEnd = endRaw ? new Date(`${endRaw}T23:59:59`) : undefined;
  const priceRaw = String(formData.get("priceUsd") ?? "").trim().replace(",", ".");
  const priceUsd = priceRaw && Number.isFinite(parseFloat(priceRaw)) ? priceRaw : undefined;
  await adminAssignPackage(tenantId, packageId, cycle, undefined, {
    ...(periodEnd && !isNaN(periodEnd.getTime()) ? { periodEnd } : {}),
    ...(priceUsd ? { priceUsd } : {}),
  });
  revalidatePath(`/admin/tenants/${tenantId}`);
}

/** Müşteri temel bilgileri + şirket/fatura profili düzenleme. */
export async function updateTenantInfoAction(formData: FormData): Promise<void> {
  await requirePlatformAdmin();
  const tenantId = String(formData.get("tenantId") ?? "");
  if (!tenantId) return;
  const name = String(formData.get("name") ?? "").trim();
  const s = (k: string) => { const v = String(formData.get(k) ?? "").trim(); return v || undefined; };
  const company: Partial<TenantCompany> = {
    legalName: s("legalName"), taxOffice: s("taxOffice"), taxNumber: s("taxNumber"), website: s("website"),
    billingAddress: s("billingAddress"), city: s("city"), district: s("district"), postalCode: s("postalCode"),
    phone: s("phone"), email: s("email"),
  };
  const hasCompany = Object.values(company).some((v) => v !== undefined);
  await updateTenantInfo(tenantId, { ...(name ? { name } : {}), ...(hasCompany ? { company } : {}) });
  revalidatePath(`/admin/tenants/${tenantId}`);
}

/** Müşteriye özel limit ez'leri. Boş alan = override yok (pakete döner); sayı = o limit. */
export async function setLimitOverridesAction(formData: FormData): Promise<void> {
  await requirePlatformAdmin();
  const tenantId = String(formData.get("tenantId") ?? "");
  if (!tenantId) return;
  const overrides: Record<string, number | null> = {};
  for (const l of LIMITS) {
    const raw = String(formData.get(`ov_${l.key}`) ?? "").trim();
    if (!raw) continue; // boş → override yok
    const n = parseInt(raw.replace(/[^\d]/g, ""), 10);
    if (Number.isFinite(n) && n >= 0) overrides[l.key] = n;
  }
  await setTenantLimitOverrides(tenantId, Object.keys(overrides).length ? overrides : null);
  revalidatePath(`/admin/tenants/${tenantId}`);
}

export async function setAdminAction(formData: FormData): Promise<void> {
  const admin = await requirePlatformAdmin();
  const tenantId = String(formData.get("tenantId") ?? "");
  const userId = String(formData.get("userId") ?? "");
  const value = formData.get("value") === "true";
  if (!value && admin.userId === userId) throw new Error("CANNOT_DEMOTE_SELF");
  await setPlatformAdmin(userId, value);
  revalidatePath(`/admin/tenants/${tenantId}`);
}

/**
 * Müşteri detayından kullanıcı silme. Kullanıcı KALICI silinir (üyelikleri cascade ile düşer).
 * Güvenlik: kendini silemez; tenant'ın SON üyesini silemez (tenant yetim kalmasın — bunun yerine
 * müşteriyi Askıya Al/İptal kullan).
 */
export async function deleteTenantUserAction(tenantId: string, userId: string): Promise<{ ok: boolean; error?: string }> {
  const admin = await requirePlatformAdmin();
  if (!tenantId || !userId) return { ok: false, error: "Eksik parametre." };
  if (userId === admin.userId) return { ok: false, error: "Kendinizi silemezsiniz." };
  const db = getDb();
  const [{ n }] = await db.select({ n: count() }).from(schema.memberships).where(eq(schema.memberships.tenantId, tenantId));
  const [membership] = await db.select({ id: schema.memberships.id }).from(schema.memberships)
    .where(and(eq(schema.memberships.tenantId, tenantId), eq(schema.memberships.userId, userId))).limit(1);
  if (!membership) return { ok: false, error: "Bu kullanıcı bu müşteride bulunamadı." };
  if (Number(n) <= 1) return { ok: false, error: "Son kullanıcı silinemez; bunun yerine müşteriyi askıya alın." };
  await deleteUsers([userId]);
  revalidatePath(`/admin/tenants/${tenantId}`);
  return { ok: true };
}

/** Müşteri yerine giriş: hedef kullanıcı için 1 dk geçerli imzalı token üretir. */
export async function mintImpersonationAction(userId: string): Promise<{ ok: boolean; token?: string; error?: string }> {
  const admin = await requirePlatformAdmin();
  if (!userId) return { ok: false, error: "Kullanıcı seçilmedi." };
  return { ok: true, token: mintImpersonationToken(userId, admin.email) };
}
