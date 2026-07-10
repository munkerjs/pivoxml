"use server";
import { revalidatePath } from "next/cache";
import { cancelTenantSubscription, adminAssignPackage, setPlatformAdmin, setTenantStatus, setTenantPortalAccess } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";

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
  await adminAssignPackage(tenantId, packageId, cycle);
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
